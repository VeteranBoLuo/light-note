import { withSearchName } from '@lightnote/shared/search-pinyin';
import { normalizeNoteType } from '@lightnote/shared';
import pool from '../../db/index.js';
import { purgeDocumentSourcesForCloudFiles } from '../aiDocument/service.js';
import { createIconBatch } from '../bookmarkIconBatchService.js';
import { requireBookmarkUrl } from '../bookmarkUrl.js';
import { NOTE_CONTENT_MAX_LENGTH, TAG_ICON_MAX_SVG_BYTES } from '../contentLimits.js';
import { transaction } from '../dataExport/service.js';
import { removeImageReferences, syncCloudImageById, syncNoteImageReferences } from '../imagePreview/references.js';
import { buildObjectKey } from '../obsClient.js';
import { invalidatePersonalKnowledgeCache } from '../personalKnowledgeSearch.js';
import { replaceResourceTagRelations, RESOURCE_TYPE } from '../resourceTags.js';
import { createBookmarkExactUrlHash } from '../services/bookmarkExactUrlService.js';
import { createBookmark, shouldResetBookmarkIcon } from '../services/bookmarkService.js';
import { softDeleteOwnedCloudFiles } from '../services/cloudFileDeletionService.js';
import { assertCloudFileDisplayName, uniqueCloudFileName } from '../services/cloudFileNameService.js';
import { assertOwnedCloudFolder } from '../services/cloudFolderAccess.js';
import { createOwnedCloudFolder, normalizeCloudFolderName } from '../services/cloudFolderTreeService.js';
import { confirmManagedCloudUpload } from '../services/managedCloudUploadService.js';
import {
  createNote,
  persistedNoteContent,
  registerNoteContentImages,
  snapshotOwnedNoteVersion,
} from '../services/noteService.js';
import { extractOwnedResourceRefs, syncNoteResourceRefs } from '../services/noteReferenceService.js';
import {
  deleteOwnedNoteSubtrees,
  loadOwnedNoteTree,
  moveOwnedNoteNode,
  resolveNoteDescendantIdsFromSnapshot,
  restoreOwnedNoteRow,
} from '../services/noteTreeService.js';
import { runResourceDeleteSideEffects, softDeleteResources } from '../services/resourceDeleteService.js';
import { createTag } from '../services/tagService.js';
import { MAX_NOTE_BATCH_ACTION_ITEMS } from '@lightnote/shared/resource-selection';
import {
  assertAccount,
  assertList,
  backupTime,
  chunks,
  LIMIT,
  optionalId,
  resolveNoteIds,
  restoredNoteKey,
  restoreEach,
  restoreError,
  text,
} from './shared.js';

const ARCHIVE_MAX_LENGTH = 200_000;
const ARCHIVE_SOURCES = new Set(['static_html', 'rendered_dom', 'browser_capture', 'manual']);
const flag = (value) => (value === true ? 1 : 0);

/** 恢复按账号串行：同名检查、排位和容量都以锁住账号后的最新状态为准。 */
const ownerTransaction = (userId, work) =>
  transaction(async (db) => {
    await db.query('SELECT id FROM user WHERE id=? FOR UPDATE', [userId]);
    return work(db);
  });

/** 标签可能在恢复途中被删掉；只写还在的，不因为一个标签让整项资料恢复失败。 */
async function setTags(db, { userId, tagIds, resourceType, resourceId }) {
  const requested = [...new Set((Array.isArray(tagIds) ? tagIds : []).slice(0, 100).map(String))];
  let owned = [];
  if (requested.length) {
    const [rows] = await db.query('SELECT id FROM tag WHERE user_id=? AND del_flag=0 AND id IN (?)', [userId, requested]);
    const existing = new Set(rows.map((row) => String(row.id)));
    owned = requested.filter((id) => existing.has(id));
  }
  await replaceResourceTagRelations(db, { tagIds: owned, resourceType, resourceId, userId });
}

// ---------- 标签和文件夹 ----------

function tagIcon(value) {
  const icon = text(value, TAG_ICON_MAX_SVG_BYTES * 2);
  return /^data:image\/svg\+xml[;,]/u.test(icon) || /^https:\/\//u.test(icon) ? icon : '';
}

/** 按上级在前的顺序建好缺少的标签和文件夹；同一位置已有同名的直接用。 */
export async function restoreStructure({ userId, tags = [], folders = [] }) {
  const created = new Map();
  const parentOf = (item) => {
    if (!item.parentKey) return optionalId(item.parentId);
    const parentId = created.get(String(item.parentKey));
    if (!parentId) throw restoreError('RESTORE_PARENT_MISSING');
    return parentId;
  };
  const tagResults = await restoreEach(assertList(tags, LIMIT.structure), async (item) => {
    const parentId = parentOf(item);
    const tag = await transaction((db) =>
      createTag({
        userId,
        name: text(item.name, 255),
        description: text(item.description, 500),
        iconUrl: tagIcon(item.icon),
        sort: item.sort,
        parentId,
        connection: db,
        existingIsSuccess: true,
      }),
    );
    created.set(item.id, String(tag.id));
    return { status: tag.isNew ? 'added' : 'unchanged', targetId: String(tag.id) };
  });
  created.clear();
  const folderResults = await restoreEach(assertList(folders, LIMIT.structure), async (item) => {
    const parentId = parentOf(item);
    const name = normalizeCloudFolderName(item.name);
    const [[existing]] = await pool.query(
      'SELECT id FROM folders WHERE create_by=? AND del_flag=0 AND parent_id<=>? AND name=? LIMIT 1',
      [userId, parentId, name],
    );
    const folder = existing || (await createOwnedCloudFolder({ userId, name, parentId }));
    created.set(item.id, String(folder.id));
    return { status: existing ? 'unchanged' : 'added', targetId: String(folder.id) };
  });
  return { tags: tagResults, folders: folderResults };
}

// ---------- 书签 ----------

async function restoreArchive(db, { userId, bookmarkId, url, archive }) {
  const content = text(archive?.content, ARCHIVE_MAX_LENGTH);
  if (!content) return;
  const [[current]] = await db.query(
    "SELECT bookmark_id FROM bookmark_snapshot WHERE bookmark_id=? AND BINARY url=BINARY ? AND content<>'' FOR UPDATE",
    [bookmarkId, url],
  );
  // 现在的存档可能更新、更完整；备份里的只用来补缺。
  if (current) return;
  const summary = text(archive.summary, 5000) || null;
  const createTime = backupTime(archive.createTime) || new Date();
  const updateTime = backupTime(archive.updateTime) || createTime;
  await db.query('REPLACE INTO bookmark_snapshot SET ?', [
    {
      bookmark_id: bookmarkId,
      user_id: userId,
      url,
      title: text(archive.title, 512),
      content,
      char_count: content.length,
      source: ARCHIVE_SOURCES.has(archive.source) ? archive.source : null,
      summary,
      summary_at: summary ? updateTime : null,
      create_time: createTime,
      update_time: updateTime,
    },
  ]);
}

async function restoreBookmark(db, { userId, item, needsIcon }) {
  const { canonicalUrl: url } = requireBookmarkUrl(text(item.url, 2048), { allowTextExtraction: false });
  const sameUrl = 'user_id=? AND url_exact_hash=? AND BINARY url=BINARY ?';
  const sameUrlValues = [userId, createBookmarkExactUrlHash(url), url];
  const targetId = optionalId(item.targetId);
  let row;
  if (targetId) {
    [[row]] = await db.query(
      'SELECT id,name,url,icon_url FROM bookmark WHERE id=? AND user_id=? AND del_flag=0 FOR UPDATE',
      [targetId, userId],
    );
    const [[taken]] = await db.query(`SELECT id FROM bookmark WHERE ${sameUrl} AND del_flag=0 AND id<>? LIMIT 1`, [
      ...sameUrlValues,
      targetId,
    ]);
    if (!row || taken) throw restoreError('RESTORE_CHANGED', 409);
  } else {
    // 网址一样就是同一个书签：还在用的不动，在回收站的取回来，都没有才新建。
    [[row]] = await db.query(
      `SELECT id,name,url,icon_url,del_flag FROM bookmark WHERE ${sameUrl} ORDER BY del_flag,deleted_at DESC LIMIT 1 FOR UPDATE`,
      sameUrlValues,
    );
    if (row && !Number(row.del_flag)) return { status: 'unchanged', targetId: String(row.id) };
  }
  const name = text(item.title, 255).trim() || row?.name || url;
  const id = row
    ? String(row.id)
    : (
        await createBookmark({
          userId,
          bookmark: { url, name },
          saveSnapshot: false,
          suppressUserRewards: true,
          suffixDuplicateName: true,
          transactionConnection: db,
          // 图标和搜索缓存在整批写完后统一处理。
          afterCommit: () => {},
        })
      ).id;
  const resetIcon = !row || shouldResetBookmarkIcon(row.url, url);
  const createTime = row ? null : backupTime(item.createTime);
  await db.query('UPDATE bookmark SET ? WHERE id=? AND user_id=?', [
    withSearchName(
      {
        // 和回收站恢复一样保留原来的名称，不给同名书签加序号。
        name,
        url,
        url_exact_hash: createBookmarkExactUrlHash(url),
        description: text(item.description, 255),
        is_top: flag(item.top),
        ...(resetIcon ? { icon_url: null, icon_checked_at: null } : {}),
        ...(targetId ? {} : { sort: Number.isSafeInteger(item.sort) ? item.sort : 0, del_flag: 0, deleted_at: null }),
        ...(createTime ? { create_time: createTime } : {}),
      },
      'name',
    ),
    id,
    userId,
  ]);
  if (resetIcon || !row.icon_url) needsIcon.push({ id, url });
  await setTags(db, { userId, tagIds: item.tagIds, resourceType: RESOURCE_TYPE.BOOKMARK, resourceId: id });
  await restoreArchive(db, { userId, bookmarkId: id, url, archive: item.archive });
  return { status: targetId ? 'replaced' : 'added', targetId: id };
}

export async function restoreBookmarks({ userId, items }) {
  const icons = [];
  const results = await restoreEach(assertList(items, LIMIT.bookmarks), async (item) => {
    const needsIcon = [];
    const result = await ownerTransaction(userId, (db) => restoreBookmark(db, { userId, item, needsIcon }));
    icons.push(...needsIcon);
    return result;
  });
  // 图标会在后台重新获取，排不上队也不影响已经恢复的书签。
  if (icons.length) await createIconBatch(userId, icons).catch(() => {});
  await invalidatePersonalKnowledgeCache(userId).catch(() => {});
  return results;
}

// ---------- 笔记 ----------

/** 正文、标题或类型不同才写；写之前先把现在的内容存成历史版本。 */
async function writeNoteContent(db, { userId, row, title, type, content }) {
  if (row.title === title && normalizeNoteType(row.type || 'html') === type && (row.content || '') === content) return false;
  const noteId = String(row.id);
  await snapshotOwnedNoteVersion(db, { userId, noteId, currentNote: row, reason: 'restore' });
  await db.query('UPDATE note SET ?,content=?,type=?,update_by=?,revision=revision+1 WHERE id=? AND create_by=?', [
    withSearchName({ title }, 'title'),
    content,
    type,
    userId,
    noteId,
    userId,
  ]);
  if (type !== 'drawing') await registerNoteContentImages(db, { userId, noteId, content });
  await syncNoteResourceRefs(db, { userId, noteId, refs: extractOwnedResourceRefs({ content, type }) });
  return true;
}

async function restoreNote(db, { userId, account, item, shareExposureAcknowledged }) {
  const ids = await resolveNoteIds(db, { userId, account, ids: [item.id] });
  const id = ids.get(item.id);
  const type = normalizeNoteType(item.type || 'html');
  if (!['html', 'markdown', 'drawing'].includes(type)) throw restoreError('INVALID_NOTE_TYPE');
  const title = text(item.title, 255).trim() || '未命名文档';
  if (typeof item.content !== 'string') throw restoreError('RESTORE_REQUEST_INVALID');
  const parentId = optionalId(item.parentId);
  // 放回备份里原来的前后两篇之间；它们不在了就按账号的新建位置放。
  const placement = {
    parentId,
    batchNoteIds: [optionalId(item.previousId), id, optionalId(item.nextId)].filter(Boolean),
    shareExposureAcknowledged,
  };
  const [[row]] = await db.query(
    'SELECT id,title,content,type,revision,parent_id,del_flag FROM note WHERE id=? AND create_by=? FOR UPDATE',
    [id, userId],
  );
  const active = row && !Number(row.del_flag);
  if (active && !item.replace) return { status: 'unchanged', targetId: id };
  if (active) {
    // 对比之后又编辑过的不覆盖，让用户重新对比。
    if (Number(item.revision) !== Math.max(1, Number(row.revision || 1))) throw restoreError('RESTORE_CHANGED', 409);
    if (optionalId(row.parent_id) !== parentId)
      await moveOwnedNoteNode(db, { userId, id, parentId, shareExposureAcknowledged });
  } else if (row) {
    await restoreOwnedNoteRow(db, { userId, id, ...placement });
  } else {
    await createNote({
      userId,
      note: { title, type, content: item.content, parentId },
      idempotencyKey: restoredNoteKey(userId, account, item.id),
      placementBatchNoteIds: placement.batchNoteIds,
      shareExposureAcknowledged,
      suppressUserRewards: true,
      transactionConnection: db,
      afterCommit: () => {},
    });
  }
  if (row) {
    const content = persistedNoteContent(type, item.content, 'data-restore');
    if (content.length > NOTE_CONTENT_MAX_LENGTH) throw restoreError('CONTENT_TOO_LONG', 413);
    await writeNoteContent(db, { userId, row, title, type, content });
  }
  await setTags(db, { userId, tagIds: item.tagIds, resourceType: RESOURCE_TYPE.NOTE, resourceId: id });
  await syncNoteImageReferences(db, id);
  const createTime = active ? null : backupTime(item.createTime);
  const updateTime = active ? null : backupTime(item.updateTime);
  await db.query(
    `UPDATE note SET is_top=?${createTime ? ',create_time=?' : ''},update_time=${updateTime ? '?' : 'update_time'}
      WHERE id=? AND create_by=?`,
    [flag(item.top), ...[createTime, updateTime].filter(Boolean), id, userId],
  );
  return { status: active ? 'replaced' : 'added', targetId: id };
}

export async function restoreNotes({ userId, account: rawAccount, items, shareExposureAcknowledged }) {
  const account = assertAccount(rawAccount);
  const results = await restoreEach(assertList(items, LIMIT.notes), (item) =>
    ownerTransaction(userId, (db) =>
      restoreNote(db, { userId, account, item, shareExposureAcknowledged: shareExposureAcknowledged === true }),
    ),
  );
  await invalidatePersonalKnowledgeCache(userId).catch(() => {});
  return results;
}

// ---------- 文件 ----------

/**
 * 换上备份里的内容，文件编号不变，笔记里的链接和分享继续有效；换下来的内容作为单独一条进回收站。
 * 刚上传的那条记录正好用来装换下来的内容。
 */
async function swapFileContent(db, { userId, targetId, uploadedId }) {
  const [rows] = await db.query('SELECT * FROM files WHERE id IN (?) AND create_by=? AND del_flag=0 ORDER BY id FOR UPDATE', [
    [targetId, uploadedId],
    userId,
  ]);
  const current = rows.find((row) => String(row.id) === targetId);
  const uploaded = rows.find((row) => String(row.id) === uploadedId);
  if (!current || !uploaded) throw restoreError('RESTORE_CHANGED', 409);
  const contentOf = (row) => ({
    obs_key: row.obs_key || buildObjectKey(userId, row.file_name),
    file_size: row.file_size,
    file_type: row.file_type,
    directory: row.directory,
  });
  await purgeDocumentSourcesForCloudFiles(db, userId, [targetId]);
  await removeImageReferences(db, 'cloud_file', [targetId, uploadedId]);
  await db.query('UPDATE files SET ? WHERE id=?', [contentOf(uploaded), targetId]);
  await db.query('UPDATE files SET ?,deleted_at=NOW() WHERE id=?', [
    withSearchName(
      { ...contentOf(current), file_name: current.file_name, folder_id: current.folder_id, create_time: current.create_time, del_flag: 1 },
      'file_name',
    ),
    uploadedId,
  ]);
  for (const [row, content] of [[current, uploaded], [uploaded, current]]) {
    const { obs_key: locator } = contentOf(content);
    await db.query(
      "UPDATE image_assets SET source_id=? WHERE owner_user_id=? AND source_type='cloud_file' AND source_locator=?",
      [String(row.id), userId, locator],
    );
  }
  await syncCloudImageById(db, uploadedId);
}

/**
 * 恢复一个文件。`objectKey` 是刚上传的内容；内容没变只改位置、标签时不需要上传。
 * `targetId` 是账号里要换掉的文件，`trashedId` 是回收站里内容相同、可以直接取回的文件。
 */
export async function restoreFile({ userId, userRole, objectKey, item }) {
  if (!item || typeof item !== 'object') throw restoreError('RESTORE_REQUEST_INVALID');
  const name = assertCloudFileDisplayName(text(item.name, 255).normalize('NFC').trim());
  const targetId = optionalId(item.targetId);
  const trashedId = optionalId(item.trashedId);
  if (!objectKey && !targetId && !trashedId) throw restoreError('RESTORE_REQUEST_INVALID');
  const uploaded = objectKey
    ? await confirmManagedCloudUpload({
        userId,
        userRole,
        objectKey,
        fileName: name,
        fileType: text(item.type, 100),
        suppressUserRewards: true,
      })
    : null;
  const id = targetId || trashedId || uploaded.fileId;
  const placed = ownerTransaction(userId, async (db) => {
    // 重试时内容可能已经换好，上传的对象会直接对应到目标文件。
    if (uploaded && uploaded.fileId !== id) await swapFileContent(db, { userId, targetId: id, uploadedId: uploaded.fileId });
    const [[row]] = await db.query(
      `SELECT id,file_name FROM files WHERE id=? AND create_by=? AND del_flag=${trashedId ? 1 : 0} FOR UPDATE`,
      [id, userId],
    );
    if (!row) throw restoreError('RESTORE_CHANGED', 409);
    // 数据库比较文件名不分大小写，只改大小写时不能把自己当成重名。
    const sameName = !trashedId && row.file_name.toLowerCase() === name.toLowerCase();
    const fileName = sameName ? name : await uniqueCloudFileName(db, userId, name, { includeDeleted: false });
    const createTime = targetId ? null : backupTime(item.createTime);
    await db.query("UPDATE files SET obs_key=COALESCE(NULLIF(obs_key,''),?),? WHERE id=? AND create_by=?", [
      buildObjectKey(userId, row.file_name),
      withSearchName(
        {
          file_name: fileName,
          folder_id: await assertOwnedCloudFolder(db, userId, item.folderId),
          is_top: flag(item.top),
          del_flag: 0,
          deleted_at: null,
          ...(createTime ? { create_time: createTime } : {}),
        },
        'file_name',
      ),
      id,
      userId,
    ]);
    await setTags(db, { userId, tagIds: item.tagIds, resourceType: RESOURCE_TYPE.FILE, resourceId: id });
    await syncCloudImageById(db, id);
  });
  await placed.catch(async (error) => {
    // 没放好的上传内容移到回收站，不在云空间里留下一份重复的；再试时会直接取回。
    if (uploaded && uploaded.fileId !== targetId)
      await transaction((db) => softDeleteOwnedCloudFiles(db, { userId, fileIds: [uploaded.fileId] })).catch(() => {});
    throw error;
  });
  return { id: text(String(item.id ?? ''), 255), status: targetId ? 'replaced' : 'added', targetId: id };
}

// ---------- 移到回收站 ----------

/** 只移走整棵都不在备份里的页面；下面还有要保留的子页面时，这一篇也留着。 */
function removableNoteRoots(snapshot, ids) {
  const extra = new Set(ids.filter((id) => snapshot.nodesById.has(id)));
  const descendants = new Map([...extra].map((id) => [id, resolveNoteDescendantIdsFromSnapshot(snapshot, id)]));
  const removable = new Set([...extra].filter((id) => descendants.get(id).every((child) => extra.has(child))));
  const roots = [...removable].filter((id) => !removable.has(snapshot.nodesById.get(id).effectiveParentId));
  return {
    roots: roots.map((id) => ({ id, expectedDescendantCount: descendants.get(id).length })),
    kept: extra.size - removable.size,
  };
}

/** 备份里没有的资料移到回收站，可以再取回；不做彻底删除。 */
export async function trashExtras({ userId, bookmarks = [], files = [], notes = [] }) {
  const lists = { bookmarks, files, notes };
  for (const kind of Object.keys(lists)) lists[kind] = assertList(lists[kind], LIMIT.noteIds).map(String);
  const trashed = { bookmarks: 0, files: 0, notes: 0 };
  for (const ids of chunks(lists.bookmarks, 200)) {
    const result = await transaction((db) =>
      softDeleteResources(db, { userId, items: ids.map((id) => ({ type: 'bookmark', id })) }),
    );
    trashed.bookmarks += result.affectedItemCount;
    await runResourceDeleteSideEffects(result.sideEffects);
  }
  for (const ids of chunks(lists.files, 200)) {
    const result = await transaction((db) => softDeleteOwnedCloudFiles(db, { userId, fileIds: ids }));
    trashed.files += Number(result?.deletedFileCount ?? result ?? 0);
  }
  let keptNotes = 0;
  if (lists.notes.length) {
    await ownerTransaction(userId, async (db) => {
      const { roots, kept } = removableNoteRoots(await loadOwnedNoteTree(userId, { db, lock: true }), lists.notes);
      keptNotes = kept;
      for (const items of chunks(roots, MAX_NOTE_BATCH_ACTION_ITEMS))
        trashed.notes += (await deleteOwnedNoteSubtrees(db, { userId, items })).deletedCount;
    });
    await invalidatePersonalKnowledgeCache(userId).catch(() => {});
  }
  return { trashed, keptNotes };
}
