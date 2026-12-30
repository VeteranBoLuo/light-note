export const LEGACY_POINTS_EARNING_POLICY_VERSION = 'points-earning-legacy';
export const POINTS_EARNING_C5_POLICY_VERSION = 'points-earning-c5';
export const POINTS_EARNING_C6_POLICY_VERSION = 'points-earning-c6';
export const POINTS_EARNING_C7_POLICY_VERSION = 'points-earning-c7';
export const POINTS_EARNING_C8_POLICY_VERSION = 'points-earning-c8';
export const POINTS_EARNING_C9_POLICY_VERSION = 'points-earning-c9';
// C9 随 2.0 默认启用。未配置时用此起算日；配置为空则停留在 C8。
const C9_DEFAULT_EFFECTIVE_DAY = '20270101';
const usesC8Rewards = version => [POINTS_EARNING_C8_POLICY_VERSION, POINTS_EARNING_C9_POLICY_VERSION].includes(version);
export const POINTS_EARNING_C8_SNAPSHOT_MARKER = 'points-earning-c8-achievement-snapshots-v1';
// 兼容既有治理、活动和周策略调用；C6 只升级每日任务条件，其他 C5 数值保持不变。
export const POINTS_EARNING_POLICY_VERSION = POINTS_EARNING_C5_POLICY_VERSION;
export const POINTS_SYSTEM_VERSION = 'points-system-c5';
export const POINTS_EARNING_POLICY_SHORT_VERSION = 'c5';
export const SUPPORTED_POINTS_EARNING_POLICY_VERSIONS = Object.freeze([
  LEGACY_POINTS_EARNING_POLICY_VERSION,
  POINTS_EARNING_C5_POLICY_VERSION,
  POINTS_EARNING_C6_POLICY_VERSION,
  POINTS_EARNING_C7_POLICY_VERSION,
  POINTS_EARNING_C8_POLICY_VERSION,
  POINTS_EARNING_C9_POLICY_VERSION,
]);
export const C5_EARNING_RULE_POLICY_VERSIONS = Object.freeze([
  POINTS_EARNING_C5_POLICY_VERSION,
  POINTS_EARNING_C6_POLICY_VERSION,
  POINTS_EARNING_C7_POLICY_VERSION,
  POINTS_EARNING_C8_POLICY_VERSION,
  POINTS_EARNING_C9_POLICY_VERSION,
]);
export const POINTS_EARNING_C5_MIGRATION_MARKERS = Object.freeze([
  'points-earning-c5-achievement-snapshots-v1',
  'points-earning-c5-meaningful-activity-v1',
  'points-earning-c5-baseline-v1',
]);

export const STABLE_POINTS_REASONS = Object.freeze(['checkin', 'quest', 'weekly']);
export const ONE_TIME_POINTS_REASONS = Object.freeze(['achievement', 'streak_milestone']);
export const RANDOM_POINTS_REASONS = Object.freeze([
  'lottery_free_win',
  'lottery_paid_win',
  'lottery_paid_compensation',
  'lottery_win',
  'lottery_compensation',
]);
export const OPERATIONS_POINTS_REASONS = Object.freeze(['admin', 'campaign', 'correction']);

export const CHECKIN_POINTS_POLICY = Object.freeze({
  base: 15,
  rampDays: 6,
  maximum: 20,
});

export const DAILY_POINTS_POLICY = Object.freeze([
  Object.freeze({ key: 'basic', required: 2, exp: 5, points: 15, source: 'daily_quest_2' }),
  Object.freeze({ key: 'complete', required: 3, exp: 10, points: 25, source: 'daily_quest_3' }),
]);

// C8 保留原有经验与两阶段领取，积分逐阶段与经验一致，总计 15。
export const C8_DAILY_POINTS_POLICY = Object.freeze(
  DAILY_POINTS_POLICY.map((stage) => Object.freeze({ ...stage, points: stage.exp })),
);

export const DAILY_MEANINGFUL_ACTIVITY_TYPES = Object.freeze(['bookmark', 'note', 'file', 'todo', 'organize']);

export const WEEKLY_POINTS_POLICY = Object.freeze([
  Object.freeze({ key: 'wk_collect', metric: 'collect', target: 5, reward: 40 }),
  Object.freeze({ key: 'wk_note', metric: 'note', target: 3, reward: 60 }),
  Object.freeze({ key: 'wk_progress', metric: 'progress', target: 5, reward: 60 }),
  Object.freeze({ key: 'wk_active_days', metric: 'activeDays', target: 5, reward: 50 }),
  Object.freeze({ key: 'wk_variety', metric: 'variety', target: 3, reward: 40 }),
]);

export const C8_WEEKLY_POINTS_POLICY = Object.freeze([
  Object.freeze({ key: 'wk_collect', metric: 'collect', target: 5, reward: 20 }),
  Object.freeze({ key: 'wk_note', metric: 'note', target: 3, reward: 25 }),
  Object.freeze({ key: 'wk_progress', metric: 'progress', target: 5, reward: 25 }),
  Object.freeze({ key: 'wk_active_days', metric: 'activeDays', target: 5, reward: 20 }),
  Object.freeze({ key: 'wk_variety', metric: 'variety', target: 3, reward: 20 }),
  Object.freeze({ key: 'wk_community', metric: 'communityPosts', target: 1, reward: 10 }),
]);

const ACHIEVEMENT_OVERRIDES = Object.freeze({
  streak_1: Object.freeze({ reward: 10 }),
  streak_7: Object.freeze({ reward: 30 }),
  streak_30: Object.freeze({ reward: 80 }),
  streak_100: Object.freeze({ reward: 200 }),
  streak_365: Object.freeze({ reward: 500 }),
  bookmark_200: Object.freeze({ minLevel: 5 }),
  todo_500: Object.freeze({ minLevel: 5, minActiveDays: 30 }),
  todo_1000: Object.freeze({ minLevel: 8, minActiveDays: 90 }),
  organize_500: Object.freeze({ minLevel: 5, minActiveDays: 30 }),
  organize_1000: Object.freeze({ minLevel: 8, minActiveDays: 90 }),
  join_7: Object.freeze({ minActiveDays: 2 }),
  join_30: Object.freeze({ minActiveDays: 7 }),
  join_100: Object.freeze({ minActiveDays: 20 }),
  join_365: Object.freeze({ minActiveDays: 60 }),
});

export const MAKEUP_CARD_SUPPLY_POLICY = Object.freeze({
  streakMilestones: Object.freeze([7, 30, 100, 365]),
  levelMilestones: Object.freeze([5, 10, 15]),
  freeLotteryEnabled: false,
});

function strictBoolean(value, fallback = false) {
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return false;
}

function normalizeDay(value) {
  const day = String(value || '').trim();
  return /^\d{8}$/.test(day) ? day : null;
}

function normalizeWeek(value) {
  const week = String(value || '').trim();
  return /^\d{6}$/.test(week) ? week : null;
}

export function usesC5EarningRules(version) {
  return C5_EARNING_RULE_POLICY_VERSIONS.includes(version);
}

export function usesC6DailyQuestCatalog(version) {
  return [POINTS_EARNING_C6_POLICY_VERSION, POINTS_EARNING_C8_POLICY_VERSION, POINTS_EARNING_C9_POLICY_VERSION].includes(version);
}

export function usesCommunityWeeklyChallenges(version) {
  return [POINTS_EARNING_C7_POLICY_VERSION, POINTS_EARNING_C8_POLICY_VERSION, POINTS_EARNING_C9_POLICY_VERSION].includes(version);
}

// 成就不是周期任务：维护窗口固化旧承诺后，配置 C8 即切新目录。
// 不等待账号日边界，避免准备快照后仍产生未固化的旧奖励承诺。
export function achievementPolicyVersionForRuntime(fallbackVersion, runtime = getPointsEarningRuntime()) {
  return runtime.c8EffectiveDay && runtime.c8EffectiveWeek ? POINTS_EARNING_C8_POLICY_VERSION : fallbackVersion;
}

function earningPolicyShortVersion(version) {
  if (version === POINTS_EARNING_C9_POLICY_VERSION) return 'c9';
  if (version === POINTS_EARNING_C8_POLICY_VERSION) return 'c8';
  if (version === POINTS_EARNING_C7_POLICY_VERSION) return 'c7';
  if (version === POINTS_EARNING_C6_POLICY_VERSION) return 'c6';
  if (version === POINTS_EARNING_C5_POLICY_VERSION) return POINTS_EARNING_POLICY_SHORT_VERSION;
  return null;
}

export function getPointsEarningRuntime(env = process.env) {
  const c8EffectiveDay = normalizeDay(env.POINTS_EARNING_C8_EFFECTIVE_DAY);
  // C9 依赖 C8：没有 C8 的环境不套用默认值，C8 起算更晚时与它同日开始。
  const defaultC9EffectiveDay =
    c8EffectiveDay && (c8EffectiveDay > C9_DEFAULT_EFFECTIVE_DAY ? c8EffectiveDay : C9_DEFAULT_EFFECTIVE_DAY);
  return Object.freeze({
    enabled: strictBoolean(env.POINTS_EARNING_C5_ENABLED, false),
    c6Enabled: strictBoolean(env.POINTS_EARNING_C6_ENABLED, false),
    c7Enabled: strictBoolean(env.POINTS_EARNING_C7_ENABLED, false),
    c7EffectiveWeek: normalizeWeek(env.POINTS_EARNING_C7_EFFECTIVE_WEEK),
    c9EffectiveDay: normalizeDay(env.POINTS_EARNING_C9_EFFECTIVE_DAY ?? defaultC9EffectiveDay),
    c8Enabled: strictBoolean(env.POINTS_EARNING_C8_ENABLED, false),
    c8EffectiveDay,
    c8EffectiveWeek: normalizeWeek(env.POINTS_EARNING_C8_EFFECTIVE_WEEK),
    pointsCenterEnabled: strictBoolean(env.POINTS_POINTS_CENTER_ENABLED, false),
    adminGovernanceEnabled: strictBoolean(env.POINTS_ADMIN_GOVERNANCE_V2_ENABLED, false),
    campaignEnabled: strictBoolean(env.POINTS_CAMPAIGN_ENABLED, false),
    effectiveDay: normalizeDay(env.POINTS_EARNING_C5_EFFECTIVE_DAY),
    effectiveWeek: normalizeWeek(env.POINTS_EARNING_C5_EFFECTIVE_WEEK),
    c6EffectiveDay: normalizeDay(env.POINTS_EARNING_C6_EFFECTIVE_DAY),
  });
}

/**
 * 获取写入只能在显式维护迁移与完整周期边界就绪后启动。C6 复用 C5
 * 账本和奖励数值，仅在新的账号自然日边界切换每日任务目录。
 */
export async function assertPointsEarningActivationReady({
  db,
  runtime = getPointsEarningRuntime(),
  campaignRuntime = null,
} = {}) {
  const c8Configured = Boolean(runtime.c8Enabled || runtime.c8EffectiveDay || runtime.c8EffectiveWeek);
  if (runtime.c9EffectiveDay && (!runtime.c8EffectiveDay || runtime.c9EffectiveDay < runtime.c8EffectiveDay)) {
    throw new Error('POINTS_EARNING_C9_BOUNDARY_REQUIRED');
  }
  const requiresMigration =
    runtime.enabled ||
    runtime.c6Enabled ||
    runtime.c7Enabled ||
    c8Configured ||
    runtime.adminGovernanceEnabled ||
    runtime.campaignEnabled;
  if (runtime.enabled && (!runtime.effectiveDay || !runtime.effectiveWeek)) {
    const error = new Error('POINTS_EARNING_C5_EFFECTIVE_BOUNDARY_REQUIRED');
    error.code = 'POINTS_EARNING_C5_EFFECTIVE_BOUNDARY_REQUIRED';
    throw error;
  }
  if (
    c8Configured &&
    ((runtime.c8Enabled && !runtime.enabled) ||
      !runtime.effectiveDay ||
      !runtime.effectiveWeek ||
      !runtime.c8EffectiveDay ||
      !runtime.c8EffectiveWeek ||
      runtime.c8EffectiveDay < (runtime.c6EffectiveDay || runtime.effectiveDay) ||
      runtime.c8EffectiveWeek < (runtime.c7EffectiveWeek || runtime.effectiveWeek))
  ) {
    const error = new Error('POINTS_EARNING_C8_BOUNDARY_REQUIRED');
    error.code = 'POINTS_EARNING_C8_BOUNDARY_REQUIRED';
    throw error;
  }
  if (
    runtime.c7Enabled &&
    (!runtime.enabled ||
      !runtime.c7EffectiveWeek ||
      !runtime.effectiveWeek ||
      runtime.c7EffectiveWeek < runtime.effectiveWeek)
  ) {
    const error = new Error('POINTS_EARNING_C7_BOUNDARY_REQUIRED');
    error.code = 'POINTS_EARNING_C7_BOUNDARY_REQUIRED';
    throw error;
  }
  if (runtime.c6Enabled && (!runtime.enabled || !runtime.c6EffectiveDay)) {
    const error = new Error('POINTS_EARNING_C6_EFFECTIVE_BOUNDARY_REQUIRED');
    error.code = 'POINTS_EARNING_C6_EFFECTIVE_BOUNDARY_REQUIRED';
    throw error;
  }
  if (
    runtime.c6EffectiveDay &&
    (!runtime.effectiveDay || String(runtime.c6EffectiveDay) < String(runtime.effectiveDay))
  ) {
    const error = new Error('POINTS_EARNING_C6_BOUNDARY_INVALID');
    error.code = 'POINTS_EARNING_C6_BOUNDARY_INVALID';
    throw error;
  }
  if (!requiresMigration) return true;
  if (!db?.query) throw new Error('POINTS_EARNING_C5_DB_REQUIRED');
  const [rows] = await db.query(
    `SELECT migration_key AS migrationKey
         FROM points_economy_migration_state
        WHERE migration_key IN (${POINTS_EARNING_C5_MIGRATION_MARKERS.map(() => '?').join(',')})`,
    POINTS_EARNING_C5_MIGRATION_MARKERS,
  );
  const completed = new Set(rows.map((row) => String(row.migrationKey)));
  const missing = POINTS_EARNING_C5_MIGRATION_MARKERS.filter((key) => !completed.has(key));
  if (missing.length) {
    const error = new Error('POINTS_EARNING_C5_MIGRATION_REQUIRED');
    error.code = 'POINTS_EARNING_C5_MIGRATION_REQUIRED';
    error.missingMarkers = missing;
    throw error;
  }
  if (c8Configured) {
    const [snapshots] = await db.query(
      'SELECT migration_key FROM points_economy_migration_state WHERE migration_key = ? LIMIT 1',
      [POINTS_EARNING_C8_SNAPSHOT_MARKER],
    );
    if (!snapshots.length) {
      const error = new Error('POINTS_EARNING_C8_SNAPSHOT_REQUIRED');
      error.code = 'POINTS_EARNING_C8_SNAPSHOT_REQUIRED';
      throw error;
    }
  }
  if (runtime.campaignEnabled) {
    if (!runtime.adminGovernanceEnabled) {
      const error = new Error('POINTS_CAMPAIGN_GOVERNANCE_REQUIRED');
      error.code = 'POINTS_CAMPAIGN_GOVERNANCE_REQUIRED';
      throw error;
    }
    if (!campaignRuntime?.ready) {
      const error = new Error('POINTS_CAMPAIGN_LIMITS_REQUIRED');
      error.code = 'POINTS_CAMPAIGN_LIMITS_REQUIRED';
      throw error;
    }
  }
  return true;
}

export function earningPolicyVersionForDay(dayKey, runtime = getPointsEarningRuntime()) {
  const day = normalizeDay(dayKey);
  // enabled 是发放总闸，不参与已经到达生效日后的版本回退。否则事故暂停时会在
  // 同一个账号自然日重新暴露旧规则，产生双领窗口。
  if (runtime.c9EffectiveDay && day && day >= runtime.c9EffectiveDay) return POINTS_EARNING_C9_POLICY_VERSION;
  if (runtime.c8EffectiveDay && day && day >= runtime.c8EffectiveDay) return POINTS_EARNING_C8_POLICY_VERSION;
  if (runtime.c6EffectiveDay && day && day >= runtime.c6EffectiveDay) return POINTS_EARNING_C6_POLICY_VERSION;
  if (runtime.effectiveDay && day && day >= runtime.effectiveDay) return POINTS_EARNING_C5_POLICY_VERSION;
  return LEGACY_POINTS_EARNING_POLICY_VERSION;
}

export function earningPolicyVersionForWeek(weekKey, runtime = getPointsEarningRuntime()) {
  const week = normalizeWeek(weekKey);
  if (runtime.c8EffectiveWeek && week && week >= runtime.c8EffectiveWeek) return POINTS_EARNING_C8_POLICY_VERSION;
  if (runtime.c7EffectiveWeek && week && week >= runtime.c7EffectiveWeek) return POINTS_EARNING_C7_POLICY_VERSION;
  return runtime.effectiveWeek && week && week >= runtime.effectiveWeek
    ? POINTS_EARNING_POLICY_VERSION
    : LEGACY_POINTS_EARNING_POLICY_VERSION;
}

export function earningWritesEnabled(version, runtime = getPointsEarningRuntime()) {
  // 旧领取记录和兼容调用可能没有写入策略版本；沿用历史规则，但显式未知版本
  // 仍失败关闭，避免未来新增策略在未接入写闸时意外发奖。
  if (version == null || version === LEGACY_POINTS_EARNING_POLICY_VERSION) return true;
  if (version === POINTS_EARNING_C5_POLICY_VERSION) return runtime.enabled;
  if (version === POINTS_EARNING_C7_POLICY_VERSION) return runtime.enabled && runtime.c7Enabled;
  if (usesC8Rewards(version)) return runtime.enabled && runtime.c8Enabled;
  if (version === POINTS_EARNING_C6_POLICY_VERSION) return runtime.enabled && runtime.c6Enabled;
  return false;
}

export function dailyClaimRef(dayKey, required, version = POINTS_EARNING_POLICY_VERSION) {
  const day = normalizeDay(dayKey);
  const stage = Math.max(0, Math.trunc(Number(required) || 0));
  if (!day || !stage) throw new Error('INVALID_DAILY_CLAIM_REF');
  const shortVersion = earningPolicyShortVersion(version);
  return shortVersion ? `daily:${shortVersion}:${day}:${stage}` : `${day}:${stage}`;
}

export function dailyClaimRefCandidates(dayKey, required, version = POINTS_EARNING_POLICY_VERSION) {
  const day = normalizeDay(dayKey);
  const stage = Math.max(0, Math.trunc(Number(required) || 0));
  if (!day || !stage) return [];
  return [day, `${day}:${stage}`, `${day}:${version}:${stage}`, dailyClaimRef(day, stage, version)];
}

export function weeklyClaimRef(weekKey, challengeKey, version = POINTS_EARNING_POLICY_VERSION) {
  const week = normalizeWeek(weekKey);
  const key = String(challengeKey || '').trim();
  if (!week || !key) throw new Error('INVALID_WEEKLY_CLAIM_REF');
  const shortVersion = earningPolicyShortVersion(version);
  return shortVersion ? `week:${shortVersion}:${week}:${key}` : `${week}:${key}`;
}

export function weeklyClaimRefCandidates(weekKey, challengeKey, version = POINTS_EARNING_POLICY_VERSION) {
  const week = normalizeWeek(weekKey);
  const key = String(challengeKey || '').trim();
  if (!week || !key) return [];
  return [`${week}:${key}`, `${week}:${version}:${key}`, weeklyClaimRef(week, key, version)];
}

const checkinPolicy = version => version === POINTS_EARNING_C9_POLICY_VERSION
  ? { base: 8, rampDays: 5, maximum: 12 } : CHECKIN_POINTS_POLICY;

export function checkinPointsForStreak(streak, version = POINTS_EARNING_POLICY_VERSION) {
  const safeStreak = Math.max(1, Math.trunc(Number(streak) || 1));
  if (!usesC5EarningRules(version)) return 20 + Math.min(safeStreak, 10);
  const policy = checkinPolicy(version);
  return Math.min(policy.maximum, policy.base + safeStreak - 1);
}

export function resolveDailyQuestStages(version = POINTS_EARNING_POLICY_VERSION) {
  if (usesC8Rewards(version)) return C8_DAILY_POINTS_POLICY.map((stage) => ({ ...stage }));
  if (!usesC5EarningRules(version)) {
    return [
      { key: 'basic', required: 2, exp: 5, points: 10, source: 'daily_quest_2' },
      { key: 'complete', required: 3, exp: 10, points: 20, source: 'daily_quest_3' },
    ];
  }
  return DAILY_POINTS_POLICY.map((stage) => ({ ...stage }));
}

export function resolveWeeklyChallenges(version = POINTS_EARNING_POLICY_VERSION) {
  if (usesC8Rewards(version))
    return C8_WEEKLY_POINTS_POLICY.map((challenge) => ({ ...challenge }));
  if (!usesC5EarningRules(version)) {
    return [
      { key: 'wk_bookmark', metric: 'bookmark', target: 5, reward: 40 },
      { key: 'wk_note', metric: 'note', target: 3, reward: 50 },
      { key: 'wk_checkin', metric: 'checkin', target: 5, reward: 60 },
      { key: 'wk_todo', metric: 'todo', target: 5, reward: 50 },
      { key: 'wk_organize', metric: 'organize', target: 5, reward: 50 },
    ];
  }
  const challenges = WEEKLY_POINTS_POLICY.map((challenge) => ({ ...challenge }));
  if (version === POINTS_EARNING_C7_POLICY_VERSION)
    challenges.push({ key: 'wk_community', metric: 'communityPosts', target: 1, reward: 20 });
  return challenges;
}

export function applyAchievementEarningPolicy(achievement, version = POINTS_EARNING_POLICY_VERSION) {
  // 公开贡献、排行与纪念成就使用最终奖励值，不参与旧成就的折算规则。
  if (
    !achievement ||
    ['public-contribution-v1', 'commemorative', 'ranking-v1'].includes(achievement.rewardPolicy) ||
    !usesC5EarningRules(version)
  ) {
    return { ...(achievement || {}) };
  }
  const resolved = { ...achievement, ...(ACHIEVEMENT_OVERRIDES[achievement.key] || {}) };
  return usesC8Rewards(version)
    ? { ...resolved, reward: Math.floor(Number(resolved.reward || 0) / 2) }
    : resolved;
}

export function getEarningPolicySnapshot(version = POINTS_EARNING_POLICY_VERSION, { weeklyVersion = version } = {}) {
  const weekly = resolveWeeklyChallenges(weeklyVersion);
  const daily = resolveDailyQuestStages(version);
  return Object.freeze({
    version,
    weeklyVersion,
    checkin: usesC5EarningRules(version) ? { ...checkinPolicy(version) } : { base: 20, maximum: 30 },
    daily,
    weekly,
    stableWeekMaximum:
      (usesC5EarningRules(version) ? checkinPolicy(version).maximum : 30) * 7 +
      daily.reduce((sum, stage) => sum + stage.points, 0) * 7 +
      weekly.reduce((sum, item) => sum + item.reward, 0),
    randomIncomeIsGuaranteed: false,
    sourceCategories: {
      stable: [...STABLE_POINTS_REASONS],
      oneTime: [...ONE_TIME_POINTS_REASONS],
      random: [...RANDOM_POINTS_REASONS],
      operations: [...OPERATIONS_POINTS_REASONS],
    },
  });
}
