// 仅登记已有业务拦截点的入口。值为最后一次变更修订，停用为负，恢复为正。
// 恢复不复活旧卡片和旧请求，其他入口的变更也不会让它们失效。
export const sharedTodoFlow = 'flow:ai_create_todo';
export const sharedTodoWrite = sharedTodoFlow + '/sharedWrite';
export const controls = Object.freeze({
  'tool:extract_todos': ['assistant'],
  'skill:note.extract_todos': ['assistant', 'page'],
  [sharedTodoFlow]: ['sharedWrite'],
  'flow:save_todo': ['assistant'],
  'flow:save_bookmark': ['assistant'],
  'mcp:create_todo': ['mcp'],
  'mcp:query_todos': ['mcp'],
});

const known = new Set(Object.entries(controls).flatMap(([id, entries]) => entries.map((e) => id + '/' + e)));

export async function capabilityPolicy(db, lock = false) {
  // 发布独占首条，业务共享到提交。与试点一致，先正序范围读，避免 5.7 上等值锁升级死锁。
  if (lock) {
    const publishing = lock === 'publish';
    const [[anchor]] = await db.query(
      'SELECT revision FROM ai_capability_revisions ORDER BY revision ASC LIMIT 1 ' +
        (publishing ? 'FOR UPDATE' : 'LOCK IN SHARE MODE'),
    );
    if (anchor?.revision !== 1) {
      if (publishing) throw Object.assign(Error('CAPABILITY_CONFLICT'), { status: 409 });
      throw Object.assign(Error('CAPABILITY_POLICY_UNAVAILABLE'), { status: 503 });
    }
  }
  const [[row]] = await db.query(
    'SELECT revision,settings FROM ai_capability_revisions ORDER BY revision DESC LIMIT 1' +
      (lock ? ' LOCK IN SHARE MODE' : ''),
  );
  if (
    !Number.isInteger(row?.revision) ||
    row.revision < 1 ||
    !row.settings ||
    Object.getPrototypeOf(row.settings) !== Object.prototype ||
    Object.entries(row.settings).some(
      ([key, value]) =>
        !known.has(key) || !Number.isInteger(value) || Math.abs(value) < 2 || Math.abs(value) > row.revision,
    )
  ) {
    throw Object.assign(new Error('CAPABILITY_POLICY_UNAVAILABLE'), { status: 503 });
  }
  return row;
}

export function permits(policy, keys, basis = policy.revision) {
  const available = (key) => known.has(key) && (policy.settings[key] ?? 0) >= 0 && (policy.settings[key] ?? 0) <= basis;
  return (
    Number.isInteger(basis) &&
    basis >= 0 &&
    basis <= policy.revision &&
    keys.every(
      (key) =>
        available(key) &&
        (!['flow:save_todo/assistant', 'mcp:create_todo/mcp'].includes(key) || available(sharedTodoWrite)),
    )
  );
}

export function mcpEnabled(policy, name, basis, input) {
  // 目录和修改已有计划保留此工具，只有明确的新建分支受共用限制。
  if (name === 'save_todo_plan' && input && !input.todoId) return permits(policy, [sharedTodoWrite], basis ?? 0);
  const id = 'mcp:' + name;
  return !Object.hasOwn(controls, id) || permits(policy, [id + '/mcp'], basis);
}

export function extractionKeys(note) {
  return ['tool:extract_todos/assistant', ...(note ? ['skill:note.extract_todos/assistant'] : [])];
}

export async function reviewEnabled(db, task, items, suggestions, lock = true) {
  const keys = new Set();
  for (const { draft, kind } of items) {
    if (draft.tool === 'extract_todos') {
      for (const key of extractionKeys(draft.resourceRefs.length > 0)) keys.add(key);
    }
    if (!suggestions) keys.add('flow:save_' + kind + '/assistant');
  }
  return permits(await capabilityPolicy(db, lock), [...keys], task.capabilityRevision);
}
