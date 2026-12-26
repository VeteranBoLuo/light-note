import type {
  NoteImportItem,
  NoteImportRecord,
  NoteImportSource,
  NoteImportSourceKind,
} from '@lightnote/shared/note-transfer';
import icon from '@/config/icon';
import { noteImportErrorKey } from '@/utils/noteImportError';

type Translate = (key: string, params?: Record<string, unknown>) => string;
type DateInput = string | number | Date | null | undefined;

export const noteImportSourceIcon = (source?: NoteImportSource | null) => icon.noteImport[source?.kind || 'files'];
export const noteImportSourceLabel = (kind: NoteImportSourceKind | undefined, t: Translate) =>
  t(`noteTransfer.kind.${kind || 'files'}`);

/** 文件夹和压缩包用它们自己的名字；零散文件用第一篇的标题。 */
export function noteImportName(
  source: NoteImportSource | null | undefined,
  firstTitle: string | null | undefined,
  count: number,
  t: Translate,
) {
  if (source?.name) return source.name;
  if (!firstTitle) return t('noteTransfer.kind.files');
  return count > 1 ? t('noteTransfer.nameWithMore', { name: firstTitle, count }) : firstTitle;
}
export const noteImportRecordName = (record: NoteImportRecord, t: Translate) =>
  noteImportName(record.source, record.title, record.itemCount, t);

const dayStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
/** 记录按今天、昨天、更早分组；再早就直接写日期。 */
export function noteImportDay(value: DateInput, now = new Date()): 'today' | 'yesterday' | 'tomorrow' | 'earlier' {
  const days = Math.round((dayStart(now) - dayStart(new Date(value || 0))) / 86400000);
  return days === 0 ? 'today' : days === 1 ? 'yesterday' : days === -1 ? 'tomorrow' : 'earlier';
}
export function noteImportTime(value: DateInput, t: Translate, locale: string, full = true) {
  if (!value) return '';
  const date = new Date(value);
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  const day = noteImportDay(value);
  if (day !== 'earlier') return full ? t(`noteTransfer.time.${day}`, { time }) : time;
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const label = new Intl.DateTimeFormat(locale, {
    ...(sameYear ? {} : { year: 'numeric' }),
    month: 'long',
    day: 'numeric',
  }).format(date);
  return full ? `${label} ${time}` : label;
}

/** 会影响内容、值得用户看一眼的提示。正文样式被简化、图片保留外链不算问题，不打扰。 */
const ATTENTION = ['missing_image', 'unsupported_image', 'image_source_missing', 'local_link', 'empty_document'];
export interface NoteImportAttention {
  code: string;
  count: number;
  sources: string[];
}
export function noteImportAttention(item: NoteImportItem): NoteImportAttention[] {
  return ATTENTION.filter((code) => item.warnings.includes(code)).map((code) => {
    const detail = item.warningDetails?.find((entry) => entry.code === code);
    return { code, count: detail?.count || 1, sources: detail?.sources || [] };
  });
}
export const noteImportAttentionText = (item: NoteImportItem, t: Translate) =>
  noteImportAttention(item)
    .map(({ code, count }) => t(`noteTransfer.attention.${code}`, { count }))
    .join(t('noteTransfer.separator'));

export type NoteImportListMode = 'review' | 'running' | 'result';
export type NoteImportMark = 'done' | 'failed' | 'current' | 'waiting';
export interface NoteImportRow {
  id: string;
  kind: 'folder' | 'note' | 'broken' | 'skipped' | 'heading';
  item?: NoteImportItem;
  title: string;
  depth: number;
  /** 标题下的一行小字：所在文件夹、需要留意的地方或失败原因。 */
  path: string;
  hint: string;
  expandable: boolean;
  folded: boolean;
  check: 'on' | 'half' | 'off';
}

const isFolder = (item: NoteImportItem) => item.type === 'folder';
export const isImportable = (item: NoteImportItem) => !isFolder(item) && item.status !== 'failed';
export const noteImportPath = (item: NoteImportItem) => item.sourceName.split('/').slice(0, -1).join(' / ');

/** 一次遍历得到每个条目的下级，以及文件夹下能导入的笔记。条目本身已按“先上级后下级”排好。 */
export function noteImportTree(
  items: readonly NoteImportItem[],
  belongs: (item: NoteImportItem) => boolean = isImportable,
) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const notesUnder = new Map<string, string[]>();
  const hasChildren = new Set<string>();
  for (const item of items) {
    if (!belongs(item)) continue;
    const visited = new Set<string>();
    for (let id = item.parentItemId; id && !visited.has(id); id = byId.get(id)?.parentItemId) {
      visited.add(id);
      hasChildren.add(id);
      const list = notesUnder.get(id);
      if (list) list.push(item.id);
      else notesUnder.set(id, [item.id]);
    }
  }
  return { byId, notesUnder, hasChildren };
}

export function buildNoteImportRows(
  items: readonly NoteImportItem[],
  options: {
    mode: NoteImportListMode;
    keepFolders: boolean;
    folded?: ReadonlySet<string>;
    onlyAttention?: boolean;
    source?: NoteImportSource | null;
  },
  t: Translate,
): NoteImportRow[] {
  const review = options.mode === 'review';
  const { byId, notesUnder, hasChildren } = noteImportTree(
    items,
    review ? isImportable : (item) => !isFolder(item) && item.selected,
  );
  const tree = options.keepFolders && !options.onlyAttention;
  const row = (id: string, kind: NoteImportRow['kind'], title: string, extra: Partial<NoteImportRow> = {}) => ({
    id,
    kind,
    title,
    depth: 0,
    path: '',
    hint: '',
    expandable: false,
    folded: false,
    check: 'off' as const,
    ...extra,
  });
  const rows: NoteImportRow[] = [];
  const broken: NoteImportRow[] = [];
  const visibleDepth = new Map<string, number>();
  const hidden = new Set<string>();
  for (const item of items) {
    const folder = isFolder(item);
    const ancestor = (() => {
      const visited = new Set<string>();
      let id = item.parentItemId;
      while (id && !visited.has(id) && !visibleDepth.has(id) && !hidden.has(id)) {
        visited.add(id);
        id = byId.get(id)?.parentItemId;
      }
      return id;
    })();
    if (folder ? !tree || !notesUnder.has(item.id) : review && item.status === 'failed') {
      if (!folder)
        broken.push(
          row(item.id, 'broken', item.title, {
            item,
            hint: t(noteImportErrorKey(item.errorCode)),
            path: noteImportPath(item),
          }),
        );
      continue;
    }
    if (!review && !item.selected) continue;
    const hint = review
      ? noteImportAttentionText(item, t)
      : item.status === 'failed'
        ? t(noteImportErrorKey(item.errorCode))
        : '';
    if (options.onlyAttention && !hint) continue;
    if (tree && ancestor && (hidden.has(ancestor) || options.folded?.has(ancestor))) {
      hidden.add(item.id);
      continue;
    }
    const depth = tree && ancestor ? visibleDepth.get(ancestor)! + 1 : 0;
    visibleDepth.set(item.id, depth);
    const notes = notesUnder.get(item.id) || [];
    const chosen = folder ? notes.filter((id) => byId.get(id)?.selected).length : 0;
    rows.push(
      row(item.id, folder ? 'folder' : 'note', item.title, {
        item,
        depth,
        hint,
        path: tree || folder ? '' : noteImportPath(item),
        expandable: tree && hasChildren.has(item.id),
        folded: Boolean(options.folded?.has(item.id)),
        check: folder ? (chosen === notes.length ? 'on' : chosen ? 'half' : 'off') : item.selected ? 'on' : 'off',
      }),
    );
  }
  if (!review) return rows;
  const skipped = (options.source?.skipped || []).map((file, index) =>
    row(`skipped:${index}`, 'skipped', file.name, { hint: t(noteImportSkippedKey(file.extension)) }),
  );
  const rest = (options.source?.skippedCount || 0) - skipped.length;
  if (rest > 0) skipped.push(row('skipped:rest', 'skipped', t('noteTransfer.skippedMore', { count: rest })));
  if (broken.length || skipped.length)
    rows.push(row('heading:broken', 'heading', t('noteTransfer.cannotImport')), ...broken, ...skipped);
  return rows;
}

/** 不能变成笔记的文件：说明为什么，以及可以怎么做。 */
export function noteImportSkippedKey(extension: string) {
  if (['csv', 'tsv', 'xls', 'xlsx'].includes(extension)) return 'noteTransfer.skip.table';
  if (extension === 'canvas' || extension === 'excalidraw') return 'noteTransfer.skip.canvas';
  if (extension === 'doc') return 'noteTransfer.skip.oldWord';
  if (extension === 'zip') return 'noteTransfer.skip.archive';
  return 'noteTransfer.skip.other';
}

/** 逐篇写入时按顺序推进，由“正在写哪一篇”推出每一行的状态，不用反复读取全部条目。 */
export function noteImportMarks(
  items: readonly NoteImportItem[],
  currentItemId: string | null | undefined,
  running: boolean,
): Map<string, NoteImportMark> {
  const marks = new Map<string, NoteImportMark>();
  let before = running && Boolean(currentItemId) && items.some((item) => item.id === currentItemId);
  for (const item of items) {
    if (!item.selected) continue;
    if (item.id === currentItemId && running && item.status !== 'completed') {
      before = false;
      marks.set(item.id, 'current');
    } else if (item.status === 'completed' || (before && item.status !== 'failed')) marks.set(item.id, 'done');
    else marks.set(item.id, item.status === 'failed' && !running ? 'failed' : 'waiting');
  }
  return marks;
}
