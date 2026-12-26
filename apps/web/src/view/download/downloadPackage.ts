import { useI18n } from 'vue-i18n';
import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
import { ANDROID_RELEASE, OFFICIAL_HOST, formatFileSize } from '@/config/androidRelease.ts';
import { ANDROID_DOWNLOAD_PATH } from '@/config/landingPlatform.ts';
import { copyTextToClipboard } from '@/utils/clipboard.ts';

/** 落地到用户下载目录时保留带版本号的文件名，方便对照本页的校验值。 */
export const APK_FILE_NAME = ANDROID_RELEASE.downloadPath.split('/').pop() || 'light-note.apk';
export const APK_SIZE = formatFileSize(ANDROID_RELEASE.fileSizeBytes);
export const DOWNLOAD_PAGE_ADDRESS = `${OFFICIAL_HOST}${ANDROID_DOWNLOAD_PATH}`;

export function useCopyText() {
  const { t } = useI18n();
  return async (text: string) => {
    if (await copyTextToClipboard(text)) message.success(t('download.copied'));
    else message.warning(t('download.copyFailed'));
  };
}
