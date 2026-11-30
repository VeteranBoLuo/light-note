import {
  writeTodoOrganization,
  copyTodoOrganization,
  hydrateTodoOrganization,
  todoOrganizationFilters,
} from './todoOrganizationService.js';
import { insertData } from '../agent/data.js';
import crypto from 'crypto';
import { queueNotificationSourceChange } from '../notificationRealtimeEvents.js';
import { invalidatePersonalKnowledgeCache } from '../personalKnowledgeSearch.js';
import { decodeOffsetCursor, encodeOffsetCursor, normalizePageLimit } from '../pageCursor.js';
import {
  copyTodoResourceRefs,
  loadTodoResourceRefMap,
  normalizeTodoResourceRefs,
  replaceTodoResourceRefs,
} from './todoReferenceService.js';
import {
  loadV2ReminderMap,
  loadV2SeriesMap,
  setV2TodoStatus,
  snoozeV2Todo,
} from './todoSeriesService.js';
import { recordTodoCompletion, recordTodoCreation } from '../growthActivityHistory.js';
import { resolveTodoConfiguredReminderAt, resolveTodoNextReminderAt } from '@lightnote/shared/todo-reminder';
import {
  legacyReminderAfterPauseAtSql,
  legacyReminderAfterPauseSql,
  nextTodoReminderAtSql,
  todoReminderPauseJoinSql,
  v2ReminderAfterPauseSql,
} from './todoReminderSql.js';
import { todoDueSql } from './todoAttentionSql.js';

const STATUS = new Set(['pending', 'completed']);
const FILTER_STATUS = new Set(['all', ...STATUS]);
const TODO_PAGE_CURSOR_SCOPE = 'todos';
// 工作台今日行动流的时间窗筛选：有截止时间按当前时刻，无截止的固定日程按实例日；
// today 与 overdue 保持互斥，未来预生成实例不会提前计入今日摘要。
const DUE_FILTERS = new Set(['overdue', 'today']);
const DUE_SQL = Object.freeze(todoDueSql());
const NEXT_REMINDER_AT_SQL = nextTodoReminderAtSql('todo_items');
const ACTION_AT_SQL = `NULLIF(LEAST(
  COALESCE(${NEXT_REMINDER_AT_SQL}, '9999-12-31 23:59:59'),
  COALESCE(start_at, '9999-12-31 23:59:59'),
  COALESCE(due_at, '9999-12-31 23:59:59'),
  COALESCE(CAST(occurrence_date AS DATETIME), '9999-12-31 23:59:59')
), '9999-12-31 23:59:59')`;
const REMINDER_AT_FILTER_SQL = `(
  EXISTS (
    SELECT 1 FROM todo_reminder_jobs reminder_job
     WHERE reminder_job.todo_id = todo_items.id
       AND reminder_job.user_id = todo_items.user_id
       AND reminder_job.status <> 'cancelled'
       AND COALESCE(reminder_job.cancel_reason, '') <> 'reminder_paused'
       AND (reminder_job.status NOT IN ('pending','processing','paused') OR ${v2ReminderAfterPauseSql('reminder_job')})
       AND reminder_job.scheduled_at_local >= ?
       AND reminder_job.scheduled_at_local < ?
  )
  OR EXISTS (
    SELECT 1 FROM todo_reminders legacy_reminder
     WHERE legacy_reminder.todo_id = todo_items.id
       AND legacy_reminder.user_id = todo_items.user_id
       AND legacy_reminder.status NOT IN ('cancelled', 'paused_delete')
       AND (legacy_reminder.status NOT IN ('pending','processing') OR ${legacyReminderAfterPauseSql('legacy_reminder')})
       AND legacy_reminder.scheduled_at >= ?
       AND legacy_reminder.scheduled_at < ?
  )
)`;
const SORT_SQL = Object.freeze({
  smart: `CASE
      WHEN due_at IS NOT NULL AND due_at < NOW() THEN 0
      WHEN due_at IS NULL AND occurrence_date IS NOT NULL AND occurrence_date < CURDATE() THEN 0
      WHEN actionAt IS NOT NULL AND actionAt < NOW() THEN 0
      WHEN actionAt IS NOT NULL AND DATE(actionAt) = CURDATE() THEN 1
      WHEN actionAt IS NOT NULL AND actionAt < DATE_ADD(CURDATE(), INTERVAL 8 DAY) THEN 2
      WHEN actionAt IS NULL THEN 4 ELSE 3 END,
    priority DESC, CASE WHEN actionAt IS NULL THEN 1 ELSE 0 END, actionAt ASC,
    occurrence_no ASC, sort_order ASC, update_time DESC, id DESC`,
  action: `CASE WHEN actionAt IS NULL THEN 1 ELSE 0 END, actionAt ASC,
    priority DESC, occurrence_no ASC, sort_order ASC, update_time DESC, id DESC`,
  priority: `priority DESC, CASE WHEN actionAt IS NULL THEN 1 ELSE 0 END, actionAt ASC,
    occurrence_no ASC, sort_order ASC, update_time DESC, id DESC`,
  due: 'CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, sort_order ASC, update_time DESC, id DESC',
  // 固定日程的后续实例由后台滚动生成，不能把实例 create_time 当成“系列最近创建”。
  newest: `COALESCE((SELECT s.create_time FROM todo_series s WHERE s.id = todo_items.series_id), create_time) DESC,
    occurrence_no ASC, id DESC`,
  oldest: `COALESCE((SELECT s.create_time FROM todo_series s WHERE s.id = todo_items.series_id), create_time) ASC,
    occurrence_no ASC, id ASC`,
});

const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);

function validDateParts(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day;
}

function normalizePlanDateFilter(value) {
  if (value === undefined || value === null || value === '') return null;
  const raw = String(value).trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/u);
  if (!match) throw new Error('无效的待办计划日期');
  const [, year, month, day] = match.map(Number);
  if (!validDateParts(year, month, day)) throw new Error('无效的待办计划日期');
  return raw;
}

function sqlDateTimeFromUtcParts(value) {
  const pad = (part) => String(part).padStart(2, '0');
  return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())} ${pad(
    value.getUTCHours(),
  )}:${pad(value.getUTCMinutes())}:00`;
}

function normalizeReminderAtFilter(value) {
  if (value === undefined || value === null || value === '') return null;
  const raw = String(value).trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/u);
  if (!match) throw new Error('无效的待办提醒时间');
  const [, year, month, day, hour, minute] = match.map(Number);
  if (!validDateParts(year, month, day) || hour > 23 || minute > 59) {
    throw new Error('无效的待办提醒时间');
  }
  const start = new Date(Date.UTC(year, month - 1, day, hour, minute));
  return {
    value: `${raw.slice(0, 10)} ${raw.slice(11, 16)}`,
    start: sqlDateTimeFromUtcParts(start),
    end: sqlDateTimeFromUtcParts(new Date(start.getTime() + 60_000)),
  };
}

function normalizeTodoIds(value) {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) throw new Error('无效的待办 ID 筛选');
  const normalized = value.map((id) => String(id || '').trim());
  if (normalized.some((id) => !id || id.length > 64)) throw new Error('无效的待办 ID 筛选');
  return [...new Set(normalized)].slice(0, 50);
}

function todoPlanDate(item) {
  const value = item.startAt || item.dueAt || item.occurrenceDate || '';
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    const pad = (part) => String(part).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/u);
  return match?.[1] || null;
}

function todoStatusError(code, message, status = 400, data) {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  if (data !== undefined) error.data = data;
  return error;
}

function parseChecklist(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeChecklist(value) {
  const list = parseChecklist(value);
  if (list.length > 50) throw new Error('清单最多包含 50 项');
  return list.map((item) => {
    const text = String(item?.text || '')
      .trim()
      .slice(0, 200);
    if (!text) throw new Error('清单内容不能为空');
    return {
      id: String(item?.id || crypto.randomUUID()).slice(0, 64),
      text,
      done: Boolean(item?.done),
    };
  });
}

function normalizeDate(value, label) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) throw new Error(`${label}格式无效`);
    const pad = (part) => String(part).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
  }
  const raw = String(value).trim();
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime())) throw new Error(`${label}格式无效`);
  const sqlValue = raw.replace('T', ' ').replace(/Z$/, '').slice(0, 19);
  return sqlValue.length === 16 ? `${sqlValue}:00` : sqlValue;
}

function formatSqlDate(value) {
  const date = value instanceof Date ? value : new Date(String(value || '').replace(' ', 'T'));
  if (!Number.isFinite(date.getTime())) return null;
  const pad = (part) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}:${pad(date.getSeconds())}`;
}

function normalizeReminder(value, dueAt) {
  if (!value) return null;
  const mode = String(value.mode || 'once');
  if (!['once', 'repeat'].includes(mode)) throw new Error('提醒方式无效');
  const channels = [...new Set(Array.isArray(value.channels) ? value.channels.map(String) : [])];
  if (!channels.length || channels.some((channel) => !['in_app', 'email'].includes(channel))) {
    throw new Error('请至少选择一种有效提醒渠道');
  }
  const startAt = normalizeDate(value.startAt, '提醒时间');
  if (!startAt) throw new Error('提醒时间不能为空');
  const endAt = mode === 'repeat' ? normalizeDate(value.endAt, '提醒结束时间') : null;
  const intervalMinutes = mode === 'repeat' ? Number(value.intervalMinutes) : null;
  if (mode === 'repeat') {
    if (!endAt) throw new Error('周期提醒必须设置结束时间');
    if (new Date(endAt).getTime() <= new Date(startAt).getTime()) throw new Error('提醒结束时间必须晚于开始时间');
    if (!Number.isInteger(intervalMinutes) || intervalMinutes < 5 || intervalMinutes > 43200) {
      throw new Error('提醒间隔必须在 5 分钟到 30 天之间');
    }
    const occurrenceCount =
      Math.floor((new Date(endAt).getTime() - new Date(startAt).getTime()) / (intervalMinutes * 60_000)) + 1;
    if (occurrenceCount > 100) throw new Error('单个周期提醒最多执行 100 次');
  }
  const email = channels.includes('email')
    ? String(value.email || '')
        .trim()
        .slice(0, 254)
    : null;
  if (channels.includes('email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('提醒邮箱格式无效');
  const lastReminderAt = endAt || startAt;
  if (dueAt && new Date(lastReminderAt).getTime() > new Date(dueAt).getTime()) {
    throw new Error('提醒时间不能晚于截止时间');
  }
  return { mode, channels, startAt, endAt, intervalMinutes, email };
}

function parseJsonObject(value) {
  if (!value) return null;
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function normalizeRecurrence(value, dueAt) {
  if (!value) return null;
  if (!dueAt) throw new Error('重复任务必须设置截止时间');
  const frequency = String(value.frequency || '');
  if (!['daily', 'weekly', 'monthly'].includes(frequency)) throw new Error('重复任务频率无效');
  const interval = Number(value.interval || 1);
  if (!Number.isInteger(interval) || interval < 1 || interval > 365) throw new Error('重复任务间隔无效');
  const endAt = normalizeDate(value.endAt, '重复任务结束时间');
  if (endAt && new Date(endAt).getTime() <= new Date(dueAt).getTime()) {
    throw new Error('重复任务结束时间必须晚于本次截止时间');
  }
  return { frequency, interval, endAt };
}

export function nextRecurrenceAt(dueAt, recurrence) {
  const rule = parseJsonObject(recurrence);
  const current = new Date(String(dueAt || '').replace(' ', 'T'));
  if (!rule || !Number.isFinite(current.getTime())) return null;
  const next = new Date(current);
  const interval = Number(rule.interval || 1);
  if (rule.frequency === 'daily') next.setDate(next.getDate() + interval);
  else if (rule.frequency === 'weekly') next.setDate(next.getDate() + interval * 7);
  else if (rule.frequency === 'monthly') {
    const desiredDay = next.getDate();
    next.setDate(1);
    next.setMonth(next.getMonth() + interval);
    const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(desiredDay, lastDay));
  } else return null;
  const end = rule.endAt ? new Date(String(rule.endAt).replace(' ', 'T')) : null;
  return end && Number.isFinite(end.getTime()) && next.getTime() > end.getTime() ? null : next;
}

function normalizeTodo(values) {
  const title = String(values?.title || '').trim();
  if (!title) throw new Error('待办标题不能为空');
  if (title.length > 200) throw new Error('待办标题不能超过 200 字');
  const description = String(values?.description || '').trim();
  if (description.length > 2000) throw new Error('待办说明不能超过 2000 字');
  const priority = Number(values?.priority ?? 1);
  if (![0, 1, 2].includes(priority)) throw new Error('待办优先级无效');
  const dueAt = normalizeDate(values?.dueAt, '截止时间');
  const reminderValue = hasOwn(values, 'reminder')
    ? values.reminder
    : values?.reminderAt
      ? { mode: 'once', channels: ['in_app'], startAt: values.reminderAt }
      : null;
  const reminder = normalizeReminder(reminderValue, dueAt);
  const recurrence = normalizeRecurrence(values?.recurrence, dueAt);
  return {
    title,
    description,
    checklist: normalizeChecklist(values?.checklist),
    priority,
    dueAt,
    reminder,
    recurrence,
  };
}

async function loadReminderConfig(db, todoId, userId, lock = false) {
  const [rows] = await db.query(
    `SELECT id, channel, scheduled_at AS scheduledAt, schedule_start_at AS startAt,
            repeat_interval_minutes AS intervalMinutes, repeat_end_at AS endAt,
            target_email AS email
     FROM todo_reminders
     WHERE todo_id = ? AND user_id = ? AND status IN ('pending','processing')
     ORDER BY create_time ASC${lock ? ' FOR UPDATE' : ''}`,
    [todoId, userId],
  );
  if (!rows.length) return null;
  const first = rows[0];
  const intervalMinutes = first.intervalMinutes === null ? null : Number(first.intervalMinutes);
  return {
    mode: intervalMinutes ? 'repeat' : 'once',
    channels: rows.map((row) => row.channel),
    startAt: first.startAt || first.scheduledAt,
    endAt: first.endAt || null,
    intervalMinutes,
    email: rows.find((row) => row.channel === 'email')?.email || null,
  };
}

async function syncReminder(connection, { todoId, userId, reminder }) {
  await connection.query(
    `UPDATE todo_reminders SET status = 'cancelled'
     WHERE todo_id = ? AND user_id = ? AND status IN ('pending','processing')`,
    [todoId, userId],
  );
  if (!reminder) return;
  for (const channel of reminder.channels) {
    const [existingRows] = await connection.query(
      `SELECT id FROM todo_reminders WHERE todo_id = ? AND user_id = ? AND channel = ?
       ORDER BY (scheduled_at = ?) DESC, create_time DESC LIMIT 1 FOR UPDATE`,
      [todoId, userId, channel, reminder.startAt],
    );
    const values = {
      scheduledAt: reminder.startAt,
      scheduleStartAt: reminder.startAt,
      repeatIntervalMinutes: reminder.intervalMinutes,
      repeatEndAt: reminder.endAt,
      targetEmail: channel === 'email' ? reminder.email : null,
    };
    if (existingRows[0]) {
      await connection.query(
        `UPDATE todo_reminders
         SET scheduled_at = ?, schedule_start_at = ?, repeat_interval_minutes = ?, repeat_end_at = ?,
             target_email = ?, status = 'pending', retry_count = 0, last_error = NULL, sent_at = NULL
         WHERE id = ?`,
        [
          values.scheduledAt,
          values.scheduleStartAt,
          values.repeatIntervalMinutes,
          values.repeatEndAt,
          values.targetEmail,
          existingRows[0].id,
        ],
      );
    } else {
      await connection.query('INSERT INTO todo_reminders SET ?', [
        insertData({
          todoId,
          userId,
          channel,
          ...values,
          status: 'pending',
          retryCount: 0,
        }),
      ]);
    }
  }
}

/** @deprecated 仅承接历史客户端的 v1 写入；内部新入口使用 createSingleTodoPlan 或 createTodoPlan。 */
export async function createTodo(
  connection,
  userId,
  values,
  { invalidateSearch = true, suppressUserRewards = false } = {},
) {
  const todo = normalizeTodo(values);
  const id = crypto.randomUUID();
  const seriesId = todo.recurrence ? id : null;
  const row = insertData({
    id,
    userId,
    title: todo.title,
    description: todo.description || null,
    checklist: JSON.stringify(todo.checklist),
    priority: todo.priority,
    sortOrder: Number.isSafeInteger(Number(values?.sortOrder)) ? Number(values.sortOrder) : Date.now(),
    status: 'pending',
    dueAt: todo.dueAt,
    seriesId,
    recurrenceRule: todo.recurrence ? JSON.stringify(todo.recurrence) : null,
    recurrenceInstanceAt: todo.recurrence ? todo.dueAt : null,
    delFlag: 0,
  });
  await connection.query('INSERT INTO todo_items SET ?', [row]);
  await writeTodoOrganization(connection, userId, [row.id], values);
  await syncReminder(connection, { todoId: row.id, userId, reminder: todo.reminder });
  // 参考资料与待办主记录同事务写入,任一引用越权即整体回滚
  const resourceRefs = normalizeTodoResourceRefs(values?.resourceRefs);
  if (resourceRefs?.length) {
    await replaceTodoResourceRefs(connection, { userId, todoId: row.id, refs: resourceRefs });
  }
  if (!suppressUserRewards) await recordTodoCreation(connection, { userId, todoId: row.id });
  if (invalidateSearch) await invalidatePersonalKnowledgeCache(userId, { database: connection });
  return { id: row.id };
}

export async function updateTodo(connection, userId, id, values, { allowV2ContentPatch = false } = {}) {
  const [rows] = await connection.query(
    'SELECT * FROM todo_items WHERE id = ? AND user_id = ? AND del_flag = 0 FOR UPDATE',
    [id, userId],
  );
  const current = rows[0];
  if (!current) return null;
  if (current.status === 'completed') throw todoStatusError('TODO_COMPLETED_READ_ONLY', '已完成的待办不能编辑', 409);
  await writeTodoOrganization(connection, userId, [id], values);
  if (Number(current.plan_version || 1) === 2) {
    const keys = Object.keys(values || {}).filter((key) => !['id'].includes(key));
    const inlineKeys = new Set(['checklist', 'priority', 'listId', 'tagIds']);
    if (allowV2ContentPatch) {
      inlineKeys.add('title');
      inlineKeys.add('description');
    }
    if (!keys.length || keys.some((key) => !inlineKeys.has(key))) {
      throw todoStatusError(
        'TODO_V2_SCOPE_REQUIRED',
        '该待办属于新版任务计划，请先选择修改当前项、当前及以后或整个系列。',
        409,
      );
    }
    const checklist = hasOwn(values, 'checklist')
      ? normalizeChecklist(values.checklist)
      : parseChecklist(current.checklist);
    const priority = hasOwn(values, 'priority') ? Number(values.priority) : Number(current.priority);
    if (![0, 1, 2].includes(priority)) throw new Error('待办优先级无效');
    const editsText = hasOwn(values, 'title') || hasOwn(values, 'description');
    const fields = editsText ? 'title = ?, description = ?, ' : '';
    const content = editsText ? normalizeTodo({
      title: hasOwn(values, 'title') ? values.title : current.title,
      description: hasOwn(values, 'description') ? values.description : current.description,
    }) : null;
    await connection.query(
      `UPDATE todo_items SET ${fields}checklist = ?, priority = ?, is_exception = 1, update_time = NOW()
        WHERE id = ? AND user_id = ? AND plan_version = 2 AND del_flag = 0`,
      [...(content ? [content.title, content.description || null] : []), JSON.stringify(checklist), priority, id, userId],
    );
    await invalidatePersonalKnowledgeCache(userId, { database: connection });
    return { id };
  }
  const currentReminder = await loadReminderConfig(connection, id, userId, true);
  const merged = {
    title: hasOwn(values, 'title') ? values.title : current.title,
    description: hasOwn(values, 'description') ? values.description : current.description,
    checklist: hasOwn(values, 'checklist') ? values.checklist : parseChecklist(current.checklist),
    priority: hasOwn(values, 'priority') ? values.priority : current.priority,
    dueAt: hasOwn(values, 'dueAt') ? values.dueAt : current.due_at,
    reminder: hasOwn(values, 'reminder')
      ? values.reminder
      : hasOwn(values, 'reminderAt')
        ? values.reminderAt
          ? { mode: 'once', channels: ['in_app'], startAt: values.reminderAt }
          : null
        : currentReminder,
    recurrence: hasOwn(values, 'recurrence') ? values.recurrence : parseJsonObject(current.recurrence_rule),
  };
  const todo = normalizeTodo(merged);
  await connection.query(
    `UPDATE todo_items
     SET title = ?, description = ?, checklist = ?, priority = ?, due_at = ?,
         series_id = ?, recurrence_rule = ?, recurrence_instance_at = ?, update_time = NOW()
     WHERE id = ? AND user_id = ? AND del_flag = 0`,
    [
      todo.title,
      todo.description || null,
      JSON.stringify(todo.checklist),
      todo.priority,
      todo.dueAt,
      todo.recurrence ? current.series_id || id : null,
      todo.recurrence ? JSON.stringify(todo.recurrence) : null,
      todo.recurrence ? todo.dueAt : null,
      id,
      userId,
    ],
  );
  if (['reminder', 'reminderAt', 'dueAt', 'recurrence'].some((key) => hasOwn(values, key))) {
    await syncReminder(connection, { todoId: id, userId, reminder: todo.reminder });
  }
  // 只有显式传了 resourceRefs 才整体替换,未传表示本次不改动关系
  const nextRefs = normalizeTodoResourceRefs(values?.resourceRefs);
  if (nextRefs !== null) {
    await replaceTodoResourceRefs(connection, { userId, todoId: id, refs: nextRefs });
  }
  await invalidatePersonalKnowledgeCache(userId, { database: connection });
  return { id };
}

export async function setTodoStatus(connection, userId, id, status, { undoCompletion = false } = {}) {
  if (!STATUS.has(status)) throw new Error('待办状态无效');
  const [currentRows] = await connection.query(
    `SELECT * FROM todo_items WHERE id = ? AND user_id = ? AND del_flag = 0 LIMIT 1 FOR UPDATE`,
    [id, userId],
  );
  const current = currentRows[0];
  if (!current || current.status === status) return 0;
  queueNotificationSourceChange(connection, { kind: 'todo', ids: [id], userIds: [userId] });
  if (Number(current.plan_version || 1) === 2) {
    return setV2TodoStatus(connection, userId, current, status, { undoCompletion });
  }
  const reminder = await loadReminderConfig(connection, id, userId, true);
  const [result] = await connection.query(
    `UPDATE todo_items
     SET status = ?, completed_at = ${status === 'completed' ? 'NOW()' : 'NULL'}, update_time = NOW()
     WHERE id = ? AND user_id = ? AND del_flag = 0 AND status <> ?`,
    [status, id, userId, status],
  );
  if (status === 'completed' && result.affectedRows) {
    await recordTodoCompletion(connection, { userId, todoId: id });
    try {
      const { persistAchievementMetricFromDatabase } = await import('../growthAchievementState.js');
      await persistAchievementMetricFromDatabase(userId, 'completedTodoCount', { db: connection });
    } catch (error) {
      console.warn('[todo] 成长成就状态同步失败 code=%s', String(error?.code || 'ACHIEVEMENT_SYNC_FAILED'));
    }
    await connection.query(
      `UPDATE todo_reminders SET status = 'paused_complete'
       WHERE todo_id = ? AND user_id = ? AND status IN ('pending','processing')`,
      [id, userId],
    );
    const recurrence = parseJsonObject(current.recurrence_rule);
    const nextDueAt = nextRecurrenceAt(current.due_at, recurrence);
    if (nextDueAt) {
      const nextDueSql = formatSqlDate(nextDueAt);
      const nextId = crypto.randomUUID();
      const checklist = normalizeChecklist(parseChecklist(current.checklist)).map((item) => ({ ...item, done: false }));
      const [nextResult] = await connection.query(
        `INSERT IGNORE INTO todo_items
          (id, user_id, title, description, checklist, priority, sort_order, status, due_at,
           series_id, recurrence_rule, recurrence_instance_at, del_flag)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, 0)`,
        [
          nextId,
          userId,
          current.title,
          current.description,
          JSON.stringify(checklist),
          current.priority,
          Number(current.sort_order || Date.now()),
          nextDueSql,
          current.series_id || current.id,
          JSON.stringify(recurrence),
          nextDueSql,
        ],
      );
      if (Number(nextResult?.affectedRows || 0) === 1) {
        // 下一实例沿用同一批参考资料,顺序保持一致
        await copyTodoResourceRefs(connection, { userId, fromTodoId: current.id, toTodoId: nextId });
        await copyTodoOrganization(connection, userId, current.id, nextId);
      }
      if (Number(nextResult?.affectedRows || 0) === 1 && reminder) {
        const currentDueMs = new Date(String(current.due_at).replace(' ', 'T')).getTime();
        const delta = nextDueAt.getTime() - currentDueMs;
        const shift = (value) => {
          if (!value) return null;
          const date = new Date(String(value).replace(' ', 'T'));
          return Number.isFinite(date.getTime()) ? new Date(date.getTime() + delta) : null;
        };
        await syncReminder(connection, {
          todoId: nextId,
          userId,
          reminder: {
            ...reminder,
            startAt: shift(reminder.startAt),
            endAt: shift(reminder.endAt),
          },
        });
      }
    }
  } else if (status === 'pending' && result.affectedRows) {
    await connection.query(
      `UPDATE todo_reminders SET status = 'pending'
       WHERE todo_id = ? AND user_id = ? AND status = 'paused_complete'`,
      [id, userId],
    );
    if (undoCompletion) {
      const recurrence = parseJsonObject(current.recurrence_rule);
      const nextDueSql = formatSqlDate(nextRecurrenceAt(current.due_at, recurrence));
      if (nextDueSql) {
        const [generatedRows] = await connection.query(
          `SELECT id FROM todo_items
           WHERE user_id = ? AND series_id = ? AND recurrence_instance_at = ?
             AND status = 'pending' AND del_flag = 0 AND update_time = create_time
           LIMIT 1 FOR UPDATE`,
          [userId, current.series_id || current.id, nextDueSql],
        );
        const generatedId = generatedRows[0]?.id;
        if (generatedId) {
          await connection.query(
            `DELETE FROM todo_items
             WHERE id = ? AND user_id = ? AND status = 'pending' AND del_flag = 0`,
            [generatedId, userId],
          );
        }
      }
    }
  }
  if (result.affectedRows) await invalidatePersonalKnowledgeCache(userId, { database: connection });
  return Number(result.affectedRows || 0);
}

export async function deleteTodo(connection, userId, id, { invalidateSearch = true, mcpTrashId = null } = {}) {
  const [result] = await connection.query(
    `UPDATE todo_items SET del_flag = 1, deleted_at = NOW(), mcp_trash_id = ?, web_trash_id = ?, update_time = NOW()
     WHERE id = ? AND user_id = ? AND del_flag = 0`,
    [mcpTrashId, mcpTrashId ? null : crypto.randomUUID(), id, userId],
  );
  if (result.affectedRows) {
    queueNotificationSourceChange(connection, { kind: 'todo', ids: [id], userIds: [userId] });
    await connection.query(
      `UPDATE todo_reminders SET status = 'paused_delete'
       WHERE todo_id = ? AND user_id = ? AND status IN ('pending','processing')`,
      [id, userId],
    );
    await connection.query(
      `UPDATE todo_reminder_jobs
          SET status = 'cancelled', cancel_reason = 'instance_deleted', lease_token = NULL, lease_until = NULL
        WHERE todo_id = ? AND user_id = ? AND status IN ('pending','paused')`,
      [id, userId],
    );
    if (invalidateSearch) await invalidatePersonalKnowledgeCache(userId, { database: connection });
  }
  return Number(result.affectedRows || 0);
}

export async function restoreTodo(connection, userId, id, { invalidateSearch = true, mcpTrashId, trashId } = {}) {
  const useAnyMarker = trashId !== undefined;
  const matchTrashId = useAnyMarker || mcpTrashId !== undefined;
  const trashFilter = useAnyMarker ? 'COALESCE(mcp_trash_id, web_trash_id) = ?'
    : matchTrashId ? 'mcp_trash_id = ?' : '(mcp_trash_id IS NOT NULL OR web_trash_id IS NOT NULL)';
  const [result] = await connection.query(
    `UPDATE todo_items SET del_flag = 0, deleted_at = NULL, mcp_trash_id = NULL, web_trash_id = NULL, update_time = NOW()
     WHERE id = ? AND user_id = ? AND del_flag = 1 AND ${trashFilter}`,
    matchTrashId ? [id, userId, trashId ?? mcpTrashId] : [id, userId],
  );
  if (result.affectedRows) {
    queueNotificationSourceChange(connection, { kind: 'todo', ids: [id], userIds: [userId] });
    await connection.query(
      `UPDATE todo_reminders SET status = 'pending'
       WHERE todo_id = ? AND user_id = ? AND status = 'paused_delete'`,
      [id, userId],
    );
    await connection.query(
      `UPDATE todo_reminder_jobs
          SET status = IF(original_scheduled_at_utc > UTC_TIMESTAMP(), 'pending', 'skipped'),
              scheduled_at_utc = original_scheduled_at_utc,
              cancel_reason = IF(original_scheduled_at_utc > UTC_TIMESTAMP(), NULL, 'past_after_restore')
        WHERE todo_id = ? AND user_id = ? AND status = 'cancelled' AND cancel_reason = 'instance_deleted'`,
      [id, userId],
    );
    if (invalidateSearch) await invalidatePersonalKnowledgeCache(userId, { database: connection });
  }
  return Number(result.affectedRows || 0);
}

export async function listAgentTodoTrash(db, userId, { keyword = '', limit = 10, offset = 0, includeWebsite = false } = {}) {
  const marker = includeWebsite ? 'COALESCE(mcp_trash_id, web_trash_id)' : 'mcp_trash_id';
  const params = keyword ? [userId, `%${keyword}%`] : [userId];
  const [items] = await db.query(
    `SELECT id, title, ${marker} AS trashId, deleted_at AS deletedAt, due_at AS dueAt,
            DATE_FORMAT(occurrence_date, '%Y-%m-%d') AS occurrenceDate
       FROM todo_items WHERE user_id = ? AND del_flag = 1 AND ${marker} IS NOT NULL
        ${keyword ? 'AND title LIKE ?' : ''}
       ORDER BY deleted_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, limit + 1, offset],
  );
  return { items: items.slice(0, limit), nextOffset: items.length > limit ? offset + limit : null };
}

export async function batchSetTodoStatus(connection, userId, ids, status, { undoCompletion = false } = {}) {
  const normalized = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))].slice(0, 100);
  if (!normalized.length) throw new Error('请选择待办');
  let affected = 0;
  for (const id of normalized) {
    affected += await setTodoStatus(connection, userId, id, status, { undoCompletion });
  }
  if (affected !== normalized.length) throw new Error('部分待办已发生变化，请刷新后重试');
  return { affected, ids: normalized };
}

export async function batchDeleteTodos(connection, userId, ids) {
  const normalized = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))].slice(0, 100);
  if (!normalized.length) throw new Error('请选择待办');
  let affected = 0;
  for (const id of normalized) affected += await deleteTodo(connection, userId, id, { invalidateSearch: false });
  if (affected !== normalized.length) throw new Error('部分待办已发生变化，请刷新后重试');
  if (affected) await invalidatePersonalKnowledgeCache(userId, { database: connection });
  return { affected, ids: normalized };
}

export async function batchRestoreTodos(connection, userId, ids) {
  const normalized = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))].slice(0, 100);
  if (!normalized.length) throw new Error('请选择待办');
  let affected = 0;
  for (const id of normalized) {
    affected += await restoreTodo(connection, userId, id, { invalidateSearch: false });
  }
  if (affected !== normalized.length) throw new Error('部分待办已发生变化，请刷新后重试');
  await invalidatePersonalKnowledgeCache(userId, { database: connection });
  return { affected, ids: normalized };
}

export async function reorderTodos(connection, userId, items) {
  const normalized = (Array.isArray(items) ? items : []).slice(0, 100);
  if (!normalized.length) throw new Error('待办顺序不能为空');
  for (const [index, item] of normalized.entries()) {
    const id = String(item?.id || '').trim();
    if (!id) throw new Error('待办 ID 无效');
    const priority = Number(item?.priority);
    if (![0, 1, 2].includes(priority)) throw new Error('待办优先级无效');
    const dueAt = normalizeDate(item?.dueAt, '截止时间');
    const [result] = await connection.query(
      `UPDATE todo_items
          SET due_at = IF(COALESCE(plan_version, 1) = 2, due_at, ?),
              is_exception = IF(COALESCE(plan_version, 1) = 2 AND priority <> ?, 1, is_exception),
              priority = ?, sort_order = ?, update_time = NOW()
        WHERE id = ? AND user_id = ? AND del_flag = 0`,
      [dueAt, priority, priority, (index + 1) * 1000, id, userId],
    );
    if (Number(result.affectedRows || 0) !== 1) throw new Error('待办不存在或无权操作');
  }
  await invalidatePersonalKnowledgeCache(userId, { database: connection });
  return { affected: normalized.length };
}

export async function snoozeTodo(connection, userId, id, targetAt) {
  const scheduledAt = normalizeDate(targetAt, '稍后提醒时间');
  if (!scheduledAt) throw new Error('稍后提醒时间无效');
  const [rows] = await connection.query(
    'SELECT * FROM todo_items WHERE id = ? AND user_id = ? AND status = ? AND del_flag = 0 LIMIT 1 FOR UPDATE',
    [id, userId, 'pending'],
  );
  if (!rows.length) throw new Error('待办不存在或无权操作');
  if (Number(rows[0].plan_version || 1) === 2) {
    return snoozeV2Todo(connection, userId, rows[0], scheduledAt);
  }
  if (new Date(scheduledAt).getTime() <= Date.now()) throw new Error('稍后提醒时间必须晚于当前时间');
  const [result] = await connection.query(
    `UPDATE todo_reminders SET scheduled_at = ?, status = 'pending', retry_count = 0, last_error = NULL
     WHERE todo_id = ? AND user_id = ? AND status IN ('pending','processing')`,
    [scheduledAt, id, userId],
  );
  if (!Number(result.affectedRows || 0)) {
    await connection.query('INSERT INTO todo_reminders SET ?', [
      insertData({
        todoId: id,
        userId,
        channel: 'in_app',
        scheduledAt,
        scheduleStartAt: scheduledAt,
        status: 'pending',
        retryCount: 0,
      }),
    ]);
  }
  return { id, scheduledAt };
}

function normalizeTodoListOptions(input = {}) {
  const status = String(input.status || 'all').toLowerCase();
  const sort = String(input.sort || 'smart').toLowerCase();
  if (!FILTER_STATUS.has(status) || !SORT_SQL[sort]) throw new Error('无效的待办筛选参数');
  const due = input.due === undefined || input.due === null ? null : String(input.due).toLowerCase();
  if (due !== null && !DUE_FILTERS.has(due)) throw new Error('无效的待办筛选参数');
  const ids = normalizeTodoIds(input.ids);
  const planDate = normalizePlanDateFilter(input.planDate);
  const reminderAt = normalizeReminderAtFilter(input.reminderAt);

  const keyword = String(input.keyword || '')
    .trim()
    .slice(0, 100);
  const paginated = input.limit !== undefined || input.cursor !== undefined;
  const limit = paginated ? normalizePageLimit(input.limit, { defaultLimit: 20, maxLimit: 50 }) : null;
  const offset = paginated ? decodeOffsetCursor(input.cursor, TODO_PAGE_CURSOR_SCOPE) : 0;
  const view = input.view === 'summary' ? 'summary' : 'full';
  const includeTotal = input.includeTotal !== false;
  return { status, sort, keyword, due, ids, planDate, reminderAt, paginated, limit, offset, view, includeTotal };
}

function todoOrderSql(status, sort) {
  if (status === 'completed') return 'completed_at DESC, update_time DESC, id DESC';
  if (status === 'all') return `CASE WHEN status = 'pending' THEN 0 ELSE 1 END, ${SORT_SQL[sort]}`;
  return SORT_SQL[sort];
}

// 与议程左侧的计划／完成时间一致，先在完整结果中排序，再分页。
const AGENDA_AT_SQL = 'COALESCE(start_at, due_at, CAST(occurrence_date AS DATETIME))';
const AGENDA_ORDER_SQL = `CASE
  WHEN status = 'completed' THEN 3
  WHEN (due_at IS NOT NULL AND due_at < NOW())
    OR (due_at IS NULL AND occurrence_date IS NOT NULL AND occurrence_date < CURDATE()) THEN 0
  WHEN DATE(${AGENDA_AT_SQL}) <= CURDATE() THEN 1 ELSE 2 END,
  CASE WHEN status = 'completed' THEN COALESCE(completed_at, update_time) END DESC,
  CASE WHEN status = 'pending' THEN ${AGENDA_AT_SQL} END ASC,
  COALESCE(occurrence_no, 9007199254740991) ASC, id ASC`;

async function loadTodoReminderMap(db, items, userId, view, matchedReminderAt = null) {
  if (!items.length) return new Map();
  const placeholders = items.map(() => '?').join(',');
  const fields =
    view === 'summary'
      ? `r.todo_id AS todoId, r.channel, r.scheduled_at AS scheduledAt, r.schedule_start_at AS startAt,
            r.repeat_interval_minutes AS intervalMinutes`
      : `r.todo_id AS todoId, r.channel, r.scheduled_at AS scheduledAt, r.schedule_start_at AS startAt,
            r.repeat_interval_minutes AS intervalMinutes, r.repeat_end_at AS endAt, r.target_email AS email`;
  const matchHistoricalReminder = view === 'summary' && matchedReminderAt;
  const reminderStatusSql = matchHistoricalReminder
    ? `r.status NOT IN ('cancelled','paused_delete') AND r.scheduled_at >= ? AND r.scheduled_at < ?`
    : `r.status IN ('pending','processing')`;
  const reminderParams = [
    ...items.map((item) => item.id),
    userId,
    ...(matchHistoricalReminder ? [matchedReminderAt.start, matchedReminderAt.end] : []),
  ];
  const [reminderRows] = await db.query(
    `SELECT ${fields}, ${legacyReminderAfterPauseAtSql('r')} AS nextAt
     FROM todo_reminders r
     JOIN todo_items i ON i.id = r.todo_id AND i.user_id = r.user_id
     ${todoReminderPauseJoinSql('i')}
     WHERE r.todo_id IN (${placeholders}) AND r.user_id = ? AND ${reminderStatusSql}
     ORDER BY r.create_time ASC`,
    reminderParams,
  );
  const reminders = new Map();
  for (const row of reminderRows) {
    const current = reminders.get(row.todoId) || {
      mode: row.intervalMinutes ? 'repeat' : 'once',
      channels: [],
      startAt: row.startAt || row.scheduledAt,
      intervalMinutes: row.intervalMinutes == null ? null : Number(row.intervalMinutes),
      ...(view === 'full' ? { endAt: row.endAt || null, email: null } : {}),
    };
    if (['in_app', 'email'].includes(row.channel) && !current.channels.includes(row.channel)) {
      current.channels.push(row.channel);
    }
    if (view === 'full' && row.channel === 'email') current.email = row.email || null;
    if (current.nextAt === undefined || (row.nextAt && (!current.nextAt || row.nextAt < current.nextAt))) {
      current.nextAt = row.nextAt;
    }
    reminders.set(row.todoId, current);
  }
  return reminders;
}

/**
 * 待办列表的唯一查询入口。页面调用 full 视图；Agent 只能调用 summary 视图，
 * 因此待办说明和提醒邮箱不会进入模型上下文。
 */
export async function listTodoPage(db, userId, input = {}) {
  const { status, sort, keyword, due, ids, planDate, reminderAt, paginated, limit, offset, view, includeTotal } =
    normalizeTodoListOptions(input);
  const where = ['user_id = ?', 'del_flag = 0', "COALESCE(instance_state, 'normal') = 'normal'"];
  const params = [userId];
  const organization = todoOrganizationFilters(input);
  where.push(...organization.where);
  params.push(...organization.params);
  const agenda = input.organization && input.presentation === 'agenda';
  if (agenda) where.push('(start_at IS NOT NULL OR due_at IS NOT NULL OR occurrence_date IS NOT NULL)');
  if (ids !== null) {
    if (ids.length) {
      where.push('todo_items.id IN (?)');
      params.push(ids);
    } else {
      where.push('1 = 0');
    }
  }
  if (status !== 'all') {
    where.push('status = ?');
    params.push(status);
  }
  if (due) {
    where.push(DUE_SQL[due]);
  }
  if (keyword) {
    where.push('(title LIKE ? OR description LIKE ?)');
    const like = `%${keyword}%`;
    params.push(like, like);
  }
  if (planDate) {
    where.push(`(
      (start_at >= ? AND start_at < DATE_ADD(?, INTERVAL 1 DAY))
      OR (start_at IS NULL AND due_at >= ? AND due_at < DATE_ADD(?, INTERVAL 1 DAY))
      OR (start_at IS NULL AND due_at IS NULL AND occurrence_date = ?)
    )`);
    params.push(planDate, planDate, planDate, planDate, planDate);
  }
  if (reminderAt) {
    where.push(REMINDER_AT_FILTER_SQL);
    params.push(reminderAt.start, reminderAt.end, reminderAt.start, reminderAt.end);
  }
  const reminderPauseProjection = `DATE_FORMAT(IF(status = 'pending' AND reminder_pause.paused_until_utc > UTC_TIMESTAMP(),
    reminder_pause.paused_until_utc, NULL), '%Y-%m-%dT%H:%i:%sZ') AS reminderPausedUntil`;
  const fields =
    view === 'summary'
      ? `id, title, checklist, priority, status, start_at AS startAt, due_at AS dueAt,
           completed_at AS completedAt, plan_version AS planVersion, series_id AS seriesId,
           occurrence_no AS occurrenceNo, DATE_FORMAT(occurrence_date, '%Y-%m-%d') AS occurrenceDate,
           instance_timezone AS instanceTimezone, ${ACTION_AT_SQL} AS actionAt, ${reminderPauseProjection}`
      : `id, title, description, checklist, priority, sort_order AS sortOrder, status, due_at AS dueAt,
            start_at AS startAt, completed_at AS completedAt, series_id AS seriesId,
            recurrence_rule AS recurrence, recurrence_instance_at AS recurrenceInstanceAt,
            plan_version AS planVersion, series_version AS seriesVersion,
            occurrence_no AS occurrenceNo, DATE_FORMAT(occurrence_date, '%Y-%m-%d') AS occurrenceDate,
            instance_timezone AS instanceTimezone, is_exception AS isException,
            instance_state AS instanceState, generated_by_todo_id AS generatedByTodoId,
            create_time AS createdAt, update_time AS updatedAt, ${ACTION_AT_SQL} AS actionAt, ${reminderPauseProjection}`;
  const groupedOrder =
    input.organization &&
    !agenda &&
    sort === 'smart' &&
    status !== 'completed' &&
    input.listId === undefined &&
    (!input.scope || input.scope === 'all')
      ? `CASE WHEN status = 'completed' THEN 2 WHEN priority = 2 OR due_at < NOW() THEN 0 ELSE 1 END, CASE WHEN status = 'pending' AND priority <> 2 AND (due_at IS NULL OR due_at >= NOW()) THEN COALESCE(list_id, '') ELSE '' END, `
      : '';
  const pageSql = `SELECT ${fields}
     FROM todo_items ${todoReminderPauseJoinSql('todo_items')} WHERE ${where.join(' AND ')}
     ORDER BY ${agenda ? AGENDA_ORDER_SQL : groupedOrder + todoOrderSql(status, sort)}${paginated ? ' LIMIT ? OFFSET ?' : ''}`;
  const pageParams = paginated ? [...params, limit + 1, offset] : params;
  const [[rows], countResult] = await Promise.all([
    db.query(pageSql, pageParams),
    includeTotal
      ? db.query(`SELECT COUNT(*) AS total FROM todo_items ${reminderAt ? todoReminderPauseJoinSql('todo_items') : ''}
           WHERE ${where.join(' AND ')}`, params)
      : null,
  ]);
  const hasMore = paginated && rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const legacyItems = items.filter((item) => Number(item.planVersion || 1) !== 2);
  const v2Items = items.filter((item) => Number(item.planVersion || 1) === 2);
  const [reminders, v2Reminders, seriesMap] = await Promise.all([
    loadTodoReminderMap(db, legacyItems, userId, view, reminderAt),
    loadV2ReminderMap(db, userId, v2Items),
    loadV2SeriesMap(db, userId, v2Items),
  ]);
  // 一次批量取回当前页全部待办的参考资料,避免逐条查询造成 N+1
  const refMap =
    view === 'summary'
      ? new Map()
      : await loadTodoResourceRefMap(db, { userId, todoIds: items.map((item) => item.id) }).catch(() => new Map());
  const mappedItems = items.map((item) => {
    if (view === 'summary') {
      const checklist = parseChecklist(item.checklist);
      const v2Reminder = v2Reminders.get(String(item.id));
      const legacyReminder = reminders.get(item.id) || null;
      const reminder = v2Reminder || legacyReminder;
      const reminderProjectionInput = { ...item, reminder };
      const nextReminderAt = resolveTodoNextReminderAt(reminderProjectionInput) || null;
      const configuredReminderAt = item.reminderPausedUntil ? null : resolveTodoConfiguredReminderAt(reminderProjectionInput) || null;
      const matchedReminderAt = reminderAt ? `${reminderAt.value}:00` : null;
      const summary = {
        id: String(item.id),
        title: item.title || '未命名待办',
        priority: Number(item.priority || 0),
        status: item.status,
        startAt: item.startAt || null,
        dueAt: item.dueAt || null,
        actionAt: item.actionAt || null,
        planDate: todoPlanDate(item),
        completedAt: item.completedAt || null,
        checklistProgress: {
          completed: checklist.filter((entry) => Boolean(entry?.done)).length,
          total: checklist.length,
        },
        reminderChannels: reminder?.channels || [],
        nextReminderAt,
        configuredReminderAt,
        reminderAt: nextReminderAt || configuredReminderAt,
        ...(matchedReminderAt ? { matchedReminderAt } : {}),
      };
      if (Number(item.planVersion || 1) === 2) {
        Object.assign(summary, {
          planVersion: 2,
          seriesId: item.seriesId || null,
          occurrenceNo: item.occurrenceNo == null ? null : Number(item.occurrenceNo),
          occurrenceDate: item.occurrenceDate || null,
          instanceTimezone: item.instanceTimezone || null,
          series: item.seriesId ? seriesMap.get(String(item.seriesId)) || null : null,
        });
      }
      return summary;
    }
    const reminder =
      Number(item.planVersion || 1) === 2 ? v2Reminders.get(String(item.id)) || null : reminders.get(item.id) || null;
    return {
      ...item,
      planVersion: Number(item.planVersion || 1),
      seriesVersion: item.seriesVersion == null ? null : Number(item.seriesVersion),
      occurrenceNo: item.occurrenceNo == null ? null : Number(item.occurrenceNo),
      isException: Boolean(item.isException),
      checklist: parseChecklist(item.checklist),
      recurrence: parseJsonObject(item.recurrence),
      reminder,
      reminderAt: reminder?.startAt || null,
      series: item.seriesId ? seriesMap.get(String(item.seriesId)) || null : null,
      resourceRefs: refMap.get(String(item.id)) || [],
    };
  });
  return {
    items: input.organization ? await hydrateTodoOrganization(db, userId, mappedItems) : mappedItems,
    total: includeTotal ? Number(countResult?.[0]?.[0]?.total || 0) : mappedItems.length,
    nextCursor: hasMore ? encodeOffsetCursor(TODO_PAGE_CURSOR_SCOPE, offset + items.length) : null,
  };
}

/** 页面兼容入口：维持既有数组返回形态，同时复用统一筛选、排序与分页规则。 */
export async function listTodos(db, userId, options = {}) {
  const result = await listTodoPage(db, userId, { ...options, view: 'full', includeTotal: false });
  return result.items;
}

export async function queryTodoPendingCount(db, userId) {
  const [[row]] = await db.query(
    `SELECT COUNT(*) AS pendingTotal FROM todo_items
     WHERE user_id = ? AND status = 'pending' AND del_flag = 0 AND COALESCE(instance_state, 'normal') = 'normal'`,
    [userId],
  );
  return Number(row?.pendingTotal || 0);
}

/**
 * 导航「待办」注意力角标的权威计数：现在真正需要关注的待办数量。
 *
 * 只统计逾期与今天到期的未完成待办 —— 全部未完成数（`queryTodoPendingCount`）永远不会归零，
 * 挂成常驻角标只会被用户学会忽略；这个口径做完今天的事就清零。
 *
 * 三个分项直接复用 `DUE_SQL` 里工作台与待办列表共用的同一份日期定义，不另写一套边界：
 * 分界点是「当前时刻」而不是「今天 00:00」，因此今天已过截止时间的待办归入 overdue，
 * 与列表分组、工作台摘要完全一致（见 docs/architecture.md 的待办章节）。
 * 逾期与今天两个注意力条件天然互斥（`< NOW()` 与 `>= NOW()`）；本周是页面概览口径，
 * 允许包含今天，但不参与注意力角标相加。
 *
 * 无日期、已完成和软删除的待办都不计入。
 */
export async function queryTodoAttentionCounts(db, userId) {
  const [[row]] = await db.query(
    `SELECT
       SUM(CASE WHEN ${DUE_SQL.overdue} THEN 1 ELSE 0 END) AS todoOverdueTotal,
       SUM(CASE WHEN ${DUE_SQL.today} THEN 1 ELSE 0 END) AS todoDueTodayTotal,
       SUM(CASE WHEN ${DUE_SQL.week} THEN 1 ELSE 0 END) AS todoDueWeekTotal
     FROM todo_items
     WHERE user_id = ? AND status = 'pending' AND del_flag = 0 AND COALESCE(instance_state, 'normal') = 'normal'`,
    [userId],
  );
  // 无匹配行时 SUM 返回 NULL，统一归一成 0，不把「没有数据」写成 NaN
  const todoOverdueTotal = Number(row?.todoOverdueTotal || 0);
  const todoDueTodayTotal = Number(row?.todoDueTodayTotal || 0);
  const todoDueWeekTotal = Number(row?.todoDueWeekTotal || 0);
  return {
    todoOverdueTotal,
    todoDueTodayTotal,
    todoDueWeekTotal,
    todoAttentionTotal: todoOverdueTotal + todoDueTodayTotal,
  };
}

// Internal maintenance uses the same date normalization as ordinary task edits.
export { normalizeDate as normalizeTodoDate };
