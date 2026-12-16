import {
  getFileCategoryExtension,
  normalizeFileMimeType,
  resolveFileCategory,
  type FileCategoryInput,
} from '@lightnote/shared/file-category';
import icon from '@/config/icon';

/** 文件名优先。仅无后缀时用 MIME 匹配专属图标，未知格式沿用原分类兜底。 */
export function getFileFormatIcon(file?: FileCategoryInput | null): string | undefined {
  const extension = getFileCategoryExtension(file?.fileName, file?.ext).split('.').pop();
  const format = extension || normalizeFileMimeType(file?.fileType);
  return icon.cloudSpace.fileFormatIcon.get(format)?.();
}

export function getFileIcon(file?: FileCategoryInput | null): string {
  const { fileIcon } = icon.cloudSpace;
  return getFileFormatIcon(file) || fileIcon[resolveFileCategory(file)] || fileIcon.other;
}
