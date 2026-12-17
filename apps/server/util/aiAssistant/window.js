import { isDeepStrictEqual } from 'node:util';
import { passageSource } from './resourceContract.js';
import { ASSISTANT_HISTORY_LIMIT } from './billingPolicy.js';
import { z } from 'zod';
import { inTransaction } from '../aiExecution/persistence.js';
import { snakeCaseKeys } from '../agent/data.js';
import { hasAssistantAccess } from './access.js';
import { assistantId, DEFAULT_ASSISTANT_MODE, effectiveAssistantMode } from './permissionPolicy.js';

const version = z.int().positive();
const mode = z.enum(['request_approval', 'view_only', 'auto_execute']);
const basis = {
  policyRevision: version,
  modeVersion: version,
  memoryVersion: version,
  topicVersion: version,
};
export const windowInput = z
  .strictObject({
    ...basis,
    ignoreMemory: z.boolean().optional(),
    // 旧端没有展示自动执行提示，不能因在另一端选过自动模式而跳过确认。
    supportsAutomatic: z.literal(true).optional(),
    intent: z.enum(['new', 'switch', 'reply']),
    replyTo: z.strictObject({ taskId: assistantId, taskVersion: version }).optional(),
  })
  .refine((v) => (v.intent === 'reply') === Boolean(v.replyTo));
const settings = z.discriminatedUnion('action', [
  z.strictObject({ ...basis, action: z.literal('mode'), mode }),
  z.strictObject({
    ...basis,
    action: z.literal('save'),
    confirmed: z.literal(true),
    text: z.string().trim().min(1).max(1000),
  }),
  z.strictObject({ ...basis, action: z.literal('delete') }),
  z.strictObject({ ...basis, action: z.literal('forget'), taskId: assistantId, taskVersion: version }),
]);
const page = z.strictObject({
  before: z
    .string()
    .regex(/^[1-9][0-9]{0,15}$/u)
    .transform(Number)
    .refine(Number.isSafeInteger)
    .optional(),
});

function conflict(status = 409) {
  throw Object.assign(Error('ASSISTANT_WINDOW_CHANGED'), { status });
}

export async function preferences(conn, userId, write) {
  if (write)
    await conn.query(
      'INSERT INTO ai_assistant_preferences (user_id) VALUES (?) ON DUPLICATE KEY UPDATE user_id=user_id',
      [userId],
    );
  const [[row]] = await conn.query(
    `SELECT mode,mode_version AS modeVersion,memory_text AS memory,memory_version AS memoryVersion,topic_version AS topicVersion
       FROM ai_assistant_preferences WHERE user_id=?${write ? ' FOR UPDATE' : ''}`,
    [userId],
  );
  if (!row && !write)
    return { mode: DEFAULT_ASSISTANT_MODE, modeVersion: 1, memory: null, memoryVersion: 1, topicVersion: 1 };
  if (!row || !mode.safeParse(row.mode).success) conflict();
  return row;
}

function checkBasis(input, prefs, policyRevision) {
  if (
    input.policyRevision !== policyRevision ||
    input.modeVersion !== prefs.modeVersion ||
    input.memoryVersion !== prefs.memoryVersion ||
    input.topicVersion !== prefs.topicVersion
  )
    conflict();
}

// 修改偏好和作废相关任务在同一事务内完成。账本、命令指纹和独立业务对象不删除。
async function invalidate(conn, userId, condition, values, erase) {
  const [rows] = await conn.query(
    `SELECT t.task_id FROM ai_assistant_tasks t JOIN ai_assistant_turns w ON w.task_id=t.task_id
      WHERE t.user_id=? AND w.user_id=t.user_id AND ${condition}
      AND t.recovery_open=1 ${erase ? '' : "AND t.state IN ('running','paused','waiting')"}
      ORDER BY t.task_id FOR UPDATE`,
    [userId, ...values],
  );
  const ids = rows.map((row) => row.task_id);
  if (!ids.length) return;
  await conn.query(
    `UPDATE ai_assistant_tasks SET state='stopped',task_version=task_version+1,state_version=state_version+1,
        context_json=NULL,recovery_open=EXISTS(SELECT 1 FROM ai_assistant_commands c
          WHERE c.task_id=ai_assistant_tasks.task_id AND c.run_id=ai_assistant_tasks.run_id AND (c.action IN ('approve','retry_save') OR JSON_UNQUOTE(JSON_EXTRACT(c.delivery_json,'$.kind'))='receipts')) WHERE task_id IN (?)`,
    [ids],
  );
  await conn.query(
    `UPDATE ai_assistant_commands SET delivery_json=IF(JSON_UNQUOTE(JSON_EXTRACT(delivery_json,'$.kind'))='receipts',delivery_json,NULL),ended_at=COALESCE(ended_at,NOW(3)),outcome=COALESCE(outcome,'task_changed')
       WHERE task_id IN (?)`,
    [ids],
  );
  if (erase) {
    await conn.query('DELETE FROM ai_assistant_turns WHERE task_id IN (?)', [ids]);
    return;
  }
  // 切换模式或换题后，留一个空正文索引供本人跨端查已消费的决定。遗忘时连索引一起清除。
  await conn.query(
    `UPDATE ai_assistant_turns w JOIN ai_assistant_tasks t ON t.task_id=w.task_id
       SET w.messages=JSON_ARRAY() WHERE w.task_id IN (?) AND t.recovery_open=1`,
    [ids],
  );
  await conn.query(
    `DELETE w FROM ai_assistant_turns w JOIN ai_assistant_tasks t ON t.task_id=w.task_id
       WHERE w.task_id IN (?) AND t.recovery_open=0`,
    [ids],
  );
}

export async function assistantWindow(db, req, policy, write = false) {
  const input = write ? settings.parse(req.body) : page.parse(req.query);
  return inTransaction(db, async (conn) => {
    const userId = String(req.user.id);
    if (!(await hasAssistantAccess(conn, req, userId, { lock: true }))) conflict(403);
    const current = await policy(userId, conn);
    if (!current || current.userId !== userId) conflict(403);
    const prefs = await preferences(conn, userId, write);
    if (write) {
      checkBasis(input, prefs, current.version);
      if (input.action === 'mode') {
        if (input.mode === prefs.mode) conflict();
        await invalidate(conn, userId, 'w.mode_version=?', [prefs.modeVersion], false);
        await conn.query('UPDATE ai_assistant_preferences SET mode=?,mode_version=mode_version+1 WHERE user_id=?', [
          input.mode,
          userId,
        ]);
      } else if (input.action === 'forget') {
        const [[turn]] = await conn.query(
          `SELECT w.thread_id,w.seq FROM ai_assistant_turns w JOIN ai_assistant_tasks t ON t.task_id=w.task_id
            WHERE w.user_id=? AND t.user_id=w.user_id AND w.task_id=? AND t.task_version=? FOR UPDATE`,
          [userId, input.taskId, input.taskVersion],
        );
        if (!turn) conflict();
        await invalidate(conn, userId, 'w.thread_id=? AND w.seq>=?', [turn.thread_id, turn.seq], true);
      } else {
        const text = input.action === 'save' ? input.text : null;
        if (prefs.memory === text) conflict();
        await invalidate(conn, userId, 'w.memory_version IS NOT NULL', [], true);
        await conn.query(
          'UPDATE ai_assistant_preferences SET memory_text=?,memory_version=memory_version+1 WHERE user_id=?',
          [text, userId],
        );
      }
      return { updated: true };
    }
    // 旧修订仅保留本人核账所需的保存索引。正文不出库，详情仍由状态接口复核。
    const [rows] = await conn.query(
      `SELECT w.seq,IF(t.policy_revision=?,w.messages,JSON_ARRAY()) AS messages,t.request_id AS requestId,t.task_id AS taskId,t.task_version AS taskVersion,t.state,
           t.state_version AS stateVersion,w.topic_version AS topicVersion,w.mode_version AS modeVersion,w.memory_version AS memoryVersion
        FROM ai_assistant_turns w JOIN ai_assistant_tasks t ON t.task_id=w.task_id AND t.user_id=w.user_id
        WHERE w.user_id=? AND w.seq<? AND t.recovery_open=1
          AND (t.policy_revision=? OR EXISTS (
            SELECT 1 FROM ai_assistant_commands c WHERE c.run_id=t.run_id AND c.task_id=t.task_id
              AND (c.action IN ('approve','retry_save') OR JSON_UNQUOTE(JSON_EXTRACT(c.delivery_json,'$.kind'))='receipts')
          ))
          AND t.created_at>DATE_SUB(NOW(3),INTERVAL 24 HOUR)
          AND (w.memory_version IS NULL OR w.memory_version=?)
        ORDER BY w.seq DESC LIMIT 21`,
      [current.version, userId, input.before ?? Number.MAX_SAFE_INTEGER, current.version, prefs.memoryVersion],
    );
    const turns = rows.slice(0, 20).reverse();
    return {
      ...prefs,
      effectiveMode: effectiveAssistantMode(current, prefs),
      ...(current.mode === 'auto_execute' && current.autoEnabled === true && { automaticAvailable: true }),
      policyRevision: current.version,
      turns,
      before: rows.length > 20 ? turns[0].seq : null,
    };
  });
}

// 插问单独登记；显式引用只能沿用最新一轮普通问答，不从历史接收工具授权。
export async function bindWindow(conn, task, data, prefs) {
  const input = data.window;
  const { userId, taskId, policyRevision } = task;
  checkBasis(input, prefs, policyRevision);
  let threadId = taskId;
  let topicVersion = prefs.topicVersion;
  const memoryVersion = prefs.memory && !input.ignoreMemory ? prefs.memoryVersion : null;
  if (input.intent === 'new') {
    // 显式插问只暂停同一话题正在保存的批次，等待本人答复的其他卡保持不变。
    await conn.query(
      `UPDATE ai_assistant_tasks t JOIN ai_assistant_turns w ON w.task_id=t.task_id
        JOIN ai_assistant_commands c ON c.task_id=t.task_id AND c.run_id=t.run_id
        SET t.state='paused',t.state_version=t.state_version+1,c.outcome='interrupted',c.ended_at=NOW(3)
        WHERE w.user_id=? AND t.user_id=w.user_id AND w.topic_version=? AND t.state='running'
          AND c.action IN ('approve','retry_save') AND c.outcome IS NULL`,
      [userId, topicVersion],
    );
  } else if (input.intent === 'switch') {
    await invalidate(conn, userId, 'w.topic_version=?', [topicVersion], false);
    await conn.query('UPDATE ai_assistant_preferences SET topic_version=topic_version+1 WHERE user_id=?', [userId]);
    topicVersion++;
  } else if (input.intent === 'reply') {
    const [[parent]] = await conn.query(
      `SELECT w.thread_id,w.seq,c.delivery_json FROM ai_assistant_turns w
        JOIN ai_assistant_tasks t ON t.task_id=w.task_id AND t.user_id=w.user_id
        JOIN ai_assistant_commands c ON c.task_id=t.task_id AND c.run_id=t.run_id
        WHERE w.user_id=? AND w.task_id=? AND t.task_version=? AND t.policy_revision=?
          AND w.topic_version=? AND w.mode_version=? AND w.memory_version<=>? AND t.state='completed'
          AND t.recovery_open=1 AND t.created_at>DATE_SUB(NOW(3),INTERVAL 24 HOUR) FOR UPDATE`,
      [
        userId,
        input.replyTo.taskId,
        input.replyTo.taskVersion,
        policyRevision,
        topicVersion,
        prefs.modeVersion,
        memoryVersion,
      ],
    );
    if (!canContinue(parent?.delivery_json, data.resources)) conflict();
    threadId = parent.thread_id;
    const [[last]] = await conn.query(
      'SELECT seq FROM ai_assistant_turns WHERE thread_id=? ORDER BY seq DESC LIMIT 1 FOR UPDATE',
      [threadId],
    );
    if (last?.seq !== parent.seq) conflict();
  }
  await conn.query('INSERT INTO ai_assistant_turns SET ?', [
    snakeCaseKeys({
      taskId,
      userId,
      threadId,
      topicVersion,
      modeVersion: prefs.modeVersion,
      memoryVersion,
      messages: JSON.stringify([data.text]),
    }),
  ]);
}

function canContinue(delivery, resources) {
  if (delivery?.kind === 'answer' || delivery?.kind === 'help') return true;
  const source = passageSource(delivery);
  return Boolean(source && isDeepStrictEqual([source], resources));
}

// 只在当前轮临时组装。完整保留用户原话与最近一轮，超预算先移除重复、再把早期回答压成有序引用。
// 不持久化第二份摘要，不能完整保留限制时要求拆分。
export function compactHistory(rows, limit = ASSISTANT_HISTORY_LIMIT) {
  const unique = rows.map(({ seq, messages, delivery_json }) => ({
    seq,
    questions: messages,
    // 资料原文、生成的要点、旧的批准和定位符都不进历史，由本轮重新授权的读取提供证据。
    ...(delivery_json.kind === 'materials' ? { source: 'S1' } : { answer: delivery_json.text }),
  }));
  const size = () => JSON.stringify(unique).length;
  if (size() > limit * 0.8) {
    const seen = new Set();
    for (let i = unique.length - 1; i >= 0; i--) {
      const item = unique[i];
      if (seen.has(item.answer)) delete item.answer;
      else seen.add(item.answer);
    }
    for (const item of unique.slice(0, -1)) {
      if (size() <= limit * 0.6) break;
      delete item.answer;
    }
  }
  if (size() > limit) throw Object.assign(Error('ASSISTANT_CONTEXT_LIMIT'), { code: 'ASSISTANT_CONTEXT_LIMIT' });
  return unique;
}

export async function personalInput(db, task, resources) {
  const [[row]] = await db.query(
    `SELECT w.thread_id,w.seq,IF(w.memory_version IS NULL,NULL,p.memory_text) AS memory
       FROM ai_assistant_turns w JOIN ai_assistant_preferences p ON p.user_id=w.user_id
       WHERE w.task_id=? AND w.user_id=? AND w.mode_version=p.mode_version AND w.topic_version=p.topic_version
         AND (w.memory_version IS NULL OR w.memory_version=p.memory_version)`,
    [task.taskId, task.userId],
  );
  if (!row) conflict();
  const [history] = await db.query(
    `SELECT w.seq,w.messages,c.delivery_json,w.task_id,t.created_at>DATE_SUB(NOW(3),INTERVAL 24 HOUR) AS fresh
       FROM ai_assistant_turns w JOIN ai_assistant_tasks t ON t.task_id=w.task_id AND t.user_id=w.user_id
       JOIN ai_assistant_commands c ON c.task_id=t.task_id AND c.run_id=t.run_id
      WHERE w.thread_id=? AND w.user_id=? AND w.seq<? AND t.policy_revision=? ORDER BY w.seq LIMIT 51`,
    [row.thread_id, task.userId, row.seq, task.policyRevision],
  );
  if (
    history.length > 50 ||
    history.some((v) => !v.fresh || !canContinue(v.delivery_json, resources)) ||
    (row.thread_id !== task.taskId && history[0]?.task_id !== row.thread_id)
  )
    conflict();
  return { memory: row.memory, history: compactHistory(history) };
}
