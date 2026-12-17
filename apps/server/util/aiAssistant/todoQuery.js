import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { readPendingTodoDay, todoRequestDate } from '../services/todoDueDay.js';

const item = z.strictObject({ id: z.string().min(1).max(36), title: z.string().max(200), dueAt: z.iso.datetime() });

// 仅兼容旧的无日期调用，不参与目录生成。新调用按请求时区核对明确的截止日。
export function matchesTodayScope({ original, supplements }) {
  const text = [original, ...supplements]
    .map((message) => message.text)
    .join('\n')
    .normalize('NFKC');
  if (!/今天|今日|\btoday\b/iu.test(text)) return false;
  const otherDay =
    /[昨明后前]天|明早|明晚|[明昨翌次隔]日|周|星期|礼拜|[本上下每这今][年月]|[0-9年月]+[年月日号]|[0-9]([-.:/]|点|时)|上午|下午|晚上|最近|未来|过去|每天|到今天|今天[之以]?[前后内起]|截至今天|中午|清晨|凌晨|傍晚|今晚|今早|今晨/iu;
  const differentScope =
    /[别勿非]|不[要查看含是用]|除[了外]|改成|换成|已(?:经)?完成|逾期|提醒|计划[日时]|优先级|翻译|举例|如果|假设|[「」“”"]|\b(?:not|except|tomorrow|yesterday|week\w*|month|tonight|morning|afternoon|monday|tuesday|wednesday|thursday|friday|saturday|sunday|overdue|before|after)\b/iu;
  return !otherDay.test(text) && !differentScope.test(text);
}

const legacyInput = z.strictObject({
  action: z.literal('list'),
  scope: z.literal('today'),
  status: z.literal('pending'),
});
const input = legacyInput.extend({ dueDate: z.iso.date() });
const acceptedInput = input.or(legacyInput);

export const assistantTodoQuery = Object.freeze({
  name: 'query_todos',
  operation: 'todo.list',
  version: 2,
  description:
    '仅实际查询所选清单今天到期且未完成的待办，包含今天已逾期的任务。dueDate 填用户所指的当地截止日。其他范围不代查。',
  output: z.strictObject({
    status: z.literal('ok'),
    listId: z.string().min(1).max(36),
    listName: z.string(),
    date: z.iso.date(),
    timeZone: z.string(),
    refreshed: z.boolean(),
    items: z.array(item).max(50),
  }),
  input,
  legacyInput,
});

export function validTodoDate(args, requestedAt, timeZone) {
  return args.dueDate === todoRequestDate(requestedAt, timeZone).toString();
}

// 目标和时间来自原请求，权限由服务端在每次读前重新核实。初读只保存在本次执行内。
// 外发和交付分别串行调用 verify，不能直接沿用先前的正文或引用。
export async function prepareAssistantTodoQuery(db, { userId, target, requestedAt, timeZone }, readScope, call) {
  if (
    call?.name !== assistantTodoQuery.name ||
    !acceptedInput.safeParse(call.arguments).success ||
    (call.arguments.dueDate && !validTodoDate(call.arguments, requestedAt, timeZone))
  ) {
    throw Object.assign(Error('不支持的待办查询'), { code: 'ASSISTANT_TODO_QUERY_INVALID' });
  }
  const original = { userId, target: { ...target }, requestedAt, timeZone };
  const read = async (database = db) => {
    const scope = await readScope(database);
    if (!scope || scope.userId !== userId) return { status: 'denied' };
    return readPendingTodoDay(database, { ...original, listIds: scope.listIds, todoIds: scope.todoIds });
  };
  let snapshot = await read();
  let refreshed = false;

  async function verify(database = db) {
    while (snapshot.status === 'ok') {
      const current = await read(database);
      if (current.status !== 'ok') snapshot = current;
      else if (current.listId !== snapshot.listId) snapshot = { status: 'denied' };
      else if (isDeepStrictEqual(snapshot, current)) {
        const { listId, listName, date, timeZone, items } = snapshot;
        return assistantTodoQuery.output.parse({
          status: 'ok',
          listId,
          listName,
          date,
          timeZone,
          refreshed,
          items: items.map(({ id, title, dueAt }) => ({ id, title, dueAt })),
        });
      } else if (refreshed) snapshot = { status: 'incomplete', reason: 'unstable' };
      else {
        refreshed = true;
        snapshot = current;
      }
    }
    return { ...snapshot };
  }
  return { verify, digest: () => (snapshot.status === 'ok' ? hashTodoSnapshot(snapshot) : null) };
}

function visibleItems(items) {
  return items.map(({ id, title, dueAt }) => item.parse({ id, title, dueAt }));
}

function hashTodoSnapshot(snapshot) {
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}

// 回执不保留旧标题。重连只准展示同一份、当前仍可读的事实，不把新结果冒充原交付。
export async function restoreTodoDelivery(db, task, receipt) {
  const { listId, timeZone, date, refreshed, digest, todoIds } = receipt;
  if (!(await canReadTodoSelection(db, task.userId, listId, todoIds))) return null;
  const page = await readPendingTodoDay(db, {
    userId: task.userId,
    listIds: [listId],
    todoIds,
    target: { id: listId },
    requestedAt: task.requestedAt,
    timeZone,
  });
  if (page.status !== 'ok' || page.date !== date || hashTodoSnapshot(page) !== digest) return null;
  return { kind: 'todos', listId, listName: page.listName, date, timeZone, refreshed, items: visibleItems(page.items) };
}

// 只复核已选择的标识，不读取标题。选择无效时不能让底层的省略条件扩大检索范围。
export async function canReadTodoSelection(db, userId, listId, todoIds) {
  if (!listId || (todoIds && !todoIds.length)) return false;
  const [lists] = await db.query('SELECT id FROM todo_lists WHERE id=? AND user_id=?', [listId, userId]);
  if (lists.length !== 1 || lists[0].id !== listId) return false;
  if (!todoIds) return true;
  const [rows] = await db.query('SELECT id FROM todo_items WHERE user_id=? AND list_id=? AND id IN (?)', [
    userId,
    listId,
    todoIds,
  ]);
  return rows.length === todoIds.length && rows.every((row) => todoIds.includes(row.id));
}
