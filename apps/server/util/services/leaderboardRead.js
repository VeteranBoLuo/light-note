import { readPodiums, streakAt } from './leaderboardStreaks.js';
import pool from '../../db/index.js';
import { POINTS_ACCOUNT_ELIGIBLE, POINTS_ACCOUNT_NOT_BANNED } from '../pointsAudienceEligibility.js';
import {
  compareLeaderboardScores,
  getLeaderboardConfig,
  LEADERBOARD_ACTIVITY_REASONS,
  LEADERBOARD_HONOR_LIMITS,
  LEADERBOARD_LIMIT,
  leaderboardAwards,
  leaderboardOpen,
  leaderboardQualified,
  leaderboardRange,
  leaderboardRewardRules,
  leaderboardServerShift,
  leaderboardSqlDate,
  leaderboardWeekMode,
  orderLeaderboard,
} from '../leaderboardPolicy.js';

const DAILY_SOURCES = `(${LEADERBOARD_ACTIVITY_REASONS.map((reason) => `'${reason}'`).join(', ')})`;
const MANOR_ACTION = "JSON_UNQUOTE(JSON_EXTRACT(l.meta, '$.manorAction'))";
const AQUARIUM_SALE = `${MANOR_ACTION} IN ('sell', 'sellAllWaitingFish')`;
const AQUARIUM_BATCH_SALE = `${MANOR_ACTION} = 'sellAllWaitingFish'`;
const AQUARIUM_FIRST_SALE_POINTS = "JSON_EXTRACT(l.meta, '$.manorFreeCastFirstSalePoints')";
const AQUARIUM_BATCH_SCORE = `CAST(JSON_UNQUOTE(${AQUARIUM_FIRST_SALE_POINTS}) AS SIGNED)`;

function scoringCondition(board) {
  const oneTime = board === 'total' ? " OR l.reason IN ('achievement', 'streak_milestone')" : '';
  return `l.delta > 0 AND (
    l.reason IN ${DAILY_SOURCES}
    OR (l.reason = 'manor_sale' AND (
      ${MANOR_ACTION} IN ('sellCrop', 'sellAllCrops')
      OR (${MANOR_ACTION} = 'sell' AND JSON_EXTRACT(l.meta, '$.manorFreeCastFirstSale') = CAST('true' AS JSON))
      OR (${AQUARIUM_BATCH_SALE} AND JSON_TYPE(${AQUARIUM_FIRST_SALE_POINTS}) = 'INTEGER'
        AND ${AQUARIUM_BATCH_SCORE} BETWEEN 1 AND l.delta)
    ))
    ${oneTime}
  )`;
}

function bounds(column, times) {
  return times.length ? `AND ${column} >= ? AND ${column} < ?` : '';
}

async function timeBounds(db, range) {
  const [[offset]] = await db.query('SELECT TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), NOW()) AS serverOffset');
  const shift = leaderboardServerShift(Number(offset.serverOffset));
  const times = range ? [leaderboardSqlDate(range.start, shift), leaderboardSqlDate(range.end, shift)] : [];
  return { shift, times };
}

async function readActiveDays(db, { shift, times }, userId = null) {
  const owner = userId ? 'user_id = ? AND ' : '';
  const params = [shift, ...(userId ? [userId] : []), ...times];
  // Read each table's days separately so different historical collations cannot break the union.
  const [taskDays] = await db.query(
    `SELECT DISTINCT user_id AS userId, DATE_FORMAT(DATE_ADD(create_time, INTERVAL ? MINUTE), '%Y-%m-%d') AS activeDay
       FROM points_log WHERE ${owner}delta > 0 AND reason IN ${DAILY_SOURCES} ${bounds('create_time', times)}`,
    params,
  );
  const [harvestDays] = await db.query(
    `SELECT DISTINCT user_id AS userId, DATE_FORMAT(DATE_ADD(created_at, INTERVAL ? MINUTE), '%Y-%m-%d') AS activeDay
       FROM knowledge_manor_operations WHERE ${owner}action = 'harvest' AND effectful = 1 ${bounds('created_at', times)}`,
    params,
  );

  const days = new Map();
  for (const { userId, activeDay } of [...taskDays, ...harvestDays]) {
    if (!days.has(userId)) days.set(userId, new Set());
    days.get(userId).add(activeDay);
  }
  return days;
}

export async function readLeaderboardScores(board, range, db) {
  const dates = await timeBounds(db, range);
  const [points] = await db.query(
    `SELECT l.user_id AS userId,
            CASE WHEN l.reason = 'manor_sale' AND ${AQUARIUM_SALE}
              THEN 'manor_aquarium_sale' ELSE l.reason END AS scoreSource,
            SUM(CASE WHEN l.reason = 'manor_sale' AND ${AQUARIUM_BATCH_SALE}
              THEN ${AQUARIUM_BATCH_SCORE} ELSE l.delta END) AS points,
            DATE_FORMAT(MAX(l.create_time), '%Y-%m-%d %H:%i:%s') AS reachedAt
       FROM points_log l WHERE ${scoringCondition(board)} ${bounds('l.create_time', dates.times)}
      GROUP BY l.user_id, scoreSource`,
    dates.times,
  );
  const days = await readActiveDays(db, dates);

  const scores = new Map();
  for (const { userId, scoreSource, points: amount, reachedAt } of points) {
    if (!scores.has(userId)) {
      scores.set(userId, { userId, score: 0, reachedAt, activeDays: days.get(userId)?.size ?? 0, sources: {} });
    }
    const row = scores.get(userId);
    row.score += Number(amount);
    row.sources[scoreSource] = Number(amount);
    if (reachedAt > row.reachedAt) row.reachedAt = reachedAt;
  }
  return { scores: [...scores.values()], days };
}

export async function readLeaderboardAccounts(db, userIds, includeProfile = false) {
  if (!userIds.length) return new Map();
  const fields = includeProfile ? `,
        u.alias AS nickname, i.community_id AS communityId,
        LEFT(SHA2(NULLIF(u.head_picture, ''), 256), 16) AS avatarVersion` : '';
  const community = includeProfile ? 'LEFT JOIN community_chat_user_identities i ON i.user_id = u.id' : '';
  const accounts = new Map();
  for (let index = 0; index < userIds.length; index += 250) {
    const [rows] = await db.query(
      `SELECT u.id AS userId${fields} FROM user u ${community}
        WHERE u.id IN (?) AND ${POINTS_ACCOUNT_ELIGIBLE} AND ${POINTS_ACCOUNT_NOT_BANNED}`,
      [userIds.slice(index, index + 250)],
    );
    for (const row of rows) accounts.set(row.userId, row);
  }
  return accounts;
}

export async function readWeeklyLeaderboardRank(participantId, { db = pool, now = new Date() } = {}) {
  const { scores } = await readLeaderboardScores('week', leaderboardRange('week', now), db);
  const own = scores.find(({ userId }) => userId === participantId);
  if (!own) return null;

  const ahead = scores.filter((row) => compareLeaderboardScores(row, own) < 0).map(({ userId }) => userId);
  const accounts = await readLeaderboardAccounts(db, [participantId, ...ahead]);
  return accounts.has(participantId) ? ahead.filter((id) => accounts.has(id)).length + 1 : null;
}

export async function readProfileLeaderboardHonors(userId, { db = pool, env = process.env, now = new Date(), podiums } = {}) {
  try {
    const config = getLeaderboardConfig(env);
    if (!userId || !leaderboardOpen(config, now)) return [];
    const ranges = {
      week: leaderboardRange('week', now, true),
      month: leaderboardRange('month', now, true),
    };
    const [rows] = await db.query(
      `SELECT r.board, r.position
         FROM leaderboard_results r
         JOIN leaderboard_periods p ON p.board = r.board AND p.period_key = r.period_key
        WHERE r.user_id = ? AND p.period_key >= ? AND p.state IN ('frozen', 'complete')
          AND ((r.board = 'week' AND r.period_key = ? AND r.position BETWEEN 1 AND ?)
            OR (r.board = 'month' AND r.period_key = ? AND r.position BETWEEN 1 AND ?))
          AND EXISTS (
            SELECT 1 FROM user u WHERE u.id = ? AND ${POINTS_ACCOUNT_ELIGIBLE} AND ${POINTS_ACCOUNT_NOT_BANNED}
          )
        ORDER BY FIELD(r.board, 'week', 'month')`,
      [userId, config.openWeek, ranges.week.start, LEADERBOARD_HONOR_LIMITS.week,
        ranges.month.start, LEADERBOARD_HONOR_LIMITS.month, userId],
    );
    const history = rows.some(row => Number(row.position) === 1) ? await (podiums ?? readPodiums(db, userId)) : null;
    return rows.map(({ board, position }) => ({
      board, rank: Number(position), range: ranges[board],
      ...(Number(position) === 1 && streakAt(history, board, ranges[board].start)),
    }));
  } catch (error) {
    // The community card also runs on installations without the optional leaderboard.
    if (error.code === 'ER_NO_SUCH_TABLE' || error.code === 'LEADERBOARD_SCHEDULE_INVALID') return [];
    throw error;
  }
}

export function leaderboardNickname(value) {
  const name = String(value ?? '').trim();
  const normalized = name.normalize('NFKC');
  const phone = /^(?:(?:\+?86)[\s-]?)?(1[3-9]\d{9})$/.exec(normalized.replace(/[\s()-]/g, ''));
  if (phone) return `${phone[1].slice(0, 3)}****${phone[1].slice(-4)}`;
  if (/^\S+@\S+\.\S+$/.test(normalized)) return '';
  return name;
}

function publicRow(row, profile, participantId, rules, previousWeekRank = null) {
  if (!profile) return { rank: Number(row.rank), unavailable: true };
  const communityId = profile.communityId || null;
  const avatar = communityId && profile.avatarVersion
    ? `/api/growth/leaderboard/avatar/${encodeURIComponent(communityId)}?v=${profile.avatarVersion}`
    : null;
  const rewardSlot = Number(row.rewardSlot) || null;
  const rewardStorageMb = rewardSlot && rules.storagePrizes?.[rewardSlot - 1];
  return {
    rank: Number(row.rank),
    nickname: leaderboardNickname(profile.nickname),
    communityId,
    avatar,
    score: Number(row.score),
    activeDays: Number(row.activeDays),
    qualified: leaderboardQualified(row, rules),
    isMe: row.userId === participantId,
    champion: previousWeekRank === 1,
    previousWeekRank,
    rewardSlot,
    rewardPoints: Number(row.rewardPoints) || 0,
    ...(rewardStorageMb ? { rewardStorageMb } : {}),
    rewardState: row.rewardState || 'none',
  };
}

function rewardData(board, summary) {
  return { weekly: board === 'week' ? summary : null, monthly: board === 'month' ? summary : null };
}

async function readPrevious(range, common, participantId, db) {
  const { board, rules } = common;
  const [[period]] = await db.query(
    `SELECT mode, state, qualified_count AS qualifiedCount, slots
       FROM leaderboard_periods WHERE board = ? AND period_key = ?`,
    [board, range.start],
  );
  if (!period || period.state === 'open') {
    return { ...common, range, phase: 'closing', rows: [], mine: null, ownDays: 0, total: 0, ...rewardData(board, null) };
  }
  const [rows] = await db.query(
    `SELECT user_id AS userId, position AS \`rank\`, score, active_days AS activeDays,
            reward_slot AS rewardSlot, reward_points AS rewardPoints, reward_state AS rewardState
       FROM leaderboard_results WHERE board = ? AND period_key = ?
         AND (position <= ? OR reward_state IN ('paid', 'pending') OR user_id = ?)
      ORDER BY position`,
    [board, range.start, LEADERBOARD_LIMIT, participantId],
  );
  const [[{ total }]] = await db.query(
    'SELECT COUNT(*) AS total FROM leaderboard_results WHERE board = ? AND period_key = ?',
    [board, range.start],
  );
  // Keep credited winners outside the top ranks, but never append a private personal result.
  const visible = rows.filter((row) => row.rank <= LEADERBOARD_LIMIT || row.rewardState === 'paid');
  const paidSlots = rows.filter((row) => row.rewardState === 'paid').length;
  const pendingSlots = rows.filter((row) => row.rewardState === 'pending').length;
  const own = rows.find((row) => row.userId === participantId);
  const userIds = visible.map((row) => row.userId);
  if (participantId && !userIds.includes(participantId)) userIds.push(participantId);
  const profiles = await readLeaderboardAccounts(db, userIds, true);
  const ownProfile = profiles.get(participantId);
  const mine = own && ownProfile ? publicRow(own, ownProfile, participantId, rules) : null;
  let ownDays = mine?.activeDays ?? 0;
  if (!mine && ownProfile) {
    // Unranked accounts can still have valid harvest days. Their activity is
    // available in the original receipts for both new and existing snapshots.
    const days = await readActiveDays(db, await timeBounds(db, range), participantId);
    ownDays = days.get(participantId)?.size ?? 0;
  }
  return {
    ...common,
    range,
    phase: 'settled',
    rows: visible.map((row) => {
      const paid = row.rewardState === 'paid';
      const entry = paid ? row : {
        ...row, rewardSlot: null, rewardPoints: 0, rewardState: row.rewardState === 'pending' ? 'pending' : 'none',
      };
      const result = publicRow(entry, profiles.get(row.userId), participantId, rules);
      return result.unavailable && paid ? { ...result, rewardSlot: Number(row.rewardSlot) } : result;
    }),
    mine,
    ownDays,
    total: Number(total),
    ...rewardData(board, {
      mode: period.mode, qualifiedCount: Number(period.qualifiedCount),
      slots: Number(period.slots), paidSlots, pendingSlots,
    }),
  };
}

export async function readLeaderboard(participantId, board, previous, { db = pool, config, now = new Date() }) {
  const range = leaderboardRange(board, now, previous);
  const last = leaderboardRange(board === 'month' ? 'month' : 'week', now, true);
  const [months] = board === 'month' ? await db.query(
    `SELECT DATE_FORMAT(period_key, '%Y-%m-%d') AS periodKey, storage_reward_version AS storageRewardVersion
       FROM leaderboard_periods WHERE board = 'month' AND mode = 'reward' AND period_key >= ?
       ORDER BY period_key LIMIT 3`,
    [last.start],
  ) : [[]];
  const previousAvailable = board === 'month'
    ? months.some(({ periodKey }) => periodKey === last.start)
    : last.start >= config.openWeek;
  const ownMonth = months.find(({ periodKey }) => periodKey === range?.start);
  const nextMonth = board === 'month' && !previous
    ? months.find(({ periodKey }) => periodKey > range.start)
    : undefined;
  const storageRewardVersion = (ownMonth ?? nextMonth)?.storageRewardVersion ?? 0;
  const rules = { limit: LEADERBOARD_LIMIT, ...leaderboardRewardRules(board, storageRewardVersion) };
  const common = {
    board, previousAvailable, canParticipate: Boolean(participantId),
    rules,
  };
  if (previous && range) return readPrevious(range, common, participantId, db);

  const { scores, days } = await readLeaderboardScores(board, range, db);
  const profiles = await readLeaderboardAccounts(db, scores.map((row) => row.userId), true);
  const ranked = orderLeaderboard(scores, profiles);
  let mode = null;
  let opensOn = null;
  const previousWeekRanks = new Map();
  let scoreAtLastSeat = null;
  let rewards = null;
  if (board === 'week') {
    const [[period]] = await db.query(
      "SELECT mode, state FROM leaderboard_periods WHERE board = 'week' AND period_key = ?",
      [range.start],
    );
    mode = period && period.state !== 'open' ? period.mode : leaderboardWeekMode(range.start, config);
  } else if (board === 'month') {
    if (ownMonth) mode = 'reward';
    else opensOn = nextMonth?.periodKey ?? null;
  }
  const honors = new Map();
  if (previousAvailable && board !== 'total') {
    const [podium] = await db.query(
      `SELECT r.user_id AS userId, r.position FROM leaderboard_results r
         JOIN leaderboard_periods p ON p.board=r.board AND p.period_key=r.period_key
        WHERE r.board=? AND r.period_key=? AND p.state IN ('frozen','complete')
          AND r.position BETWEEN 1 AND ?`,
      [board, last.start, board === 'week' ? LEADERBOARD_HONOR_LIMITS.week : 1],
    );
    for (const { userId, position } of podium) {
      const rank = Number(position);
      if (board === 'week') previousWeekRanks.set(userId, rank);
      if (rank === 1) {
        honors.set(userId, {
          ...(board === 'month' && { previousMonthChampion: true }),
          ...streakAt(await readPodiums(db, userId), board, last.start),
        });
      }
    }
  }
  const liveRow = row => ({
    ...publicRow(row, profiles.get(row.userId), participantId, rules, previousWeekRanks.get(row.userId)),
    ...honors.get(row.userId),
  });
  if (mode) {
    const { qualifiedCount, awards } = leaderboardAwards(ranked, mode, board);
    rewards = { mode, qualifiedCount, slots: awards.size, paidSlots: 0 };
    for (const [rank, { slot, points }] of awards) {
      const row = ranked[rank - 1];
      row.rewardSlot = slot;
      row.rewardPoints = points;
      scoreAtLastSeat = row.score;
    }
    if (board === 'month' && awards.size < rules.prizes.length) scoreAtLastSeat = null;
  } else if (opensOn) {
    rewards = { mode: 'scheduled', opensOn, qualifiedCount: 0, slots: 0, paidSlots: 0 };
  }
  const own = ranked.find((row) => row.userId === participantId);
  const mine = own ? {
    ...liveRow(own),
    sources: own.sources,
    ...(board === 'total' && own.rank > 1 ? { gapToPrevious: ranked[own.rank - 2].score - own.score } : {}),
  } : null;
  const rows = ranked.slice(0, LEADERBOARD_LIMIT)
    .map(liveRow);
  let registrationSummary = {};
  if (board === 'total') {
    const [[{ count }]] = await db.query(`SELECT COUNT(*) AS count FROM user u WHERE ${POINTS_ACCOUNT_ELIGIBLE}`);
    registrationSummary = { registeredUserCount: Number(count) };
  }
  return {
    ...common, range, phase: 'live', rows, mine, ownDays: days.get(participantId)?.size ?? 0,
    total: ranked.length, ...registrationSummary, ...rewardData(board, rewards), scoreAtLastSeat,
  };
}

export async function readLeaderboardAvatar(communityId, db = pool) {
  if (!/^ln_[2-9A-HJ-NP-Z]{6,8}$/.test(communityId)) return '';
  const [[row]] = await db.query(
    `SELECT u.head_picture AS source FROM user u
       JOIN community_chat_user_identities i ON i.user_id = u.id
      WHERE i.community_id = ? AND ${POINTS_ACCOUNT_ELIGIBLE} AND ${POINTS_ACCOUNT_NOT_BANNED}
        AND EXISTS (SELECT 1 FROM points_log l WHERE l.user_id = u.id AND ${scoringCondition('total')})
      LIMIT 1`,
    [communityId],
  );
  return String(row?.source || '');
}
