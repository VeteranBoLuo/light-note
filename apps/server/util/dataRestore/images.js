import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { transaction } from '../dataExport/service.js';
import { registerAsset } from '../imagePreview/references.js';
import { publishImportImage } from '../noteImport/storage.js';
import { filterOwnedImageUrls, NOTE_IMAGE_DIR } from '../noteImages.js';
import { NOTE_IMAGE_MAX_BYTES, noteImageExtensionForMimeType, validateNoteImageUpload } from '../noteImageUpload.js';
import { safeImageSize } from '../safeImageSize.js';
import { managedUploadUrl } from '../uploadOrigin.js';
import { assertAccount, assertList, LIMIT, restoreEach, restoreError } from './shared.js';

/** 本站图片地址的最后一段，保持正文里的编码写法；解码后不能带路径。 */
function imageName(value) {
  const name = String(value ?? '');
  let decoded = '';
  try {
    decoded = decodeURIComponent(name);
  } catch {
    // 编码损坏的地址按无效处理。
  }
  if (!/^[\w.%()~+-]{1,400}$/u.test(name) || !/^[^./\\\0][^/\\\0]*$/u.test(decoded))
    throw restoreError('RESTORE_IMAGE_INVALID');
  return name;
}
// 同一份备份里的同一张图总是落在同一个地址：第二次对比能认出来，重复上传也只有一份。
// 扩展名只决定网页怎样返回这张图，实际类型在上传时按内容核对。
const restoredImageName = (userId, account, name) => {
  const hash = createHash('sha256').update(JSON.stringify([userId, account, name])).digest('hex').slice(0, 40);
  const extension = /\.(?:jpe?g|png|webp|gif)$/iu.exec(name)?.[0].toLowerCase() || '.png';
  return `restore-${hash}${extension}`;
};

async function usableImageNames(userId, names) {
  const urls = names.map(managedUploadUrl);
  const owned = new Set(await filterOwnedImageUrls({ urls, userId }));
  const usable = new Set();
  for (const [index, name] of names.entries()) {
    if (!owned.has(urls[index])) continue;
    const exists = await fs.access(path.join(NOTE_IMAGE_DIR, decodeURIComponent(name))).then(() => true, () => false);
    if (exists) usable.add(name);
  }
  return usable;
}

/** 正文引用的图片还在就沿用原地址，不在了再换成恢复后的地址并要求上传。 */
export async function resolveRestoreImages({ userId, account: rawAccount, names: rawNames }) {
  const account = assertAccount(rawAccount);
  const names = [...new Set(assertList(rawNames, LIMIT.images).map(imageName))];
  if (!names.length) return [];
  const targets = new Map(names.map((name) => [name, restoredImageName(userId, account, name)]));
  const usable = await usableImageNames(userId, [...names, ...targets.values()]);
  return names.map((name) => {
    if (usable.has(name)) return { name, url: null, ready: true };
    const target = targets.get(name);
    return { name, url: managedUploadUrl(target), ready: usable.has(target) };
  });
}

export function receiveRestoreImages(directory) {
  return multer({
    dest: directory,
    limits: { fileSize: NOTE_IMAGE_MAX_BYTES, files: LIMIT.imageFiles, fields: 0 },
  }).array('files', LIMIT.imageFiles);
}

/** 图片类型以实际内容为准，不信任备份里的文件名。 */
async function publishImage({ userId, account, file }) {
  const name = imageName(file.originalname);
  const buffer = await fs.readFile(file.path);
  let mimetype = '';
  try {
    const { type } = safeImageSize(buffer);
    mimetype = `image/${type === 'jpg' ? 'jpeg' : type}`;
  } catch {
    throw restoreError('RESTORE_IMAGE_INVALID');
  }
  await validateNoteImageUpload(
    { path: file.path, size: file.size, mimetype, filename: `image${noteImageExtensionForMimeType(mimetype)}` },
    { readFile: async () => buffer },
  );
  const target = restoredImageName(userId, account, name);
  if (!(await usableImageNames(userId, [target])).has(target)) {
    await publishImportImage(file.path, path.join(NOTE_IMAGE_DIR, target));
    // 没被笔记用上的图片沿用图片登记的清理规则，中途停止也不会一直占着空间。
    await transaction((db) =>
      registerAsset(db, {
        owner: userId,
        sourceType: 'note_image',
        sourceId: target,
        locator: target,
        storage: 'local',
        size: file.size,
        reconciled: true,
      }),
    );
  }
  return { status: 'added' };
}

export async function publishRestoreImages({ userId, account: rawAccount, files }) {
  const account = assertAccount(rawAccount);
  return restoreEach(
    assertList(files, LIMIT.imageFiles).map((file) => ({ id: file.originalname, file })),
    ({ file }) => publishImage({ userId, account, file }),
  );
}
