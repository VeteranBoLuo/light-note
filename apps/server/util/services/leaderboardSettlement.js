import pool from '../../db/index.js';
import { stableAgentErrorCode } from '../agent/logSafety.js';
import { createNotification } from '../notification.js';
import { notificationSchedulerEnabled } from '../notificationSchedulerPolicy.js';
import { POINTS_ACCOUNT_ELIGIBLE } from '../pointsAudienceEligibility.js';
import { earnStorage } from '../points.js';
import { grantPointsIdempotently } from '../pointsGrantOperations.js';
import { lockLeaderboardFacts } from '../leaderboardSettlementLock.js';
import {
  addLeaderboardDays,
  getLeaderboardConfig,
  LEADERBOARD_REWARD_REASON,
  LEADERBOARD_STORAGE_REWARD_REASON,
  LEADERBOARD_STORAGE_TRIAL_VERSION,
  leaderboardBeijingDay,
  leaderboardOpen,
  leaderboardRange,
  leaderboardAwards,
  leaderboardRewardRules,
  leaderboardWeekMode,
  orderLeaderboard,
} from '../leaderboardPolicy.js';
import { readLeaderboardAccounts, readLeaderboardScores } from './leaderboardRead.js';

const TICK_MS = 10 * 60_000;
const BATCH_SIZE = 100;
const WEEKS_PER_TICK = 4;
const IN_APP = "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(u.preferences, '$.notificationsInApp')), 'true')";

export async function assertLeaderboardReady(db, config = getLeaderboardConfig()) {
  if (!config.openWeek) return;
  const [[anchor]] = await db.query(
    "SELECT DATE_FORMAT(MIN(period_key), '%Y-%m-%d') AS week FROM leaderboard_periods WHERE board = 'week'",
  );
  await db.query('SELECT storage_reward_version FROM leaderboard_periods LIMIT 0');
  if (anchor.week && anchor.week !== config.openWeek) {
    throw Object.assign(new Error('The first leaderboard week is already recorded'), { code: 'LEADERBOARD_OPEN_WEEK_CHANGED' });
  }
  await db.query('SELECT position, score, active_days, reward_state, notified_at FROM leaderboard_results LIMIT 0');
  const [[lock]] = await db.query(
    `SELECT ENGINE AS engine FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'leaderboard_settlement_lock'
         AND EXISTS (SELECT 1 FROM leaderboard_settlement_lock WHERE id = 1)`,
  );
  if (lock?.engine?.toLowerCase() !== 'innodb') {
    throw Object.assign(new Error('Leaderboard settlement requires an InnoDB lock row'), { code: 'LEADERBOARD_LOCK_MISSING' });
  }
}

async function transaction(db, work) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }
}

async function recordPeriod(db, board, range, mode) {
  await db.query(
    `INSERT INTO leaderboard_periods (board, period_key, period_end, mode)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE period_key = VALUES(period_key)`,
    [board, range.start, range.end, mode],
  );
}

async function recordMonthlyReward(db, start, storageRewardVersion) {
  const { end } = leaderboardRange('month', new Date(`${start}T00:00:00Z`));
  await db.query(
    `INSERT INTO leaderboard_periods (board, period_key, period_end, mode, storage_reward_version)
       VALUES ('month', ?, ?, 'reward', ?)
       ON DUPLICATE KEY UPDATE storage_reward_version =
         IF(state = 'open' AND mode = 'reward', GREATEST(storage_reward_version, VALUES(storage_reward_version)), storage_reward_version)`,
    [start, end, storageRewardVersion],
  );
}

async function continueMonthlyReward(db, month) {
  // Inherit the latest rewarded month. A late run still registers the whole month.
  const [[latest]] = await db.query(
    `SELECT DATE_FORMAT(period_key, '%Y-%m-%d') AS start, storage_reward_version AS storageRewardVersion
       FROM leaderboard_periods WHERE board = 'month' AND mode = 'reward' AND period_key <= ?
      ORDER BY period_key DESC LIMIT 1`,
    [month],
  );
  if (latest && latest.start !== month) await recordMonthlyReward(db, month, latest.storageRewardVersion);
}

function weekRange(week) {
  return { start: week, end: addLeaderboardDays(week, 7) };
}

async function freezePeriod(db, board, range, mode) {
  return transaction(db, async (conn) => {
    if (board === 'week') await recordPeriod(conn, board, range, mode);
    const [[period]] = await conn.query(
      'SELECT state FROM leaderboard_periods WHERE board = ? AND period_key = ? FOR UPDATE',
      [board, range.start],
    );
    if (period?.state !== 'open') return false;

    // Lock before the first snapshot read so all previously written facts are visible.
    await lockLeaderboardFacts(conn, { forSettlement: true });
    const { scores } = await readLeaderboardScores(board, range, conn);
    const accounts = await readLeaderboardAccounts(conn, scores.map((row) => row.userId));
    const ranked = orderLeaderboard(scores, accounts);
    const { qualifiedCount, awards } = leaderboardAwards(ranked, mode, board);
    // Freeze every place so players can also see their own rank below the public cutoff.
    for (let offset = 0; offset < ranked.length; offset += BATCH_SIZE) {
      const records = ranked.slice(offset, offset + BATCH_SIZE).map((row) => {
        const award = awards.get(row.rank);
        return [board, range.start, row.userId, row.rank, row.score, row.activeDays,
          award?.slot ?? null, award?.points ?? 0, award ? 'pending' : 'none'];
      });
      await conn.query(
        `INSERT INTO leaderboard_results
           (board, period_key, user_id, position, score, active_days, reward_slot, reward_points, reward_state)
         VALUES ?`,
        [records],
      );
    }
    await conn.query(
      `UPDATE leaderboard_periods SET mode = ?, state = ?, frozen_at = NOW(), qualified_count = ?, slots = ?
        WHERE board = ? AND period_key = ?`,
      [mode, awards.size ? 'frozen' : 'complete', qualifiedCount, awards.size, board, range.start],
    );
    return true;
  });
}

async function activeAccountForUpdate(conn, userId) {
  const [[account]] = await conn.query(
    `SELECT COALESCE(JSON_UNQUOTE(JSON_EXTRACT(u.preferences, '$.lang')), 'zh-CN') AS lang,
            ${IN_APP} AS inApp
       FROM user u WHERE u.id = ? AND ${POINTS_ACCOUNT_ELIGIBLE} FOR UPDATE`,
    [userId],
  );
  if (!account) return null;
  const [[ban]] = await conn.query(
    'SELECT is_active AS active FROM security_account_bans WHERE user_id = ? FOR UPDATE',
    [userId],
  );
  return Number(ban?.active) === 1 ? null : account;
}

async function sendAward(db, { board, periodKey, userId, storageRewardVersion }) {
  return transaction(db, async (conn) => {
    const [[row]] = await conn.query(
      `SELECT position AS \`rank\`, reward_points AS points, reward_slot AS slot, reward_state AS state
         FROM leaderboard_results WHERE board = ? AND period_key = ? AND user_id = ? FOR UPDATE`,
      [board, periodKey, userId],
    );
    if (row?.state !== 'pending') return;
    if (!(await activeAccountForUpdate(conn, userId))) {
      await conn.query(
        `UPDATE leaderboard_results SET reward_state = 'skipped', reward_error = 'account_ineligible'
          WHERE board = ? AND period_key = ? AND user_id = ?`,
        [board, periodKey, userId],
      );
      return;
    }
    const points = Number(row.points);
    const weekly = board === 'week';
    const month = periodKey.slice(0, 7);
    const ref = weekly ? periodKey : `month:${month}`;
    const storageMb = leaderboardRewardRules(board, storageRewardVersion).storagePrizes?.[Number(row.slot) - 1] ?? 0;
    const receipt = await grantPointsIdempotently(
      {
        userId,
        requestId: `leaderboard:${board}:${periodKey}`,
        operationType: LEADERBOARD_REWARD_REASON,
        reason: LEADERBOARD_REWARD_REASON,
        ref,
        policyVersion: weekly ? 'leaderboard-v1' : 'leaderboard-month-v1',
        points,
        meta: { ...(weekly ? { week: periodKey } : { month }), rank: Number(row.rank), rewardSlot: Number(row.slot) },
      },
      { db: conn },
    );
    if (receipt.granted !== points) {
      throw Object.assign(new Error('Leaderboard receipt differs from frozen award'), { code: 'LEADERBOARD_REWARD_MISMATCH' });
    }
    if (storageMb && !(await earnStorage(userId, storageMb, LEADERBOARD_STORAGE_REWARD_REASON, ref, conn))) {
      throw Object.assign(new Error('Leaderboard storage receipt differs from frozen award'), { code: 'LEADERBOARD_REWARD_MISMATCH' });
    }
    await conn.query(
      "UPDATE leaderboard_results SET reward_state = 'paid' WHERE board = ? AND period_key = ? AND user_id = ?",
      [board, periodKey, userId],
    );
  });
}

async function notifyAward(db, { board, periodKey, userId, storageRewardVersion }) {
  return transaction(db, async (conn) => {
    const [[row]] = await conn.query(
      `SELECT position AS \`rank\`, reward_slot AS slot, reward_points AS points, reward_state AS state, notified_at AS notifiedAt
         FROM leaderboard_results WHERE board = ? AND period_key = ? AND user_id = ? FOR UPDATE`,
      [board, periodKey, userId],
    );
    if (row?.state !== 'paid' || row.notifiedAt) return;
    const account = await activeAccountForUpdate(conn, userId);
    if (account && account.inApp !== 'false') {
      const en = account.lang === 'en-US';
      const weekly = board === 'week';
      const month = periodKey.slice(0, 7);
      const [year, monthNumber] = month.split('-');
      const storageMb = leaderboardRewardRules(board, storageRewardVersion).storagePrizes?.[Number(row.slot) - 1] ?? 0;
      const weeklyContent = en
        ? `${periodKey} – ${addLeaderboardDays(periodKey, 6)}: your rank was #${row.rank} and you earned ${row.points} points.`
        : `${periodKey} 至 ${addLeaderboardDays(periodKey, 6)}，你在周榜排名第 ${row.rank}，获得 ${row.points} 积分奖励。`;
      const storageContent = storageMb ? (en ? ` and ${storageMb} MB of permanent cloud storage` : `和 ${storageMb} MB 永久云空间`) : '';
      const monthlyContent = en
        ? `${month}: you placed #${row.slot} among qualified players and earned ${row.points} points${storageContent}.`
        : `${year} 年 ${Number(monthNumber)} 月，你在达标玩家中排名第 ${row.slot}，获得 ${row.points} 积分${storageContent}。`;
      await createNotification(userId, {
        type: 'system',
        title: weekly
          ? (en ? 'Weekly leaderboard reward' : '积分周榜奖励已到账')
          : (en ? 'Monthly leaderboard reward' : '积分月榜奖励已到账'),
        content: weekly ? weeklyContent : monthlyContent,
        link: weekly ? '/growth?section=leaderboard' : '/growth?section=leaderboard&board=month',
        sourceType: LEADERBOARD_REWARD_REASON,
        sourceId: `${board}:${periodKey}`,
        meta: {
          ...(weekly ? { week: periodKey } : { month }),
          rank: Number(row.rank), rewardSlot: Number(row.slot), points: Number(row.points),
          ...(storageMb ? { storageMb } : {}),
        },
        inAppOnly: true,
      }, conn);
    }
    await conn.query(
      'UPDATE leaderboard_results SET notified_at = NOW() WHERE board = ? AND period_key = ? AND user_id = ?',
      [board, periodKey, userId],
    );
  });
}

async function processOutbox(db, state, handler) {
  // A pending or paid result exists only after its period's reward rules have been frozen.
  const [rows] = await db.query(
    `SELECT r.board, DATE_FORMAT(r.period_key, '%Y-%m-%d') AS periodKey, r.user_id AS userId,
            p.storage_reward_version AS storageRewardVersion
       FROM leaderboard_results r
       JOIN leaderboard_periods p ON p.board = r.board AND p.period_key = r.period_key
      WHERE r.board IN ('week', 'month') AND r.reward_state = ? AND r.notified_at IS NULL
      ORDER BY r.period_key, r.board, r.position LIMIT ?`,
    [state, BATCH_SIZE],
  );
  for (const row of rows) {
    try {
      await handler(db, row);
    } catch (error) {
      console.error('[leaderboard] %s processing failed code=%s', state, stableAgentErrorCode(error));
    }
  }
}

async function finishPeriods(db) {
  // Frozen result rows only move toward completion. Read the candidates without
  // locking the outbox, then update one primary-key row at a time.
  const [completed] = await db.query(
    `SELECT p.board, DATE_FORMAT(p.period_key, '%Y-%m-%d') AS periodKey
       FROM leaderboard_periods p WHERE p.board IN ('week', 'month') AND p.state = 'frozen'
        AND NOT EXISTS (
          SELECT 1 FROM leaderboard_results r WHERE r.board = p.board AND r.period_key = p.period_key
            AND (r.reward_state = 'pending' OR (r.reward_state = 'paid' AND r.notified_at IS NULL))
        )`,
  );
  for (const { board, periodKey } of completed) {
    await db.query(
      "UPDATE leaderboard_periods SET state = 'complete' WHERE board = ? AND period_key = ? AND state = 'frozen'",
      [board, periodKey],
    );
  }
}

export async function runLeaderboardSettlement({ db = pool, config = getLeaderboardConfig(), now } = {}) {
  if (!config.openWeek) return;
  if (!now) {
    // Use the same clock that timestamps the point and harvest records.
    const [[clock]] = await db.query('SELECT UNIX_TIMESTAMP() AS seconds');
    now = new Date(Number(clock.seconds) * 1000);
  }
  const { start: thisMonth } = leaderboardRange('month', now);
  const today = leaderboardBeijingDay(now);
  const { monthlyRewardMonth: pointsFrom, monthlyStorageRewardMonth: storageFrom } = config;
  // The first month can be scheduled ahead of time or through its first Beijing day.
  if (storageFrom >= today) await recordMonthlyReward(db, storageFrom, LEADERBOARD_STORAGE_TRIAL_VERSION);
  if (pointsFrom >= today && pointsFrom !== storageFrom) await recordMonthlyReward(db, pointsFrom, 0);
  // On the last day, register the next month too so its rewards show from midnight.
  for (const month of new Set([today, addLeaderboardDays(today, 1)].map((day) => `${day.slice(0, 7)}-01`))) {
    if ([pointsFrom, storageFrom].some((start) => start && start < month)) await continueMonthlyReward(db, month);
  }
  if (!leaderboardOpen(config, now)) return;
  const { start: thisWeek } = leaderboardRange('week', now);
  await recordPeriod(db, 'week', weekRange(config.openWeek), leaderboardWeekMode(config.openWeek, config));
  if (thisWeek !== config.openWeek) {
    await recordPeriod(db, 'week', weekRange(thisWeek), leaderboardWeekMode(thisWeek, config));
  }

  const [finished] = await db.query(
    `SELECT DATE_FORMAT(period_key, '%Y-%m-%d') AS week FROM leaderboard_periods
      WHERE board = 'week' AND period_key < ? AND state <> 'open'`,
    [thisWeek],
  );
  const closed = new Set(finished.map((row) => row.week));
  let remaining = WEEKS_PER_TICK;
  for (let week = config.openWeek; week < thisWeek && remaining; week = addLeaderboardDays(week, 7)) {
    if (closed.has(week)) continue;
    try {
      await freezePeriod(db, 'week', weekRange(week), leaderboardWeekMode(week, config));
    } catch (error) {
      console.error('[leaderboard] freeze failed code=%s', stableAgentErrorCode(error));
    }
    remaining--;
  }
  const [months] = await db.query(
    `SELECT DATE_FORMAT(period_key, '%Y-%m-%d') AS startDate, DATE_FORMAT(period_end, '%Y-%m-%d') AS endDate
       FROM leaderboard_periods WHERE board = 'month' AND mode = 'reward' AND state = 'open' AND period_end <= ?
      ORDER BY period_key LIMIT ?`,
    [thisMonth, WEEKS_PER_TICK],
  );
  for (const { startDate, endDate } of months) {
    try {
      await freezePeriod(db, 'month', { start: startDate, end: endDate }, 'reward');
    } catch (error) {
      console.error('[leaderboard] monthly freeze failed code=%s', stableAgentErrorCode(error));
    }
  }
  if (config.rewardsEnabled) await processOutbox(db, 'pending', sendAward);
  await processOutbox(db, 'paid', notifyAward);
  await finishPeriods(db);
}

export function startLeaderboardScheduler() {
  const config = getLeaderboardConfig();
  if (!config.openWeek || !notificationSchedulerEnabled()) return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runLeaderboardSettlement({ config });
    } catch (error) {
      console.error('[leaderboard] scheduler failed code=%s', stableAgentErrorCode(error));
    } finally {
      running = false;
    }
  };
  void tick();
  setInterval(tick, TICK_MS).unref();
}
