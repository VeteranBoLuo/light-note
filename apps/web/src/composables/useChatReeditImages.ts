import { ref } from 'vue';

export const COMMUNITY_CHAT_REEDIT_WINDOW_MS = 5 * 60 * 1000;
const RECALL_IMAGE_CACHE_LIMIT = 128;
const RECALL_IMAGE_CACHE_BYTES = 64 * 1024 * 1024;

export function useChatReeditImages() {
  const sentImages = ref(new Map<string, { file: File; expiresAt: number }>());
  // 已发送图片不能再作为待发送附件。只保留本次工作区中的原文件，重新编辑时重新上传。
  function cacheReeditImages(images: { publicId: string; sourceFile?: File }[], expiresAt: number) {
    if (!images.length) return;
    const cache = sentImages.value;
    for (const { publicId, sourceFile } of images) {
      if (!sourceFile) continue;
      // 刚撤回的图片按最近使用排序，优先淘汰较早的原图。
      cache.delete(publicId);
      cache.set(publicId, { file: sourceFile, expiresAt });
    }
    let bytes = 0;
    for (const { file } of cache.values()) bytes += file.size;
    for (const [id, { file }] of cache) {
      if (bytes <= RECALL_IMAGE_CACHE_BYTES && cache.size <= RECALL_IMAGE_CACHE_LIMIT) break;
      cache.delete(id);
      bytes -= file.size;
    }
  }

  function pruneImages(now: number) {
    for (const [id, entry] of sentImages.value) {
      if (entry.expiresAt <= now) sentImages.value.delete(id);
    }
  }
  return { sentImages, cacheReeditImages, pruneImages };
}
