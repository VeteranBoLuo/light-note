import crypto from 'crypto';
import { Temporal } from '@js-temporal/polyfill';
import pool from '../db/index.js';
import { notificationSchedulerEnabled } from './notificationSchedulerPolicy.js';
import { sendTrackedEmail } from './emailDelivery.js';
import { createNotification } from './notification.js';
import { buildTodoReminderEmail } from './todoReminder.js';
import { normalizeTodoLocale } from './todoDateFormat.js';
import { todoReminderPauseJoinSql, v2ReminderAfterPauseSql } from './services/todoReminderSql.js';

const POLL_INTERVAL_MS = 5_000;
const RECOVERY_INTERVAL_MS = 60_000;
const LEASE_MINUTES = 10;
const BATCH_SIZE = 50;
const MAX_RETRIES = 2;
let running = false;
let recovering = false;

function parsePreferences(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function channelEnabled(preferences, channel) {
  if (channel === 'in_app') return preferences.notificationsInApp !== false;
  if (channel === 'email') return preferences.notificationsEmail !== false;
  return false;
}

function sqlUtc(value) {
  const instant = Temporal.Instant.from(value instanceof Date ? value.toISOString() : value);
  const utc = instant.toZonedDateTimeISO('UTC');
  const pad = (part) => String(part).padStart(2, '0');
  return `${utc.year}-${pad(utc.month)}-${pad(utc.day)} ${pad(utc.hour)}:${pad(utc.minute)}:00`;
}

function sqlLocal(value, timezone) {
  const instant = Temporal.Instant.from(value instanceof Date ? value.toISOString() : value);
  const local = instant.toZonedDateTimeISO(timezone || 'Asia/Shanghai');
  const pad = (part) => String(part).padStart(2, '0');
  return `${local.year}-${pad(local.month)}-${pad(local.day)} ${pad(local.hour)}:${pad(local.minute)}:00`;
}

function dbUtc(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 19).replace('T', ' ');
  return String(value).replace('T', ' ').replace(/Z$/u, '').slice(0, 19);
}

function isAmbiguousSmtpError(error) {
  const code = String(error?.code || '').toUpperCase();
  const message = String(error?.message || error || '').toUpperCase();
  return /TIMEOUT|ETIMEDOUT|ECONNRESET|EPIPE|SOCKET|CONNECTION CLOSED/u.test(`${code} ${message}`);
}

async function markClaimSkipped(connection, jobId, reason) {
  await connection.query(
    `UPDATE todo_reminder_jobs
        SET status = 'skipped', cancel_reason = ?, lease_token = NULL, lease_until = NULL
      WHERE id = ?`,
    [reason, jobId],
  );
}

async function claimJob(id) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT j.*, r.target_email AS targetEmail,
              DATE_FORMAT(j.stop_at_utc, '%Y-%m-%d %H:%i:%s') AS stopAtUtc,
              (r.mode = 'nudge' AND r.stop_type = 'same_day' AND UTC_TIMESTAMP() >= j.stop_at_utc) AS nudgeExpired,
              i.title, i.description, i.due_at AS dueAt, i.status AS todoStatus,
              i.del_flag AS todoDeleted, i.instance_state AS instanceState,
              s.status AS seriesStatus, u.preferences,
              (i.id IS NULL OR u.id IS NULL) AS missingTarget,
              NOT ${v2ReminderAfterPauseSql('j')} AS skippedByReminderPause,
              (UTC_TIMESTAMP() < reminder_pause.paused_until_utc AND j.scheduled_at_utc > UTC_TIMESTAMP()) AS deferredDuringPause
         FROM todo_reminder_jobs j
         LEFT JOIN todo_items i ON i.id = j.todo_id AND i.user_id = j.user_id
         LEFT JOIN todo_reminder_rules r ON r.id = j.rule_id
         LEFT JOIN todo_series s ON s.id = j.series_id
         ${todoReminderPauseJoinSql('i')}
         LEFT JOIN user u ON u.id = j.user_id AND u.del_flag = 0
        WHERE j.id = ? AND j.status = 'pending' AND (j.scheduled_at_utc <= UTC_TIMESTAMP() OR j.cancel_reason = 'quiet_hours_deferred')
        LIMIT 1 FOR UPDATE`,
      [id],
    );
    const job = rows[0];
    if (!job) {
      await connection.rollback();
      return null;
    }
    // 任务仍在且已锁定，但关联记录已失效。回滚会让它永久占用到期队列。
    if (job.missingTarget) {
      await markClaimSkipped(connection, id, 'todo_inactive');
      await connection.commit();
      return null;
    }
    if (job.cancel_reason === 'instance_updated') {
      await markClaimSkipped(connection, id, 'superseded_rule');
      await connection.commit();
      return null;
    }
    if (job.series_id && job.seriesStatus === 'paused') {
      await connection.query(
        "UPDATE todo_reminder_jobs SET status = 'paused', cancel_reason = 'series_paused' WHERE id = ?",
        [id],
      );
      await connection.commit();
      return null;
    }
    if (
      job.todoStatus !== 'pending' ||
      job.todoDeleted ||
      job.instanceState === 'skipped' ||
      (job.series_id && job.seriesStatus !== 'active')
    ) {
      await markClaimSkipped(connection, id, job.seriesStatus === 'paused' ? 'series_paused' : 'todo_inactive');
      await connection.commit();
      return null;
    }
    if (job.nudgeExpired) {
      await markClaimSkipped(connection, id, 'nudge_window_ended');
      await connection.commit();
      return null;
    }
    if (job.deferredDuringPause) {
      // The historical quiet-hours recovery path can look ahead of the normal due-time scanner.
      await connection.query('UPDATE todo_reminder_jobs SET cancel_reason = NULL WHERE id = ?', [id]);
      await connection.commit();
      return null;
    }
    if (job.skippedByReminderPause) {
      await markClaimSkipped(connection, id, 'reminder_paused');
      await connection.commit();
      return null;
    }
    const preferences = parsePreferences(job.preferences);
    if (!channelEnabled(preferences, job.channel)) {
      await markClaimSkipped(connection, id, 'channel_disabled');
      await connection.commit();
      return null;
    }
    const leaseToken = crypto.randomUUID();
    await connection.query(
      `UPDATE todo_reminder_jobs
          SET status = 'processing', cancel_reason = NULL, lease_token = ?, lease_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE)
        WHERE id = ?`,
      [leaseToken, LEASE_MINUTES, id],
    );
    await connection.commit();
    return {
      id: job.id,
      leaseToken,
      userId: job.user_id,
      todoId: job.todo_id,
      channel: job.channel,
      targetEmail: job.targetEmail,
      retryCount: Number(job.retry_count || 0),
      title: job.title,
      description: job.description,
      dueAt: job.dueAt,
      locale: normalizeTodoLocale(preferences.lang),
    };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

async function deliverJob(job) {
  const link = `/inbox?tab=todo&todoId=${encodeURIComponent(job.todoId)}`;
  if (job.channel === 'in_app') {
    await createNotification(job.userId, {
      type: 'todo_reminder',
      title: '待办提醒',
      content: String(job.title || '').slice(0, 200),
      link,
      meta: { todoId: job.todoId, reminderJobId: job.id },
      sourceType: 'todo_reminder_job',
      sourceId: job.id,
    });
    return null;
  }
  if (job.channel === 'email') {
    if (!job.targetEmail) throw Object.assign(new Error('邮件提醒缺少收件地址'), { code: 'EMAIL_TARGET_MISSING' });
    const email = buildTodoReminderEmail(
      {
        todoId: job.todoId,
        locale: job.locale,
        todo: { title: job.title, description: job.description, dueAt: job.dueAt },
      },
      process.env.SITE_URL || 'https://boluo66.top',
    );
    return sendTrackedEmail({
      emailType: 'todo_reminder_v2',
      userId: job.userId,
      recipient: job.targetEmail,
      subject: email.subject,
      businessType: 'todo_reminder_job',
      businessId: job.id,
      attemptNo: job.retryCount + 1,
      text: email.text,
    });
  }
  throw Object.assign(new Error('不支持的提醒渠道'), { code: 'CHANNEL_INVALID' });
}

async function markSent(job, result) {
  await pool.query(
    `UPDATE todo_reminder_jobs
        SET status = 'sent', sent_at = UTC_TIMESTAMP(), provider_message_id = ?,
            lease_token = NULL, lease_until = NULL, last_error = NULL
      WHERE id = ? AND status = 'processing' AND lease_token = ?`,
    [result?.messageId ? String(result.messageId).slice(0, 255) : null, job.id, job.leaseToken],
  );
}

async function markFailed(job, error, { delivered = false } = {}) {
  const errorCode =
    delivered && job.channel === 'email'
      ? 'EMAIL_DELIVERY_ACK_WRITE_FAILED'
      : String(error?.code || 'DELIVERY_FAILED').slice(0, 64);
  if (job.channel === 'email' && (delivered || isAmbiguousSmtpError(error))) {
    await pool.query(
      `UPDATE todo_reminder_jobs
          SET status = 'unknown', last_error = ?, retry_count = retry_count + 1,
              lease_token = NULL, lease_until = NULL
        WHERE id = ? AND status = 'processing' AND lease_token = ?`,
      [errorCode, job.id, job.leaseToken],
    );
    return;
  }
  await pool.query(
    `UPDATE todo_reminder_jobs
        SET status = IF(retry_count + 1 > ?, 'failed', 'pending'),
            scheduled_at_utc = IF(retry_count + 1 > ?, scheduled_at_utc, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 5 MINUTE)),
            retry_count = retry_count + 1, last_error = ?, lease_token = NULL, lease_until = NULL
      WHERE id = ? AND status = 'processing' AND lease_token = ?`,
    [MAX_RETRIES, MAX_RETRIES, errorCode, job.id, job.leaseToken],
  );
}

async function processJob(id) {
  let job;
  let delivered = false;
  try {
    job = await claimJob(id);
    if (!job) return;
    const result = await deliverJob(job);
    delivered = true;
    await markSent(job, result);
  } catch (error) {
    if (job) await markFailed(job, error, { delivered }).catch(() => {});
    console.error('[todo-reminder-v2] 处理失败 code=%s', error?.code || 'UNKNOWN');
  }
}

export async function processDueTodoReminderJobs() {
  if (!notificationSchedulerEnabled()) return;
  if (running) return;
  running = true;
  try {
    const [rows] = await pool.query(
      `SELECT id FROM todo_reminder_jobs
        WHERE status = 'pending' AND scheduled_at_utc <= UTC_TIMESTAMP()
        ORDER BY scheduled_at_utc, id LIMIT ?`,
      [BATCH_SIZE],
    );
    for (const row of rows) await processJob(row.id);
  } catch (error) {
    console.error('[todo-reminder-v2] 扫描失败 code=%s', error?.code || 'UNKNOWN');
  } finally {
    running = false;
  }
}

export async function recoverTodoReminderJobs() {
  if (!notificationSchedulerEnabled() || recovering) return;
  recovering = true;
  try {
    // 邮件外发结果不明确时仍转 unknown，不能因调度提速自动重发。
    await pool.query(
      `UPDATE todo_reminder_jobs
          SET status = IF(channel = 'email', 'unknown', 'pending'),
              last_error = 'lease_expired', lease_token = NULL, lease_until = NULL
        WHERE status = 'processing' AND lease_until < UTC_TIMESTAMP()`,
    );
    const [rows] = await pool.query(
      `SELECT id FROM todo_reminder_jobs
        WHERE status = 'pending' AND cancel_reason = 'quiet_hours_deferred'
        ORDER BY scheduled_at_utc, id LIMIT ?`,
      [BATCH_SIZE],
    );
    for (const row of rows) await processJob(row.id);
  } catch (error) {
    console.error('[todo-reminder-v2] 恢复失败 code=%s', error?.code || 'UNKNOWN');
  } finally {
    recovering = false;
  }
}

export function startTodoReminderV2Scheduler() {
  if (!notificationSchedulerEnabled()) return;
  const timer = setInterval(() => processDueTodoReminderJobs(), POLL_INTERVAL_MS);
  const recoveryTimer = setInterval(() => recoverTodoReminderJobs(), RECOVERY_INTERVAL_MS);
  timer.unref?.();
  recoveryTimer.unref?.();
  void recoverTodoReminderJobs();
  void processDueTodoReminderJobs();
  return () => {
    clearInterval(timer);
    clearInterval(recoveryTimer);
  };
}

export const todoReminderV2Internals = {
  channelEnabled,
  claimJob,
  dbUtc,
  isAmbiguousSmtpError,
  markFailed,
  processJob,
  sqlLocal,
  sqlUtc,
};
