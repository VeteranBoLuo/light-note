import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_RESTORE_DIRECTORY, DATA_RESTORE_VERSION } from '@lightnote/shared/data-export';
import { buildObjectKey } from '../obsClient.js';
import { cloudFileVersion } from '../services/cloudObjectPublication.js';
import { hash } from './storage.js';

const RESOURCE_TYPES = { notes: 'note', bookmarks: 'bookmark', files: 'file' };
// 只在写备份时读取，不参与资料版本比对：置顶、标签这类变化不该让一项资料备份失败。
const META_QUERIES = {
  notes: 'SELECT id,is_top,create_time,update_time FROM note WHERE create_by=? AND id IN (?)',
  bookmarks: `SELECT b.id,b.sort,b.is_top,b.create_time,s.title AS archive_title,s.summary AS archive_summary,
    s.source AS archive_source,s.create_time AS archive_create_time,s.update_time AS archive_update_time
    FROM bookmark b LEFT JOIN bookmark_snapshot s
      ON s.bookmark_id=b.id AND s.user_id=b.user_id AND BINARY s.url=BINARY b.url
    WHERE b.user_id=? AND b.id IN (?)`,
  files: 'SELECT id,create_by,file_name,file_type,file_size,obs_key,is_top,create_time FROM files WHERE create_by=? AND id IN (?)',
};
/** 备份属于哪个账号只留校验值，恢复时用来判断是不是同一个账号。 */
export const backupAccount = (owner) => hash(`lightnote-backup:${owner}`);
/** 文件原件换过内容时会变，编号和大小没变也能认出来；只写校验值，不带存储地址。 */
export const backupFileVersion = (file) =>
  cloudFileVersion(file, file.obs_key || buildObjectKey(file.create_by, file.file_name));
const itemKey = (kind, id) => `${kind}:${id}`;

/** 按一批备份项读取恢复时要还原、但可读文件里没有的信息。 */
export async function loadRestoreMeta(db, owner, items) {
  const result = new Map();
  for (const kind of Object.keys(META_QUERIES)) {
    const ids = items.filter((item) => item.kind === kind).map((item) => item.resource_id);
    if (!ids.length) continue;
    const [rows] = await db.query(META_QUERIES[kind], [owner, ids]);
    for (const row of rows) result.set(itemKey(kind, row.id), { ...row, tags: [] });
    const [relations] = await db.query(
      `SELECT r.resource_id,r.tag_id FROM resource_tag_relations r JOIN tag t ON t.id=r.tag_id AND t.del_flag=0
        WHERE r.user_id=? AND r.resource_type=? AND r.resource_id IN (?) ORDER BY t.sort,t.id`,
      [owner, RESOURCE_TYPES[kind], ids.map(String)],
    );
    for (const relation of relations) result.get(itemKey(kind, relation.resource_id))?.tags.push(relation.tag_id);
  }
  return { get: (item) => result.get(itemKey(item.kind, item.resource_id)) || { tags: [] } };
}

// 逐项列出允许写进备份包的字段；归属账号和存储地址等内部信息不外带。
export const restoreRecord = {
  notes: (row, meta, item, { readable = true, images = {} } = {}) => ({
    id: String(row.id),
    title: row.title,
    type: row.type,
    content: row.content,
    parentId: row.parent_id || null,
    sort: row.sort,
    top: Boolean(meta.is_top),
    tags: meta.tags,
    createTime: meta.create_time,
    updateTime: meta.update_time,
    path: readable ? item.path : null,
    images,
  }),
  bookmarks: (row, meta) => ({
    id: String(row.id),
    title: row.title,
    url: row.url,
    description: row.description,
    sort: meta.sort,
    top: Boolean(meta.is_top),
    tags: meta.tags,
    createTime: row.create_time,
    archive: row.content
      ? {
          title: meta.archive_title,
          content: row.content,
          summary: meta.archive_summary,
          source: meta.archive_source,
          createTime: meta.archive_create_time,
          updateTime: meta.archive_update_time,
        }
      : null,
  }),
  files: (row, meta, item, { sha256 }) => ({
    id: String(row.id),
    name: row.title,
    type: meta.file_type,
    size: Number(row.file_size),
    folderId: row.folder_id ? String(row.folder_id) : null,
    top: Boolean(meta.is_top),
    tags: meta.tags,
    createTime: meta.create_time,
    path: item.path,
    sha256,
    version: backupFileVersion(meta),
  }),
};

const TREE_QUERIES = {
  tags: 'SELECT id,name,description,icon_url,parent_id,sort,create_time FROM tag WHERE user_id=? AND del_flag=0 ORDER BY sort,id',
  folders: 'SELECT id,name,parent_id,sort,create_time FROM folders WHERE create_by=? AND del_flag=0 ORDER BY sort,id',
};
const treeRecord = (row) => ({
  id: String(row.id),
  name: row.name,
  parentId: row.parent_id ? String(row.parent_id) : null,
  sort: row.sort,
  description: row.description || undefined,
  icon: row.icon_url || undefined,
  createTime: row.create_time,
});

/**
 * 备份包里供「从备份恢复」读取的数据。
 * 可读文件会转格式、改链接，这里保存资料原文、标签、层级和置顶，每类一个文件，每行一条。
 */
export async function openRestoreData(work, { owner, options }) {
  const directory = path.join(work, DATA_RESTORE_DIRECTORY);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const files = new Map();
  const counts = {};
  const missing = [];
  async function append(kind, record) {
    if (!files.has(kind)) {
      files.set(kind, await fs.open(path.join(directory, `${kind}.jsonl`), 'w', 0o600));
      counts[kind] = 0;
    }
    await files.get(kind).appendFile(JSON.stringify(record) + '\n');
    counts[kind]++;
  }
  return {
    append,
    /** 没备份成功的也要记下：恢复时不能把它们当成“备份之后才新增”的资料移走。 */
    miss: (item, code) => missing.push({ kind: item.kind, id: String(item.resource_id), title: item.title, code }),
    /** 清单最后写，读到清单就说明前面的数据都写完了。 */
    async finish(db) {
      for (const kind of options.types.includes('files') ? ['tags', 'folders'] : ['tags']) {
        const [rows] = await db.query(TREE_QUERIES[kind], [owner]);
        for (const row of rows) await append(kind, treeRecord(row));
      }
      const manifest = {
        format: 'lightnote-backup',
        version: DATA_RESTORE_VERSION,
        createdAt: new Date().toISOString(),
        account: backupAccount(owner),
        types: options.types,
        includeImages: options.includeImages,
        counts,
        missing,
      };
      await fs.writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
    },
    async close() {
      for (const file of files.values()) await file.close();
      files.clear();
    },
  };
}
