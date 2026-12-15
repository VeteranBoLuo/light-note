import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../db/index.js', () => ({ default: { query: vi.fn(), getConnection: vi.fn() } }));
vi.mock('./notification.js', () => ({ createNotification: vi.fn() }));
vi.mock('./emailDelivery.js', () => ({ sendTrackedEmail: vi.fn() }));
import pool from '../db/index.js';
import { createNotification } from './notification.js';
import { sendTrackedEmail } from './emailDelivery.js';
import { notificationSchedulerEnabled } from './notificationSchedulerPolicy.js';
import { processDueTodoReminderJobs, recoverTodoReminderJobs, startTodoReminderV2Scheduler } from './todoReminderV2.js';
import { scheduleAnnualReportNotices, sendAnnualReportNotices } from './annualReport/notice.js';
import { generateWeeklyReports } from './weeklyReport.js';
import { generateGrowthNudges } from './growth.js';
import { generateManorNudges, startManorNudgeScheduler } from './services/knowledgeManorNudges.js';
import { runOrganizeCompletionNotifications } from './services/organizeCompletionNotification.js';
import { expandPushOutbox, processNextPush } from './browserPushService.js';
import { browserPushEnabled } from './browserPushPolicy.js';
import { runSignupSourceSurveyBatch, startSignupSourceSurveyScheduler } from './services/signupSourceSurveyService.js';

const pushEnv = {
  BROWSER_PUSH_ENABLED: 'true',
  BROWSER_PUSH_ORIGIN: 'https://light.test',
  BROWSER_PUSH_VAPID_PUBLIC_KEY: 'public',
  BROWSER_PUSH_VAPID_PRIVATE_KEY: 'private',
  BROWSER_PUSH_VAPID_SUBJECT: 'mailto:test@example.com',
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('notification production isolation', () => {
  it.each(['local', 'development', 'dev', 'test', undefined])(
    '%s cannot consume upstream reminders or push jobs even with remote writes and push enabled',
    async (runtime) => {
      for (const [key, value] of Object.entries(pushEnv)) vi.stubEnv(key, value);
      vi.stubEnv('LIGHTNOTE_RUNTIME_ENV', runtime);
      vi.stubEnv('NODE_ENV', undefined);
      vi.stubEnv('ALLOW_REMOTE_DATABASE_WRITES', 'true');

      scheduleAnnualReportNotices();
      await sendAnnualReportNotices({ now: new Date('2027-01-01T10:00:00+08:00') });
      startManorNudgeScheduler();
      startTodoReminderV2Scheduler();
      startSignupSourceSurveyScheduler();
      expect(vi.getTimerCount()).toBe(0);
      await processDueTodoReminderJobs();
      await recoverTodoReminderJobs();
      await generateWeeklyReports();
      await generateGrowthNudges();
      await generateManorNudges();
      await runOrganizeCompletionNotifications('worker');
      await runSignupSourceSurveyBatch();
      expect(await expandPushOutbox()).toBe(0);
      expect(await processNextPush()).toBeNull();

      expect(pool.query).not.toHaveBeenCalled();
      expect(pool.getConnection).not.toHaveBeenCalled();
      expect(createNotification).not.toHaveBeenCalled();
      expect(sendTrackedEmail).not.toHaveBeenCalled();
      expect(browserPushEnabled()).toBe(false);
    },
  );

  it('registers before launch in production but only scans at 10:00 UTC+8 during the release week', async () => {
    vi.stubEnv('LIGHTNOTE_RUNTIME_ENV', 'production');
    vi.stubEnv('LIGHTNOTE_LOCAL_TEST', undefined);
    vi.setSystemTime(new Date('2026-12-31T09:59:59+08:00'));
    pool.query.mockResolvedValue([[]]);
    scheduleAnnualReportNotices();
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(pool.query).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(pool.query).toHaveBeenCalled();
    pool.query.mockClear();
    await vi.advanceTimersByTimeAsync(6 * 24 * 60 * 60 * 1000);
    expect(pool.query).toHaveBeenCalled();
    pool.query.mockClear();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(pool.query).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('production still scans reminders when browser push is disabled', async () => {
    vi.stubEnv('LIGHTNOTE_RUNTIME_ENV', 'production');
    vi.stubEnv('BROWSER_PUSH_ENABLED', 'false');
    pool.query.mockImplementation(async (sql) => (sql.trim().startsWith('SELECT') ? [[]] : [{ affectedRows: 0 }]));
    await processDueTodoReminderJobs();
    expect(pool.query).toHaveBeenCalledTimes(1);
    expect(browserPushEnabled()).toBe(false);
    expect(notificationSchedulerEnabled()).toBe(true);
  });

  it('uses the existing runtime aliases and safe fallback', () => {
    expect(notificationSchedulerEnabled({ LIGHTNOTE_RUNTIME_ENV: 'prod' })).toBe(true);
    expect(notificationSchedulerEnabled({ NODE_ENV: 'production' })).toBe(true);
    expect(notificationSchedulerEnabled({ LIGHTNOTE_RUNTIME_ENV: 'local', NODE_ENV: 'production' })).toBe(false);
    expect(notificationSchedulerEnabled({})).toBe(false);
  });

  it.each([startTodoReminderV2Scheduler])(
    'scans every five seconds but recovers leases once per minute',
    async (start) => {
      vi.stubEnv('LIGHTNOTE_RUNTIME_ENV', 'production');
      pool.query.mockImplementation(async (sql) => (sql.trim().startsWith('SELECT') ? [[]] : [{ affectedRows: 0 }]));
      const stop = start();
      await vi.advanceTimersByTimeAsync(0);
      pool.query.mockClear();
      await vi.advanceTimersByTimeAsync(55_000);
      expect(pool.query).toHaveBeenCalledTimes(11);
      expect(pool.query.mock.calls.every(([sql]) => sql.includes('scheduled_at') && !sql.includes(' OR '))).toBe(true);
      await vi.advanceTimersByTimeAsync(5000);
      expect(pool.query.mock.calls.filter(([sql]) => sql.trim().startsWith('UPDATE'))).toHaveLength(1);
      stop();
    },
  );
});
