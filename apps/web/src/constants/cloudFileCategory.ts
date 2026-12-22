import { formatFileSize, getFileCategoryExtension, resolveFileCategory } from '@lightnote/shared/file-category';
import { resolveFilePreviewType as getCloudPreviewType } from '@lightnote/shared/file-category';
import { resolveFilePlaybackMimeType as getCloudMediaMimeType } from '@lightnote/shared/file-category';
import type { FileCategory as CloudFileCategory } from '@lightnote/shared/file-category';
export {
  formatFileSize,
  FILE_CATEGORY_ORDER as CLOUD_FILE_CATEGORY_ORDER,
  normalizeFileCategory as normalizeCloudFileCategory,
  resolveFileCategory as getCloudFileCategory,
  resolveFilePreviewType as getCloudPreviewType,
  resolveFilePlaybackMimeType as getCloudMediaMimeType,
} from '@lightnote/shared/file-category';
export type {
  FileCategory as CloudFileCategory,
  FilePreviewType as CloudPreviewType,
} from '@lightnote/shared/file-category';

export const CLOUD_FILE_CATEGORY_LABEL_KEY: Record<CloudFileCategory, string> = {
  image: 'cloudSpace.image',
  video: 'cloudSpace.video',
  audio: 'cloudSpace.audio',
  pdf: 'cloudSpace.pdf',
  word: 'cloudSpace.word',
  excel: 'cloudSpace.excel',
  ppt: 'cloudSpace.ppt',
  text: 'cloudSpace.text',
  compress: 'cloudSpace.compress',
  other: 'cloudSpace.other',
};

export function fileExtensionLabel(fileName: string, fallback?: string): string {
  const ext = getFileCategoryExtension(fileName, fallback);
  // 旧接口也可能传 MIME 或把长标题的后半段当成后缀。
  return /^[a-z0-9]{1,12}$/.test(ext) ? ext.toUpperCase() : '';
}

export function formatFileMeta(
  file: { title: string; fileSize?: number | string | null; fileType?: string; ext?: string },
  t?: (key: string) => string,
): string {
  const ext = fileExtensionLabel(file.title, file.ext || file.fileType);
  const type = ext || t?.(CLOUD_FILE_CATEGORY_LABEL_KEY[resolveFileCategory({ fileName: file.title, fileType: file.fileType })]);
  const size = formatFileSize(file.fileSize) || t?.('cloudSpace.sizeUnknown');
  return [type, size].filter(Boolean).join(' · ');
}

export function isLegacyOfficeFile(file?: { fileName?: string; fileType?: string; ext?: string }): boolean {
  const type = getCloudPreviewType(file);
  return type === 'converted-pdf' || type === 'converted-xlsx';
}
export function isHtmlFile(file?: { fileName?: string; fileType?: string; ext?: string }): boolean {
  return getCloudPreviewType(file) === 'html';
}

export function isMarkdownFile(file: { fileName?: string; ext?: string }): boolean {
  const name = String(file.fileName || '');
  const lastDot = name.lastIndexOf('.');
  const extension = (String(file.ext || '').trim() || (lastDot >= 0 ? name.slice(lastDot + 1) : '')).toLowerCase();
  return extension === 'md' || extension === 'markdown';
}

export type CloudMediaPlaybackSupport = 'supported' | 'unsupported' | 'unknown';

export function getCloudMediaPlaybackSupport(
  file?: {
    category?: string;
    fileName?: string;
    fileType?: string;
    ext?: string;
  },
  canPlayType?: (mimeType: string) => CanPlayTypeResult,
): CloudMediaPlaybackSupport {
  const previewType = getCloudPreviewType(file);
  if (previewType !== 'video' && previewType !== 'audio') return 'unknown';

  const mimeType = getCloudMediaMimeType(file);
  if (!mimeType) return 'unknown';

  let check = canPlayType;
  if (!check && typeof document !== 'undefined') {
    const media = document.createElement(previewType);
    check = media.canPlayType.bind(media);
  }
  if (!check) return 'unknown';

  try {
    if (check(mimeType)) return 'supported';
    // QuickTime 的 MIME 探测可能拒绝实际可解码的 MOV，交给媒体元素读取内容后判断。
    if (previewType === 'video' && mimeType.split(';')[0] === 'video/quicktime') return 'unknown';
    return 'unsupported';
  } catch {
    return 'unknown';
  }
}
