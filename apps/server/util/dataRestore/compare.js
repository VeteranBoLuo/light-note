import pool from '../../db/index.js';
import { normalizeNoteType } from '@lightnote/shared';
import { backupAccount, backupFileVersion } from '../dataExport/restoreData.js';
import { getUserSpaceMb } from '../growth.js';
import { queryActiveInheritedNoteShares } from '../noteShareExposure.js';
import { BYTES_PER_MB, getAccountedStorageBytes } from '../storageUsage.js';
import { assertAccount, assertList, chunks, LIMIT, resolveNoteIds } from './shared.js';

const id = (value) => (value == null || value === '' ? null : String(value));
const treeNode = (row) => ({ id: String(row.id), name: row.name || '', parentId: id(row.parent_id) });

/** 账号当前资料的清单，供浏览器和备份逐项对比。只返回对比要用的字段，正文只给校验值。 */
export async function readRestoreInventory({ userId, userRole, account: rawAccount, noteIds: rawNoteIds }) {
  const account = assertAccount(rawAccount);
  const noteIds = assertList(rawNoteIds, LIMIT.noteIds).map(String);
  const [notes] = await pool.query(
    `SELECT id,title,type,parent_id,sort,is_top,revision,update_time,CHAR_LENGTH(COALESCE(content,'')) AS length,
      SHA2(COALESCE(content,''),256) AS hash FROM note WHERE create_by=? AND del_flag=0`,
    [userId],
  );
  const [bookmarks] = await pool.query(
    `SELECT b.id,b.name,b.url,b.description,b.is_top,s.bookmark_id IS NOT NULL AS archived
      FROM bookmark b LEFT JOIN bookmark_snapshot s
        ON s.bookmark_id=b.id AND s.user_id=b.user_id AND BINARY s.url=BINARY b.url AND s.content<>''
      WHERE b.user_id=? AND b.del_flag=0`,
    [userId],
  );
  // 回收站里的文件也要列出：内容还在时直接取回，不必重新上传。
  const [files] = await pool.query(
    'SELECT id,create_by,file_name,file_type,file_size,folder_id,obs_key,is_top,del_flag FROM files WHERE create_by=? AND del_flag IN (0,1)',
    [userId],
  );
  const [tags] = await pool.query('SELECT id,name,parent_id FROM tag WHERE user_id=? AND del_flag=0', [userId]);
  const [folders] = await pool.query('SELECT id,name,parent_id FROM folders WHERE create_by=? AND del_flag=0', [userId]);
  const [relations] = await pool.query(
    `SELECT r.resource_type,r.resource_id,r.tag_id FROM resource_tag_relations r JOIN tag t ON t.id=r.tag_id AND t.del_flag=0
      WHERE r.user_id=? AND r.resource_type IN ('note','bookmark','file')`,
    [userId],
  );
  const tagged = new Map();
  for (const { resource_type: type, resource_id: resourceId, tag_id: tagId } of relations) {
    const key = `${type}:${resourceId}`;
    if (!tagged.has(key)) tagged.set(key, []);
    tagged.get(key).push(String(tagId));
  }
  const tagsOf = (type, resourceId) => tagged.get(`${type}:${resourceId}`) || [];

  const shared = new Set();
  for (const ids of chunks(notes.map((note) => note.id), 1000))
    for (const share of await queryActiveInheritedNoteShares(pool, { userId, ancestorIds: ids })) shared.add(share.rootNoteId);
  const targets = await resolveNoteIds(pool, { userId, account, ids: noteIds });
  const [quotaMb, usedBytes] = await Promise.all([getUserSpaceMb(userId, userRole), getAccountedStorageBytes(pool, userId)]);
  return {
    sameAccount: account === backupAccount(userId),
    noteIds: Object.fromEntries([...targets].filter(([from, to]) => from !== to)),
    notes: notes.map((note) => ({
      id: String(note.id),
      title: note.title || '',
      type: normalizeNoteType(note.type || 'html'),
      parentId: id(note.parent_id),
      sort: Number(note.sort || 0),
      top: Boolean(Number(note.is_top)),
      revision: Math.max(1, Number(note.revision || 1)),
      updateTime: note.update_time,
      length: Number(note.length || 0),
      hash: note.hash,
      tags: tagsOf('note', note.id),
    })),
    bookmarks: bookmarks.map((bookmark) => ({
      id: String(bookmark.id),
      title: bookmark.name || '',
      url: bookmark.url || '',
      description: bookmark.description || '',
      top: Boolean(Number(bookmark.is_top)),
      archived: Boolean(Number(bookmark.archived)),
      tags: tagsOf('bookmark', bookmark.id),
    })),
    files: files.map((file) => ({
      id: String(file.id),
      name: file.file_name || '',
      size: Number(file.file_size || 0),
      folderId: id(file.folder_id),
      top: Boolean(Number(file.is_top)),
      version: backupFileVersion(file),
      trashed: Number(file.del_flag) === 1,
      tags: tagsOf('file', file.id),
    })),
    tags: tags.map(treeNode),
    folders: folders.map(treeNode),
    sharedNoteIds: [...shared],
    space: { quotaBytes: Number(quotaMb) * BYTES_PER_MB, usedBytes },
  };
}

/** 对照两边内容时才按需读取当前正文。 */
export async function readRestoreNoteContents({ userId, ids: rawIds }) {
  const ids = assertList(rawIds, LIMIT.contents).map(String);
  if (!ids.length) return [];
  const [rows] = await pool.query('SELECT id,content FROM note WHERE create_by=? AND del_flag=0 AND id IN (?)', [userId, ids]);
  return rows.map((row) => ({ id: String(row.id), content: row.content || '' }));
}
