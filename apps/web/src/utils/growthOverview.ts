import type { Composer } from 'vue-i18n';
import type {
  Achievement,
  GrowthNextAction,
  Quest,
  StreakMilestone,
  TimelineItem,
  WeeklyChallenge,
} from '@/composables/useGrowth';

/**
 * 成长概览的纯展示派生：只整理服务端已返回的事实，不在前端重算奖励或资格。
 */

// 签到接口先于任务列表刷新时，已签到的卡片和下一步入口也应同时更新。
export function hasFinishedDailyQuests(quests: Quest[], signed = false): boolean {
  return quests.length > 0 && quests.every((quest) => quest.done || (quest.key === 'checkin' && signed));
}

const pad = (value: number) => String(value).padStart(2, '0');

/** 按日期的本地年月日生成 YYYYMMDD。 */
export function localDayKey(date: Date): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

export function checkinPrompt(t: Composer['t'], streak: number, totalCheckins: number) {
  if (streak > 0) return t('growth.overview.checkinStreakDay', { n: streak + 1 });
  return t(totalCheckins > 0 ? 'growth.overview.checkinRestart' : 'growth.overview.checkinFirst');
}

/** 按年月日还原账号日，避免将零点按浏览器时区偏移。旧快照缺少日期时沿用本地日。 */
export function growthToday(key?: string): Date {
  if (key && /^\d{8}$/.test(key)) {
    const date = new Date(Number(key.slice(0, 4)), Number(key.slice(4, 6)) - 1, Number(key.slice(6)), 12);
    if (localDayKey(date) === key) return date;
  }
  return new Date();
}

/** 下一个仍可获得的连签里程碑：每档只发一次，已发放或当前连签已越过的档位都跳过。 */
export function pickNextStreakMilestone(
  milestones: StreakMilestone[] | null | undefined,
  streak: number,
): StreakMilestone | null {
  const current = Math.max(0, Number(streak) || 0);
  return (
    [...(milestones || [])]
      .sort((a, b) => a.days - b.days)
      .find((milestone) => !milestone.granted && milestone.days > current) || null
  );
}

export function formatStorage(mb: number) {
  return mb >= 1024 ? `${+(mb / 1024).toFixed(1)} GB` : `${mb} MB`;
}
export function formatMilestoneReward(milestone: StreakMilestone | null, t: Composer['t']) {
  if (!milestone) return '';
  const parts = [t('growth.overview.rewardPoints', { n: milestone.points.toLocaleString('en-US') })];
  if (milestone.storageMb) parts.push(t('growth.overview.rewardStorage', { size: formatStorage(milestone.storageMb) }));
  if (milestone.cards) parts.push(t('growth.overview.rewardCards', { n: milestone.cards }));
  return parts.join(' · ');
}

type SigninDayState = 'checked' | 'makeup' | 'missed' | 'pending' | 'future';

export interface SigninDay {
  key: string;
  date: number;
  weekday: number;
  isToday: boolean;
  state: SigninDayState;
}

interface SigninHistory {
  now: Date;
  checkinDays?: string[] | null;
  makeupDays?: string[] | null;
  checkedInToday?: boolean;
  streak?: number;
}

export function buildWeekStrip(input: SigninHistory): SigninDay[] {
  const start = new Date(input.now);
  start.setDate(start.getDate() - start.getDay());
  return buildSigninDays(input, start, 7);
}

/** 周历和月历只允许补签返回名单中的漏签日。仅今天已签且无逐日明细时，按连签天数回推。 */
export function buildSigninDays(input: SigninHistory, start: Date, count: number): SigninDay[] {
  const checked = new Set(input.checkinDays || []);
  const makeup = new Set(input.makeupDays || []);
  const today = new Date(input.now.getFullYear(), input.now.getMonth(), input.now.getDate());
  const todayKey = localDayKey(today);
  const derivedFromStreak = Boolean(input.checkedInToday) && checked.size === 0;
  const streak = Math.max(1, Number(input.streak) || 1);
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    const key = localDayKey(day);
    const offset = Math.round((today.getTime() - day.getTime()) / 86_400_000);
    const isToday = key === todayKey;
    const isChecked =
      checked.has(key) ||
      (isToday && Boolean(input.checkedInToday)) ||
      (derivedFromStreak && offset >= 0 && offset < streak);
    let state: SigninDayState;
    if (isChecked) state = 'checked';
    else if (offset < 0) state = 'future';
    else if (isToday) state = 'pending';
    else state = makeup.has(key) ? 'makeup' : 'missed';
    return { key, date: day.getDate(), weekday: day.getDay(), isToday, state };
  });
}

export interface FootprintEntry {
  source: string;
  name: string | null;
  count: number;
  time: string;
  meta: TimelineItem['meta'];
}

function timelineDayKey(time: string): string {
  const date = new Date(String(time || '').replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? String(time || '') : localDayKey(date);
}

/** 同一天连续的同类新建记录合并为一条（例如一次上传 6 个文件），升级等里程碑保持单独展示。 */
export function aggregateTimeline(items: TimelineItem[] | null | undefined): FootprintEntry[] {
  const entries: FootprintEntry[] = [];
  let previousDay = '';
  for (const item of items || []) {
    const day = timelineDayKey(item.time);
    const last = entries[entries.length - 1];
    if (last && item.source !== 'milestone' && last.source === item.source && previousDay === day) {
      last.count += 1;
      continue;
    }
    entries.push({ source: item.source, name: item.name || null, count: 1, time: item.time, meta: item.meta });
    previousDay = day;
  }
  return entries;
}

export type OverviewNextStep =
  | { kind: 'starter'; key: string; action: string; exp: number }
  | { kind: 'weekly'; key: string; metric: string; current: number; target: number; points: number };

/**
 * 概览“下一步”只补充每日任务之外的一项：未完成的新手路线优先，其次最接近完成的周挑战。
 * 每日任务已经在同一张卡里列出，不能再重复推荐。
 */
export function pickOverviewNextStep(
  nextActions: GrowthNextAction[] | null | undefined,
  challenges: WeeklyChallenge[] | null | undefined,
  options: { pendingResourceCount?: number } = {},
): OverviewNextStep | null {
  const starter = (nextActions || []).find((item) => item.type === 'growth_task' && item.key !== 'task_center');
  if (starter) {
    return { kind: 'starter', key: starter.key, action: starter.action, exp: Number(starter.reward?.exp || 0) };
  }
  // 与服务端建议口径一致：没有待整理资源时不把人引到空的整理入口。
  const hasPending = Number(options.pendingResourceCount ?? 1) > 0;
  const challenge = (challenges || [])
    .filter((item) => !item.done && Number(item.target) > 0 && (hasPending || item.metric !== 'organize'))
    .sort((a, b) => a.target - a.cur - (b.target - b.cur) || a.target - b.target)[0];
  if (!challenge) return null;
  return {
    kind: 'weekly',
    key: challenge.key,
    metric: challenge.metric,
    current: Math.min(challenge.cur, challenge.target),
    target: challenge.target,
    points: Number(challenge.reward || 0),
  };
}

// 主目标可能已经达标，仍需把服务端给出的其他解锁条件解释清楚。
export function achievementCondition(item: Achievement, t: Composer['t']): string {
  let condition = t(`growth.achDesc.${item.key}`);
  if (item.minLevel) {
    condition = t('growth.frameAchievementConditionWithLevel', { condition, level: item.minLevel });
  }
  if (!item.unlocked && item.minActiveDays && item.currentActiveDays != null) {
    condition = t('growth.achActivityRequirement', {
      condition,
      current: Math.min(item.currentActiveDays, item.minActiveDays),
      total: item.minActiveDays,
    });
  }
  return condition;
}

/** 主目标完成后，进度条显示仍缺的解锁条件。保留原排序和筛选口径。 */
export function achievementMeter(item: Achievement, t: Composer['t']) {
  const ratio = (current: number, target: number) =>
    target > 0 ? Math.max(0, Math.min(100, Math.round(current * 100 / target))) : 0;
  if (!item.unlocked && item.cur >= item.target) {
    const { minActiveDays, currentActiveDays, minLevel, currentLevel } = item;
    if (minActiveDays && currentActiveDays != null && currentActiveDays < minActiveDays) {
      return {
        percent: ratio(currentActiveDays, minActiveDays),
        label: t('growth.overview.activeDaysLeft', { n: minActiveDays - currentActiveDays }),
        pending: true,
      };
    }
    if (minLevel && currentLevel != null && currentLevel < minLevel) {
      return {
        percent: ratio(currentLevel, minLevel),
        label: t('growth.overview.reachLevel', { n: minLevel }),
        pending: true,
      };
    }
  }
  const percent = ratio(item.cur, item.target);
  return {
    percent,
    label: item.bestStreaks ? percent + '%' : Math.min(item.cur, item.target) + ' / ' + item.target,
    pending: false,
  };
}

const achievementTime = (value?: string | null) => {
  const number = value ? Date.parse(value) : 0;
  return Number.isFinite(number) ? number : 0;
};
const achievementProgress = (item: Achievement) => (item.target ? Math.min(100, (item.cur / item.target) * 100) : 0);

/** 概览可将待领项前置，组内按解锁时间倒序。最接近达成始终按进度降序、目标升序。 */
export function rankAchievements(
  achievements: Achievement[] | null | undefined,
  limit = 3,
  order: 'recent' | 'claimable' = 'recent',
) {
  const list = achievements || [];
  return {
    recent: list
      .filter((item) => item.unlocked)
      .sort((a, b) => {
        if (order === 'claimable' && Boolean(a.claimable) !== Boolean(b.claimable)) return a.claimable ? -1 : 1;
        return achievementTime(b.unlockedAt) - achievementTime(a.unlockedAt) || a.key.localeCompare(b.key);
      })
      .slice(0, limit),
    near: list
      .filter((item) => !item.unlocked)
      .sort((a, b) => achievementProgress(b) - achievementProgress(a) || a.target - b.target)
      .slice(0, limit),
  };
}
