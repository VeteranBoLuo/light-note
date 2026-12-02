import { setTimeout as delay } from 'node:timers/promises';
import pool from '../../db/index.js';
import { buildObjectKey } from '../obsClient.js';
import { purgeDocumentSourcesForCloudFiles } from '../aiDocument/service.js';
import { deferCloudImageDeletion, deleteUnmanagedObject } from '../imagePreview/cleanup.js';
import { stableAgentErrorCode } from '../agent/logSafety.js';
import { removeInboxRelations } from '../resourceInbox.js';
import { lockActiveUploadOwner, queueCloudObjectRetirement } from './cloudLegacyObjectLifecycle.js';
import { cloudObjectOwner } from './cloudObjectPublication.js';

const FILE_DELETE_BATCH_SIZE = 200;
const DEADLOCK_RETRY_LIMIT = 2;

function normalizeOwnedFileIds(fileIds) {
  if (!Array.isArray(fileIds)) return [];
  const ids = [];
  const seen = new Set();
  for (const value of fileIds) {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

function chunkItems(items, size = FILE_DELETE_BATCH_SIZE) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

/**
 * 在调用方事务中把当前用户的文件移入回收站。
 *
 * OBS 对象、标签等可恢复数据继续保留；待整理关系会移除，已生效的分享会撤销。
 * 该函数不自行开启/提交事务，便于单文件删除与整棵目录清空复用同一事实源。
 */
export async function softDeleteOwnedCloudFiles(connection, { userId, fileIds } = {}) {
  const ownerId = String(userId || '').trim();
  if (!connection?.query || !ownerId) throw new Error('FILE_DELETE_CONTEXT_INVALID: 文件删除上下文无效');
  const normalizedIds = normalizeOwnedFileIds(fileIds);
  let deletedFileCount = 0;

  for (const ids of chunkItems(normalizedIds)) {
    const placeholders = ids.map(() => '?').join(',');
    const [result] = await connection.query(
      `UPDATE files
          SET del_flag = 1, deleted_at = NOW()
        WHERE id IN (${placeholders})
          AND create_by = ?
          AND del_flag = 0`,
      [...ids, ownerId],
    );
    deletedFileCount += Number(result.affectedRows || 0);

    await removeInboxRelations(connection, {
      userId: ownerId,
      items: ids.map((fileId) => ({ resourceType: 'file', resourceId: String(fileId) })),
    });
    await connection.query(
      `UPDATE file_shares
          SET status = 'revoked', revoked_at = COALESCE(revoked_at, NOW()), update_time = NOW()
        WHERE file_id IN (${placeholders})
          AND owner_user_id = ?
          AND status = 'active'`,
      [...ids, ownerId],
    );
  }

  return { fileIds: normalizedIds, deletedFileCount };
}

async function cleanupHistoricalObjects(database, keys) {
  for (const key of keys) {
    try {
      // New publications use the owner namespace. Old keys can still be shared by existing file rows.
      const [files] = await database.query('SELECT id FROM files WHERE obs_key = ? LIMIT 1', [key]);
      if (!files.length) await deleteUnmanagedObject(key);
    } catch (error) {
      console.warn('[trash] historical object cleanup failed code=%s', stableAgentErrorCode(error));
    }
  }
}

export async function permanentlyDeleteOwnedCloudFiles({ userId, fileIds }, database = pool) {
  const ids = normalizeOwnedFileIds(fileIds);
  if (!ids.length) return 0;
  const placeholders = ids.map(() => '?').join(',');

  for (let attempt = 0; ; attempt += 1) {
    const connection = await database.getConnection();
    const historicalKeys = new Set();
    let deleted = 0;
    let committed = false;
    let stage = 'targets';
    try {
      await connection.beginTransaction();
      await lockActiveUploadOwner(connection, userId);
      const [files] = await connection.query(
        `SELECT id, obs_key, create_by, file_name, file_type, file_size FROM files
          WHERE id IN (${placeholders}) AND create_by = ? AND del_flag = 1
          ORDER BY id FOR UPDATE`,
        [...ids, userId],
      );
      if (files.length) {
        const targetIds = files.map(({ id }) => String(id));
        const targets = targetIds.map(() => '?').join(',');
        stage = 'relations';
        await connection.query(
          `DELETE FROM resource_tag_relations
            WHERE resource_type = 'file' AND user_id = ? AND resource_id IN (${targets})`,
          [userId, ...targetIds],
        );
        await removeInboxRelations(connection, {
          userId,
          items: targetIds.map((resourceId) => ({ resourceType: 'file', resourceId })),
        });
        await purgeDocumentSourcesForCloudFiles(connection, userId, targetIds);

        stage = 'object-retirement';
        const unmanagedFiles = await deferCloudImageDeletion(connection, files);
        const keys = new Set(unmanagedFiles.map((file) => file.obs_key || buildObjectKey(userId, file.file_name)));
        for (const key of keys) {
          const owner = cloudObjectOwner(key);
          if (owner === userId) await queueCloudObjectRetirement(connection, userId, key);
          else if (!owner) historicalKeys.add(key);
        }

        stage = 'files';
        const [result] = await connection.query(
          `DELETE FROM files WHERE id IN (${targets}) AND create_by = ? AND del_flag = 1`,
          [...targetIds, userId],
        );
        deleted = result.affectedRows;
      }
      stage = 'commit';
      await connection.commit();
      committed = true;
    } catch (error) {
      await connection.rollback().catch(() => {});
      const code = stableAgentErrorCode(error);
      const deadlock = code === 'ER_LOCK_DEADLOCK';
      const retry = deadlock && attempt < DEADLOCK_RETRY_LIMIT;
      console.warn('[trash] file delete code=%s stage=%s batch=%d attempt=%d retry=%s',
        code, stage, ids.length, attempt + 1, retry);
      if (!retry) {
        if (stage === 'commit' && !deadlock) {
          throw Object.assign(new Error('Cloud file deletion commit outcome is unknown', { cause: error }), {
            code: 'TRASH_DELETE_OUTCOME_UNKNOWN',
          });
        }
        throw error;
      }
    } finally {
      connection.release();
    }

    if (committed) {
      if (historicalKeys.size) void cleanupHistoricalObjects(database, historicalKeys);
      return deleted;
    }
    await delay(40 * 2 ** attempt + Math.floor(Math.random() * 30));
  }
}

export const __testing = { chunkItems, normalizeOwnedFileIds };
