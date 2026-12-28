import { DATA_RESTORE_LIMITS, type DataRestoreResult } from '@lightnote/shared/data-restore';
import type { DataExportType } from '@lightnote/shared/data-export';
import { DataRestoreError } from '@/api/dataRestoreApi';
import type * as Requests from '@/api/dataRestoreApi';
import type { BackupTreeNode } from './backup';
import { batchByLength, managedImageName, retargetContent } from './content';
import type { AddItem, ChangedItem, RestorePlan } from './plan';
import { ZipError } from './zip';

export type RestoreStep = DataExportType | 'trash';
export interface RestoreFailure {
  /** 对应清单里的一项，可以单独再试；图片和移到回收站没有对应项。 */
  key: string;
  kind: RestoreStep | 'image';
  title: string;
  code: string;
}
export interface RestoreResult {
  added: number;
  replaced: number;
  trashed: number;
  failures: RestoreFailure[];
  /** 断网时停在半路，后面的都没有执行。 */
  interrupted: boolean;
}
export interface RestoreJob {
  plan: RestorePlan;
  add: AddItem[];
  replace: ChangedItem[];
  /** 恢复成备份时的样子：还会移走多出来的资料。 */
  back: boolean;
  shareAcknowledged: boolean;
  signal: AbortSignal;
  onProgress(step: RestoreStep, done: number): void;
}
type Api = Pick<typeof Requests, 'restoreStructure' | 'restoreItems' | 'restoreFile' | 'uploadImages' | 'trashItems'>;

const FILE_CONCURRENCY = 3;

export async function runRestore(job: RestoreJob, api: Api): Promise<RestoreResult> {
  const { plan, signal } = job;
  const { backup, inventory, targets } = plan;
  const { account } = backup;
  const selected = [...job.add, ...job.replace];
  const picked = new Map(selected.map((item) => [item.key, item]));
  const replacing = new Map(job.replace.map((item) => [item.key, item]));
  const result: RestoreResult = { added: 0, replaced: 0, trashed: 0, failures: [], interrupted: false };
  const done = { notes: 0, bookmarks: 0, files: 0, trash: 0 };
  const settled = new Set<string>();

  function settle(step: DataExportType, key: string, outcome: Pick<DataRestoreResult, 'status' | 'code'>) {
    if (settled.has(key)) return;
    settled.add(key);
    job.onProgress(step, ++done[step]);
    if (outcome.status === 'failed')
      result.failures.push({ key, kind: step, title: picked.get(key)!.title, code: outcome.code || 'RESTORE_FAILED' });
    else if (replacing.has(key)) result.replaced++;
    else result.added++;
  }
  /** 一批失败只影响这一批；断网和主动停止要立即结束。 */
  async function attempt(step: DataExportType, keys: string[], work: () => Promise<DataRestoreResult[]>) {
    signal.throwIfAborted();
    try {
      const results = new Map((await work()).map((item) => [item.id, item]));
      for (const key of keys)
        settle(step, key, results.get(key.slice(key.indexOf(':') + 1)) || { status: 'failed', code: 'RESTORE_FAILED' });
      return results;
    } catch (error) {
      if (signal.aborted || (error instanceof DataRestoreError && error.offline)) throw error;
      const code = error instanceof ZipError ? 'BACKUP_BROKEN' : (error as DataRestoreError)?.code || 'RESTORE_FAILED';
      for (const key of keys) settle(step, key, { status: 'failed', code });
      return new Map<string, DataRestoreResult>();
    }
  }
  const mapped = (ids: string[], map: Map<string, string>) =>
    ids.map((id) => map.get(id)).filter((id): id is string => Boolean(id));

  // ---------- 标签和文件夹 ----------
  const notes = backup.notes.filter((note) => picked.has(`notes:${note.id}`));
  const bookmarks = backup.bookmarks.filter((bookmark) => picked.has(`bookmarks:${bookmark.id}`));
  const files = backup.files.filter((file) => picked.has(`files:${file.id}`));

  function lacking(nodes: BackupTreeNode[], map: Map<string, string>, used: Iterable<string>) {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const ordered = new Set<BackupTreeNode>();
    const include = (id: string, trail: Set<string>) => {
      const node = byId.get(id);
      if (!node || map.has(id) || trail.has(id)) return;
      trail.add(id);
      if (node.parentId) include(node.parentId, trail);
      ordered.add(node);
    };
    for (const id of used) include(id, new Set());
    return [...ordered];
  }
  const tagsUsed = [...notes, ...bookmarks, ...files].flatMap((item) => item.tags);
  const foldersUsed = files.map((file) => file.folderId || '');
  const all = (nodes: BackupTreeNode[]) => nodes.map((node) => node.id);
  // 空账号和回到备份都要还原整套标签和文件夹，包括暂时没有内容的。
  const complete = job.back || plan.fresh;
  const wantedTags = lacking(backup.tags, targets.tags, complete ? all(backup.tags) : tagsUsed);
  const wantedFolders = lacking(backup.folders, targets.folders, complete ? all(backup.folders) : foldersUsed);

  async function buildTree(kind: 'tags' | 'folders', nodes: BackupTreeNode[]) {
    const map = targets[kind];
    for (let index = 0; index < nodes.length; index += DATA_RESTORE_LIMITS.structure) {
      signal.throwIfAborted();
      const batch = nodes.slice(index, index + DATA_RESTORE_LIMITS.structure);
      const inBatch = new Set(batch.map((node) => node.id));
      const items = batch.map((node) => ({
        id: node.id,
        name: node.name,
        sort: node.sort,
        description: node.description,
        icon: node.icon,
        ...(node.parentId && inBatch.has(node.parentId)
          ? { parentKey: node.parentId }
          : { parentId: (node.parentId && map.get(node.parentId)) || null }),
      }));
      const created = await api.restoreStructure(kind === 'tags' ? items : [], kind === 'folders' ? items : [], signal);
      for (const item of created[kind]) if (item.targetId) map.set(item.id, item.targetId);
    }
  }

  try {
    await buildTree('tags', wantedTags);
    await buildTree('folders', wantedFolders);

    // ---------- 书签 ----------
    for (let index = 0; index < bookmarks.length; index += DATA_RESTORE_LIMITS.bookmarks) {
      const batch = bookmarks.slice(index, index + DATA_RESTORE_LIMITS.bookmarks);
      const results = await attempt(
        'bookmarks',
        batch.map((item) => `bookmarks:${item.id}`),
        () =>
          api.restoreItems(
            'bookmarks',
            account,
            batch.map(({ tags, ...item }) => ({
              ...item,
              tagIds: mapped(tags, targets.tags),
              targetId: replacing.get(`bookmarks:${item.id}`)?.targetId,
            })),
            {},
            signal,
          ),
      );
      for (const item of results.values())
        if (item.targetId && item.targetId !== item.id) targets.bookmarks.set(item.id, item.targetId);
    }

    // ---------- 文件 ----------
    const queue = [...files];
    const worker = async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const current = file;
        const key = `files:${current.id}`;
        const change = replacing.get(key);
        const trashedId = (picked.get(key) as AddItem).trashedId;
        const results = await attempt('files', [key], async () => {
          const upload = change ? change.contentChanged : !trashedId;
          const source = {
            name: current.name,
            size: current.size,
            type: current.type,
            lastModified: 0,
            read: async (abort?: AbortSignal) =>
              new File([await backup.read(current.path, abort)], current.name, { type: current.type }),
          };
          const item = {
            id: current.id,
            name: current.name,
            type: current.type,
            top: current.top,
            createTime: current.createTime,
            folderId: (current.folderId && targets.folders.get(current.folderId)) || null,
            tagIds: mapped(current.tags, targets.tags),
            targetId: change?.targetId,
            trashedId,
          };
          return [await api.restoreFile(item, upload ? source : null, signal)];
        });
        const targetId = results.get(current.id)?.targetId;
        if (targetId && targetId !== current.id) targets.files.set(current.id, targetId);
      }
    };
    // 一个停下时等其他几个也结束，避免停止后还有文件在写。
    const workers = await Promise.allSettled(Array.from({ length: Math.min(FILE_CONCURRENCY, queue.length) }, worker));
    for (const outcome of workers) if (outcome.status === 'rejected') throw outcome.reason;

    // ---------- 笔记里的图片 ----------
    const needed = new Map<string, { path: string; url: string }>();
    for (const note of notes)
      for (const address of Object.keys(note.images)) {
        const name = managedImageName(address);
        const image = name && plan.images.get(name);
        if (image) needed.set(name, image);
      }
    let pending: { name: string; blob: Blob }[] = [];
    const failImage = (name: string, code: string) => {
      result.failures.push({ key: '', kind: 'image', title: name, code });
      // 没传上去的图片保留原地址，不能换成打不开的新地址。
      for (const [address, url] of targets.images) if (url === needed.get(name)?.url) targets.images.delete(address);
    };
    const flushImages = async () => {
      const batch = pending;
      pending = [];
      if (!batch.length) return;
      let results: DataRestoreResult[];
      try {
        results = await api.uploadImages(account, batch, signal);
      } catch (error) {
        if (signal.aborted || !(error instanceof DataRestoreError) || error.offline) throw error;
        const { code } = error;
        results = batch.map((item) => ({ id: item.name, status: 'failed', code }));
      }
      for (const item of results) {
        if (item.status === 'failed') failImage(item.id, item.code || 'RESTORE_FAILED');
        else plan.images.delete(item.id);
      }
    };
    for (const [name, { path }] of needed) {
      signal.throwIfAborted();
      try {
        const blob = await backup.read(path, signal);
        const size = pending.reduce((sum, item) => sum + item.blob.size, 0);
        if (pending.length >= DATA_RESTORE_LIMITS.imageFiles || size + blob.size > DATA_RESTORE_LIMITS.imageBatchBytes)
          await flushImages();
        pending.push({ name, blob });
      } catch (error) {
        if (!(error instanceof ZipError)) throw error;
        failImage(name, 'BACKUP_BROKEN');
      }
    }
    await flushImages();

    // ---------- 笔记 ----------
    const present = new Set(inventory.notes.map((note) => note.id));
    const target = (id: string) => targets.notes.get(id) || id;
    const activeBefore = new Set(present);
    const inBackup = new Map(backup.notes.map((note) => [note.id, note]));
    /** 上级没有一起恢复时，放到最近的、账号里有的那一层。 */
    const parentOf = (parentId: string | null) => {
      const seen = new Set<string>();
      for (let id = parentId; id && !seen.has(id); id = inBackup.get(id)?.parentId ?? null) {
        if (present.has(target(id))) return target(id);
        seen.add(id);
      }
      return null;
    };
    const siblings = new Map<string | null, string[]>();
    for (const note of backup.notes) siblings.set(note.parentId, [...(siblings.get(note.parentId) || []), note.id]);
    const revisions = new Map(inventory.notes.map((note) => [note.id, note.revision]));
    const chosen = new Set(notes.map((note) => note.id));
    for (const batch of batchByLength(notes, (note) => note.content.length)) {
      const items = batch.map((note) => {
        const id = target(note.id);
        const group = siblings.get(note.parentId)!;
        const at = group.indexOf(note.id);
        const before = group
          .slice(0, at)
          .reverse()
          .find((other) => present.has(target(other)) || chosen.has(other));
        const after = group.slice(at + 1).find((other) => activeBefore.has(target(other)));
        const item = {
          id: note.id,
          title: note.title,
          type: note.type,
          content: retargetContent(note.content, note.type, targets),
          parentId: parentOf(note.parentId),
          previousId: before && target(before),
          nextId: after && target(after),
          top: note.top,
          tagIds: mapped(note.tags, targets.tags),
          createTime: note.createTime,
          updateTime: note.updateTime,
          ...(replacing.has(`notes:${note.id}`) ? { replace: true, revision: revisions.get(id) } : {}),
        };
        // 同一批里上级总排在前面，下级可以直接指向它。
        present.add(id);
        return item;
      });
      const results = await attempt(
        'notes',
        batch.map((note) => `notes:${note.id}`),
        () => api.restoreItems('notes', account, items, { shareExposureAcknowledged: job.shareAcknowledged }, signal),
      );
      for (const note of batch)
        if (!results.get(note.id)?.targetId && !activeBefore.has(target(note.id))) present.delete(target(note.id));
    }

    // ---------- 移到回收站 ----------
    if (job.back && plan.extra.length) {
      signal.throwIfAborted();
      const ids = (kind: DataExportType) => plan.extra.filter((item) => item.kind === kind).map((item) => item.id);
      const { trashed } = await api.trashItems(
        { notes: ids('notes'), bookmarks: ids('bookmarks'), files: ids('files') },
        signal,
      );
      result.trashed = trashed.notes + trashed.bookmarks + trashed.files;
      job.onProgress('trash', plan.extra.length);
    }
  } catch (error) {
    if (signal.aborted) throw error;
    result.interrupted = true;
    const code = (error as DataRestoreError)?.code || 'RESTORE_FAILED';
    for (const item of selected) if (!settled.has(item.key)) settle(item.kind, item.key, { status: 'failed', code });
    if (job.back && plan.extra.length) result.failures.push({ key: '', kind: 'trash', title: '', code });
  }
  return result;
}

/** 恢复后会出现在公开分享目录里的笔记数；大于 0 时要先让用户确认。 */
export function countExposedNotes(plan: RestorePlan, add: AddItem[], replace: ChangedItem[]) {
  const { inventory, backup, targets } = plan;
  if (!inventory.sharedNoteIds.length) return 0;
  const shared = new Set(inventory.sharedNoteIds);
  const current = new Map(inventory.notes.map((note) => [note.id, note]));
  const before = new Map(backup.notes.map((note) => [note.id, note]));
  const target = (id: string) => targets.notes.get(id) || id;
  const picked = new Set([...add, ...replace].filter((item) => item.kind === 'notes').map((item) => item.id));
  const currentlyShared = (id: string | null | undefined) => {
    const seen = new Set<string>();
    for (let at = id; at && !seen.has(at); at = current.get(at)?.parentId) {
      if (shared.has(at)) return true;
      seen.add(at);
    }
    return false;
  };
  const willBeShared = (id: string) => {
    const seen = new Set<string>();
    for (let at = before.get(id)?.parentId; at && !seen.has(at); at = before.get(at)?.parentId) {
      seen.add(at);
      if (shared.has(target(at))) return true;
      // 这一层维持现在的位置，往上按账号里现在的层级看。
      if (!picked.has(at) && current.has(target(at))) return currentlyShared(target(at));
    }
    return false;
  };
  return [...picked].filter((id) => willBeShared(id) && !currentlyShared(current.get(target(id))?.parentId)).length;
}
