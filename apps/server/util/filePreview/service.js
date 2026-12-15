import crypto from 'node:crypto';
import { FILE_PREVIEW_STRATEGY, getFilePreviewExtension, resolveFilePreviewFormat } from '@lightnote/shared';
import { isImagePreviewCandidate } from '@lightnote/shared/file-category';
import { convertImageDisplay, MAX_SOURCE_BYTES } from '../imagePreview/compress.js';
import { generationEnabled } from '../imagePreview/references.js';
import { imageFailure } from '../imagePreview/errors.js';
import { resolveImageSourcePreview } from '../imagePreview/sourcePreview.js';
import pool from '../../db/index.js';
import {
  buildObjectKey,
  createDownloadSignedUrl,
  deleteObjectFromObs,
  getBoundedObjectBufferFromObs,
  getObjectBufferFromObs,
  getObjectMetadataFromObs,
  putObjectBodyToObs,
} from '../obsClient.js';
import { stableAgentErrorCode } from '../agent/logSafety.js';
import { expirePreviewLeases, withNextPreviewJob, withPreviewJobLock } from '../previewJobQueue.js';
import { buildArchiveDirectoryPage, createArchiveManifest } from './archive.js';
import { convertLegacyWorkbookToXlsx, convertOfficeToPdf } from './office.js';
import { getFilePreviewRuntimeConfig, inspectFilePreviewRuntime } from './runtime.js';

export const FILE_PREVIEW_STRATEGY_VERSION = 1;
export const FILE_PREVIEW_SOURCE_TYPE = Object.freeze({
  CLOUD_FILE: 'cloud_file',
  COMMUNITY_CHAT_FILE: 'community_chat_file',
});
const MAX_JOB_ATTEMPTS = 3;
const PREVIEW_URL_EXPIRES_SECONDS = 600;
const TEMPORARY_IMAGE_PREVIEW_TIMEOUT_MS = 50_000;
let temporaryImagePreviewInProgress = false;
const PREVIEW_CLEANUP_PENDING_ERROR = 'FILE_PREVIEW_CLEANUP_PENDING';
const OFFICE_OUTPUTS = {
  [FILE_PREVIEW_STRATEGY.CONVERTED_PDF]: {
    extension: 'pdf',
    contentType: 'application/pdf',
    convert: convertOfficeToPdf,
  },
  [FILE_PREVIEW_STRATEGY.CONVERTED_XLSX]: {
    extension: 'xlsx',
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    convert: convertLegacyWorkbookToXlsx,
  },
};
const NON_RETRYABLE_ERRORS = new Set([
  'FILE_CONTENT_INVALID',
  'FILE_SIZE_INVALID',
  'FILE_SIZE_MISMATCH',
  'FILE_PREVIEW_SOURCE_CHANGED',
  'ARCHIVE_PASSWORD_REQUIRED',
  'ARCHIVE_MULTIPART_OR_DAMAGED',
  'ARCHIVE_ENTRY_LIMIT_EXCEEDED',
  'ARCHIVE_MANIFEST_TOO_LARGE',
  'ARCHIVE_EMPTY_OR_UNREADABLE',
  'OFFICE_OUTPUT_INVALID',
  'OFFICE_OUTPUT_TOO_LARGE',
]);
const PROCESSING_ERROR_CODES = new Set([
  ...NON_RETRYABLE_ERRORS,
  'ARCHIVE_EMPTY_OR_UNREADABLE',
  'ARCHIVE_LIST_FAILED',
  'ARCHIVE_PREVIEW_TIMEOUT',
  'OFFICE_CONVERSION_FAILED',
  'OFFICE_CONVERSION_TIMEOUT',
  'FILE_PREVIEW_STRATEGY_INVALID',
]);

function previewError(code, status = 400) {
  const error = new Error(code);
  error.code = code;
  error.status = status;
  return error;
}

function normalizeEtag(value) {
  return String(value || '')
    .trim()
    .replace(/^"|"$/gu, '')
    .slice(0, 160);
}

function sourceObjectKey(file) {
  return file.obs_key || buildObjectKey(file.create_by, file.file_name);
}

function normalizeSourceType(value) {
  const sourceType = String(value || FILE_PREVIEW_SOURCE_TYPE.CLOUD_FILE);
  if (!Object.values(FILE_PREVIEW_SOURCE_TYPE).includes(sourceType)) {
    throw previewError('FILE_PREVIEW_SOURCE_INVALID', 400);
  }
  return sourceType;
}

function sourceUnavailableError(sourceType) {
  return normalizeSourceType(sourceType) === FILE_PREVIEW_SOURCE_TYPE.COMMUNITY_CHAT_FILE
    ? previewError('COMMUNITY_CHAT_FILE_EXPIRED', 410)
    : previewError('FILE_NOT_FOUND', 404);
}

const HEIF_DESCRIPTOR = {
  format: { id: 'heif', strategy: FILE_PREVIEW_STRATEGY.IMAGE_DISPLAY, previewType: 'image' },
  extension: 'heic',
};

async function resolvePreviewInput(file, workbook) {
  if (!isImagePreviewCandidate({ fileName: file.file_name, fileType: file.file_type }))
    return { descriptor: resolveDescriptor(file, workbook) };
  const state = await resolveImageSourcePreview(file);
  return state.strategy === FILE_PREVIEW_STRATEGY.IMAGE_DISPLAY ? { descriptor: HEIF_DESCRIPTOR } : { state };
}

function resolveDescriptor(file, workbook) {
  let format = resolveFilePreviewFormat({ fileName: file.file_name, fileType: file.file_type });
  if (!format) throw previewError('FILE_PREVIEW_UNSUPPORTED', 415);
  const extension = getFilePreviewExtension(file.file_name) || format.extensions[0];
  // 已打开的旧版网页仍使用 PDF 查看器及其历史缓存。
  if (!workbook && format.strategy === FILE_PREVIEW_STRATEGY.CONVERTED_XLSX) {
    format = {
      ...format,
      id: 'legacy-spreadsheet',
      strategy: FILE_PREVIEW_STRATEGY.CONVERTED_PDF,
      previewType: 'converted-pdf',
    };
  }
  return { format, extension };
}

async function selectOwnedFile(
  db,
  ownerUserId,
  fileId,
  lock = false,
  sourceType = FILE_PREVIEW_SOURCE_TYPE.CLOUD_FILE,
) {
  const normalizedSourceType = normalizeSourceType(sourceType);
  const sql =
    normalizedSourceType === FILE_PREVIEW_SOURCE_TYPE.CLOUD_FILE
      ? `SELECT id, create_by, file_name, file_type, file_size, obs_key, NULL AS expires_at
           FROM files WHERE id = ? AND create_by = ? AND del_flag = 0 LIMIT 1${lock ? ' FOR UPDATE' : ''}`
      : `SELECT id, owner_user_id AS create_by, file_name, content_type AS file_type,
                file_size, object_key AS obs_key, expires_at
           FROM community_chat_message_files
          WHERE id = ? AND owner_user_id = ?
            AND (message_id IS NOT NULL OR EXISTS (
              SELECT 1 FROM community_direct_files direct_file
              WHERE direct_file.file_public_id = community_chat_message_files.public_id
            ))
            AND status = 'attached' AND object_key IS NOT NULL AND expires_at > NOW()
          LIMIT 1${lock ? ' FOR UPDATE' : ''}`;
  const [rows] = await db.query(sql, [fileId, ownerUserId]);
  return rows[0] || null;
}

async function selectArtifact(db, fileId, strategy, lock = false, sourceType = FILE_PREVIEW_SOURCE_TYPE.CLOUD_FILE) {
  const [rows] = await db.query(
    `SELECT * FROM file_preview_artifacts
     WHERE source_type = ? AND file_id = ? AND strategy = ? AND strategy_version = ?
     LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [normalizeSourceType(sourceType), fileId, strategy, FILE_PREVIEW_STRATEGY_VERSION],
  );
  return rows[0] || null;
}

function previewUrlExpiresSeconds(file) {
  if (!file?.expires_at) return PREVIEW_URL_EXPIRES_SECONDS;
  const remaining = Math.floor((new Date(file.expires_at).getTime() - Date.now()) / 1000);
  if (!Number.isFinite(remaining) || remaining <= 1) throw previewError('COMMUNITY_CHAT_FILE_EXPIRED', 410);
  // 签名服务使用相对整数秒，预留 1 秒覆盖计算与签名耗时，避免派生预览跨过附件边界。
  return Math.min(PREVIEW_URL_EXPIRES_SECONDS, remaining - 1);
}

function hasFileArtifact(strategy) {
  return Object.hasOwn(OFFICE_OUTPUTS, strategy) || strategy === FILE_PREVIEW_STRATEGY.IMAGE_DISPLAY;
}

function createArtifactPreviewUrl(row, file) {
  if (!row.artifact_object_key) throw previewError('FILE_PREVIEW_ARTIFACT_MISSING', 503);
  const expires = previewUrlExpiresSeconds(file);
  const signed = createDownloadSignedUrl({
    objectKey: row.artifact_object_key,
    expires,
    ...(row.strategy === FILE_PREVIEW_STRATEGY.IMAGE_DISPLAY ? { responseContentType: 'image/webp' } : {}),
  });
  if (!signed?.url) throw previewError('FILE_PREVIEW_URL_FAILED', 503);
  return { url: signed.url, expires };
}

function formatPreviewState(file, descriptor, artifact) {
  const imagePreview = descriptor.format.strategy === FILE_PREVIEW_STRATEGY.IMAGE_DISPLAY;
  const sourceMimeType = imagePreview ? 'image/heif' : '';
  const includeSourceDownload = imagePreview || descriptor.format.strategy === FILE_PREVIEW_STRATEGY.CONVERTED_XLSX;
  const sourceUrlExpiresIn = includeSourceDownload ? previewUrlExpiresSeconds(file) : undefined;
  const base = {
    fileId: String(file.id),
    strategy: descriptor.format.strategy,
    previewType: descriptor.format.previewType,
    formatId: descriptor.format.id,
    ...(sourceMimeType && { sourceMimeType }),
    ...(includeSourceDownload
      ? {
          sourceDownloadUrl: createDownloadSignedUrl({
            objectKey: sourceObjectKey(file),
            fileName: file.file_name,
            expires: sourceUrlExpiresIn,
            responseContentType: sourceMimeType,
          }).url,
          sourceUrlExpiresIn,
        }
      : {}),
    status: artifact?.status || 'missing',
    errorCode: artifact?.error_code || '',
    pollAfterMs: artifact && ['queued', 'processing'].includes(artifact.status) ? 1500 : 0,
  };
  if (!artifact) return base;
  if (artifact.status === 'ready' && hasFileArtifact(artifact.strategy)) {
    const signed = createArtifactPreviewUrl(artifact, file);
    return {
      ...base,
      previewUrl: signed.url,
      expiresIn: signed.expires,
      artifactSize: Number(artifact.artifact_size || 0),
    };
  }
  if (artifact.status === 'ready' && artifact.strategy === FILE_PREVIEW_STRATEGY.ARCHIVE_MANIFEST) {
    return {
      ...base,
      archive: {
        entryCount: Number(artifact.entry_count || 0),
        totalUncompressedSize: Number(artifact.total_uncompressed_size || 0),
        containsEncrypted: Boolean(artifact.contains_encrypted),
        suspiciousExpansion: Boolean(artifact.suspicious_expansion),
      },
    };
  }
  return base;
}

function artifactMatchesFileIdentity(file, descriptor, artifact, sourceType) {
  return (
    artifact?.source_type === normalizeSourceType(sourceType) &&
    artifact?.owner_user_id === file.create_by &&
    Number(artifact.source_size) === Number(file.file_size) &&
    artifact.format_id === descriptor.format.id
  );
}

async function artifactMatchesCurrentSource(file, descriptor, artifact, sourceType) {
  if (!artifactMatchesFileIdentity(file, descriptor, artifact, sourceType)) return false;
  const metadata = await getObjectMetadataFromObs(sourceObjectKey(file));
  return (
    Number(metadata?.contentLength) === Number(artifact.source_size) &&
    normalizeEtag(metadata?.etag) === artifact.source_etag
  );
}

function touchArtifact(artifactId) {
  if (!artifactId) return;
  pool
    .query('UPDATE file_preview_artifacts SET last_access_at = NOW() WHERE id = ?', [artifactId])
    .catch((error) =>
      console.warn('[file-preview] touch failed artifact=%s code=%s', artifactId, stableAgentErrorCode(error)),
    );
}

export async function resolveFilePreview({
  ownerUserId,
  fileId,
  sourceType = FILE_PREVIEW_SOURCE_TYPE.CLOUD_FILE,
  touch = true,
  workbook = false,
}) {
  const normalizedSourceType = normalizeSourceType(sourceType);
  const file = await selectOwnedFile(pool, ownerUserId, fileId, false, normalizedSourceType);
  if (!file) throw sourceUnavailableError(normalizedSourceType);
  const { state, descriptor } = await resolvePreviewInput(file, workbook);
  if (state) return state;
  let artifact = await selectArtifact(pool, file.id, descriptor.format.strategy, false, normalizedSourceType);
  if (artifact && !artifactMatchesFileIdentity(file, descriptor, artifact, normalizedSourceType)) {
    artifact = null;
  } else if (
    artifact?.status === 'ready' &&
    !(await artifactMatchesCurrentSource(file, descriptor, artifact, normalizedSourceType))
  ) {
    artifact = null;
  }
  if (artifact?.status === 'ready' && touch) touchArtifact(artifact.id);
  return formatPreviewState(file, descriptor, artifact);
}

async function loadSourceMetadata(file, descriptor) {
  const runtime =
    descriptor.format.strategy === FILE_PREVIEW_STRATEGY.IMAGE_DISPLAY
      ? { ready: generationEnabled(), errorCode: 'FILE_PREVIEW_DISABLED', config: getFilePreviewRuntimeConfig() }
      : await inspectFilePreviewRuntime(descriptor.format.strategy);
  if (!runtime.ready) throw previewError(runtime.errorCode, 503);
  const objectKey = sourceObjectKey(file);
  const metadata = await getObjectMetadataFromObs(objectKey);
  const sourceSize = Number(metadata?.contentLength);
  const sourceEtag = normalizeEtag(metadata?.etag);
  const maximum =
    descriptor.format.strategy === FILE_PREVIEW_STRATEGY.ARCHIVE_MANIFEST
      ? runtime.config.limits.archiveMaxBytes
      : descriptor.format.strategy === FILE_PREVIEW_STRATEGY.IMAGE_DISPLAY
        ? MAX_SOURCE_BYTES
        : runtime.config.limits.officeMaxBytes;
  if (!Number.isSafeInteger(sourceSize) || sourceSize <= 0 || sourceSize > maximum) {
    throw previewError('FILE_SIZE_INVALID', 413);
  }
  if (sourceSize !== Number(file.file_size || 0)) throw previewError('FILE_SIZE_MISMATCH', 409);
  if (!sourceEtag) throw previewError('FILE_PREVIEW_SOURCE_METADATA_INVALID', 503);
  return { sourceSize, sourceEtag };
}

/** 管理员只读代看的冷预览，不创建任务或保留产物。每个 API 进程至多执行一次转换。 */
export async function renderTemporaryFileImage({ ownerUserId, fileId, signal }) {
  if (temporaryImagePreviewInProgress) throw previewError('FILE_PREVIEW_SERVICE_UNAVAILABLE', 503);
  temporaryImagePreviewInProgress = true;
  const timeout = AbortSignal.timeout(TEMPORARY_IMAGE_PREVIEW_TIMEOUT_MS);
  const renderSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    renderSignal.throwIfAborted();
    const file = await selectOwnedFile(pool, ownerUserId, fileId);
    if (!file) throw sourceUnavailableError(FILE_PREVIEW_SOURCE_TYPE.CLOUD_FILE);
    if (!isImagePreviewCandidate({ fileName: file.file_name, fileType: file.file_type })) {
      throw previewError('FILE_PREVIEW_UNSUPPORTED', 415);
    }
    const objectKey = sourceObjectKey(file);
    const { sourceSize, sourceEtag } = await loadSourceMetadata(file, HEIF_DESCRIPTOR);
    const source = await getBoundedObjectBufferFromObs(objectKey, {
      maxBytes: sourceSize,
      expectedEtag: sourceEtag,
      signal: renderSignal,
    });
    if (source.length !== sourceSize) throw previewError('FILE_SIZE_MISMATCH', 409);
    const { body } = await convertImageDisplay(source, { signal: renderSignal });

    renderSignal.throwIfAborted();
    const currentMetadata = await getObjectMetadataFromObs(objectKey);
    const currentFile = await selectOwnedFile(pool, ownerUserId, fileId);
    if (!currentFile) throw sourceUnavailableError(FILE_PREVIEW_SOURCE_TYPE.CLOUD_FILE);
    if (
      sourceObjectKey(currentFile) !== objectKey ||
      Number(currentFile.file_size) !== sourceSize ||
      Number(currentMetadata.contentLength) !== sourceSize ||
      normalizeEtag(currentMetadata.etag) !== sourceEtag
    ) {
      throw previewError('FILE_PREVIEW_SOURCE_CHANGED', 409);
    }
    renderSignal.throwIfAborted();
    return body;
  } catch (error) {
    if (timeout.aborted) throw previewError('IMAGE_PROCESS_TIMEOUT', 503);
    if (error?.code === 'OBS_DOWNLOAD_SOURCE_CHANGED') throw previewError('FILE_PREVIEW_SOURCE_CHANGED', 409);
    throw error;
  } finally {
    temporaryImagePreviewInProgress = false;
  }
}

export async function prepareFilePreview({
  ownerUserId,
  fileId,
  sourceType = FILE_PREVIEW_SOURCE_TYPE.CLOUD_FILE,
  retry = false,
  workbook = false,
}) {
  const normalizedSourceType = normalizeSourceType(sourceType);
  const initialFile = await selectOwnedFile(pool, ownerUserId, fileId, false, normalizedSourceType);
  if (!initialFile) throw sourceUnavailableError(normalizedSourceType);
  const { state, descriptor } = await resolvePreviewInput(initialFile, workbook);
  if (state) return state;
  const metadata = await loadSourceMetadata(initialFile, descriptor);
  const connection = await pool.getConnection();
  let artifact;
  let oldArtifactObjectKey = '';
  let oldPendingObjectKey = '';
  let resetJob = false;
  try {
    await connection.beginTransaction();
    const file = await selectOwnedFile(connection, ownerUserId, fileId, true, normalizedSourceType);
    if (!file) throw sourceUnavailableError(normalizedSourceType);
    if (Number(file.file_size || 0) !== metadata.sourceSize || sourceObjectKey(file) !== sourceObjectKey(initialFile)) {
      throw previewError('FILE_PREVIEW_SOURCE_CHANGED', 409);
    }
    artifact = await selectArtifact(connection, file.id, descriptor.format.strategy, true, normalizedSourceType);
    const sourceMatches =
      artifact &&
      artifact.source_etag === metadata.sourceEtag &&
      Number(artifact.source_size) === metadata.sourceSize &&
      artifact.format_id === descriptor.format.id;

    if (!artifact) {
      const [insertResult] = await connection.query(
        `INSERT INTO file_preview_artifacts
          (source_type, file_id, owner_user_id, strategy, strategy_version, format_id, source_etag, source_size, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued')`,
        [
          normalizedSourceType,
          file.id,
          ownerUserId,
          descriptor.format.strategy,
          FILE_PREVIEW_STRATEGY_VERSION,
          descriptor.format.id,
          metadata.sourceEtag,
          metadata.sourceSize,
        ],
      );
      artifact = await selectArtifact(connection, file.id, descriptor.format.strategy, true, normalizedSourceType);
      if (!artifact) artifact = { id: insertResult.insertId, status: 'queued' };
      resetJob = true;
    } else if (!sourceMatches || (retry && ['failed', 'ready'].includes(artifact.status))) {
      oldArtifactObjectKey = artifact.artifact_object_key || '';
      await connection.query(
        `UPDATE file_preview_artifacts
         SET owner_user_id = ?, format_id = ?, source_etag = ?, source_size = ?, status = 'queued',
             artifact_object_key = NULL, artifact_size = 0, manifest_json = NULL, entry_count = 0,
             total_uncompressed_size = 0, contains_encrypted = 0, suspicious_expansion = 0,
             error_code = NULL, last_access_at = NOW()
         WHERE id = ?`,
        [ownerUserId, descriptor.format.id, metadata.sourceEtag, metadata.sourceSize, artifact.id],
      );
      artifact = { ...artifact, ...metadata, status: 'queued', error_code: null, artifact_object_key: null };
      resetJob = true;
    }

    if (artifact.status === 'queued') {
      if (resetJob) {
        const [jobRows] = await connection.query(
          'SELECT output_object_key FROM file_preview_jobs WHERE artifact_id = ? LIMIT 1 FOR UPDATE',
          [artifact.id],
        );
        oldPendingObjectKey = jobRows[0]?.output_object_key || '';
      }
      const duplicateUpdate = resetJob
        ? `status = 'queued', attempts = 0, available_at = NOW(),
           locked_at = NULL, locked_by = NULL, error_code = NULL, output_object_key = NULL`
        : 'artifact_id = VALUES(artifact_id)';
      await connection.query(
        `INSERT INTO file_preview_jobs (artifact_id, status, attempts, available_at, locked_at, locked_by, error_code)
         VALUES (?, 'queued', 0, NOW(), NULL, NULL, NULL)
         ON DUPLICATE KEY UPDATE ${duplicateUpdate}`,
        [artifact.id],
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  if (oldArtifactObjectKey) {
    deleteObjectFromObs(oldArtifactObjectKey).catch((error) =>
      console.warn('[file-preview] stale artifact cleanup failed code=%s', stableAgentErrorCode(error)),
    );
  }
  if (oldPendingObjectKey && oldPendingObjectKey !== oldArtifactObjectKey) {
    deleteObjectFromObs(oldPendingObjectKey).catch((error) =>
      console.warn('[file-preview] pending artifact cleanup failed code=%s', stableAgentErrorCode(error)),
    );
  }
  return resolveFilePreview({ ownerUserId, fileId, sourceType: normalizedSourceType, workbook });
}

export async function listArchivePreview({
  ownerUserId,
  fileId,
  sourceType = FILE_PREVIEW_SOURCE_TYPE.CLOUD_FILE,
  directory,
  query,
  offset,
  limit,
  touch = true,
}) {
  const normalizedSourceType = normalizeSourceType(sourceType);
  const file = await selectOwnedFile(pool, ownerUserId, fileId, false, normalizedSourceType);
  if (!file) throw sourceUnavailableError(normalizedSourceType);
  const descriptor = resolveDescriptor(file);
  if (descriptor.format.strategy !== FILE_PREVIEW_STRATEGY.ARCHIVE_MANIFEST) {
    throw previewError('FILE_PREVIEW_UNSUPPORTED', 415);
  }
  const artifact = await selectArtifact(pool, file.id, descriptor.format.strategy, false, normalizedSourceType);
  if (!artifact || artifact.status !== 'ready' || !artifact.manifest_json) {
    throw previewError('FILE_PREVIEW_NOT_READY', 409);
  }
  if (!artifactMatchesFileIdentity(file, descriptor, artifact, normalizedSourceType)) {
    throw previewError('FILE_PREVIEW_SOURCE_CHANGED', 409);
  }
  let manifest;
  try {
    manifest = JSON.parse(artifact.manifest_json);
  } catch {
    throw previewError('FILE_PREVIEW_ARTIFACT_INVALID', 503);
  }
  if (touch) touchArtifact(artifact.id);
  return {
    ...buildArchiveDirectoryPage(manifest, { directory, query, offset, limit }),
    summary: {
      entryCount: Number(artifact.entry_count || 0),
      totalUncompressedSize: Number(artifact.total_uncompressed_size || 0),
      containsEncrypted: Boolean(artifact.contains_encrypted),
      suspiciousExpansion: Boolean(artifact.suspicious_expansion),
      skippedUnsafeEntries: Number(manifest.skippedUnsafeEntries || 0),
    },
  };
}

async function claimNextJob(workerId) {
  await expirePreviewLeases(pool, {
    sourceTypes: ['cloud_file', 'community_chat_file'],
    seconds: 600,
    code: 'FILE_PREVIEW_WORKER_INTERRUPTED',
  });
  const query = `SELECT j.id AS job_id, j.attempts, j.output_object_key AS previous_output_object_key,
              a.*, a.id AS artifact_id, a.source_type AS queue_source_type, a.file_id AS queue_source_id,
              CASE WHEN a.source_type = 'cloud_file' THEN cloud_file.file_name ELSE chat_file.file_name END AS file_name,
              CASE WHEN a.source_type = 'cloud_file' THEN cloud_file.file_type ELSE chat_file.content_type END AS file_type,
              CASE WHEN a.source_type = 'cloud_file' THEN cloud_file.file_size ELSE chat_file.file_size END AS file_size,
              CASE WHEN a.source_type = 'cloud_file' THEN cloud_file.obs_key ELSE chat_file.object_key END AS obs_key,
              a.owner_user_id AS create_by,
              CASE WHEN a.source_type = 'cloud_file' THEN cloud_file.del_flag ELSE 0 END AS del_flag,
              chat_file.expires_at
       FROM file_preview_jobs j
       INNER JOIN file_preview_artifacts a ON a.id = j.artifact_id
       LEFT JOIN files cloud_file
              ON a.source_type = 'cloud_file'
             AND cloud_file.id = a.file_id AND cloud_file.create_by = a.owner_user_id
       LEFT JOIN community_chat_message_files chat_file
              ON a.source_type = 'community_chat_file'
             AND chat_file.id = a.file_id AND chat_file.owner_user_id = a.owner_user_id
       WHERE (
         (a.source_type = 'cloud_file' AND cloud_file.id IS NOT NULL AND cloud_file.del_flag = 0)
         OR
         (a.source_type = 'community_chat_file' AND chat_file.id IS NOT NULL
          AND chat_file.status = 'attached' AND chat_file.object_key IS NOT NULL AND chat_file.expires_at > NOW())
       )
       AND a.strategy IN ('archive_manifest', 'converted_pdf', 'converted_xlsx', 'image_display')
       AND (a.strategy <> 'image_display' OR (a.format_id = 'heif' AND ? = 1))
       AND j.attempts < ? AND (
         (j.status = 'queued' AND j.available_at <= NOW()) OR
         (j.status = 'processing' AND j.locked_at < DATE_SUB(NOW(), INTERVAL 10 MINUTE))
       )
`;
  const job = await withNextPreviewJob(
    pool,
    query,
    [Number(generationEnabled()), MAX_JOB_ATTEMPTS],
    async (connection, current) => {
      const attempts = Number(current.attempts || 0) + 1;
      const leaseOwner = `${String(workerId || 'worker').slice(0, 48)}:${crypto.randomUUID()}`;
      await connection.query(
        "UPDATE file_preview_artifacts SET status = 'processing', error_code = NULL WHERE id = ?",
        [current.id],
      );
      await connection.query(
        `UPDATE file_preview_jobs SET status = 'processing', attempts = ?, locked_at = NOW(),
         locked_by = ?, error_code = NULL, output_object_key = NULL WHERE id = ?`,
        [attempts, leaseOwner, current.job_id],
      );
      return { ...current, attempts, worker_id: leaseOwner };
    },
  );
  if (job?.previous_output_object_key) {
    deleteObjectFromObs(job.previous_output_object_key).catch((error) =>
      console.warn('[file-preview] reclaimed artifact cleanup failed code=%s', stableAgentErrorCode(error)),
    );
  }
  return job;
}

function artifactObjectKey(job, extension) {
  const sourceType = normalizeSourceType(job.source_type);
  const sourceIdentity = sourceType === FILE_PREVIEW_SOURCE_TYPE.CLOUD_FILE ? '' : `${sourceType}:`;
  const digest = crypto
    .createHash('sha256')
    .update(
      `${sourceIdentity}${job.file_id}:${job.source_etag}:${job.source_size}:${job.strategy_version}:${job.job_id}:${job.attempts}:${job.worker_id}`,
      'utf8',
    )
    .digest('hex');
  const prefix =
    sourceType === FILE_PREVIEW_SOURCE_TYPE.CLOUD_FILE
      ? `file-previews/${job.owner_user_id}`
      : `file-previews/${sourceType}/${job.owner_user_id}`;
  return `${prefix}/${job.file_id}/${digest}.${extension}`;
}

async function recordPendingObjectKey(job, objectKey) {
  const [result] = await pool.query(
    `UPDATE file_preview_jobs SET output_object_key = ?
     WHERE id = ? AND status = 'processing' AND attempts = ? AND locked_by = ?`,
    [objectKey, job.job_id, job.attempts, job.worker_id],
  );
  if (!result.affectedRows) throw previewError('FILE_PREVIEW_JOB_STALE', 409);
}

async function completeJob(job, result) {
  let current = false;
  await withPreviewJobLock(pool, job, async (connection) => {
    // 与预览准备保持“源文件 → 派生产物”的加锁顺序，并在提交前重新核验聊天附件仍未过期。
    const currentSource = await selectOwnedFile(connection, job.owner_user_id, job.file_id, true, job.source_type);
    const [rows] = await connection.query(
      `SELECT a.*, j.status AS job_status, j.attempts AS job_attempts, j.locked_by AS job_locked_by
       FROM file_preview_artifacts a
       INNER JOIN file_preview_jobs j ON j.artifact_id = a.id
       WHERE a.id = ? AND j.id = ? FOR UPDATE`,
      [job.id, job.job_id],
    );
    const artifact = rows[0];
    current =
      currentSource &&
      sourceObjectKey(currentSource) === sourceObjectKey(job) &&
      artifact &&
      artifact.source_etag === job.source_etag &&
      Number(artifact.source_size) === Number(job.source_size) &&
      artifact.status === 'processing' &&
      artifact.job_status === 'processing' &&
      Number(artifact.job_attempts) === Number(job.attempts) &&
      artifact.job_locked_by === job.worker_id;
    if (current) {
      await connection.query(
        `UPDATE file_preview_artifacts
         SET status = 'ready', artifact_object_key = ?, artifact_size = ?, manifest_json = ?, entry_count = ?,
             total_uncompressed_size = ?, contains_encrypted = ?, suspicious_expansion = ?, error_code = NULL,
             last_access_at = NOW()
         WHERE id = ?`,
        [
          result.objectKey || null,
          result.artifactSize || 0,
          result.serializedManifest || null,
          result.entryCount || 0,
          result.totalUncompressedSize || 0,
          result.containsEncrypted ? 1 : 0,
          result.suspiciousExpansion ? 1 : 0,
          job.id,
        ],
      );
      await connection.query(
        `UPDATE file_preview_jobs SET status = 'completed', locked_at = NULL, locked_by = NULL,
           error_code = NULL, output_object_key = NULL WHERE id = ?`,
        [job.job_id],
      );
    }
  });
  if (!current && result.objectKey) await deleteObjectFromObs(result.objectKey).catch(() => undefined);
  return current;
}

async function failJob(job, error, clearPendingObject = true) {
  const rawCode = String(error?.code || '');
  const code =
    PROCESSING_ERROR_CODES.has(rawCode) || /^IMAGE_[A-Z_]+$/.test(rawCode) ? rawCode : 'FILE_PREVIEW_PROCESSING_FAILED';
  const finalFailure =
    NON_RETRYABLE_ERRORS.has(code) ||
    (code.startsWith('IMAGE_') && !imageFailure(code).retryable) ||
    job.attempts >= MAX_JOB_ATTEMPTS;
  await withPreviewJobLock(pool, job, async (connection) => {
    const [rows] = await connection.query(
      `SELECT a.source_etag, a.source_size, j.status AS job_status, j.attempts AS job_attempts,
              j.locked_by AS job_locked_by
       FROM file_preview_artifacts a
       INNER JOIN file_preview_jobs j ON j.artifact_id = a.id
       WHERE a.id = ? AND j.id = ? FOR UPDATE`,
      [job.id, job.job_id],
    );
    const artifact = rows[0];
    if (
      artifact &&
      artifact.source_etag === job.source_etag &&
      Number(artifact.source_size) === Number(job.source_size) &&
      artifact.job_status === 'processing' &&
      Number(artifact.job_attempts) === Number(job.attempts) &&
      artifact.job_locked_by === job.worker_id
    ) {
      await connection.query(
        `UPDATE file_preview_jobs SET status = ?, available_at = DATE_ADD(NOW(), INTERVAL ? SECOND),
           locked_at = NULL, locked_by = NULL, error_code = ?,
           output_object_key = ${clearPendingObject ? 'NULL' : 'output_object_key'} WHERE id = ?`,
        [finalFailure ? 'failed' : 'queued', Math.min(60, 5 * 2 ** Math.max(0, job.attempts - 1)), code, job.job_id],
      );
      await connection.query('UPDATE file_preview_artifacts SET status = ?, error_code = ? WHERE id = ?', [
        finalFailure ? 'failed' : 'queued',
        code,
        job.id,
      ]);
    }
  });
}

export async function runSingleFilePreviewJob(workerId) {
  const job = await claimNextJob(workerId);
  if (!job) return false;
  let uploadedObjectKey = '';
  let completed = false;
  try {
    const config = getFilePreviewRuntimeConfig();
    const officeOutput = OFFICE_OUTPUTS[job.strategy];
    const objectKey = sourceObjectKey(job);
    const metadata = await getObjectMetadataFromObs(objectKey);
    if (
      Number(metadata.contentLength) !== Number(job.source_size) ||
      normalizeEtag(metadata.etag) !== job.source_etag
    ) {
      throw previewError('FILE_PREVIEW_SOURCE_CHANGED', 409);
    }
    const buffer = await getObjectBufferFromObs(
      objectKey,
      officeOutput
        ? { maxBytes: config.limits.officeMaxBytes }
        : job.strategy === FILE_PREVIEW_STRATEGY.IMAGE_DISPLAY
          ? { maxBytes: MAX_SOURCE_BYTES }
          : undefined,
    );
    if (buffer.length !== Number(job.source_size)) throw previewError('FILE_SIZE_MISMATCH', 409);
    if (job.strategy === FILE_PREVIEW_STRATEGY.ARCHIVE_MANIFEST) {
      const descriptor = resolveDescriptor(job);
      const { manifest, serialized } = await createArchiveManifest({
        buffer,
        extension: descriptor.extension,
        bin: config.sevenZipBin,
        limits: config.limits,
      });
      await completeJob(job, {
        serializedManifest: serialized,
        entryCount: manifest.entryCount,
        totalUncompressedSize: manifest.totalUncompressedSize,
        containsEncrypted: manifest.containsEncrypted,
        suspiciousExpansion: manifest.suspiciousExpansion,
      });
    } else if (officeOutput) {
      const descriptor = resolveDescriptor(job, job.strategy === FILE_PREVIEW_STRATEGY.CONVERTED_XLSX);
      const output = await officeOutput.convert({
        buffer,
        extension: descriptor.extension,
        bin: config.officeBin,
        limits: config.limits,
      });
      const outputKey = artifactObjectKey(job, officeOutput.extension);
      await recordPendingObjectKey(job, outputKey);
      uploadedObjectKey = outputKey;
      await putObjectBodyToObs(outputKey, output, officeOutput.contentType);
      completed = await completeJob(job, { objectKey: outputKey, artifactSize: output.length });
    } else if (job.strategy === FILE_PREVIEW_STRATEGY.IMAGE_DISPLAY) {
      const output = await convertImageDisplay(buffer);
      const currentMetadata = await getObjectMetadataFromObs(objectKey);
      if (
        Number(currentMetadata.contentLength) !== Number(job.source_size) ||
        normalizeEtag(currentMetadata.etag) !== job.source_etag
      )
        throw previewError('FILE_PREVIEW_SOURCE_CHANGED', 409);
      const outputKey = artifactObjectKey(job, 'webp');
      await recordPendingObjectKey(job, outputKey);
      uploadedObjectKey = outputKey;
      await putObjectBodyToObs(outputKey, output.body, 'image/webp');
      completed = await completeJob(job, { objectKey: outputKey, artifactSize: output.body.length });
    } else {
      throw previewError('FILE_PREVIEW_STRATEGY_INVALID');
    }
  } catch (error) {
    let pendingObjectCleaned = true;
    if (uploadedObjectKey && !completed) {
      try {
        await deleteObjectFromObs(uploadedObjectKey);
      } catch (cleanupError) {
        pendingObjectCleaned = false;
        console.warn('[file-preview] failed upload cleanup code=%s', stableAgentErrorCode(cleanupError));
      }
    }
    await failJob(job, error, pendingObjectCleaned);
    console.error('[file-preview] job=%s failed code=%s', job.job_id, stableAgentErrorCode(error));
  }
  return true;
}

export async function cleanupStaleFilePreviewArtifacts() {
  const configuredRetentionDays = Number(process.env.FILE_PREVIEW_RETENTION_DAYS);
  const retentionDays = Number.isFinite(configuredRetentionDays)
    ? Math.min(365, Math.max(1, Math.trunc(configuredRetentionDays)))
    : 30;
  let cleaned = 0;
  const [failedOutputs] = await pool.query(
    `SELECT j.id, j.output_object_key FROM file_preview_jobs j JOIN file_preview_artifacts a ON a.id=j.artifact_id
     WHERE a.source_type <> 'image_asset' AND j.status = 'failed' AND output_object_key IS NOT NULL LIMIT 100`,
  );
  for (const job of failedOutputs) {
    try {
      await deleteObjectFromObs(job.output_object_key);
      await pool.query('UPDATE file_preview_jobs SET output_object_key = NULL WHERE id = ? AND output_object_key = ?', [
        job.id,
        job.output_object_key,
      ]);
    } catch (error) {
      console.warn('[file-preview] failed job artifact cleanup code=%s', stableAgentErrorCode(error));
    }
  }
  for (let batch = 0; batch < 10; batch += 1) {
    const [rows] = await pool.query(
      `SELECT a.id, a.id AS artifact_id, a.source_type AS queue_source_type, a.file_id AS queue_source_id,
              a.artifact_object_key, j.output_object_key
       FROM file_preview_artifacts a
       LEFT JOIN file_preview_jobs j ON j.artifact_id = a.id
       LEFT JOIN files cloud_file
              ON a.source_type = 'cloud_file'
             AND cloud_file.id = a.file_id AND cloud_file.create_by = a.owner_user_id AND cloud_file.del_flag = 0
       LEFT JOIN community_chat_message_files chat_file
              ON a.source_type = 'community_chat_file'
             AND chat_file.id = a.file_id AND chat_file.owner_user_id = a.owner_user_id
             AND chat_file.status = 'attached' AND chat_file.object_key IS NOT NULL AND chat_file.expires_at > NOW()
       WHERE (a.source_type = 'cloud_file' AND cloud_file.id IS NULL)
          OR (a.source_type = 'community_chat_file' AND chat_file.id IS NULL)
          OR (a.source_type NOT IN ('cloud_file', 'community_chat_file', 'image_asset'))
          OR a.error_code = ?
          OR (
         a.source_type <> 'image_asset' AND COALESCE(a.last_access_at, a.update_time) < DATE_SUB(NOW(), INTERVAL ${retentionDays} DAY)
         AND a.status IN ('ready', 'failed')
       )
       ORDER BY a.update_time ASC LIMIT 100`,
      [PREVIEW_CLEANUP_PENDING_ERROR],
    );
    if (!rows.length) break;
    for (const row of rows) {
      // 先用与候选查询相同的条件原子领取。领取后 ready 会立即失效，
      // 避免并发访问已刷新 last_access_at 时，清理器删掉仍在被使用的 OBS 对象。
      const claimed = await withPreviewJobLock(pool, row, async (connection) => {
        const [result] = await connection.query(
          `UPDATE file_preview_artifacts a
         LEFT JOIN files cloud_file
                ON a.source_type = 'cloud_file'
               AND cloud_file.id = a.file_id AND cloud_file.create_by = a.owner_user_id AND cloud_file.del_flag = 0
         LEFT JOIN community_chat_message_files chat_file
                ON a.source_type = 'community_chat_file'
               AND chat_file.id = a.file_id AND chat_file.owner_user_id = a.owner_user_id
               AND chat_file.status = 'attached' AND chat_file.object_key IS NOT NULL AND chat_file.expires_at > NOW()
         SET a.status = 'failed', a.error_code = ?, a.update_time = NOW()
         WHERE a.id = ? AND (
           (a.source_type = 'cloud_file' AND cloud_file.id IS NULL)
           OR (a.source_type = 'community_chat_file' AND chat_file.id IS NULL)
           OR (a.source_type NOT IN ('cloud_file', 'community_chat_file', 'image_asset'))
           OR a.error_code = ?
           OR (
             a.source_type <> 'image_asset' AND COALESCE(a.last_access_at, a.update_time) < DATE_SUB(NOW(), INTERVAL ${retentionDays} DAY)
             AND a.status IN ('ready', 'failed')
           )
         )`,
          [PREVIEW_CLEANUP_PENDING_ERROR, row.id, PREVIEW_CLEANUP_PENDING_ERROR],
        );
        return result;
      });
      if (!Number(claimed?.affectedRows || 0)) continue;
      const objectKeys = [...new Set([row.artifact_object_key, row.output_object_key].filter(Boolean))];
      let objectsDeleted = true;
      for (const objectKey of objectKeys) {
        try {
          await deleteObjectFromObs(objectKey);
        } catch (error) {
          objectsDeleted = false;
          console.warn('[file-preview] retained artifact cleanup failed code=%s', stableAgentErrorCode(error));
          break;
        }
      }
      if (!objectsDeleted) continue;
      const [result] = await pool.query(
        `DELETE FROM file_preview_artifacts
          WHERE id = ? AND status = 'failed' AND error_code = ?`,
        [row.id, PREVIEW_CLEANUP_PENDING_ERROR],
      );
      if (!result.affectedRows) continue;
      cleaned += 1;
    }
    if (rows.length < 100) break;
  }
  return cleaned;
}

export async function deleteFilePreviewArtifactsForSource({
  sourceType,
  fileId,
  db = pool,
  deleteObject = deleteObjectFromObs,
}) {
  const normalizedSourceType = normalizeSourceType(sourceType);
  const [rows] = await db.query(
    `SELECT a.id, a.artifact_object_key AS artifactObjectKey, j.output_object_key AS outputObjectKey
       FROM file_preview_artifacts a
       LEFT JOIN file_preview_jobs j ON j.artifact_id = a.id
      WHERE a.source_type = ? AND a.file_id = ?`,
    [normalizedSourceType, fileId],
  );
  const objectKeys = [...new Set(rows.flatMap((row) => [row.artifactObjectKey, row.outputObjectKey]).filter(Boolean))];
  for (const objectKey of objectKeys) await deleteObject(objectKey);
  const [result] = await db.query(`DELETE FROM file_preview_artifacts WHERE source_type = ? AND file_id = ?`, [
    normalizedSourceType,
    fileId,
  ]);
  return { deletedArtifacts: Number(result?.affectedRows || 0), deletedObjects: objectKeys.length };
}

export function getFilePreviewErrorStatus(error) {
  if (error?.status) return Number(error.status);
  const code = String(error?.code || '');
  if (code === 'ARCHIVE_PATH_INVALID' || NON_RETRYABLE_ERRORS.has(code)) return 400;
  if (code.endsWith('_RUNTIME_UNAVAILABLE') || code.startsWith('FILE_PREVIEW_ARTIFACT_')) return 503;
  return 500;
}
