const MESSAGES: Record<string, string> = {
  ENOENT: 'source',
  NOTE_IMPORT_SOURCE_UNAVAILABLE: 'source',
  NOTE_IMPORT_PARSE_TIMEOUT: 'timeout',
  NOTE_IMPORT_PARSE_FAILED: 'parse',
  NOTE_IMPORT_NO_DOCUMENTS: 'noDocuments',
  NOTE_IMPORT_DOCUMENT_LIMIT: 'documents',
  NOTE_IMPORT_ENTRY_LIMIT: 'entries',
  NOTE_IMPORT_EXPANDED_LIMIT: 'expanded',
  NOTE_IMPORT_UPLOAD_LIMIT: 'bytes',
  NOTE_IMPORT_UPLOAD_INCOMPLETE: 'upload',
  NOTE_IMPORT_UNSUPPORTED_FORMAT: 'format',
  LIMIT_FILE_SIZE: 'bytes',
  LIMIT_FILE_COUNT: 'documents',
  NOTE_IMPORT_ENCRYPTED_ARCHIVE: 'encrypted',
  NOTE_IMPORT_BAD_ARCHIVE: 'archive',
  NOTE_IMPORT_UNSAFE_ARCHIVE: 'archive',
  NOTE_IMPORT_DUPLICATE_PATH: 'archive',
  NOTE_IMPORT_BAD_DOCUMENT: 'document',
  NOTE_IMPORT_ENCODING: 'encoding',
  NOTE_IMPORT_CONTENT_LIMIT: 'content',
  NOTE_IMPORT_TASK_LIMIT: 'tasks',
  NOTE_IMPORT_ALREADY_RUNNING: 'running',
  NOTE_IMPORT_STATE: 'state',
  NOTE_IMPORT_NOT_FOUND: 'state',
  NOTE_IMPORT_ACTIVE: 'state',
  NOTE_IMPORT_ALREADY_UPLOADED: 'state',
  NOTE_IMPORT_SELECTION: 'selection',
  NOTE_IMPORT_TARGET_INVALID: 'target',
  NOTE_IMPORT_TARGET_FROZEN: 'target',
  NOTE_IMPORT_TARGET_CHANGED: 'targetChanged',
  NOTE_IMPORT_PERMISSION_CHANGED: 'targetChanged',
  NOTE_IMPORT_COMMIT_OUTCOME_UNKNOWN: 'unknown',
};

/** 把服务端的错误码换成用户看得懂的原因；认不出的统一提示重试，不显示代码。 */
export function noteImportErrorKey(code: unknown): string {
  const value = String(code || '');
  const known = MESSAGES[value];
  if (known) return `noteTransfer.error.${known}`;
  if (/^NOTE_SHARE_/.test(value)) return 'noteTransfer.error.targetChanged';
  if (/^NOTE_(TREE|PARENT)_/.test(value)) return 'noteTransfer.error.target';
  return 'noteTransfer.error.other';
}

/** 不是用户自己点的停止时，说清为什么停下。 */
export const noteImportPauseKey = (code: unknown) =>
  code && code !== 'NOTE_IMPORT_PAUSED' ? noteImportErrorKey(code) : 'noteTransfer.stoppedHint';

/** 重新导入也不会成功的原因，不给“重试”。 */
export const isPermanentImportError = (code: unknown) =>
  [
    'NOTE_IMPORT_PARSE_FAILED',
    'NOTE_IMPORT_BAD_DOCUMENT',
    'NOTE_IMPORT_ENCODING',
    'NOTE_IMPORT_CONTENT_LIMIT',
  ].includes(String(code || ''));
