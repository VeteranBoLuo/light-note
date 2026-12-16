import { Temporal } from '@js-temporal/polyfill';
import { z } from 'zod';
import { VISIBLE_TODO_SQL } from './todoAttentionSql.js';

const PAGE_LIMIT = 50;
const identifier = z
  .string()
  .max(36)
  .regex(/^[A-Za-z0-9_-]+$/u);
const query = z.strictObject({
  userId: z.string().min(1).max(255),
  listIds: z.array(identifier).min(1).max(PAGE_LIMIT),
  todoIds: z.array(identifier).min(1).max(PAGE_LIMIT).optional(),
  target: z.union([z.strictObject({ id: identifier }), z.strictObject({ name: z.string().trim().min(1).max(40) })]),
  requestedAt: z.int(),
  timeZone: z.string().min(1).max(64),
});

export function todoRequestDate(requestedAt, timeZone) {
  return Temporal.Instant.fromEpochMilliseconds(requestedAt).toZonedDateTimeISO(timeZone).toPlainDate();
}

// DATETIME 是实例的墙上时间。直接读取 SQL 文本，避免驱动先用服务器时区转换或修正夏令时缺口。
export function todoDueInstant(local, zone) {
  if (!local || !zone) throw new RangeError('待办截止时间或时区缺失');
  return Temporal.PlainDateTime.from(local, { overflow: 'reject' })
    .toZonedDateTime(zone, { disambiguation: 'reject' })
    .toInstant();
}

function dayBounds({ requestedAt, timeZone }) {
  const date = todoRequestDate(requestedAt, timeZone);
  const start = date.toZonedDateTime(timeZone).toInstant();
  const end = date.add({ days: 1 }).toZonedDateTime(timeZone).toInstant();
  // DATETIME 保存实例的墙上时间。先按最大可能时差取候选，再按实例时区精确判断。
  const sqlTime = (instant) => instant.toString({ smallestUnit: 'second' }).slice(0, 19).replace('T', ' ');
  return {
    start,
    end,
    date: date.toString(),
    lower: sqlTime(start.subtract({ hours: 24 })),
    upper: sqlTime(end.add({ hours: 24 })),
  };
}

// 只接受服务端已求交的清单范围。一次读齐匹配数、归属、版本及展示字段，不走分页补查或全局概览。
export async function readPendingTodoDay(db, input) {
  const parsed = query.safeParse(input);
  if (!parsed.success) return { status: 'denied' };
  const { userId, listIds, todoIds, target, timeZone } = parsed.data;
  if (target.id && !listIds.includes(target.id)) return { status: 'denied' };
  let bounds;
  try {
    bounds = dayBounds(parsed.data);
  } catch {
    return { status: 'clarify', reason: 'time_zone' };
  }

  const [rows] = await db.query(
    `SELECT l.matches, l.listId, l.listName, i.id, i.title, i.instance_timezone AS zone,
            i.plan_version AS planVersion, i.series_version AS seriesVersion,
            DATE_FORMAT(i.due_at, '%Y-%m-%d %H:%i:%s') AS dueLocal,
            DATE_FORMAT(i.update_time, '%Y-%m-%d %H:%i:%s') AS updatedAt
       FROM (SELECT COUNT(*) AS matches, MIN(id) AS listId, MIN(name) AS listName
               FROM todo_lists WHERE user_id = ? AND id IN (?) AND ${target.id ? 'id' : 'name'} = ?) l
       LEFT JOIN todo_items i ON l.matches = 1 AND i.list_id = l.listId AND i.user_id = ?
        AND i.status = 'pending' ${todoIds ? 'AND i.id IN (?)' : ''} AND ${VISIBLE_TODO_SQL} AND i.due_at >= ? AND i.due_at < ?
      ORDER BY i.id LIMIT ?`,
    [
      userId,
      listIds,
      target.id ?? target.name,
      userId,
      ...(todoIds ? [todoIds] : []),
      bounds.lower,
      bounds.upper,
      PAGE_LIMIT + 1,
    ],
  );
  const list = rows[0];
  if (!list || !Number(list.matches)) return { status: 'denied' };
  if (Number(list.matches) !== 1) return { status: 'clarify', reason: 'list' };
  if (!listIds.includes(list.listId) || (target.id && list.listId !== target.id)) return { status: 'denied' };
  if (target.name && target.name !== list.listName) return { status: 'clarify', reason: 'list' };
  if (rows.length > PAGE_LIMIT) return { status: 'incomplete', reason: 'limit' };

  const items = [];
  for (const row of rows) {
    if (row.id === null) continue; // 清单可见，候选为空
    if (todoIds && !todoIds.includes(row.id)) return { status: 'denied' };
    let due;
    try {
      // 历史记录缺区、夏令时跳时或重叠均不能靠运行机器所在时区推断。
      due = todoDueInstant(row.dueLocal, row.zone);
    } catch {
      return { status: 'incomplete', reason: 'instance_time' };
    }
    if (Temporal.Instant.compare(due, bounds.start) < 0 || Temporal.Instant.compare(due, bounds.end) >= 0) continue;
    const { id, title, updatedAt, planVersion, seriesVersion, zone } = row;
    items.push({ id, title, dueAt: due.toString(), zone, updatedAt, planVersion, seriesVersion });
  }
  items.sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id));
  return { status: 'ok', listId: list.listId, listName: list.listName, date: bounds.date, timeZone, items };
}
