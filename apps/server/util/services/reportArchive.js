import pool from '../../db/index.js';
import { buildFileResourceHref } from '@lightnote/shared';
import { BYTES_PER_MB, getAccountedStorageBytes } from '../storageUsage.js';
import { getUserSpaceMb } from '../growth.js';
import { ensureRootCloudFolder } from './cloudFolderService.js';
import { createNote } from './noteService.js';
import { buildManagedCloudObjectKey, insertVerifiedCloudFile } from './managedCloudUploadService.js';
import { freezeCloudUpload, trackCloudUpload } from './cloudUploadFinalization.js';
import { putObjectBodyToObs } from '../obsClient.js';
import { syncCloudImageById } from '../imagePreview/references.js';

function archiveError(code, message, status = 400) {
  return Object.assign(new Error(message), { code, status });
}

const PNG_HEADER = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const PNG_END = Buffer.from('0000000049454e44ae426082', 'hex');

export function isReportCard(card, maxBytes) {
  return (
    Buffer.isBuffer(card) &&
    card.length >= 45 &&
    card.length <= maxBytes &&
    card.subarray(0, 16).equals(PNG_HEADER) &&
    card.subarray(-12).equals(PNG_END) &&
    card.readUInt32BE(16) === 1200 &&
    card.readUInt32BE(20) === 1920
  );
}

// 周报和年报共用图片发布、容量核算和账号锁，仅周报写入笔记。回执的身份与重放策略由各报告自己决定。
export async function saveReportBundle({
  userId,
  userRole,
  existing,
  card,
  filename,
  folderName,
  title,
  draft,
  period,
  linkLabel,
  readCurrent,
  replay,
  record,
}) {
  const quotaMB = await getUserSpaceMb(userId, userRole);
  let objectKey;
  let frozenUpload;
  if (!existing?.fileId) {
    const used = await getAccountedStorageBytes(pool, userId);
    if (used + card.length > quotaMB * BYTES_PER_MB) {
      throw archiveError('STORAGE_QUOTA_EXCEEDED', '云空间容量不足', 413);
    }
    objectKey = buildManagedCloudObjectKey(userId, filename);
    // 先生成受生命周期管理的对象，再持有账号行锁。事务回滚的副本由现有清理任务回收。
    await trackCloudUpload(pool, userId, objectKey);
    frozenUpload = await freezeCloudUpload(pool, userId, objectKey, {
      writePublishedObject: (key) => putObjectBodyToObs(key, card, 'image/png'),
    });
    if (frozenUpload.contentLength !== card.length)
      throw archiveError('REPORT_CARD_STORAGE', '图片保存失败，请重试', 503);
  }

  const connection = await pool.getConnection();
  const effects = [];
  let noteId = null;
  let fileId;
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    const [[owner]] = await connection.query('SELECT id FROM user WHERE id = ? LIMIT 1 FOR UPDATE', [userId]);
    if (!owner) throw archiveError('REPORT_OWNER_UNAVAILABLE', '账号不可用', 403);
    const current = await readCurrent(connection);
    const concurrentSave = replay(current);
    if (concurrentSave) {
      await connection.commit();
      return concurrentSave;
    }
    fileId = current?.fileId;
    if (!fileId) {
      if (!frozenUpload) throw archiveError('REPORT_CARD_CHANGED', '原图片已移除，请重试保存', 409);
      const folder = await ensureRootCloudFolder(connection, userId, folderName);
      const file = await insertVerifiedCloudFile(connection, {
        userId,
        objectKey,
        frozenUpload,
        fileName: filename,
        fileType: 'image/png',
        folderId: folder.id,
        quotaMB,
      });
      fileId = file.id;
      await syncCloudImageById(connection, fileId);
    }
    let directoryId = null;
    if (draft) {
      const [[parent]] = await connection.query(
        'SELECT id FROM note WHERE create_by = ? AND parent_id IS NULL AND del_flag = 0 AND title = ? ORDER BY create_time, id LIMIT 1',
        [userId, folderName],
      );
      const create = (note) =>
        createNote({
          userId,
          userRole,
          note: { type: 'markdown', ...note },
          suppressUserRewards: true,
          transactionConnection: connection,
          afterCommit: (effect) => effects.push(effect),
        });
      const directory = parent || (await create({ title: folderName }));
      directoryId = parent ? null : directory.id;
      const link = buildFileResourceHref(String(fileId));
      const note = await create({
        title,
        parentId: directory.id,
        content: `${period}\n\n${draft.trim()}\n\n[${linkLabel}](${link})`,
      });
      noteId = note.id;
    }
    await record(connection, { noteId, fileId, directoryId });
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
  for (const effect of effects) {
    try {
      await effect();
    } catch {
      console.warn('[报告归档] 提交后同步失败');
    }
  }
  return { noteId, fileId: String(fileId), replayed: false };
}
