import { Temporal } from '@js-temporal/polyfill';
import { parseReminderClock } from '../aiSkill/todoTemporal.js';
import { exactReminderTime } from '../todoPlanCalculator.js';
import { getTodoPlanFeatureState } from '../todoPlanFeature.js';
import { todoReminderPauseJoinSql, v2ReminderAfterPauseSql } from '../services/todoReminderSql.js';

const days = { 今天: 0, 明天: 1, 后天: 2 };
const dayOnly = /^(今天|明天|后天|\d{4}-\d{2}-\d{2}|(?:\d{4}年)?\d{1,2}月\d{1,2}日)$/u;
const sql = (local) => local.toString({ smallestUnit: 'second' }).replace('T', ' ');

// 模型只提供原话。固定在首条消息的当地日期，单独回复仅能补原问题缺少的时刻。
export function reminderTime(quote, date, timezone) {
  try {
    const expanded = quote.trim().replace(/^明早/u, '明天早上').replace(/^明晚/u, '明天晚上');
    const parts =
      /^(今天|明天|后天|\d{4}-\d{2}-\d{2}|(?:\d{4}年)?\d{1,2}月\d{1,2}日)?\s*(.+?)\s*([+-]\d{2}:\d{2})?$/u.exec(
        expanded,
      );
    if (!parts) return null;
    const [, day, clock, offset] = parts;
    let localDay = Temporal.PlainDate.from(date);
    if (day && Object.hasOwn(days, day)) localDay = localDay.add({ days: days[day] });
    else if (day?.endsWith('日')) {
      const [, year, month, d] = /^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日$/u.exec(day);
      localDay = Temporal.PlainDate.from(
        { year: Number(year || localDay.year), month: Number(month), day: Number(d) },
        { overflow: 'reject' },
      );
    } else if (day) localDay = Temporal.PlainDate.from(day);
    if (localDay.year < 1000 || localDay.year > 9999) return null;
    const { hour, minute } = parseReminderClock(clock);
    const local = localDay.toPlainDateTime({ hour, minute });
    const zoned = exactReminderTime(local, timezone, offset);
    return { local: sql(local), offset: zoned.offset, epochMs: zoned.epochMilliseconds };
  } catch {
    return null;
  }
}

export function reminderRequest(context, requestedAt, calls) {
  const { original, supplements } = context;
  if (calls.length !== 1 || calls[0].name !== 'propose_todo' || supplements.length > 1) return null;
  const text = original.text.trim().replace(/。$/u, '');
  const parts =
    /^(?:请|帮我|请帮我)?(?:新增待办[，,：:\s]+)?([^，,。；;！？\n]{1,64}?)提醒我\s*([^，,。；;！？\n]{1,200}?)(?:[，,]\s*(?:别设截止|不设截止|不要截止时间))?$/u;
  // 只接受完整的旧时间被新时间替换，不能从否定、引述或其他对象里拼出一项。
  const correction = /^不要([^，,]{1,48})[，,]\s*改成(.+)$/u.exec(text);
  const reference = Temporal.Instant.fromEpochMilliseconds(Number(requestedAt))
    .toZonedDateTimeISO(original.timeZone)
    .toPlainDate();
  if (correction && !reminderTime(correction[1], reference, original.timeZone)) return null;
  const found = parts.exec(correction ? correction[2] : text);
  if (!found) return null;
  const title = found[2].trim();
  if (
    title !== calls[0].arguments.title ||
    /[?！!、：“”「」]|提醒|截止|通知|取消|不要|先别|不用|不需要|先不|每[天周月]|https?:|(?:新增|添加|新建)待办|仅预览|只预览|翻译|如果|了吗|怎么|举例/u.test(
      title,
    )
  )
    return null;
  const day = found[1].trim();
  const reply = supplements[0];
  if (reply && (!reply.timeAnswer || reply.listId)) return null;
  // 只有完整的创建后缀才能让原日期的时刻补充重新参与自动判定。时区消歧仍须确认。
  const quote = reply
    ? reply.text
        .trim()
        .replace(/[，,]\s*直接帮我创建。?$/u, '')
        .trimEnd()
    : day;
  if (calls[0].arguments.reminderQuote !== quote) return null;
  let expression = day;
  if (reply) {
    if (dayOnly.test(day)) expression = day + ' ' + quote;
    else if (/^[+-]\d{2}:\d{2}$/u.test(quote) && !reminderTime(day, reference, original.timeZone))
      expression = day + quote;
    else return null;
  }
  const time = reminderTime(expression, reference, original.timeZone);
  const explicitCreation = Boolean(reply && dayOnly.test(day) && quote !== reply.text.trim());
  return time && { urls: [], titles: [title], time, explicitCreation };
}

function fail(code) {
  throw Object.assign(Error(code), { code });
}

function scheduledInstant(row, draft) {
  return exactReminderTime(
    Temporal.PlainDateTime.from(row.fields.remindAt),
    draft.timezone,
    draft.fixedAtOffset,
  ).toInstant();
}

// 与业务对象、排期和回执在同一事务。只允许一项站内提醒，不能悄悄降级成无提醒待办。
export async function checkReminder(conn, userId, row, draft, nowMs) {
  const instant = scheduledInstant(row, draft);
  if (instant.epochMilliseconds <= nowMs) fail('reminder_past');
  const [[user]] = await conn.query('SELECT preferences FROM user WHERE id=? LOCK IN SHARE MODE', [userId]);
  const flags = getTodoPlanFeatureState();
  if (!user || user.preferences?.notificationsInApp === false) fail('channel_off');
  if (!flags.singleTaskScheduleEnabled || !flags.schedulerEnabled) fail('reminder_off');
  return instant;
}

export async function verifyScheduledJob(conn, userId, todoId, instant, row, draft) {
  const [jobs] = await conn.query(
    `SELECT j.id, j.status, j.channel, j.timezone, i.due_at,
       j.scheduled_at_utc > UTC_TIMESTAMP(3) AS future,
       j.scheduled_at_local = ? AND j.scheduled_at_utc = ? AND j.original_scheduled_at_utc = j.scheduled_at_utc AS matchesTime,
       ${v2ReminderAfterPauseSql('j')} AS unpaused
     FROM todo_reminder_jobs j JOIN todo_items i ON i.id=j.todo_id AND i.user_id=j.user_id
     ${todoReminderPauseJoinSql('i')}
     WHERE j.user_id=? AND j.todo_id=? FOR UPDATE`,
    [row.fields.remindAt, sql(instant.toZonedDateTimeISO('UTC').toPlainDateTime()), userId, todoId],
  );
  const job = jobs[0];
  if (
    jobs.length !== 1 ||
    !job.matchesTime ||
    job.channel !== 'in_app' ||
    job.timezone !== draft.timezone ||
    job.due_at !== null
  )
    fail('schedule_error');
  if (!job.future) fail('reminder_past');
  if (!job.unpaused || job.status === 'paused') fail('reminder_off');
  if (job.status !== 'pending') fail('schedule_error');
  return job.id;
}

// 只跟踪原排期。不能把新的提醒状态或旧任务的状态套在这条回执上。
export async function reminderStatus(conn, userId, operation) {
  const [[job]] = await conn.query(
    `SELECT j.status, j.timezone, DATE_FORMAT(j.scheduled_at_local, '%Y-%m-%d %H:%i:%s') AS localStamp,
       DATE_FORMAT(j.scheduled_at_utc, '%Y-%m-%d %H:%i:%s') AS utcStamp
       FROM todo_reminder_jobs j JOIN todo_items i ON i.id=j.todo_id AND i.user_id=j.user_id
       WHERE j.id=? AND j.user_id=? AND j.todo_id=? AND i.del_flag=0 AND j.channel='in_app'`,
    [operation.jobId, userId, operation.resourceId],
  );
  if (!job) return { status: 'unknown' };
  try {
    const utc = Temporal.Instant.from(job.utcStamp.replace(' ', 'T') + 'Z');
    const zoned = utc.toZonedDateTimeISO(job.timezone);
    if (sql(zoned.toPlainDateTime()) !== job.localStamp) return { status: 'unknown' };
    return { status: job.status, local: job.localStamp, offset: zoned.offset, timezone: job.timezone };
  } catch {
    return { status: 'unknown' };
  }
}
