import { vi } from 'vitest';
import type { DataRestoreInventory } from '@lightnote/shared/data-restore';
import type { Backup, BackupBookmark, BackupFile, BackupNote } from './backup';
import { contentHash } from './content';

/** 恢复相关测试共用的备份和账号资料。 */
export const note = (id: string, extra: Partial<BackupNote> = {}): BackupNote => ({
  id,
  title: id,
  type: 'markdown',
  content: `${id} 的正文`,
  parentId: null,
  sort: 0,
  top: false,
  tags: [],
  createTime: null,
  updateTime: '2026-12-20T02:00:00.000Z',
  images: {},
  ...extra,
});
export const bookmark = (id: string, extra: Partial<BackupBookmark> = {}): BackupBookmark => ({
  id,
  title: id,
  url: `https://${id}.example.com/`,
  description: '',
  sort: 0,
  top: false,
  tags: [],
  archive: null,
  createTime: null,
  ...extra,
});
export const file = (id: string, extra: Partial<BackupFile> = {}): BackupFile => ({
  id,
  name: `${id}.pdf`,
  type: 'application/pdf',
  size: 100,
  folderId: null,
  top: false,
  tags: [],
  path: `文件/${id}.pdf`,
  version: `v-${id}`,
  createTime: null,
  ...extra,
});
export const backup = (extra: Partial<Backup> = {}): Backup => ({
  createdAt: '2026-12-20T02:00:00.000Z',
  account: 'a'.repeat(64),
  types: ['notes', 'bookmarks', 'files'],
  notes: [],
  bookmarks: [],
  files: [],
  tags: [],
  folders: [],
  missing: [],
  read: async () => new Blob(),
  has: () => true,
  ...extra,
});
/** 账号里和备份完全一样的资料，再按需改动。 */
export async function same(source: Backup): Promise<DataRestoreInventory> {
  return {
    sameAccount: true,
    noteIds: {},
    notes: await Promise.all(
      source.notes.map(async (item) => ({
        id: item.id,
        title: item.title,
        type: item.type,
        parentId: item.parentId,
        sort: item.sort,
        top: item.top,
        revision: 3,
        updateTime: '2026-12-25T02:00:00.000Z',
        length: item.content.length,
        hash: await contentHash(item.content),
        tags: item.tags,
      })),
    ),
    bookmarks: source.bookmarks.map(({ id, title, url, description, top, tags }) => ({
      id,
      title,
      url,
      description,
      top,
      tags,
      archived: false,
    })),
    files: source.files.map(({ id, name, size, folderId, top, tags, version }) => ({
      id,
      name,
      size,
      folderId,
      top,
      tags,
      version: version!,
      trashed: false,
    })),
    tags: source.tags.map(({ id, name, parentId }) => ({ id, name, parentId })),
    folders: source.folders.map(({ id, name, parentId }) => ({ id, name, parentId })),
    sharedNoteIds: [],
    space: { quotaBytes: 1000, usedBytes: 0 },
  };
}
export const requests = (contents: Record<string, string> = {}) => ({
  checkImages: vi.fn(async (names: string[]) =>
    names.map((name) => ({ name, url: null as string | null, ready: true })),
  ),
  readContents: vi.fn(async () => new Map(Object.entries(contents))),
});
export const node = (id: string, name: string, parentId: string | null = null) => ({
  id,
  name,
  parentId,
  sort: 0,
  createTime: null,
});
