import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import pool from '../../db/index.js';
import redisClient from '../redisClient.js';
import { buildObjectKey, createDownloadSignedUrl } from '../obsClient.js';
import { invalidatePersonalKnowledgeCache } from '../personalKnowledgeSearch.js';
import {
  createOwnedCloudFolder,
  listOwnedCloudFolders,
  moveOwnedCloudFolder,
  renameOwnedCloudFolder,
  resolveOwnedCloudFolderScope,
} from '../services/cloudFolderTreeService.js';
import { assertOwnedCloudFolder } from '../services/cloudFolderAccess.js';
import { softDeleteOwnedCloudFiles } from '../services/cloudFileDeletionService.js';
import { renameOwnedCloudFile, withPreparedCloudFileRename } from '../services/cloudFileRenameService.js';
import {
  abortManagedCloudUpload,
  confirmManagedCloudUpload,
  prepareManagedCloudUpload,
} from '../services/managedCloudUploadService.js';
import { AgentAccessError } from './grants.js';
import { cloudUrl, folderUrl, inTransaction, lightNoteUrl, unavailable } from './resources.js';

const UPLOAD_RECEIPT_SECONDS = 15 * 60;

async function readFile(userId, id) {
  const [[file]] = await pool.query(
    'SELECT id, file_name, file_type, file_size, folder_id, obs_key FROM files WHERE id = ? AND create_by = ? AND del_flag = 0',
    [id, userId],
  );
  if (!file) throw unavailable();
  return file;
}

export async function getCloudFile({ id }, { userId }) {
  const file = await readFile(userId, id);
  return {
    id: String(file.id),
    name: file.file_name,
    mimeType: file.file_type || 'application/octet-stream',
    sizeMb: Number(file.file_size || 0),
    folderId: file.folder_id == null ? null : String(file.folder_id),
    url: cloudUrl(file.id),
    downloadUrl: lightNoteUrl('/api/agent/v1/files/' + file.id + '/content'),
  };
}

export async function serveCloudFile(req, res) {
  const { userId } = req.agentAuthorization;
  const file = await readFile(userId, req.params.id);
  const objectKey = file.obs_key || buildObjectKey(userId, file.file_name);
  const { url } = createDownloadSignedUrl({ objectKey, expires: 60 });
  const controller = new AbortController();
  const disconnect = () => controller.abort();
  res.once('close', disconnect);
  try {
    const upstream = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10 * 60_000)]),
    });
    if (!upstream.ok || !upstream.body) {
      await upstream.body?.cancel();
      throw unavailable();
    }
    res.attachment(file.file_name);
    res.type('application/octet-stream');
    res.set('X-Content-Type-Options', 'nosniff');
    await pipeline(Readable.fromWeb(upstream.body), res);
  } finally {
    res.removeListener('close', disconnect);
  }
}

export async function renameFile({ id, name }, { userId }) {
  const result = await withPreparedCloudFileRename((preparation) =>
    inTransaction((connection) => renameOwnedCloudFile(connection, { userId, id, name, preparation })),
  );
  await Promise.allSettled([result.cleanup(), invalidatePersonalKnowledgeCache(userId)]);
  return getCloudFile({ id }, { userId });
}

export async function relocateOwnedFile({ id, folderId }, { userId }) {
  await inTransaction(async (connection) => {
    const target = await assertOwnedCloudFolder(connection, userId, folderId);
    const [result] = await connection.query(
      'UPDATE files SET folder_id = ? WHERE id = ? AND create_by = ? AND del_flag = 0',
      [target, id, userId],
    );
    if (!result.affectedRows) throw unavailable();
  });
  await invalidatePersonalKnowledgeCache(userId).catch(() => {});
}

export async function moveFile(input, grant) {
  await relocateOwnedFile(input, grant);
  return getCloudFile({ id: input.id }, grant);
}

export async function trashFile({ id }, { userId }) {
  const result = await inTransaction((connection) => softDeleteOwnedCloudFiles(connection, { userId, fileIds: [id] }));
  if (!result.deletedFileCount) throw unavailable();
  await invalidatePersonalKnowledgeCache(userId).catch(() => {});
  return { id, trashed: true };
}

export async function listFolders({ keyword, parentId, pageSize = 20, offset = 0 }, { userId }) {
  if (pageSize === -1 && offset !== 0) {
    throw new AgentAccessError('INVALID_ARGUMENTS', 400, '读取全部目录时 offset 应为 0。');
  }
  if (parentId != null) await resolveOwnedCloudFolderScope({ userId, folderId: parentId });
  const { items } = await listOwnedCloudFolders({ userId, filters: { name: keyword } });
  const selected = parentId === undefined ? items : items.filter((item) => item.parent_id === parentId);
  const pageItems = pageSize === -1 ? selected : selected.slice(offset, offset + pageSize);
  return {
    items: pageItems.map((item) => ({
      id: item.id,
      name: item.name,
      parentId: item.parent_id,
      path: item.full_path,
      fileCount: Number(item.direct_file_count || 0),
      url: folderUrl(item.id),
    })),
    nextOffset: pageSize !== -1 && selected.length > offset + pageSize ? offset + pageSize : null,
  };
}

export async function newFolder({ name, parentId, requestId }, { userId }) {
  const item = await createOwnedCloudFolder({ userId, name, parentId, idempotencyKey: requestId });
  return { id: item.id, url: folderUrl(item.id) };
}

export async function renameFolder({ id, name }, { userId }) {
  await renameOwnedCloudFolder({ userId, id, name });
  return { id, url: folderUrl(id) };
}

export async function moveFolder({ id, parentId }, { userId }) {
  await moveOwnedCloudFolder({ userId, id, parentId });
  return { id, url: folderUrl(id) };
}

function uploadKey(grant, requestId) {
  return 'agent:cloud-upload:' + grant.id + ':' + requestId;
}

function describeUpload(requestId, receipt, file) {
  return {
    uploadId: requestId,
    uploadUrl: receipt.uploadUrl,
    headers: receipt.headers,
    expiresAt: receipt.expiresAt,
    fileName: receipt.fileName,
    fileType: receipt.fileType,
    fileSize: file.fileSize,
  };
}

export async function prepareUpload({ requestId, ...file }, grant) {
  const key = uploadKey(grant, requestId);
  const signature = JSON.stringify([file.fileName, file.fileType, file.fileSize]);
  const existing = await redisClient.get(key);
  let receipt = existing ? JSON.parse(existing) : null;
  if (!receipt) {
    const expiresIn = grant.expiresAt === null
      ? UPLOAD_RECEIPT_SECONDS
      : Math.min(UPLOAD_RECEIPT_SECONDS, Math.floor((Date.parse(grant.expiresAt) - Date.now()) / 1000));
    if (expiresIn < 1) throw new AgentAccessError('AGENT_AUTH_INVALID', 401, '授权已到期。');
    const prepared = await prepareManagedCloudUpload({
      userId: grant.userId,
      userRole: grant.role,
      ...file,
      expiresIn,
    });
    const created = {
      ...prepared,
      fileName: prepared.filename,
      signature,
      expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    };
    let stored = false;
    try {
      stored = (await redisClient.set(key, JSON.stringify(created), { EX: expiresIn, NX: true })) === 'OK';
      receipt = stored ? created : JSON.parse(await redisClient.get(key));
    } finally {
      if (!stored)
        await abortManagedCloudUpload({ userId: grant.userId, objectKey: prepared.objectKey }).catch(() => {});
    }
  }
  if (!receipt || receipt.signature !== signature) {
    throw new AgentAccessError('UPLOAD_REQUEST_CONFLICT', 409, '请为不同文件使用新的 requestId。');
  }
  return describeUpload(requestId, receipt, file);
}

export async function completeUpload({ uploadId, folderId }, grant) {
  const value = await redisClient.get(uploadKey(grant, uploadId));
  if (!value) throw new AgentAccessError('UPLOAD_RECEIPT_EXPIRED', 404, '上传准备记录已失效，请重新准备上传。');
  const receipt = JSON.parse(value);
  const result = await confirmManagedCloudUpload({
    userId: grant.userId,
    userRole: grant.role,
    objectKey: receipt.objectKey,
    fileName: receipt.fileName,
    fileType: receipt.fileType,
    folderId,
  });
  return getCloudFile({ id: result.fileId }, grant);
}

export async function cancelUpload({ uploadId }, grant) {
  const value = await redisClient.get(uploadKey(grant, uploadId));
  if (!value) throw new AgentAccessError('UPLOAD_RECEIPT_EXPIRED', 404, '上传准备记录已失效。');
  const result = await abortManagedCloudUpload({ userId: grant.userId, objectKey: JSON.parse(value).objectKey });
  return { uploadId, cancelled: !result.alreadyConfirmed, alreadyConfirmed: result.alreadyConfirmed };
}
