import { isPointsAudienceAccount } from './pointsAudienceEligibility.js';

const DAY_MS = 86_400_000;
const BEIJING_OFFSET_MINUTES = 480;

export const LEADERBOARD_TYPES = Object.freeze(['week', 'month', 'total']);
export const LEADERBOARD_LIMIT = 20;
export const LEADERBOARD_HONOR_LIMITS = Object.freeze({ week: 3, month: 10 });
export const LEADERBOARD_PRIZES = Object.freeze([88, 77, 66]);
export const LEADERBOARD_MIN_SCORE = 100;
export const LEADERBOARD_MIN_DAYS = 3;
export const LEADERBOARD_REWARD_REASON = 'leaderboard_reward';
export const LEADERBOARD_STORAGE_REWARD_REASON = 'leaderboard_month';
export const LEADERBOARD_STORAGE_TRIAL_VERSION = 1;
export const LEADERBOARD_ACTIVITY_REASONS = Object.freeze(['checkin', 'quest', 'weekly']);

const WEEK_REWARD_RULES = Object.freeze({
  minimumScore: LEADERBOARD_MIN_SCORE,
  minimumDays: LEADERBOARD_MIN_DAYS,
  prizes: LEADERBOARD_PRIZES,
});
const MONTH_REWARD_RULES = Object.freeze({
  minimumScore: 150,
  minimumDays: 6,
  prizes: Object.freeze([150, 120, 100, 80, 80, 80, 60, 60, 60, 60]),
});
// A registered period keeps this version through settlement and historical reads.
const MONTH_STORAGE_TRIAL_RULES = Object.freeze({
  ...MONTH_REWARD_RULES,
  storagePrizes: Object.freeze([128, 64, 32]),
});

export function leaderboardRewardRules(board, storageRewardVersion = 0) {
  if (board !== 'month') return WEEK_REWARD_RULES;
  if (storageRewardVersion === 0) return MONTH_REWARD_RULES;
  if (storageRewardVersion === LEADERBOARD_STORAGE_TRIAL_VERSION) return MONTH_STORAGE_TRIAL_RULES;
  throw Object.assign(new Error('Unknown monthly storage reward version'), { code: 'LEADERBOARD_REWARD_VERSION_INVALID' });
}

export function canViewLeaderboard({ user, adminContext }) {
  return !adminContext && Boolean(
    isPointsAudienceAccount(user) || (user?.role === 'root' && user.id && user.id !== 'visitor'),
  );
}

function isoDay(date) {
  return date.toISOString().slice(0, 10);
}

function beijingDate(now) {
  return new Date(now.getTime() + BEIJING_OFFSET_MINUTES * 60_000);
}

export function leaderboardBeijingDay(now) {
  return isoDay(beijingDate(now));
}

export function addLeaderboardDays(day, days) {
  return isoDay(new Date(new Date(`${day}T00:00:00Z`).getTime() + days * DAY_MS));
}

export function leaderboardRange(board, now, previous = false) {
  if (board === 'total') return null;
  const day = beijingDate(now);
  if (board === 'month') {
    const year = day.getUTCFullYear();
    const month = day.getUTCMonth() - Number(previous);
    return { start: isoDay(new Date(Date.UTC(year, month, 1))), end: isoDay(new Date(Date.UTC(year, month + 1, 1))) };
  }
  const monday = addLeaderboardDays(isoDay(day), 1 - (day.getUTCDay() || 7) - (previous ? 7 : 0));
  return { start: monday, end: addLeaderboardDays(monday, 7) };
}

export function leaderboardServerShift(serverOffsetMinutes) {
  return BEIJING_OFFSET_MINUTES - serverOffsetMinutes;
}

export function leaderboardSqlDate(day, shiftMinutes) {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() - shiftMinutes * 60_000)
    .toISOString().slice(0, 19).replace('T', ' ');
}

function readMonday(value) {
  const date = new Date(`${value}T00:00:00Z`);
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || isoDay(date) !== value || date.getUTCDay() !== 1) {
    throw Object.assign(new Error('Leaderboard schedule requires a Beijing Monday'), { code: 'LEADERBOARD_SCHEDULE_INVALID' });
  }
  return value;
}

function readRewardMonth(month, openWeek) {
  if (!month) return null;
  const start = `${month}-01`;
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month) || !openWeek || start < openWeek) {
    throw Object.assign(new Error('Monthly leaderboard rewards require a full Beijing calendar month after opening'), {
      code: 'LEADERBOARD_SCHEDULE_INVALID',
    });
  }
  return start;
}

export function getLeaderboardConfig(env = process.env) {
  const openWeek = env.POINTS_LEADERBOARD_OPEN_WEEK ? readMonday(env.POINTS_LEADERBOARD_OPEN_WEEK) : null;
  const firstRewardWeek = openWeek && env.POINTS_LEADERBOARD_FIRST_REWARD_WEEK
    ? readMonday(env.POINTS_LEADERBOARD_FIRST_REWARD_WEEK)
    : null;
  return {
    openWeek,
    firstRewardWeek,
    monthlyRewardMonth: readRewardMonth(env.POINTS_LEADERBOARD_MONTHLY_REWARD_MONTH, openWeek),
    monthlyStorageRewardMonth: readRewardMonth(env.POINTS_LEADERBOARD_MONTHLY_STORAGE_REWARD_MONTH, openWeek),
    rewardsEnabled: env.POINTS_LEADERBOARD_REWARDS_ENABLED === 'true',
  };
}

export function leaderboardOpen(config, now = new Date()) {
  return Boolean(config.openWeek && leaderboardRange('week', now).start >= config.openWeek);
}

export function leaderboardWeekMode(week, config) {
  if (!config.firstRewardWeek || week < config.firstRewardWeek) return 'observation';
  const openingWeekEarnsRewards = week === config.openWeek && week === config.firstRewardWeek;
  return week > config.openWeek || openingWeekEarnsRewards ? 'reward' : 'observation';
}

export function leaderboardQualified({ score, activeDays }, { minimumScore, minimumDays } = WEEK_REWARD_RULES) {
  return score >= minimumScore && activeDays >= minimumDays;
}

export function compareLeaderboardScores(a, b) {
  return b.score - a.score || b.activeDays - a.activeDays ||
    a.reachedAt.localeCompare(b.reachedAt) || a.userId.localeCompare(b.userId);
}

export function orderLeaderboard(scores, eligibleIds) {
  return scores.filter((score) => eligibleIds.has(score.userId)).sort(compareLeaderboardScores)
    .map((score, index) => ({ ...score, rank: index + 1 }));
}

export function leaderboardAwards(rows, mode, board = 'week') {
  const rules = leaderboardRewardRules(board);
  const qualified = rows.filter((row) => leaderboardQualified(row, rules));
  const awards = new Map();
  if (mode === 'reward') {
    for (const [index, { rank }] of qualified.entries()) {
      const slot = board === 'month' ? index + 1 : rank;
      const points = rules.prizes[slot - 1];
      if (points) awards.set(rank, { slot, points });
    }
  }
  return { qualifiedCount: qualified.length, awards };
}
