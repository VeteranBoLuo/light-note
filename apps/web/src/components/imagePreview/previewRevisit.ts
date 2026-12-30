import type { ImagePreviewState } from '@/api/imagePreview';
import { resourceReadRevision, searchIdentityVersion } from '@/api/searchCache';

// 只复用已经显示成功的缩略图地址。图片字节由浏览器管理，离开页面后不保留轮询。
const loaded = new Map<string, ImagePreviewState>();
let revision = -1;
export function previewRevisitKey(id: string, version: number) {
  const current = resourceReadRevision();
  if (revision !== current) {
    loaded.clear();
    revision = current;
  }
  return JSON.stringify([searchIdentityVersion(), current, id, version]);
}

export function readLoadedPreview(key: string) {
  const state = loaded.get(key);
  if (state?.expiresAt && state.expiresAt > Date.now() + 5000) return state;
  loaded.delete(key);
}

export function rememberLoadedPreview(key: string, state?: ImagePreviewState) {
  loaded.delete(key);
  if (state?.status !== 'ready' || !state.url || !state.expiresAt || state.expiresAt <= Date.now() + 5000) return;
  loaded.set(key, state);
  if (loaded.size > 64) loaded.delete(loaded.keys().next().value!);
}
