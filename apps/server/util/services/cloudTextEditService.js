import { createHash } from 'node:crypto';
import { CLOUD_TEXT_EDIT_MAX_BYTES } from '@lightnote/shared/cloud-upload';
import { resolveFilePreviewType } from '@lightnote/shared/file-category';
import pool from '../../db/index.js';
import { purgeDocumentSourcesForCloudFiles } from '../aiDocument/service.js';
import { getUserSpaceMb } from '../growth.js';
import { registerCloudImage, removeImageReferences } from '../imagePreview/references.js';
import { bucketBaseUrl, buildObjectKey, getBoundedObjectBufferFromObs, putObjectBodyToObs } from '../obsClient.js';
import { BYTES_PER_MB, getAccountedStorageBytes, getProjectedStorageBytes } from '../storageUsage.js';
import { lockActiveUploadOwner, queueCloudObjectRetirement } from './cloudLegacyObjectLifecycle.js';
import { cloudFileVersion, cloudObjectOwner, lockCloudObjectForPublication } from './cloudObjectPublication.js';
import { freezeCloudUpload, publishedUploadKey, trackCloudUpload } from './cloudUploadFinalization.js';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const utf8Bom = Buffer.from([0xef, 0xbb, 0xbf]);

function editError(code, status) {
  return Object.assign(new Error(code), { code, status });
}

function fileId(value) {
  const id = typeof value === 'number' ? String(value) : value;
  if (typeof id !== 'string' || !/^[1-9]\d{0,19}$/u.test(id)) throw editError('CLOUD_TEXT_EDIT_INVALID', 400);
  return id;
}

function sourceKey(file) {
  return file.obs_key || buildObjectKey(file.create_by, file.file_name);
}

function editVersion(file) {
  return cloudFileVersion(file, sourceKey(file));
}

async function readOwnedTextFile(db, userId, id, lock = false) {
  const [[file]] = await db.query(
    `SELECT id, create_by, file_name, file_type, file_size, folder_id, obs_key
       FROM files WHERE id = ? AND create_by = ? AND del_flag = 0${lock ? ' FOR UPDATE' : ''}`,
    [id, userId],
  );
  if (!file || cloudObjectOwner(sourceKey(file)) !== String(userId)) throw editError('CLOUD_TEXT_EDIT_NOT_FOUND', 404);
  if (resolveFilePreviewType({ fileName: file.file_name, fileType: file.file_type }) !== 'text')
    throw editError('CLOUD_TEXT_EDIT_FORMAT', 400);
  if (Number(file.file_size) > CLOUD_TEXT_EDIT_MAX_BYTES) throw editError('CLOUD_TEXT_EDIT_SIZE', 413);
  return file;
}

function decodeText(bytes) {
  if (!Buffer.isBuffer(bytes)) throw editError('CLOUD_TEXT_EDIT_INVALID', 400);
  if (bytes.length > CLOUD_TEXT_EDIT_MAX_BYTES) throw editError('CLOUD_TEXT_EDIT_SIZE', 413);
  if (bytes.includes(0)) throw editError('CLOUD_TEXT_EDIT_ENCODING', 400);

  const bom = bytes.subarray(0, utf8Bom.length).equals(utf8Bom);
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      bom ? bytes.subarray(utf8Bom.length) : bytes,
    );
  } catch {
    throw editError('CLOUD_TEXT_EDIT_ENCODING', 400);
  }

  const newline = /\r\n|\r|\n/u.exec(text)?.[0] || '\n';
  const content = text.replace(/\r\n|\r|\n/gu, (ending) => {
    if (ending !== newline) throw editError('CLOUD_TEXT_EDIT_LINE_ENDINGS', 400);
    return '\n';
  });
  return { content, bom, newline };
}

export async function openCloudTextEdit({ userId, id: requestedId, signal, expectedVersion }, database = pool) {
  const id = fileId(requestedId);
  const file = await readOwnedTextFile(database, userId, id);
  const version = editVersion(file);
  if (expectedVersion !== undefined && expectedVersion !== version) throw editError('CLOUD_TEXT_EDIT_CONFLICT', 409);
  const bytes = await getBoundedObjectBufferFromObs(sourceKey(file), { maxBytes: CLOUD_TEXT_EDIT_MAX_BYTES, signal });
  if (expectedVersion !== undefined && bytes.length !== Number(file.file_size)) throw editError('CLOUD_TEXT_EDIT_CONFLICT', 409);
  // The file may have been replaced while OBS was sending the original bytes.
  if (version !== editVersion(await readOwnedTextFile(database, userId, id)))
    throw editError('CLOUD_TEXT_EDIT_CONFLICT', 409);

  return {
    ...decodeText(bytes),
    version,
    fileName: file.file_name,
    fileType: file.file_type,
    folderId: file.folder_id == null ? null : String(file.folder_id),
  };
}

export async function overwriteCloudTextFile({ userId, userRole, id: requestedId, version, requestId, bytes }) {
  const id = fileId(requestedId);
  if (typeof version !== 'string' || !/^[a-f0-9]{64}$/u.test(version)) throw editError('CLOUD_TEXT_EDIT_INVALID', 400);
  decodeText(bytes);

  // Equal retries use the same staging and published keys. A changed draft gets a different key.
  const stagedKey = buildObjectKey(
    userId,
    `text-edit/${sha256(JSON.stringify([id, version, requestId, sha256(bytes)]))}`,
  );
  const publishedKey = publishedUploadKey(userId, stagedKey);
  const file = await readOwnedTextFile(pool, userId, id);
  if (file.obs_key === publishedKey) return file;
  if (editVersion(file) !== version) throw editError('CLOUD_TEXT_EDIT_CONFLICT', 409);

  await trackCloudUpload(pool, userId, stagedKey);
  const frozen = await freezeCloudUpload(pool, userId, stagedKey, {
    writePublishedObject: (objectKey) => putObjectBodyToObs(objectKey, bytes, 'text/plain; charset=utf-8'),
  });
  if (frozen.contentLength !== bytes.length) throw editError('CLOUD_TEXT_EDIT_STORAGE', 503);

  const quotaMB = await getUserSpaceMb(userId, userRole);
  const connection = await pool.getConnection();
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    await lockActiveUploadOwner(connection, userId);
    const current = await readOwnedTextFile(connection, userId, id, true);
    if (current.obs_key === publishedKey) {
      await connection.commit();
      return current;
    }
    if (editVersion(current) !== version) throw editError('CLOUD_TEXT_EDIT_CONFLICT', 409);

    await lockCloudObjectForPublication(connection, userId, publishedKey);
    const usedBytes = await getAccountedStorageBytes(connection, userId);
    if (
      getProjectedStorageBytes({
        usedBytes,
        incomingBytes: frozen.contentLength,
        replacementBytes: current.file_size,
      }) >
      quotaMB * BYTES_PER_MB
    ) {
      throw editError('CLOUD_TEXT_EDIT_QUOTA', 413);
    }

    await queueCloudObjectRetirement(connection, userId, sourceKey(current));
    await purgeDocumentSourcesForCloudFiles(connection, userId, [id]);
    await removeImageReferences(connection, 'cloud_file', [id]);
    await connection.query(
      'UPDATE files SET obs_key = ?, file_size = ?, directory = ? WHERE id = ? AND create_by = ? AND del_flag = 0',
      [publishedKey, frozen.contentLength, `${bucketBaseUrl}/files/${userId}/`, id, userId],
    );
    const updated = { ...current, obs_key: publishedKey, file_size: frozen.contentLength };
    await registerCloudImage(connection, updated);
    await connection.commit();
    return updated;
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}
