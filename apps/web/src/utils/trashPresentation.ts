import { formatFileMeta } from '@/constants/cloudFileCategory';
import { parseServerTime } from '@/utils/publicResourceTime';

export type TrashResourceType = 'bookmark' | 'note' | 'file' | 'todo';
export type TrashSort = 'recent' | 'expiring';

export interface TrashItem {
  id: string;
  key: string;
  resourceType: TrashResourceType;
  name?: string;
  deletedAt?: string;
  fileSize?: number | string | null;
  fileType?: string;
  /** 整组恢复的页面数，单页笔记和其他类型为 1。 */
  batchCount: number;
  occurrenceDate?: string | null;
  noteType?: string;
  summary?: string;
  /** 上级页面、文件夹或清单的名称；位于顶层或不可用时为空。 */
  location?: string | null;
  locationLost?: boolean;
  shareCount: number;
  url?: string;
  iconUrl?: string | null;
  imagePreview?: { status?: string; url?: string | null } | null;
  dueAt?: string | null;
  todoStatus?: string;
}

type Translate = (key: string, params?: Record<string, unknown>, plural?: number) => string;

const DAY = 864e5;
/** 剩余不多于一周时提醒，与列表分组和恢复信息共用同一界线。 */
export const TRASH_SOON_DAYS = 7;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

function deletedTime(item: Pick<TrashItem, 'deletedAt'>) {
  const date = item.deletedAt ? parseServerTime(item.deletedAt) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

/** 到期自动清理的时间；长期保留或没有删除时间时为空。 */
export function trashCleanupDate(item: Pick<TrashItem, 'deletedAt'>, retainDays: number | null) {
  const deleted = deletedTime(item);
  return deleted && retainDays ? new Date(deleted.getTime() + retainDays * DAY) : null;
}

/** 剩余天数向上取整：刚删除时显示完整天数，最后一天显示 1。 */
export function trashDaysLeft(item: Pick<TrashItem, 'deletedAt'>, retainDays: number | null, now: number) {
  const end = trashCleanupDate(item, retainDays);
  return end && retainDays ? Math.min(retainDays, Math.max(1, Math.ceil((end.getTime() - now) / DAY))) : null;
}

export function trashGroupKey(item: TrashItem, sort: TrashSort, retainDays: number | null, now: number) {
  if (sort === 'expiring') {
    const left = trashDaysLeft(item, retainDays, now);
    if (left === null) return 'later';
    return left <= TRASH_SOON_DAYS ? 'soon' : left <= 30 ? 'month' : 'later';
  }
  const deleted = deletedTime(item);
  if (!deleted) return 'earlier';
  const days = Math.round((startOfDay(new Date(now)) - startOfDay(deleted)) / DAY);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 7 ? 'week' : 'earlier';
}

export function formatTrashDay(date: Date, locale: string, now: number) {
  return new Intl.DateTimeFormat(locale, {
    ...(date.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' as const }),
    month: locale.startsWith('zh') ? 'long' : 'short',
    day: 'numeric',
  }).format(date);
}

/** 长期保留的账号没有倒计时，行尾只标出删除日期。 */
export function formatTrashShortDate(value: string | undefined, now: number) {
  const match = value?.match(/^(\d{4})-(\d{2}-\d{2})/);
  if (!match) return '';
  return Number(match[1]) === new Date(now).getFullYear() ? match[2] : match[0];
}

export function formatTrashDeletedAt(item: TrashItem, t: Translate, locale: string, now: number) {
  const deleted = deletedTime(item);
  if (!deleted) return '';
  const group = trashGroupKey(item, 'recent', null, now);
  // 分组标题首字母大写，放进句子里用小写。
  const day = ['today', 'yesterday'].includes(group)
    ? t(`trash.group.${group}`).toLocaleLowerCase()
    : formatTrashDay(deleted, locale, now);
  return `${day} ${item.deletedAt!.slice(11, 16)}`.trim();
}

export function trashPlace(item: TrashItem, t: Translate) {
  if (item.resourceType === 'note' && item.locationLost) return t('trash.place.noteTop');
  const place = t(`trash.place.${item.resourceType}`);
  return item.location ? `${place} / ${item.location}` : place;
}

export function trashTodoMeta(item: TrashItem, t: Translate) {
  // 重复待办按日期区分每一次，没有截止时间时用这次的日期。
  const due = item.dueAt || item.occurrenceDate;
  return [
    due ? t('trash.dueAt', { time: due.slice(0, 16) }) : t('trash.noDueDate'),
    t(item.todoStatus === 'completed' ? 'trash.todoDone' : 'trash.todoOpen'),
  ].join(' · ');
}

export function trashDomain(url = '') {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** 列表第二行：各类型最能帮人认出内容的一句话。 */
export function trashSummary(item: TrashItem, t: Translate) {
  if (item.resourceType === 'file')
    return formatFileMeta({ title: item.name || '', fileSize: item.fileSize, fileType: item.fileType }, t);
  if (item.resourceType === 'todo') return trashTodoMeta(item, t);
  if (item.resourceType === 'bookmark') return trashDomain(item.url) || item.summary || '';
  if (item.noteType === 'drawing') return t('note.formatDrawing');
  return item.summary || t('trash.noBody');
}

/** 文件名过长时中间省略，始终留下末尾几个字和扩展名。 */
export function trashNameParts(item: Pick<TrashItem, 'name' | 'resourceType'>) {
  const name = item.name || '-';
  const dot = name.lastIndexOf('.');
  if (item.resourceType !== 'file' || dot < 1 || name.length - dot > 16) return [name, ''];
  const stem = Array.from(name.slice(0, dot));
  const tailLength = stem.length > 12 ? 6 : 0;
  return [
    stem.slice(0, stem.length - tailLength).join(''),
    stem.slice(stem.length - tailLength).join('') + name.slice(dot),
  ];
}
