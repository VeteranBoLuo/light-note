import { DATA_RESTORE_DIRECTORY, DATA_RESTORE_VERSION, type DataExportType } from '@lightnote/shared/data-export';
import { canReadZip, readZipEntries, readZipEntry, ZipError, type ZipEntry } from './zip';

interface BackupRecord {
  id: string;
  createTime: string | null;
}
export interface BackupTreeNode extends BackupRecord {
  name: string;
  parentId: string | null;
  sort: number;
  description?: string;
  icon?: string;
}
export interface BackupNote extends BackupRecord {
  title: string;
  type: string;
  content: string;
  parentId: string | null;
  sort: number;
  top: boolean;
  tags: string[];
  updateTime: string | null;
  /** 正文里的图片地址对应备份里的哪个文件。 */
  images: Record<string, string>;
}
export interface BackupBookmark extends BackupRecord {
  title: string;
  url: string;
  description: string;
  sort: number;
  top: boolean;
  tags: string[];
  archive: Record<string, unknown> | null;
}
export interface BackupFile extends BackupRecord {
  name: string;
  type: string;
  size: number;
  folderId: string | null;
  top: boolean;
  tags: string[];
  path: string;
  version?: string;
}
export interface Backup {
  createdAt: string;
  account: string;
  types: DataExportType[];
  notes: BackupNote[];
  bookmarks: BackupBookmark[];
  files: BackupFile[];
  tags: BackupTreeNode[];
  folders: BackupTreeNode[];
  /** 备份时没存上的资料；恢复成备份时的样子也不能把它们移走。 */
  missing: { kind: DataExportType; id: string; title: string }[];
  /** 解开备份里的一个文件。 */
  read(path: string, signal?: AbortSignal): Promise<Blob>;
  has(path: string): boolean;
}
export type BackupProblem = 'legacy' | 'unknown' | 'newer' | 'broken' | 'unsupported';
export type OpenedBackup = { backup: Backup } | { problem: BackupProblem };

// 清单都是文字，正常账号远小于这个大小；超出说明文件被改过。
const MAX_LIST_BYTES = 1024 * 1024 * 1024;
const TYPES: DataExportType[] = ['notes', 'bookmarks', 'files'];

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const id = (value: unknown) => (value == null || value === '' ? null : String(value));
const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
const base = (row: any) => ({ id: String(row.id), createTime: text(row.createTime) || null });

const PARSE: { [K in 'notes' | 'bookmarks' | 'files' | 'tags' | 'folders']: (row: any) => Backup[K][number] } = {
  notes: (row) => ({
    ...base(row),
    title: text(row.title),
    type: text(row.type) || 'html',
    content: text(row.content),
    parentId: id(row.parentId),
    sort: Number(row.sort) || 0,
    top: row.top === true,
    tags: list(row.tags),
    updateTime: text(row.updateTime) || null,
    images: row.images && typeof row.images === 'object' ? row.images : {},
  }),
  bookmarks: (row) => ({
    ...base(row),
    title: text(row.title),
    url: text(row.url),
    description: text(row.description),
    sort: Number(row.sort) || 0,
    top: row.top === true,
    tags: list(row.tags),
    archive: row.archive && typeof row.archive === 'object' ? row.archive : null,
  }),
  files: (row) => ({
    ...base(row),
    name: text(row.name).normalize('NFC'),
    type: text(row.type) || 'application/octet-stream',
    size: Number(row.size) || 0,
    folderId: id(row.folderId),
    top: row.top === true,
    tags: list(row.tags),
    path: text(row.path),
    version: text(row.version) || undefined,
  }),
  tags: treeNode,
  folders: treeNode,
};
function treeNode(row: any): BackupTreeNode {
  return {
    ...base(row),
    name: text(row.name),
    parentId: id(row.parentId),
    sort: Number(row.sort) || 0,
    description: text(row.description),
    icon: text(row.icon),
  };
}

/** 认出这是不是轻笺的备份；重新压缩时外面多套一层文件夹也能认。 */
export async function openBackup(source: Blob, signal?: AbortSignal): Promise<OpenedBackup> {
  if (!canReadZip()) return { problem: 'unsupported' };
  let entries: Map<string, ZipEntry>;
  try {
    entries = await readZipEntries(source);
  } catch (error) {
    if (error instanceof ZipError) return { problem: error.message === 'NOT_ZIP' ? 'unknown' : 'broken' };
    throw error;
  }
  const marker = `${DATA_RESTORE_DIRECTORY}/manifest.json`;
  const manifestPath = [...entries.keys()].find((name) => name === marker || name.endsWith(`/${marker}`));
  if (!manifestPath) {
    const legacy = [...entries.keys()].some((name) => /(?:^|\/)(?:笔记\/|书签\.xlsx$|文件\/)/u.test(name));
    return { problem: legacy ? 'legacy' : 'unknown' };
  }
  const root = manifestPath.slice(0, -marker.length);
  const entryOf = (path: string) => entries.get((root + path).normalize('NFC'));
  const read = (path: string, abort?: AbortSignal) => {
    const entry = entryOf(path);
    if (!entry) throw new ZipError('BROKEN');
    return readZipEntry(source, entry, abort);
  };
  async function records<K extends keyof typeof PARSE>(kind: K): Promise<Backup[K]> {
    const path = `${DATA_RESTORE_DIRECTORY}/${kind}.jsonl`;
    const entry = entryOf(path);
    if (!entry) return [] as unknown as Backup[K];
    if (entry.size > MAX_LIST_BYTES) throw new ZipError('BROKEN');
    const lines = (await (await read(path, signal)).text()).split('\n');
    const seen = new Set<string>();
    const rows: any[] = [];
    for (const line of lines) {
      if (!line) continue;
      const row = JSON.parse(line);
      if (!id(row?.id) || seen.has(String(row.id))) continue;
      seen.add(String(row.id));
      rows.push(PARSE[kind](row));
    }
    return rows as Backup[K];
  }
  try {
    const manifest = JSON.parse(await (await read(marker, signal)).text());
    if (manifest?.format !== 'lightnote-backup' || !/^[a-f0-9]{64}$/u.test(manifest.account))
      return { problem: 'unknown' };
    if (!(Number(manifest.version) <= DATA_RESTORE_VERSION)) return { problem: 'newer' };
    const files = await records('files');
    const stored = (file: BackupFile) => (file.name ? entryOf(file.path) : undefined);
    return {
      backup: {
        createdAt: text(manifest.createdAt),
        account: manifest.account,
        types: TYPES.filter((type) => list(manifest.types).includes(type)),
        notes: await records('notes'),
        bookmarks: await records('bookmarks'),
        // 旧文件记录的大小可能不准，以备份里实际存着的为准。
        files: files.flatMap((file) => {
          const entry = stored(file);
          return entry ? [{ ...file, size: entry.size }] : [];
        }),
        tags: await records('tags'),
        folders: await records('folders'),
        missing: [
          ...(Array.isArray(manifest.missing) ? manifest.missing : []).map((item: any) => ({
            kind: item?.kind,
            id: String(item?.id ?? ''),
            title: text(item?.title),
          })),
          ...files
            .filter((file) => !stored(file))
            .map((file) => ({ kind: 'files' as const, id: file.id, title: file.name })),
        ],
        read,
        has: (path) => Boolean(entryOf(path)),
      },
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof ZipError || error instanceof SyntaxError) return { problem: 'broken' };
    throw error;
  }
}
