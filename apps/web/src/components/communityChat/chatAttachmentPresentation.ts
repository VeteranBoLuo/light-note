import type { CommunityChatAttachment } from '@/api/communityChatApi';
export { getFileIcon as chatAttachmentIcon } from '@/utils/fileIcon';

function formatSize(bytes: number) {
  const value = Math.max(0, Number(bytes || 0));
  if (value < 1024) return value + ' B';
  const units = ['KB', 'MB', 'GB'];
  let size = value / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return size.toFixed(size >= 100 ? 0 : 1) + ' ' + units[index];
}

export function chatAttachmentMeta(attachment: CommunityChatAttachment, fallbackType: string) {
  const extension = attachment.fileName.includes('.') ? attachment.fileName.split('.').pop()?.toUpperCase() : '';
  const type = extension || attachment.fileType.split('/').pop()?.split(';')[0]?.toUpperCase() || fallbackType;
  return type + ' · ' + formatSize(attachment.fileSize);
}
