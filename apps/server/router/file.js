import { withSearchName } from '@lightnote/shared/search-pinyin';
import { lockCloudObjectForPublication } from '../util/services/cloudObjectPublication.js';
import { cloudMultipartUploads } from '../util/services/cloudMultipartUploadService.js';
import { freezeCloudUpload, publishedUploadKey, trackCloudUpload } from '../util/services/cloudUploadFinalization.js';
import { assertOwnedCloudFolder } from '../util/services/cloudFolderAccess.js';
import {
  prepareLegacyCloudUpload,
  lockActiveUploadOwner,
  reserveLegacyUploadConfirmation,
  lockLegacyUploadForConfirmation,
} from '../util/services/cloudLegacyObjectLifecycle.js';
import { assertCloudFileDisplayName, uniqueCloudFileName } from '../util/services/cloudFileNameService.js';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { readOwnedCloudImage } from '../util/services/cloudImageReadService.js';
import { deleteUnmanagedObject } from '../util/imagePreview/cleanup.js';
import { previewDescriptor, hydrateImagePreviewStates } from '../util/imagePreview/service.js';
import { registerCloudImage, removeImageReferences } from '../util/imagePreview/references.js';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { L, resultData, snakeCaseKeys } from '../util/common.js';
import pool from '../db/index.js';
import { awardCreate, getUserSpaceMb } from '../util/growth.js';
import { ensureMeaningfulCreateEvent } from '../util/meaningfulActivity.js';
import {
  bucketBaseUrl,
  buildObjectKey,
  buildSignedDownloadUrl,
  createDownloadSignedUrl,
} from '../util/obsClient.js';
import {
  FILE_CATEGORY_ORDER,
  buildFileCategorySql,
  getFileExtension,
  resolveFileCategory,
} from '../util/fileCategory.js';
import * as fileHandle from '../router_handle/fileHandle.js';
import * as fileShareHandle from '../router_handle/fileShareHandle.js';
import * as filePreviewHandle from '../router_handle/filePreviewHandle.js';
import * as fileTextEditHandle from '../router_handle/fileTextEditHandle.js';
import { ensureNotVisitor, ensureUserOrAdminPolicy } from '../util/auth.js';
import { recordFirstOwnResource } from '../util/conversion.js';
import { attachPendingStatus, enqueueResources } from '../util/resourceInbox.js';
import { purgeDocumentSourcesForCloudFiles } from '../util/aiDocument/service.js';
import { stableAgentErrorCode } from '../util/agent/logSafety.js';
import { buildPagedResult, normalizeOptionalPagination } from '../util/pagination.js';
import { buildFileListOrderBy } from '../util/fileListSort.js';
import { resolveOwnedCloudFolderScope } from '../util/services/cloudFolderTreeService.js';
import { getCloudSpacePreference, saveCloudSpacePreference } from '../router_handle/cloudSpacePreferenceHandle.js';
import { localProcessingRateLimiter } from '../util/requestRateLimit.js';
import {
  BYTES_PER_MB,
  getAccountedStorageBytes,
  getActiveReplacementBytes,
  getProjectedStorageBytes,
  storageBytesToMb,
} from '../util/storageUsage.js';
import { getCloudStorageOverview } from '../util/services/cloudStorageOverviewService.js';
import {
  abortManagedCloudUpload,
  confirmManagedCloudUpload,
  prepareManagedCloudUpload,
} from '../util/services/managedCloudUploadService.js';
import { softDeleteOwnedCloudFiles } from '../util/services/cloudFileDeletionService.js';
import { processManagedUploadBatch } from '../util/services/managedCloudUploadBatchService.js';
const router = express.Router();
const fileShareAccessLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) =>
    res.send(
      resultData(
        { errorCode: 'SHARE_RATE_LIMITED' },
        429,
        L(req, '尝试次数过多，请稍后再试', 'Too many attempts. Try again later'),
      ),
    ),
});
const fileSharePreviewLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 240,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) =>
    res.send(
      resultData(
        { errorCode: 'SHARE_PREVIEW_RATE_LIMITED' },
        429,
        L(req, '预览请求过于频繁，请稍后重试', 'Too many preview requests. Try again later'),
      ),
    ),
});

function sendFileServerError(res, scene, error, message = '服务器暂时无法处理，请稍后重试') {
  console.error('[file] %s failed code=%s', scene, stableAgentErrorCode(error));
  return res.send(resultData(null, 500, message));
}

const formatFileRecord = (file) => {
  const category = resolveFileCategory({
    fileName: file.file_name,
    fileType: file.file_type,
  });

  return {
    id: file.id,
    isTop: Number(file.is_top) === 1,
    fileName: file.file_name,
    fileType: file.file_type,
    ext: getFileExtension(file.file_name),
    category,
    fileSize: file.file_size,
    imagePreview:
      category === 'image' || category === 'video' || ['mp3', 'pdf'].includes(getFileExtension(file.file_name))
        ? previewDescriptor('cloud_file', file.id)
        : null,
    fileUrl: file.obs_key ? buildSignedDownloadUrl(file.obs_key) : file.directory + file.file_name,
    uploadTime: file.create_time,
    folderId: file.folder_id,
    folderName: file.folderName,
    obsKey: file.obs_key,
    tags: Array.isArray(file.tags) ? file.tags : [],
  };
};

// ---- 云空间容量配额 ----
// 按用户真实成长等级下发，容量随 level 提升。曲线见 growth.js RANKS.spaceMb。
// 新用户(无成长账本)=Lv1 1024MB,满级 20480MB(20G)；正常区与回收站共享容量。
async function storageQuotaMB(user) {
  return await getUserSpaceMb(user?.id, user?.role);
}

function parseLegacyUploadName(value) {
  const fileName = String(value || '').trim();
  try {
    assertCloudFileDisplayName(fileName);
    return { fileName, validationError: null };
  } catch (error) {
    return {
      fileName: '',
      filename: '',
      fileSize: 0,
      validationError: fileName ? error.message.replace(/^[A-Z_]+:\s*/u, '') : '缺少文件名',
    };
  }
}

function summarizeIncomingFiles(files) {
  const sizeByName = new Map();
  for (const file of Array.isArray(files) ? files : []) {
    const fileName = String(file?.fileName || file?.filename || '').trim();
    const fileSize = Number(file?.fileSize ?? file?.file_size);
    if (!fileName || !Number.isFinite(fileSize) || fileSize < 0) continue;
    // 同一请求出现同名文件时最终只会保留最后一个，容量预判也按最终状态计算。
    sizeByName.set(fileName, fileSize);
  }
  return {
    fileNames: [...sizeByName.keys()],
    incomingBytes: [...sizeByName.values()].reduce((sum, size) => sum + size, 0),
  };
}

function storageQuotaError(req, { quotaMB, usedBytes, incomingBytes, replacementBytes }) {
  const projectedBytes = getProjectedStorageBytes({ usedBytes, incomingBytes, replacementBytes });
  const quotaBytes = Number(quotaMB) * BYTES_PER_MB;
  return resultData(
    {
      errorCode: 'STORAGE_QUOTA_EXCEEDED',
      quotaMB: Number(quotaMB),
      usedMB: storageBytesToMb(usedBytes),
      shortfallMB: storageBytesToMb(Math.max(0, projectedBytes - quotaBytes)),
    },
    413,
    L(
      req,
      `云空间容量不足（总容量 ${quotaMB}MB），回收站文件同样占用容量；请清理回收站、提升等级或兑换扩容包后重试`,
      `Cloud storage is full (${quotaMB} MB total). Files in Trash also count; empty Trash, level up, or redeem an expansion pack and try again.`,
    ),
  );
}

router.post('/uploadFiles', async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const userId = req.user.id;
    const { files } = req.body || {};

    if (!userId) {
      return res.send(resultData(null, 400, '缺少用户信息'));
    }

    if (!Array.isArray(files) || files.length === 0) {
      return res.send(resultData(null, 400, '没有上传文件'));
    }

    // 容量早拦:签发预签名 URL 前先按前端上报的 fileSize 拦一道,避免白传 OBS(无 size 时留给 /confirmUpload 权威拦)
    const preparedFiles = files.map((file) => ({
      ...file,
      ...parseLegacyUploadName(file?.fileName || file?.filename),
    }));
    const { fileNames, incomingBytes } = summarizeIncomingFiles(preparedFiles);
    if (incomingBytes > 0) {
      const [usedBytes, replacementBytes] = await Promise.all([
        getAccountedStorageBytes(pool, userId),
        getActiveReplacementBytes(pool, userId, fileNames),
      ]);
      const quotaMB = await storageQuotaMB(req.user);
      if (getProjectedStorageBytes({ usedBytes, incomingBytes, replacementBytes }) > quotaMB * BYTES_PER_MB) {
        return res.send(storageQuotaError(req, { quotaMB, usedBytes, incomingBytes, replacementBytes }));
      }
    }

    const results = await Promise.all(
      preparedFiles.map(async (file) => {
        const fileName = file.fileName;
        const fileType = file?.fileType || file?.mimetype || 'application/octet-stream';

        if (file.validationError) return { filename: '', status: '处理失败', error: file.validationError };

        let signed;
        try {
          signed = await prepareLegacyCloudUpload({ userId, fileName, fileType });
        } catch (error) {
          if (
            ['FILE_UPLOAD_OBJECT_BUSY', 'UPLOAD_OWNER_INACTIVE', 'FOLDER_ID_INVALID', 'FOLDER_NOT_FOUND'].includes(
              error.code,
            )
          )
            return { filename: fileName, status: '处理失败', error: error.message };
          throw error;
        }
        const { url, headers, expiresIn, objectKey } = signed;

        return {
          filename: fileName,
          fileType,
          objectKey,
          uploadUrl: url,
          headers,
          expiresIn,
        };
      }),
    );

    res.send(resultData(results));
  } catch (e) {
    return sendFileServerError(res, 'prepare-upload', e);
  }
});

// 笔记等需要“创建新文件”的入口使用托管单文件上传：随机对象键与展示名解耦，
// 同名只自动改名，不覆盖旧文件记录，避免破坏已经保存的资源引用。
router.post('/managedUploadBatch', async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    return res.send(await processManagedUploadBatch(req));
  } catch (error) {
    return sendFileServerError(res, 'managed-upload-batch', error);
  }
});

router.post('/prepareManagedUpload', async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const data = await prepareManagedCloudUpload({
      userId: req.user?.id,
      userRole: req.user?.role,
      fileName: req.body?.fileName,
      fileType: req.body?.fileType,
      fileSize: req.body?.fileSize,
    });
    return res.send(resultData(data));
  } catch (error) {
    if (error?.code) {
      return res.send(resultData(error.details || { errorCode: error.code }, error.httpStatus || 400, error.message));
    }
    return sendFileServerError(res, 'prepare-managed-upload', error);
  }
});

router.post('/confirmManagedUpload', async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const data = await confirmManagedCloudUpload({
      userId: req.user?.id,
      userRole: req.user?.role,
      objectKey: req.body?.objectKey,
      fileName: req.body?.fileName,
      fileType: req.body?.fileType,
      folderId: req.body?.folderId,
      addToInbox: req.body?.addToInbox === true,
      inboxSource: req.body?.inboxSource || 'quick_capture',
      request: req,
    });
    return res.send(resultData(data));
  } catch (error) {
    if (error?.code) {
      return res.send(resultData(error.details || { errorCode: error.code }, error.httpStatus || 400, error.message));
    }
    return sendFileServerError(res, 'confirm-managed-upload', error);
  }
});

router.post('/abortManagedUpload', async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const data = await abortManagedCloudUpload({ userId: req.user?.id, objectKey: req.body?.objectKey });
    return res.send(resultData(data));
  } catch (error) {
    if (error?.code) return res.send(resultData({ errorCode: error.code }, 400, error.message));
    return sendFileServerError(res, 'abort-managed-upload', error);
  }
});

// 前端直传 OBS 成功后回调此接口，将文件信息写入数据库
function sendMultipartFailure(req, res, error) {
  const status = Number(error.status) || 503;
  const code = /^(MULTIPART_|STORAGE_QUOTA_|FOLDER_)/u.test(error.code || '') ? error.code : 'MULTIPART_UNAVAILABLE';
  return res.send(
    resultData(
      { errorCode: code, retryAfter: status === 429 ? 2 : 0, shortfallMB: Number(error.shortfallMB || 0) },
      status,
      L(
        req,
        status === 413 ? '云空间容量不足，请清理或扩容后重试' : '大文件上传暂未完成，请重试；若会话已过期，请重新上传',
        status === 413
          ? 'Cloud storage is full. Free space or expand your quota and retry.'
          : 'Large file upload is incomplete. Retry, or upload again if the session expired.',
      ),
    ),
  );
}
for (const [path, method] of [
  ['/initMultipartUpload', 'initialize'],
  ['/signMultipartParts', 'signParts'],
  ['/multipartUploadStatus', 'status'],
  ['/completeMultipartUpload', 'complete'],
  ['/abortMultipartUpload', 'abort'],
])
  router.post(path, async (req, res) => {
    if (!ensureNotVisitor(req, res)) return;
    try {
      const data = await cloudMultipartUploads[method]({ ...req.body, userId: req.user.id, userRole: req.user.role });
      return res.send(resultData(data));
    } catch (error) {
      return sendMultipartFailure(req, res, error);
    }
  });

router.post('/confirmUpload', async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  let connection;
  const supersededObjectKeys = new Set();
  let transactionStarted = false;
  try {
    const userId = req.user.id;
    const { files, folderId, addToInbox = false, inboxSource = 'quick_capture' } = req.body || {};

    if (!userId) {
      return res.send(resultData(null, 400, '缺少用户信息'));
    }

    if (!Array.isArray(files) || files.length === 0) {
      return res.send(resultData(null, 400, '没有上传文件'));
    }

    // 浏览器直传完成后以 OBS 元数据为准，客户端 fileSize 只用于签名阶段的提前提示，不能作为最终容量依据。
    const reservedFiles = await Promise.all(
      files.map(async (file) => {
        const keepBoth = file?.keepBoth === true;
        if (file?.multipartSessionId) {
          const reserved = await cloudMultipartUploads.reserveConfirmation({
            userId,
            sessionId: file.multipartSessionId,
            folderId,
          });
          return { ...reserved, keepBoth };
        }
        const parsedName = parseLegacyUploadName(file?.fileName);
        if (parsedName.validationError) return parsedName;
        const { fileName } = parsedName;
        const { generation, objectKey } = await reserveLegacyUploadConfirmation({
          userId,
          fileName,
          objectKey: file.objectKey,
        });
        return { fileType: file.fileType, fileName, objectKey, generation, keepBoth };
      }),
    );

    if (reservedFiles.every((file) => !file.fileName)) {
      return res.send(
        resultData(
          reservedFiles.map((file) => ({
            filename: '',
            status: '处理失败',
            error: file.validationError || '缺少文件名',
          })),
        ),
      );
    }

    const reservedKeys = reservedFiles.filter((file) => file.fileName).map((file) => file.objectKey);
    if (new Set(reservedKeys).size !== reservedKeys.length) {
      throw Object.assign(new Error('同一批次不能重复确认同一个上传对象'), {
        code: 'UPLOAD_DUPLICATE_OBJECT',
        status: 400,
      });
    }
    const verifiedFiles = await Promise.all(
      reservedFiles.map(async (file) => {
        if (!file.fileName) return file;
        if (file.confirmedFile) return { ...file, confirmedBeforeFreeze: true };
        const publicationKey = file.publicationKey || publishedUploadKey(userId, file.objectKey);
        const [confirmed] = await pool.query(
          'SELECT id, file_name, del_flag FROM files WHERE create_by = ? AND obs_key IN (?, ?) LIMIT 1',
          [userId, file.objectKey, publicationKey],
        );
        // 已入库文件不依赖暂存对象继续存活；账号事务内仍复核当前记录。
        if (confirmed.length) return { ...file, publicationKey, confirmedBeforeFreeze: true };
        if (file.multipartSessionId) return cloudMultipartUploads.verifyPublication(userId, file);
        await trackCloudUpload(pool, userId, file.objectKey);
        const frozen = await freezeCloudUpload(pool, userId, file.objectKey);
        return { ...file, publicationKey: frozen.objectKey, fileSize: frozen.contentLength };
      }),
    );
    connection = await pool.getConnection();
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    transactionStarted = true;
    // 与 AI“保存到云空间”共用账号行锁，串行化同一账号的选名、覆盖和容量核算。
    // 否则普通直传与 AI 保存并发时，即使 OBS 对象键互不冲突，也可能写出两条同名文件记录。
    await lockActiveUploadOwner(connection, userId);

    for (const file of verifiedFiles) {
      if (file.multipartSessionId)
        await cloudMultipartUploads.lockForPublication(connection, userId, file.multipartSessionId);
      if (file.fileName && file.generation)
        await lockLegacyUploadForConfirmation(connection, userId, file.fileName, file.generation);
    }

    // The owner lock serializes publication. Replays return the original identity,
    // even if it was renamed or moved after the first successful confirmation.
    for (const file of verifiedFiles) {
      if (!file.fileName) continue;
      const [rows] = file.confirmedFile
        ? await connection.query('SELECT id,file_name,del_flag FROM files WHERE id=? AND create_by=? FOR UPDATE', [
            file.confirmedFile.id,
            userId,
          ])
        : await connection.query(
            'SELECT id, file_name, del_flag FROM files WHERE create_by = ? AND obs_key IN (?, ?) LIMIT 1 FOR UPDATE',
            [userId, file.objectKey, file.publicationKey || publishedUploadKey(userId, file.objectKey)],
          );
      if (rows.length) {
        if (Number(rows[0].del_flag) === 1) {
          throw Object.assign(new Error('文件已在回收站，请先恢复'), { code: 'UPLOAD_FILE_TRASHED', status: 409 });
        }
        file.confirmed = rows[0];
        continue;
      }
      if (file.confirmedBeforeFreeze) {
        throw Object.assign(new Error('原文件状态已变化，请重新上传'), { code: 'UPLOAD_OBJECT_RETIRED', status: 409 });
      }
      await lockCloudObjectForPublication(connection, userId, file.objectKey);
      await lockCloudObjectForPublication(connection, userId, file.publicationKey);
    }

    const targetFolderId = verifiedFiles.some((file) => file.fileName && !file.confirmed)
      ? await assertOwnedCloudFolder(connection, userId, folderId)
      : null;

    // 容量强校验（权威）：正常文件与回收站文件共享容量，同名覆盖只计算新旧差额。
    const newFiles = verifiedFiles.filter((file) => file.fileName && !file.confirmed);
    const uploadBatchNames = new Set(newFiles.map((file) => file.fileName));
    const { fileNames, incomingBytes: replaceableBytes } = summarizeIncomingFiles(newFiles.filter((file) => !file.keepBoth));
    const keptBytes = newFiles.reduce((bytes, file) => bytes + (file.keepBoth ? Number(file.fileSize || 0) : 0), 0);
    const incomingBytes = replaceableBytes + keptBytes;
    if (incomingBytes > 0) {
      const usedBytes = await getAccountedStorageBytes(connection, userId);
      const replacementBytes = await getActiveReplacementBytes(connection, userId, fileNames);
      const quotaMB = await storageQuotaMB(req.user);
      if (getProjectedStorageBytes({ usedBytes, incomingBytes, replacementBytes }) > quotaMB * BYTES_PER_MB) {
        await connection.rollback();
        transactionStarted = false;
        // 早退触发下方 finally 的 connection.release(),不重复释放
        return res.send(storageQuotaError(req, { quotaMB, usedBytes, incomingBytes, replacementBytes }));
      }
    }

    const results = [];

    for (const file of verifiedFiles) {
      const fileType = file.fileType || 'application/octet-stream';
      const fileSize = file.fileSize || 0;

      if (!file.fileName) {
        results.push({ filename: '', status: '处理失败', error: file.validationError || '缺少文件名' });
        continue;
      }

      if (file.confirmed) {
        if (file.multipartSessionId)
          await cloudMultipartUploads.markConfirmed(connection, userId, file.multipartSessionId, file.confirmed.id);
        results.push({
          filename: file.confirmed.file_name,
          status: '已上传',
          fileId: file.confirmed.id,
          alreadyConfirmed: true,
        });
        continue;
      }
      const objectKey = file.publicationKey;
      const directory = `${bucketBaseUrl}/files/${userId}/`;
      // 预检后可能新占名，数据库也可能把大小写不同的名字视为相同。
      const fileName = file.keepBoth
        ? await uniqueCloudFileName(connection, userId, file.fileName, { includeDeleted: false, uploadBatchNames })
        : file.fileName;
      const [existingRows] = file.keepBoth
        ? [[]]
        : await connection.query('SELECT * FROM files WHERE create_by = ? AND file_name = ? AND del_flag = 0', [
            userId,
            fileName,
          ]);

      const fileInfo = {
        create_by: userId,
        file_name: fileName,
        file_type: fileType,
        file_size: fileSize,
        directory,
        obs_key: objectKey,
        folder_id: targetFolderId,
      };

      if (existingRows.length > 0) {
        const existingObjectKey = existingRows[0].obs_key || buildObjectKey(userId, existingRows[0].file_name);
        // AI 保存使用随机对象键；普通同名上传覆盖数据库记录后，提交成功再清理被替换的旧对象。
        if (existingObjectKey && existingObjectKey !== objectKey) supersededObjectKeys.add(existingObjectKey);
        await purgeDocumentSourcesForCloudFiles(connection, userId, [existingRows[0].id]);
        await removeImageReferences(connection, 'cloud_file', [existingRows[0].id]);
      }

      let fileId;
      if (existingRows.length) {
        fileId = existingRows[0].id;
        await connection.query('UPDATE files SET ? WHERE id = ? AND create_by = ?', [
          withSearchName(snakeCaseKeys(fileInfo), 'file_name'),
          fileId,
          userId,
        ]);
      } else {
        const [insertResult] = await connection.query('INSERT INTO files SET ?', [
          withSearchName(snakeCaseKeys(fileInfo), 'file_name'),
        ]);
        fileId = insertResult.insertId;
      }
      await registerCloudImage(connection, { ...fileInfo, id: fileId });
      if (file.multipartSessionId)
        await cloudMultipartUploads.markConfirmed(connection, userId, file.multipartSessionId, fileId);

      if (addToInbox === true) {
        await enqueueResources(connection, {
          userId,
          items: [{ resourceType: 'file', resourceId: String(fileId) }],
          source: inboxSource,
        });
      }

      results.push({
        filename: fileName,
        status: existingRows.length > 0 ? '已覆盖' : '已上传',
        fileId,
      });
    }

    await connection.commit();
    transactionStarted = false;
    connection?.release();
    connection = null;
    if (supersededObjectKeys.size) {
      const cleanupKeys = [...supersededObjectKeys];
      const cleanupResults = await Promise.allSettled(cleanupKeys.map((objectKey) => deleteUnmanagedObject(objectKey)));
      cleanupResults.forEach((result) => {
        if (result.status === 'rejected') {
          console.warn('[file] superseded object cleanup failed code=%s', stableAgentErrorCode(result.reason));
        }
      });
    }
    const newlyCreatedFiles = results.filter((result) => result.status === '已上传' && !result.alreadyConfirmed);
    // C5 即时任务事实必须在响应前落库；经验仍是提交后的旁路，失败不反向影响文件上传。
    if (!req.suppressUserRewards) {
      await Promise.allSettled(
        newlyCreatedFiles.map((result) => ensureMeaningfulCreateEvent(req.user.id, 'file', result.fileId)),
      );
    }
    res.send(resultData(results));
    recordFirstOwnResource(req, 'file'); // 激活里程碑:首次自建文件(直传回调写库成功)
    if (!req.suppressUserRewards) {
      newlyCreatedFiles.forEach((result) => {
        void awardCreate(req.user.id, 'file', result.fileId, { userRole: req.user.role }).catch((error) =>
          console.warn('[growth] 上传文件奖励发放失败 code=%s', stableAgentErrorCode(error)),
        );
      });
    }
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    if (String(error.code || '').startsWith('MULTIPART_')) return sendMultipartFailure(req, res, error);
    if (
      [
        'FILE_UPLOAD_OBJECT_BUSY',
        'UPLOAD_OWNER_INACTIVE',
        'FOLDER_ID_INVALID',
        'FOLDER_NOT_FOUND',
        'UPLOAD_BUSY',
        'UPLOAD_FILE_TRASHED',
        'UPLOAD_OBJECT_RETIRED',
        'UPLOAD_DUPLICATE_OBJECT',
      ].includes(error.code)
    )
      return res.send(resultData(null, error.status || 409, error.message));
    return sendFileServerError(res, 'confirm-upload', error);
  } finally {
    connection?.release();
    connection = null;
  }
});

// Explicit desired state makes retries idempotent; never mutate file contents or timestamps.
router.post('/setFilePin', async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  const { id, isTop } = req.body || {};
  if (!['string', 'number'].includes(typeof id) || !/^[1-9]\d*$/.test(String(id || '')) || typeof isTop !== 'boolean') {
    return res.send(resultData(null, 400, L(req, '置顶参数无效', 'Invalid pin parameters')));
  }
  try {
    const [result] = await pool.query('UPDATE files SET is_top = ? WHERE id = ? AND create_by = ? AND del_flag = 0', [
      isTop ? 1 : 0,
      String(id),
      req.user.id,
    ]);
    if (!result.affectedRows) {
      const [rows] = await pool.query('SELECT id FROM files WHERE id = ? AND create_by = ? AND del_flag = 0', [
        String(id),
        req.user.id,
      ]);
      if (!rows.length) return res.send(resultData(null, 404, L(req, '文件不存在或无权访问', 'File not found')));
    }
    return res.send(resultData({ id: String(id), isTop }, 200));
  } catch {
    return res.send(
      resultData(null, 500, L(req, '置顶状态更新失败，请稍后重试', 'Could not update pin. Try again later.')),
    );
  }
});

router.get('/preferences', getCloudSpacePreference);
router.post('/preferences', saveCloudSpacePreference);

// 查询文件列表：主云空间显式分页；标签配置等旧调用未传 pageSize 时保持原数组结构。
router.post('/queryFiles', async (req, res) => {
  try {
    const userId = req.user.id;
    const { filters = {} } = req.body;
    const pagination = normalizeOptionalPagination(req.body);
    const pendingOnly = filters.pendingOnly === true;
    const where = ['files.create_by = ?', 'files.del_flag = 0'];
    const params = [userId];
    const categorySql = buildFileCategorySql();

    if (
      filters.folderId !== undefined &&
      filters.folderId !== null &&
      filters.folderId !== '' &&
      filters.folderId !== 'all'
    ) {
      if (filters.includeDescendants === true) {
        const folderIds = await resolveOwnedCloudFolderScope({
          userId,
          folderId: filters.folderId,
          includeDescendants: true,
        });
        where.push(`files.folder_id IN (${folderIds.map(() => '?').join(',')})`);
        params.push(...folderIds);
      } else {
        where.push('files.folder_id = ?');
        params.push(filters.folderId);
      }
    }
    if (filters.tagId) {
      where.push(`
        EXISTS (
          SELECT 1
          FROM resource_tag_relations ftr_filter
          WHERE ftr_filter.resource_type = 'file'
            AND ftr_filter.resource_id = files.id
            AND ftr_filter.tag_id = ?
        )
      `);
      params.push(filters.tagId);
    }
    const fileName = String(filters.fileName || '')
      .trim()
      .slice(0, 255);
    if (fileName) {
      where.push('files.file_name LIKE ?');
      params.push(`%${fileName}%`);
    }

    if (filters.category !== undefined && filters.category !== null) {
      const categoryFilters = Array.isArray(filters.category)
        ? [...new Set(filters.category.filter((item) => FILE_CATEGORY_ORDER.includes(item)))]
        : [];
      if (categoryFilters.length === 0) {
        where.push('1 = 0');
      } else if (categoryFilters.length < FILE_CATEGORY_ORDER.length) {
        where.push(`${categorySql} IN (${categoryFilters.map(() => '?').join(', ')})`);
        params.push(...categoryFilters);
      }
    }

    if (pendingOnly) {
      where.push("pending.user_id = ? AND pending.resource_type = 'file' AND pending.status = 'pending'");
      params.push(userId);
    }

    // 先走待整理关系的账号索引，再按文件主键查找；字符串复核防止数值转换匹配到其他资源 ID。
    const fromSql = pendingOnly
      ? `FROM resource_inbox pending STRAIGHT_JOIN files
           ON files.id = CAST(pending.resource_id AS SIGNED)
          AND pending.resource_id = CAST(files.id AS CHAR CHARACTER SET utf8) COLLATE utf8_general_ci`
      : 'FROM files';
    const whereSql = where.join(' AND ');
    const orderBy = buildFileListOrderBy(req.body?.sort);
    let sql = `SELECT files.*, folders.name AS folderName,
        (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', t.id, 'name', t.name))
         FROM resource_tag_relations r
         INNER JOIN tag t ON r.tag_id = t.id
         WHERE r.resource_type = 'file' AND r.resource_id = files.id AND t.del_flag = 0
        ) AS tags
       ${fromSql}
       LEFT JOIN folders ON files.folder_id = folders.id AND folders.create_by = files.create_by AND folders.del_flag = 0
       WHERE ${whereSql}
       ORDER BY ${orderBy}`;
    const listParams = [...params];
    if (pagination.enabled) {
      sql += ' LIMIT ? OFFSET ?';
      listParams.push(pagination.pageSize, pagination.offset);
    }

    const [listQueryResult, totalQueryResult] = await Promise.all([
      pool.query(sql, listParams),
      pagination.enabled
        ? pool.query(`SELECT COUNT(*) AS total ${fromSql} WHERE ${whereSql}`, params)
        : Promise.resolve([[]]),
    ]);
    const [files] = listQueryResult;
    const formattedFiles = files.map(formatFileRecord);
    formattedFiles.forEach((file) => {
      file.tags =
        file.tags && Array.isArray(file.tags) && file.tags.every((tag) => tag && tag.id !== null) ? file.tags : [];
    });

    try {
      await attachPendingStatus(pool, { userId, resourceType: 'file', items: formattedFiles });
    } catch (error) {
      console.warn('[待整理角标] 文件状态回填失败(忽略) code=%s', String(error?.code || 'INBOX_STATUS_FAILED'));
    }

    await hydrateImagePreviewStates(formattedFiles, userId);
    if (!pagination.enabled) {
      return res.send(resultData(formattedFiles));
    }

    const total = Number(totalQueryResult?.[0]?.[0]?.total || 0);
    return res.send(resultData(buildPagedResult(formattedFiles, total, pagination)));
  } catch (error) {
    if (['FOLDER_NOT_FOUND', 'FOLDER_ID_INVALID'].includes(error?.code))
      return res.send(resultData({ code: error.code }, error.status, '文件夹不存在或无权限 / Folder unavailable'));
    return sendFileServerError(res, 'query-files', error);
  }
});

// 后端：/downloadFileById 接口
// Stable private URL for images copied into a user's knowledge library.
router.get('/image/:id', async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  if (req.adminContext) return res.sendStatus(403);
  try {
    const image = await readOwnedCloudImage({ user: req.user, id: req.params.id });
    if (!image) return res.sendStatus(404);
    const upstream = await fetch(image.url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!upstream.ok || !upstream.body) return res.sendStatus(404);
    res.type(image.contentType);
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch {
    if (!res.headersSent) res.sendStatus(404);
    else res.destroy();
  }
});

router.post('/downloadFileById', async (req, res) => {
  try {
    const { id } = req.body;

    // 查询文件信息
    const sql = 'SELECT * FROM files WHERE id = ?';
    const [results] = await pool.query(sql, [id]);

    if (results.length === 0) {
      return res.send(resultData(null, 404, '文件未找到'));
    }

    const file = results[0];
    // 分享下载统一走独立 file_shares 生命周期；这里仅允许本人或 root，避免撤销后旧 files.share_token 绕过。
    const uid = req.user?.id;
    const canAccess = (uid && uid === file.create_by) || req.user?.role === 'root';
    if (!canAccess) {
      return res.send(resultData(null, 403, '无权访问该文件'));
    }
    const objectKey = file.obs_key || buildObjectKey(file.create_by, file.file_name);
    const { url, expiresIn } = createDownloadSignedUrl({ objectKey, expires: 600, fileName: file.file_name });

    if (!url) {
      return res.send(resultData(null, 500, '获取下载链接失败'));
    }

    res.send(
      resultData({
        downloadUrl: url,
        fileName: file.file_name,
        fileType: file.file_type,
        category: resolveFileCategory({
          fileName: file.file_name,
          fileType: file.file_type,
        }),
        fileSize: file.file_size,
        expiresIn,
      }),
    );
  } catch (error) {
    return sendFileServerError(res, 'download-file', error); // 设置状态码为500
  }
});

// 软删除文件（移入回收站，OBS 对象保留）
router.post('/deleteFileById', async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  const connection = await pool.getConnection();
  try {
    let { id, ids } = req.body;
    let fileIds = [];

    if (ids && Array.isArray(ids)) {
      fileIds = ids;
    } else if (id) {
      fileIds = [id];
    } else {
      return res.send(resultData(null, 400, '缺少文件ID'));
    }

    if (fileIds.length === 0) {
      return res.send(resultData(null, 400, '文件ID列表为空'));
    }

    const userId = req.user.id;
    await connection.beginTransaction();
    const { fileIds: deletedIds, deletedFileCount } = await softDeleteOwnedCloudFiles(connection, {
      userId,
      fileIds,
    });
    await connection.commit();
    res.send(resultData({ deletedIds, count: deletedFileCount }, 200, '删除成功'));
  } catch (e) {
    await connection.rollback();
    return sendFileServerError(res, 'delete-file', e);
  } finally {
    connection.release();
  }
});

// 检查文件名是否已存在（用于上传前预检）
router.post('/checkFileNames', async (req, res) => {
  try {
    const userId = req.user.id;
    const { fileNames } = req.body;
    if (!Array.isArray(fileNames) || fileNames.length === 0) {
      return res.send(resultData([], 200));
    }
    // 原判断最终使用 JS 精确匹配；字符串输入可直接复用必须返回的全名称集合。
    // 非字符串仍走原 SQL，保留旧接口对这些输入的转换或失败行为。
    let matchedRows;
    if (!fileNames.every((name) => typeof name === 'string')) {
      const placeholders = fileNames.map(() => '?').join(',');
      [matchedRows] = await pool.query(
        `SELECT file_name FROM files WHERE create_by = ? AND file_name IN (${placeholders}) AND del_flag = 0`,
        [userId, ...fileNames],
      );
    }
    const [allRows] = await pool.query(`SELECT file_name FROM files WHERE create_by = ? AND del_flag = 0`, [userId]);
    const allNames = allRows.map((r) => r.file_name);
    const existingNames = new Set(matchedRows ? matchedRows.map((r) => r.file_name) : allNames);
    const result = fileNames.map((name) => ({
      fileName: name,
      exists: existingNames.has(name),
    }));
    res.send(resultData({ check: result, allNames }, 200));
  } catch (e) {
    return sendFileServerError(res, 'check-file-names', e, '检查文件名失败，请稍后重试');
  }
});

// 查询某个人下的文件的总共大小（单位MB）
router.post('/queryTotalFileSize', async (req, res) => {
  try {
    const usage = await getCloudStorageOverview(req.user.id, req.user.role);
    res.send(
      resultData({
        totalSizeMB: storageBytesToMb(usage.usedBytes),
        activeSizeMB: storageBytesToMb(usage.activeBytes),
        trashSizeMB: storageBytesToMb(usage.trashBytes),
        quotaMB: usage.quotaMB,
        sharedWithTrash: usage.sharedWithTrash,
      }),
    );
  } catch (error) {
    // 处理错误
    return sendFileServerError(res, 'query-total-size', error);
  }
});

router.post('/updateFile', fileHandle.updateFile);
router.post('/getFileInfo', fileHandle.getFileInfo);
router.post('/text-edit/open', fileTextEditHandle.requireTextEditorOwner, localProcessingRateLimiter, fileTextEditHandle.openTextEdit);
router.post(
  '/text-edit/overwrite',
  fileTextEditHandle.requireTextEditorOwner,
  localProcessingRateLimiter,
  fileTextEditHandle.parseTextEditBytes,
  fileTextEditHandle.overwriteTextFile,
);
// 已打开的旧客户端收到关闭信号后回到原图链路，不再准备派生任务。
router.post('/image-previews/prepare', (_req, res) => res.send({ status: 200, data: { enabled: false, items: [] } }));
router.post('/preview/resolve', filePreviewHandle.resolveOwnedFilePreview);
router.post('/preview/temporary-image', localProcessingRateLimiter, filePreviewHandle.renderOwnedTemporaryImagePreview);
router.post('/preview/prepare', localProcessingRateLimiter, (req, res) => {
  if (!ensureUserOrAdminPolicy(req, res, ['content_write'])) return;
  return filePreviewHandle.prepareOwnedFilePreview(req, res);
});
router.post('/preview/archive', filePreviewHandle.listOwnedArchivePreview);
router.post('/share/create', (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  return fileShareHandle.createFileShare(req, res);
});
router.post('/share/list', (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  return fileShareHandle.listFileShares(req, res);
});
router.post('/share/revoke', (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  return fileShareHandle.revokeFileShare(req, res);
});
router.post('/share/delete', (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  return fileShareHandle.deleteFileShare(req, res);
});
router.post('/share/clear-inactive', (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  return fileShareHandle.clearInactiveFileShares(req, res);
});
router.post('/share/expiry', (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  return fileShareHandle.updateFileShareExpiry(req, res);
});
router.post('/share/rotate', (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  return fileShareHandle.rotateFileShare(req, res);
});
router.post('/share/resolve', fileShareAccessLimiter, fileShareHandle.resolveFileShare);
router.post('/share/download', fileShareAccessLimiter, fileShareHandle.downloadFileShare);
router.post('/share/preview/prepare', fileShareAccessLimiter, fileShareHandle.prepareFileSharePreview);
router.post('/share/preview/resolve', fileSharePreviewLimiter, fileShareHandle.resolveFileSharePreview);
router.post('/share/preview/archive', fileSharePreviewLimiter, fileShareHandle.listFileShareArchivePreview);

router.post('/queryFolder', fileHandle.queryFolder);
router.post('/addFolder', fileHandle.addFolder);
router.post('/ensureFolder', fileHandle.ensureFolder);
router.post('/associateFile', fileHandle.associateFile);
router.post('/updateFolder', fileHandle.updateFolder);
router.post('/moveFolder', fileHandle.moveFolder);
router.post('/deleteFolder', fileHandle.deleteFolder);
router.post('/clearFolderFiles', fileHandle.clearFolderFiles);
router.post('/getFileTags', fileHandle.getFileTags);
router.post('/updateFileTags', fileHandle.updateFileTags);

export default router;
