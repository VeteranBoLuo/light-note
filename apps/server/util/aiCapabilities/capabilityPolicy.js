// 仅登记已有业务拦截点的入口。值为最后一次变更修订，停用为负，恢复为正。
// 恢复不复活旧卡片和旧请求，其他入口的变更也不会让它们失效。
export const sharedTodoFlow = 'flow:ai_create_todo';
export const sharedTodoWrite = sharedTodoFlow + '/sharedWrite';
export const controls = Object.freeze({
  'skill:note.extract_todos': 'page',
  [sharedTodoFlow]: 'sharedWrite',
  'mcp:create_todo': 'mcp',
  'mcp:query_todos': 'mcp',
});

const known = new Set(Object.entries(controls).map(([id, entry]) => id + '/' + entry));

// 已升级的开发库可能保留这四种旧修订。只接受原始键，不能再发布，也不赋予调用权限。
const retired = new Set([
  'tool:extract_todos/assistant',
  'skill:note.extract_todos/assistant',
  'flow:save_todo/assistant',
  'flow:save_bookmark/assistant',
]);

export async function capabilityPolicy(db, lock = false) {
  // 发布独占首条，业务共享到提交。先正序范围读，避免 5.7 上等值锁升级死锁。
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
        (!known.has(key) && !retired.has(key)) ||
        !Number.isInteger(value) ||
        Math.abs(value) < 2 ||
        Math.abs(value) > row.revision,
    )
  ) {
    throw Object.assign(new Error('CAPABILITY_POLICY_UNAVAILABLE'), { status: 503 });
  }
  // 旧修订留在原始记录中，发布下一版时不再复制已退出的入口。
  const settings = Object.fromEntries(Object.entries(row.settings).filter(([key]) => known.has(key)));
  return { revision: row.revision, settings };
}

export function permits(policy, key, basis = policy.revision) {
  const available = (key) => known.has(key) && (policy.settings[key] ?? 0) >= 0 && (policy.settings[key] ?? 0) <= basis;
  return (
    Number.isInteger(basis) &&
    basis >= 0 &&
    basis <= policy.revision &&
    available(key) &&
    (key !== 'mcp:create_todo/mcp' || available(sharedTodoWrite))
  );
}

export function mcpControl(name, input) {
  // 目录和修改已有计划保留此工具，只有明确的新建分支受共用限制。
  if (name === 'save_todo_plan' && input && !input.todoId) return sharedTodoWrite;
  const id = 'mcp:' + name;
  return controls[id] === 'mcp' ? id + '/mcp' : null;
}

export function mcpEnabled(policy, name, basis, input) {
  const key = mcpControl(name, input);
  return !key || (policy != null && permits(policy, key, basis));
}
