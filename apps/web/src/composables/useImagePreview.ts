import { searchIdentityVersion } from '@/api/searchCache';
import { ref, onBeforeUnmount, watch, type Ref } from 'vue';
import { resolveImagePreviews, type ImagePreviewSource, type ImagePreviewState } from '@/api/imagePreview';
type Entry = {
  key: string;
  source: ImagePreviewSource;
  listeners: Set<(s: ImagePreviewState) => void>;
  state: ImagePreviewState;
  start: number;
  next: number;
  attempts: number;
  busy: boolean;
  generation: number;
};
const entries = new Map<string, Entry>();
let timer: ReturnType<typeof setTimeout> | undefined;
let listening = false;
const keyOf = (s: ImagePreviewSource) => `${searchIdentityVersion()}:${s.sourceType}:${s.sourceId}`;
// 缩略图加载失败的自动换签与普通批量查询分开。手动重试仍直接请求新地址。
const renewals = new Map<string, Promise<ImagePreviewState | undefined>>();
export function renewPreviewUrl(source: ImagePreviewSource) {
  const key = keyOf(source);
  const current = renewals.get(key);
  if (current) return current;
  const task = resolveImagePreviews([source], true)
    .then(([state]) => key === keyOf(source) ? state : undefined)
    .finally(() => renewals.delete(key));
  renewals.set(key, task);
  return task;
}

function nextCheck(state: ImagePreviewState) {
  return state.status === 'ready' && state.expiresAt && state.expiresAt > Date.now() + 5000
    ? state.expiresAt - 5000
    : Date.now();
}

function schedule() {
  if (!entries.size && listening) {
    document.removeEventListener('visibilitychange', visibilityChanged);
    listening = false;
  }
  if (timer) clearTimeout(timer);
  timer = undefined;
  if (typeof document === 'undefined' || document.hidden) return;
  const times = [...entries.values()].filter((e) => !e.busy && Number.isFinite(e.next)).map((e) => e.next);
  if (times.length) timer = setTimeout(tick, Math.max(0, Math.min(...times) - Date.now()));
}
async function tick() {
  timer = undefined;
  if (document.hidden) return;
  const batch = [...entries.values()].filter((e) => !e.busy && e.next <= Date.now()).slice(0, 50);
  batch.forEach((e) => {
    e.busy = true;
  });
  const generations = new Map(batch.map((e) => [e, e.generation]));
  try {
    const states = await resolveImagePreviews(batch.map((e) => e.source));
    batch.forEach((e) => {
      if (entries.get(keyOf(e.source)) !== e || e.generation !== generations.get(e)) return;
      const state = states.find((s) => keyOf(s) === keyOf(e.source));
      if (state) {
        e.state = state;
        e.listeners.forEach((fn) => fn(state));
      }
    });
  } catch {
    batch.forEach((e) => {
      if (entries.get(keyOf(e.source)) !== e || e.generation !== generations.get(e)) return;
      if (Date.now() - e.start >= 60000) {
        e.state = { ...e.source, status: 'failed', errorCode: 'IMAGE_STATUS_UNAVAILABLE' };
        e.listeners.forEach((fn) => fn(e.state));
      }
    });
  } finally {
    batch.forEach((e) => {
      e.busy = false;
      const key = e.key;
      if (!e.listeners.size || key !== keyOf(e.source)) {
        if (entries.get(key) === e) entries.delete(key);
        return;
      }
      if (e.generation !== generations.get(e)) return;
      e.attempts++;
      const pending = ['queued', 'processing'].includes(e.state.status);
      e.next =
        e.state.status === 'ready' && e.state.expiresAt
          ? Math.max(Date.now() + 1000, e.state.expiresAt - 5000)
          : pending
            ? Date.now() + (Date.now() - e.start < 60000 ? [2000, 5000, 10000][Math.min(e.attempts - 1, 2)] : 30000)
            : Infinity;
    });
    schedule();
  }
}
function visibilityChanged() {
  if (!document.hidden)
    for (const e of entries.values()) {
      if (['queued', 'processing'].includes(e.state.status)) {
        e.start = Date.now();
        e.next = Date.now();
        e.attempts = 0;
      }
    }
  schedule();
}
export function useImagePreview(
  source: Ref<ImagePreviewSource | null>,
  visible: Ref<boolean>,
  initial?: Ref<ImagePreviewState | undefined>,
) {
  const state = ref<ImagePreviewState | null>(null);
  let release = () => {};
  // 聚焦和虚拟列表更新会重建 source 对象；同一文件仍保留订阅与反馈状态。
  watch(
    [() => (source.value ? keyOf(source.value) : ''), visible, () => initial?.value],
    () => {
      release();
      release = () => {};
      state.value = null;
      if (!source.value || !visible.value) return;
      const key = keyOf(source.value);
      let entry = entries.get(key);
      if (!entry) {
        const seed = initial?.value || { ...source.value, status: 'queued' as const };
        entry = {
          key,
          source: source.value,
          listeners: new Set(),
          state: seed,
          start: Date.now(),
          next: nextCheck(seed),
          attempts: 0,
          busy: false,
          generation: 0,
        };
        entries.set(key, entry);
      }
      const listener = (s: ImagePreviewState) => {
        state.value = s;
      };
      entry.listeners.add(listener);
      listener(entry.state);
      if (!listening) {
        document.addEventListener('visibilitychange', visibilityChanged);
        listening = true;
      }
      const current = entry;
      release = () => {
        current.listeners.delete(listener);
        // 离开后只保留尚未返回的批次，快速回访可重新订阅。结束后不继续空轮询。
        if (!current.busy && !current.listeners.size && entries.get(key) === current) entries.delete(key);
        schedule();
      };
      schedule();
    },
    { immediate: true },
  );
  onBeforeUnmount(() => release());
  return state;
}

export function refreshImagePreview(source: ImagePreviewSource, state?: ImagePreviewState) {
  const entry = entries.get(keyOf(source));
  if (!entry) return;
  if (state) {
    entry.state = state;
    entry.listeners.forEach((fn) => fn(state));
  }
  entry.generation++;
  entry.start = Date.now();
  entry.attempts = 0;
  entry.next = state ? nextCheck(state) : Date.now();
  schedule();
}
