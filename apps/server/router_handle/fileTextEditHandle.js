import bodyParser from 'body-parser';
import { CLOUD_TEXT_EDIT_MAX_BYTES } from '@lightnote/shared/cloud-upload';
import { buildSignedDownloadUrl } from '../util/obsClient.js';
import { stableAgentErrorCode } from '../util/agent/logSafety.js';
import { ensureUserOrAdminPolicy } from '../util/auth.js';
import { L, resultData } from '../util/common.js';
import { openCloudTextEdit, overwriteCloudTextFile } from '../util/services/cloudTextEditService.js';

const errors = {
  CLOUD_TEXT_EDIT_INVALID: [400, '编辑请求无效，请重新打开编辑', 'Invalid edit request. Reopen the editor.'],
  CLOUD_TEXT_EDIT_NOT_FOUND: [404, '文件已不可用', 'The file is no longer available.'],
  CLOUD_TEXT_EDIT_FORMAT: [400, '此文件格式仅支持预览', 'This file format is read-only.'],
  CLOUD_TEXT_EDIT_ENCODING: [
    400,
    '此文件不是可编辑的 UTF-8 文本，可继续预览',
    'Editing requires UTF-8 plain text. Preview is still available.',
  ],
  CLOUD_TEXT_EDIT_LINE_ENDINGS: [
    400,
    '文件混用了不同的换行格式，可继续预览',
    'This file uses mixed line endings. Preview is still available.',
  ],
  CLOUD_TEXT_EDIT_SIZE: [413, '文本超过 1 MiB，可继续预览', 'The text exceeds 1 MiB. Preview is still available.'],
  CLOUD_TEXT_EDIT_CONFLICT: [
    409,
    '原文件已更新，可以将当前修改保存为新文件',
    'The original has changed. You can save your edits as a new file.',
  ],
  CLOUD_TEXT_EDIT_QUOTA: [
    413,
    '云空间容量不足，请释放空间后重试',
    'Cloud storage is full. Free up some space and try again.',
  ],
  UPLOAD_OWNER_INACTIVE: [403, '账号暂不可用', 'The account is unavailable.'],
  UPLOAD_BUSY: [409, '文件正在处理，请稍后重试', 'The file is being processed. Try again shortly.'],
  UPLOAD_OBJECT_RETIRED: [409, '保存请求已过期，请重试', 'The save attempt expired. Try again.'],
};

function sendError(req, res, error) {
  const code = error?.code === 'OBS_DOWNLOAD_SIZE_LIMIT' ? 'CLOUD_TEXT_EDIT_SIZE' : error?.code;
  if (Object.hasOwn(errors, code)) {
    const [status, zh, en] = errors[code];
    return res.send(resultData({ code }, status, L(req, zh, en)));
  }
  console.error('[file] text edit failed code=%s', stableAgentErrorCode(error));
  return res.send(
    resultData(
      null,
      503,
      L(req, '文本文件暂时无法处理，请稍后重试', 'Unable to process the text file. Try again shortly.'),
    ),
  );
}

export function requireTextEditorOwner(req, res, next) {
  if (ensureUserOrAdminPolicy(req, res)) next();
}

const readTextBytes = bodyParser.raw({
  type: 'application/octet-stream',
  inflate: false,
  limit: CLOUD_TEXT_EDIT_MAX_BYTES,
});

export function parseTextEditBytes(req, res, next) {
  return readTextBytes(req, res, (error) => {
    if (error?.type === 'entity.too.large') return sendError(req, res, { code: 'CLOUD_TEXT_EDIT_SIZE' });
    if (error || !Buffer.isBuffer(req.body)) return sendError(req, res, { code: 'CLOUD_TEXT_EDIT_INVALID' });
    return next();
  });
}

export async function openTextEdit(req, res) {
  const controller = new AbortController();
  const onClose = () => controller.abort();
  res.once('close', onClose);
  try {
    const edit = await openCloudTextEdit({ userId: req.user.id, id: req.body?.id, signal: controller.signal });
    return res.set('Cache-Control', 'private, no-store').send(resultData(edit));
  } catch (error) {
    if (!controller.signal.aborted) return sendError(req, res, error);
  } finally {
    res.off('close', onClose);
  }
}

export async function overwriteTextFile(req, res) {
  try {
    const file = await overwriteCloudTextFile({
      userId: req.user.id,
      userRole: req.user.role,
      id: req.query.id,
      version: /^"([a-f0-9]{64})"$/u.exec(req.get('If-Match') || '')?.[1],
      requestId: req.requestId,
      bytes: req.body,
    });
    return res.send(
      resultData({
        id: String(file.id),
        fileName: file.file_name,
        fileType: file.file_type,
        fileSize: Number(file.file_size),
        folderId: file.folder_id == null ? null : String(file.folder_id),
        fileUrl: buildSignedDownloadUrl(file.obs_key),
      }),
    );
  } catch (error) {
    return sendError(req, res, error);
  }
}
