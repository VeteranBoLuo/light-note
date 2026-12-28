import { normalizeNoteType, resolveBookmarkUrlInput } from '@lightnote/shared';
import type { DataExportType } from '@lightnote/shared/data-export';
import type {
  DataRestoreBookmark,
  DataRestoreFile,
  DataRestoreImage,
  DataRestoreInventory,
  DataRestoreNote,
  DataRestoreTreeNode,
} from '@lightnote/shared/data-restore';
import type { Backup, BackupBookmark, BackupFile, BackupNote, BackupTreeNode } from './backup';
import {
  compareExcerpts,
  contentHash,
  managedImageName,
  readableText,
  retargetContent,
  type ContentTargets,
  type TextPart,
} from './content';

/** 恢复成什么样：缺的加回来，或整个回到备份时的状态。 */
export type RestoreMode = 'merge' | 'back';
export type RestoreField = 'title' | 'content' | 'format' | 'url' | 'description' | 'place' | 'tags' | 'top';
export interface RestoreLine {
  field: RestoreField;
  parts: TextPart[];
}
interface PlanItem {
  key: string;
  kind: DataExportType;
  /** 备份里的编号；多出来的资料是账号里的编号。 */
  id: string;
  title: string;
  /** 位置或网站，列表里显示在标题后面。 */
  place: string;
  /** 笔记格式，用来选图标。 */
  format?: string;
  size?: number;
}
export interface AddItem extends PlanItem {
  /** 回收站里有同样内容时直接取回，不用上传。 */
  trashedId?: string;
}
export interface ChangedItem extends PlanItem {
  targetId: string;
  fields: RestoreField[];
  contentChanged: boolean;
  now: RestoreLine[];
  backup: RestoreLine[];
  nowTime?: string;
  backupTime?: string;
}
export interface RestorePlan {
  backup: Backup;
  inventory: DataRestoreInventory;
  /** 备份里的资料总数。 */
  total: number;
  add: AddItem[];
  changed: ChangedItem[];
  /** 账号里有、备份里没有。 */
  extra: PlanItem[];
  /** 账号里还没有任何资料，只有一种恢复方式。 */
  fresh: boolean;
  targets: ContentTargets & { folders: Map<string, string> };
  /** 需要上传的图片：文件名 → 备份里的位置和恢复后的地址。 */
  images: Map<string, { path: string; url: string }>;
}
export interface PlanRequests {
  checkImages(names: string[]): Promise<DataRestoreImage[]>;
  readContents(notes: DataRestoreNote[]): Promise<Map<string, string>>;
}

const KINDS: DataExportType[] = ['notes', 'bookmarks', 'files'];
const keyOf = (kind: DataExportType, id: string) => `${kind}:${id}`;
const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((item) => [item.id, item]));

/** 每个节点从最上级到自己的名称；上级丢失或成环时就地截断。 */
function treePaths(nodes: DataRestoreTreeNode[]) {
  const map = byId(nodes);
  const paths = new Map<string, string[]>();
  for (const node of nodes) {
    const names: string[] = [];
    const seen = new Set<string>();
    for (
      let at: DataRestoreTreeNode | undefined = node;
      at && !seen.has(at.id);
      at = at.parentId ? map.get(at.parentId) : undefined
    ) {
      seen.add(at.id);
      names.unshift(at.name);
    }
    paths.set(node.id, names);
  }
  return paths;
}
const joinPath = (names: string[] | undefined) => (names || []).join(' / ');

/** 备份里的标签或文件夹对应账号里的哪一个：同账号先认编号（改过名也算），再认完整层级。 */
function matchTree(backup: BackupTreeNode[], current: DataRestoreTreeNode[], sameAccount: boolean) {
  const targets = new Map<string, string>();
  const currentPaths = treePaths(current);
  const byPath = new Map([...currentPaths].map(([id, names]) => [JSON.stringify(names).toLowerCase(), id]));
  for (const [id, names] of treePaths(backup)) {
    const target = sameAccount && currentPaths.has(id) ? id : byPath.get(JSON.stringify(names).toLowerCase());
    if (target) targets.set(id, target);
  }
  return targets;
}

const bookmarkKey = (url: string) => {
  const resolved = resolveBookmarkUrlInput(url, { allowTextExtraction: false });
  return resolved.canonicalUrl || url;
};
export function bookmarkHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./u, '');
  } catch {
    return url;
  }
}

/** 按几条规则依次配对，配过的不再参与；同一网址在备份里出现多次时只算一次。 */
function pair<B extends { id: string }, C extends { id: string }>(
  backup: B[],
  current: C[],
  rules: { backup: (item: B) => string; current: (item: C) => string }[],
) {
  const matched = new Map<string, C>();
  const used = new Set<string>();
  for (const rule of rules) {
    const index = new Map<string, C[]>();
    for (const item of current)
      if (!used.has(item.id)) index.set(rule.current(item), [...(index.get(rule.current(item)) || []), item]);
    for (const item of backup) {
      if (matched.has(item.id)) continue;
      const found = index.get(rule.backup(item))?.find((candidate) => !used.has(candidate.id));
      if (!found) continue;
      matched.set(item.id, found);
      used.add(found.id);
    }
  }
  return { matched, extra: current.filter((item) => !used.has(item.id)) };
}

const plain = (text: string): TextPart[] => [{ text, changed: false }];
const whole = (text: string): TextPart[] => [{ text, changed: true }];
const sameSet = (left: Set<string>, right: Set<string>) =>
  left.size === right.size && [...left].every((id) => right.has(id));

/** 页面从上到下的顺序，上级总在下级前面；恢复按这个顺序写入。 */
function treeOrder(notes: BackupNote[]) {
  const ids = byId(notes);
  const children = new Map<string | null, BackupNote[]>();
  for (const note of notes) {
    const parent = note.parentId && ids.has(note.parentId) ? note.parentId : null;
    children.set(parent, [...(children.get(parent) || []), note]);
  }
  for (const group of children.values()) group.sort((a, b) => Number(b.top) - Number(a.top) || a.sort - b.sort);
  const ordered: BackupNote[] = [];
  const visit = (parent: string | null) => {
    const stack = [...(children.get(parent) || [])].reverse();
    while (stack.length) {
      const note = stack.pop()!;
      ordered.push(note);
      stack.push(...[...(children.get(note.id) || [])].reverse());
    }
  };
  visit(null);
  if (ordered.length === notes.length) return ordered;
  // 层级成环的旧数据没有最上级，按最上层处理，不能漏掉。
  const seen = new Set(ordered);
  return [...ordered, ...notes.filter((note) => !seen.has(note)).map((note) => ({ ...note, parentId: null }))];
}

export async function buildRestorePlan(
  source: Backup,
  inventory: DataRestoreInventory,
  requests: PlanRequests,
): Promise<RestorePlan> {
  const backup = { ...source, notes: treeOrder(source.notes) };
  const { sameAccount } = inventory;
  const covered = new Set(backup.types);
  const tags = matchTree(backup.tags, inventory.tags, sameAccount);
  const folders = matchTree(backup.folders, inventory.folders, sameAccount);
  const targets: RestorePlan['targets'] = {
    images: new Map(),
    notes: new Map(Object.entries(inventory.noteIds)),
    bookmarks: new Map(),
    files: new Map(),
    tags,
    folders,
  };
  const names = {
    tags: { backup: treePaths(backup.tags), now: treePaths(inventory.tags) },
    folders: { backup: treePaths(backup.folders), now: treePaths(inventory.folders) },
    notes: {
      backup: treePaths(backup.notes.map(({ id, title, parentId }) => ({ id, name: title, parentId }))),
      now: treePaths(inventory.notes.map(({ id, title, parentId }) => ({ id, name: title, parentId }))),
    },
  };
  const add: AddItem[] = [];
  const changed: ChangedItem[] = [];
  const extra: PlanItem[] = [];

  /** 比较两边都有的资料；只列出不同的地方。 */
  function describe(
    item: PlanItem,
    targetId: string,
    values: { field: RestoreField; now: string; backup: string; same?: boolean }[],
    tagIds: { now: string[]; backup: string[] },
  ): ChangedItem {
    const known = tagIds.backup.filter((id) => names.tags.backup.has(id));
    const wanted = new Set(known.map((id) => tags.get(id) || `new:${id}`));
    const having = new Set(tagIds.now);
    const lines = values.filter((value) => !(value.same ?? value.now === value.backup));
    const result: ChangedItem = {
      ...item,
      targetId,
      contentChanged: false,
      fields: lines.map((line) => line.field),
      now: lines.map((line) => ({ field: line.field, parts: whole(line.now) })),
      backup: lines.map((line) => ({ field: line.field, parts: whole(line.backup) })),
    };
    if (!sameSet(wanted, having)) {
      const list = (items: { name: string; changed: boolean }[]) =>
        items.flatMap((tag, index): TextPart[] => [
          ...(index ? plain('、') : []),
          { text: tag.name, changed: tag.changed },
        ]);
      result.fields.push('tags');
      result.now.push({
        field: 'tags',
        parts: list(tagIds.now.map((id) => ({ name: names.tags.now.get(id)?.at(-1) || '', changed: !wanted.has(id) }))),
      });
      result.backup.push({
        field: 'tags',
        parts: list(
          known.map((id) => ({
            name: names.tags.backup.get(id)?.at(-1) || '',
            changed: !having.has(tags.get(id) || ''),
          })),
        ),
      });
    }
    return result;
  }
  const flag = (value: boolean) => (value ? '1' : '');

  // ---------- 笔记 ----------
  const activeNotes = byId(inventory.notes);
  const backupNotes = byId(backup.notes);
  const noteTarget = (id: string) => targets.notes.get(id) || id;
  const notePlace = (paths: Map<string, string[]>, id: string) => joinPath(paths.get(id)?.slice(0, -1));
  const noteItem = (note: BackupNote): PlanItem => ({
    key: keyOf('notes', note.id),
    kind: 'notes',
    id: note.id,
    title: note.title,
    place: notePlace(names.notes.backup, note.id),
    format: note.type,
  });
  const restoredNotes = new Set(backup.notes.map((note) => noteTarget(note.id)));
  const noteChanges: { note: BackupNote; current: DataRestoreNote; item: ChangedItem }[] = [];
  const pictures: BackupNote[] = [];
  for (const note of backup.notes) {
    const current = activeNotes.get(noteTarget(note.id));
    if (!current) {
      add.push(noteItem(note));
      pictures.push(note);
      continue;
    }
    const parent = note.parentId && (backupNotes.has(note.parentId) || activeNotes.has(noteTarget(note.parentId)));
    const item = describe(
      noteItem(note),
      current.id,
      [
        { field: 'title', now: current.title.trim(), backup: note.title.trim() || current.title.trim() },
        { field: 'format', now: current.type, backup: normalizeNoteType(note.type) },
        {
          field: 'place',
          now: notePlace(names.notes.now, current.id),
          backup: notePlace(names.notes.backup, note.id),
          same:
            (parent ? noteTarget(note.parentId!) : null) ===
            (current.parentId && activeNotes.has(current.parentId) ? current.parentId : null),
        },
        { field: 'top', now: flag(current.top), backup: flag(note.top) },
      ],
      { now: current.tags, backup: note.tags },
    );
    item.nowTime = current.updateTime;
    item.backupTime = note.updateTime || undefined;
    item.contentChanged = (await contentHash(note.content)) !== current.hash;
    if (item.contentChanged) pictures.push(note);
    noteChanges.push({ note, current, item });
  }

  // ---------- 书签 ----------
  const bookmarkItem = (id: string, title: string, url: string): PlanItem => ({
    key: keyOf('bookmarks', id),
    kind: 'bookmarks',
    id,
    title: title || url,
    place: bookmarkHost(url),
  });
  const urls = new Set<string>();
  const uniqueBookmarks = backup.bookmarks.filter((item) => {
    const key = bookmarkKey(item.url);
    return !urls.has(key) && urls.add(key);
  });
  const bookmarks = pair<BackupBookmark, DataRestoreBookmark>(uniqueBookmarks, inventory.bookmarks, [
    { backup: (item) => bookmarkKey(item.url), current: (item) => bookmarkKey(item.url) },
    ...(sameAccount
      ? [{ backup: (item: BackupBookmark) => item.id, current: (item: DataRestoreBookmark) => item.id }]
      : []),
  ]);
  for (const bookmark of uniqueBookmarks) {
    const item = bookmarkItem(bookmark.id, bookmark.title, bookmark.url);
    const current = bookmarks.matched.get(bookmark.id);
    if (!current) {
      add.push(item);
      continue;
    }
    if (current.id !== bookmark.id) targets.bookmarks.set(bookmark.id, current.id);
    const change = describe(
      item,
      current.id,
      [
        { field: 'title', now: current.title, backup: bookmark.title || current.title },
        {
          field: 'url',
          now: current.url,
          backup: bookmark.url,
          same: bookmarkKey(current.url) === bookmarkKey(bookmark.url),
        },
        { field: 'description', now: current.description, backup: bookmark.description },
        { field: 'top', now: flag(current.top), backup: flag(bookmark.top) },
      ],
      { now: current.tags, backup: bookmark.tags },
    );
    if (change.fields.length) changed.push(change);
  }

  // ---------- 文件 ----------
  const activeFiles = inventory.files.filter((file) => !file.trashed);
  const trashedFiles = inventory.files.filter((file) => file.trashed);
  const fileItem = (id: string, name: string, size: number, place: string): PlanItem => ({
    key: keyOf('files', id),
    kind: 'files',
    id,
    title: name,
    place,
    size,
  });
  const files = pair<BackupFile, DataRestoreFile>(backup.files, activeFiles, [
    ...(sameAccount ? [{ backup: (item: BackupFile) => item.id, current: (item: DataRestoreFile) => item.id }] : []),
    { backup: (item) => item.name, current: (item) => item.name.normalize('NFC') },
  ]);
  // 同一个文件看版本标识；换了账号或重新上传过的只能按大小判断。
  const sameContent = (file: BackupFile, current: DataRestoreFile) =>
    sameAccount && file.id === current.id && file.version
      ? file.version === current.version
      : file.size === current.size;
  const reused = new Set<string>();
  for (const file of backup.files) {
    const place = joinPath(names.folders.backup.get(file.folderId || ''));
    const item = fileItem(file.id, file.name, file.size, place);
    const current = files.matched.get(file.id);
    if (!current) {
      const trashed = trashedFiles.find(
        (entry) =>
          !reused.has(entry.id) &&
          ((sameAccount && entry.id === file.id) || entry.name.normalize('NFC') === file.name) &&
          sameContent(file, entry),
      );
      if (trashed) reused.add(trashed.id);
      add.push({ ...item, trashedId: trashed?.id });
      continue;
    }
    if (current.id !== file.id) targets.files.set(file.id, current.id);
    const folderId = file.folderId && names.folders.backup.has(file.folderId) ? file.folderId : null;
    const contentChanged = !sameContent(file, current);
    const change = describe(
      item,
      current.id,
      [
        { field: 'title', now: current.name.normalize('NFC'), backup: file.name },
        { field: 'content', now: String(current.size), backup: String(file.size), same: !contentChanged },
        {
          field: 'place',
          now: joinPath(names.folders.now.get(current.folderId || '')),
          backup: place,
          same: folderId ? folders.get(folderId) === current.folderId : !names.folders.now.has(current.folderId || ''),
        },
        { field: 'top', now: flag(current.top), backup: flag(file.top) },
      ],
      { now: current.tags, backup: file.tags },
    );
    change.contentChanged = contentChanged;
    if (change.fields.length) changed.push(change);
  }

  // ---------- 图片与正文 ----------
  const located = new Map<string, { path: string; sources: Set<string> }>();
  for (const note of pictures)
    for (const [address, path] of Object.entries(note.images)) {
      const name = managedImageName(address);
      if (!name || !backup.has(path)) continue;
      if (!located.has(name)) located.set(name, { path, sources: new Set() });
      located.get(name)!.sources.add(address);
    }
  const images: RestorePlan['images'] = new Map();
  if (located.size)
    for (const image of await requests.checkImages([...located.keys()])) {
      const place = located.get(image.name);
      if (!place || !image.url) continue;
      for (const address of place.sources) targets.images.set(address, image.url);
      if (!image.ready) images.set(image.name, { path: place.path, url: image.url });
    }
  const rewritten: typeof noteChanges = [];
  for (const change of noteChanges) {
    if (!change.item.contentChanged) continue;
    const content = retargetContent(change.note.content, change.note.type, targets);
    if (content !== change.note.content && (await contentHash(content)) === change.current.hash)
      change.item.contentChanged = false;
    else rewritten.push(change);
  }
  if (rewritten.length) {
    const contents = await requests.readContents(rewritten.map(({ current }) => current));
    for (const { note, current, item } of rewritten) {
      const [now, before] = compareExcerpts(
        readableText(contents.get(current.id) || '', current.type),
        readableText(note.content, note.type),
      );
      item.fields.unshift('content');
      item.now.unshift({ field: 'content', parts: now });
      item.backup.unshift({ field: 'content', parts: before });
    }
  }
  changed.unshift(...noteChanges.filter(({ item }) => item.fields.length).map(({ item }) => item));

  // ---------- 账号里多出来的 ----------
  const missing = (kind: DataExportType, id: string, title: string) =>
    backup.missing.some((item) => item.kind === kind && (item.id === id || item.title === title));
  for (const note of inventory.notes)
    if (!restoredNotes.has(note.id) && !missing('notes', note.id, note.title))
      extra.push({
        key: keyOf('notes', note.id),
        kind: 'notes',
        id: note.id,
        title: note.title,
        place: notePlace(names.notes.now, note.id),
        format: note.type,
      });
  // 同一网址收藏过两次的旧书签，备份里有就不算多出来的。
  for (const bookmark of bookmarks.extra)
    if (!urls.has(bookmarkKey(bookmark.url)) && !missing('bookmarks', bookmark.id, bookmark.title))
      extra.push(bookmarkItem(bookmark.id, bookmark.title, bookmark.url));
  for (const file of files.extra)
    if (!missing('files', file.id, file.name))
      extra.push(fileItem(file.id, file.name, file.size, joinPath(names.folders.now.get(file.folderId || ''))));

  return {
    backup,
    inventory,
    total: backup.notes.length + uniqueBookmarks.length + backup.files.length,
    add,
    changed,
    extra: extra.filter((item) => covered.has(item.kind)),
    fresh: !inventory.notes.length && !inventory.bookmarks.length && !activeFiles.length,
    targets,
    images,
  };
}

export const RESTORE_KINDS = KINDS;
/** 需要上传到云空间的字节数；换下来的内容进回收站仍占空间，所以不抵扣。 */
export const uploadBytes = (add: AddItem[], changed: ChangedItem[]) =>
  [...add.filter((item) => !item.trashedId), ...changed.filter((item) => item.contentChanged)]
    .filter((item) => item.kind === 'files')
    .reduce((sum, item) => sum + (item.size || 0), 0);
