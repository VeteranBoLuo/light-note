import type {
  FeatureBoardItem,
  FeatureRequestCategory,
  FeatureRequestDetail,
  FeatureRequestItem,
  FeatureRequestModerationStatus,
  FeatureRequestProgressStatus,
  FeatureRequestUpdate,
} from '@/api/featureRequestApi';
import icon from '@/config/icon';
import { parseServerTime } from '@/utils/publicResourceTime';

export const CATEGORY_KEYS: FeatureRequestCategory[] = [
  'bookmark',
  'note',
  'cloud',
  'tag',
  'ai',
  'experience',
  'other',
];
/** 正常推进会依次经过的四个阶段。 */
export const PROGRESS_STEPS: FeatureRequestProgressStatus[] = ['evaluating', 'planned', 'in_progress', 'released'];
export const PROGRESS_KEYS: FeatureRequestProgressStatus[] = [...PROGRESS_STEPS, 'declined'];

/** 已经有结果的建议不再投票，也不再收集场景。 */
export const isOpenProgress = (status: FeatureRequestProgressStatus) => status !== 'released' && status !== 'declined';
export const isOpenRequest = (item: Pick<FeatureRequestItem, 'moderationStatus' | 'progressStatus'>) =>
  item.moderationStatus === 'published' && isOpenProgress(item.progressStatus);

/** 审核与进度合并成一个对外状态：公开后看进度，公开前或撤下后看审核结果。 */
export type RequestStatus = FeatureRequestProgressStatus | Exclude<FeatureRequestModerationStatus, 'published'>;
export const requestStatus = (item: Pick<FeatureRequestItem, 'moderationStatus' | 'progressStatus'>): RequestStatus =>
  item.moderationStatus === 'published' ? item.progressStatus : item.moderationStatus;

const STATUS_TONES: Partial<Record<RequestStatus, 'waiting' | 'released' | 'stopped'>> = {
  pending_review: 'waiting',
  released: 'released',
  declined: 'stopped',
  rejected: 'stopped',
  hidden: 'stopped',
  merged: 'stopped',
};
export const statusTone = (status: RequestStatus) => STATUS_TONES[status] || 'active';

/** 列表摘要：去掉 Markdown 标记，换行接成一段。 */
export function plainText(markdown: string | null | undefined): string {
  return String(markdown || '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+(?:[.)]\s+|、\s*))+/gm, '')
    .replace(/\*\*|__|~~|`+/g, '')
    .replace(/([，。；：！？、])\s*\n+\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface MonthGroup {
  key: string;
  /** 该组任意一条的上线时间，用来显示月份。 */
  time: string;
  /** 不在本年时，每年的第一组带上年份。 */
  withYear: boolean;
  /** 同一个月被拆成两段时，后一段不再重复显示月份。 */
  continued?: boolean;
  items: FeatureBoardItem[];
}

/** 已上线按月分组；传入的列表已按上线时间倒序。 */
export function groupByMonth(items: FeatureBoardItem[], now = new Date()): MonthGroup[] {
  const groups: MonthGroup[] = [];
  let shownYear = now.getFullYear();
  for (const item of items) {
    const time = item.releasedAt || '';
    const date = parseServerTime(time);
    const year = date.getFullYear();
    const key = `${year}-${date.getMonth()}`;
    let group = groups[groups.length - 1];
    if (group?.key !== key) {
      group = { key, time, withYear: year !== shownYear, items: [] };
      shownYear = year;
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/** 前 count 条直接显示，其余收进「更早的」。 */
export function splitMonths(groups: MonthGroup[], count: number): [recent: MonthGroup[], earlier: MonthGroup[]] {
  const recent: MonthGroup[] = [];
  const earlier: MonthGroup[] = [];
  let left = count;
  for (const group of groups) {
    const shown = group.items.slice(0, left);
    const rest = group.items.slice(left);
    if (shown.length) recent.push({ ...group, items: shown });
    if (rest.length) earlier.push({ ...group, items: rest, continued: shown.length > 0 });
    left -= shown.length;
  }
  return [recent, earlier];
}

export interface ProgressStep {
  /** 第一步按来源区分，其余为状态名。 */
  key: 'submitted' | 'planPublished' | RequestStatus;
  state: 'done' | 'current' | 'released' | 'stopped' | 'upcoming';
  time?: string;
  /** 已经走过的阶段对应的记录，开发者可以删除记错的那条。 */
  updateId?: string;
}

/** 圆点里的标记；当前和未到的阶段只画圆环。 */
export const STEP_MARKS: Partial<Record<ProgressStep['state'], string>> = {
  done: icon.filterPanel.check,
  released: icon.filterPanel.check,
  stopped: icon.coBuild.stopped,
};

/** 只列出真正发生过的阶段，再接上当前和之后的阶段。 */
export function buildSteps(detail: FeatureRequestDetail): ProgressStep[] {
  const reached = new Map<string, FeatureRequestUpdate>();
  for (const update of detail.updates) {
    if (update.toStatus && ['status_change', 'release'].includes(update.type)) reached.set(update.toStatus, update);
  }
  const done = (keys: FeatureRequestProgressStatus[]): ProgressStep[] =>
    keys.flatMap((key) => {
      const update = reached.get(key);
      return update ? [{ key, state: 'done' as const, time: update.createTime, updateId: update.id }] : [];
    });
  const upcoming = (keys: FeatureRequestProgressStatus[]): ProgressStep[] =>
    keys.map((key) => ({ key, state: 'upcoming' as const }));

  const first: ProgressStep = {
    key: detail.sourceType === 'official' ? 'planPublished' : 'submitted',
    state: 'done',
    time: detail.createTime,
  };
  const status = requestStatus(detail);
  if (status === 'pending_review') return [first, { key: status, state: 'current' }, ...upcoming(PROGRESS_STEPS)];

  const index = PROGRESS_STEPS.indexOf(status as FeatureRequestProgressStatus);
  if (index < 0) {
    const closed = [...detail.updates].reverse().find((update) => update.toStatus === status);
    // 按发生的先后排，重新评估过的阶段不会倒着显示。
    const passed = done(PROGRESS_STEPS).sort(
      (a, b) => Number(parseServerTime(a.time!)) - Number(parseServerTime(b.time!)),
    );
    return [first, ...passed, { key: status, state: 'stopped', time: closed?.createTime }];
  }
  return [
    first,
    ...done(PROGRESS_STEPS.slice(0, index)),
    status === 'released'
      ? { key: status, state: 'released', time: detail.releasedAt || reached.get(status)?.createTime }
      : { key: status, state: 'current', time: reached.get(status)?.createTime },
    ...upcoming(PROGRESS_STEPS.slice(index + 1)),
  ];
}

export interface ConversationMessage {
  id: string;
  from: 'developer' | 'submitter';
  content: string;
  time?: string;
}

/** 早期的答复只存在建议本身，没有对应的记录和时间。 */
export const LEGACY_REPLY_ID = 'legacy-reply';

/** 开发者答复与提出者补充，按时间排成一段对话。审核时附带的说明也是答复。 */
export function buildConversation(detail: FeatureRequestDetail): ConversationMessage[] {
  const messages: ConversationMessage[] = [];
  const add = (message: ConversationMessage) => {
    // 先答复再公开时，同一段话会同时留在答复和审核记录里，只显示一次。
    const repeated = messages.some(
      (item) => item.from === message.from && item.content.trim() === message.content.trim(),
    );
    if (message.content.trim() && !repeated) messages.push(message);
  };
  for (const { id, type, content = '', createTime: time } of detail.updates) {
    if (type === 'submitter_addition') add({ id, from: 'submitter', content, time });
    else if (type === 'developer_reply' || type === 'moderation') add({ id, from: 'developer', content, time });
  }
  add({ id: LEGACY_REPLY_ID, from: 'developer', content: detail.developerReply || '' });
  return messages;
}

/** 最近一次答复之前的往来先收起，打开详情就能看到最新结论。 */
export function earlierMessageCount(messages: ConversationMessage[]): number {
  return Math.max(0, messages.map((item) => item.from).lastIndexOf('developer'));
}
