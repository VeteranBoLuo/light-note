import { searchIdentityVersion } from './searchCache';
import { apiBaseHead, apiBasePost } from '@/http/request';
import { createDrawingThumbnailDataUrl } from '@/utils/drawingThumbnail';
import { DRAWING_THUMBNAIL_RENDERER_VERSION } from '@lightnote/shared/drawing-note';

export function drawingThumbnailUrl(noteId: string, revision?: number | null) {
  const id = String(noteId || '').trim();
  const normalizedRevision = Math.max(0, Math.trunc(Number(revision) || 0));
  if (!id || normalizedRevision < 1) return '';
  return `/api/note/drawing-thumbnail/${encodeURIComponent(id)}/v${DRAWING_THUMBNAIL_RENDERER_VERSION}-${normalizedRevision}.webp`;
}

// 缺图时已有 scene 兜底。短时间回访直接复用兜底，换账号或新版本仍立即尝试原图。
const failedThumbnails = new Map<string, number>();
const thumbnailKey = (url: string) => `${searchIdentityVersion()}:${url}`;

export function markDrawingThumbnailFailure(url: string) {
  if (!url) return;
  const key = thumbnailKey(url);
  failedThumbnails.delete(key);
  if (failedThumbnails.size >= 128) {
    const oldest = failedThumbnails.keys().next();
    if (!oldest.done) failedThumbnails.delete(oldest.value);
  }
  failedThumbnails.set(key, Date.now() + 15_000);
}

export function drawingThumbnailRecentlyFailed(url: string) {
  const key = thumbnailKey(url);
  if ((failedThumbnails.get(key) ?? 0) > Date.now()) return true;
  failedThumbnails.delete(key);
  return false;
}

export async function uploadDrawingThumbnail(noteId: string, revision: number, content: string) {
  const thumbnail = createDrawingThumbnailDataUrl(content);
  if (!thumbnail) return false;
  const key = thumbnailKey(drawingThumbnailUrl(noteId, revision));
  const response = await apiBasePost(
    '/api/note/uploadDrawingThumbnail',
    { id: noteId, revision, rendererVersion: DRAWING_THUMBNAIL_RENDERER_VERSION, thumbnail },
    { silent: true, feedback: false },
  );
  if (response?.status !== 200) return false;
  failedThumbnails.delete(key);
  return true;
}

const ensureTasks = new Map<string, Promise<boolean>>();

/** 旧笔记打开时只探测一次；缺图才从已经加载的完整 scene 补传，不修改正文或 revision。 */
export function ensureDrawingThumbnail(noteId: string, revision: number, content: string) {
  const url = drawingThumbnailUrl(noteId, revision);
  if (!url || !content) return Promise.resolve(false);
  const key = `${noteId}:${revision}:v${DRAWING_THUMBNAIL_RENDERER_VERSION}`;
  const existing = ensureTasks.get(key);
  if (existing) return existing;
  const task = (async () => {
    try {
      if ((await apiBaseHead(url, undefined, { silent: true, feedback: false })) === 200) return true;
    } catch (error: any) {
      const status = Number(error?.status || error?.response?.status || 0);
      if (status !== 404) return false;
    }
    try {
      return await uploadDrawingThumbnail(noteId, revision, content);
    } catch {
      return false;
    }
  })();
  ensureTasks.set(key, task);
  void task.then((ok) => {
    if (!ok) ensureTasks.delete(key);
  });
  return task;
}
