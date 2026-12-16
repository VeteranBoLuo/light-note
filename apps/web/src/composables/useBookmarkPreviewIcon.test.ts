import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { MessageChannel } from 'node:worker_threads';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { useBookmarkPreviewIcon } from './useBookmarkPreviewIcon';

const script = readFileSync('public/light-note-sw.js', 'utf8');
let scope: ReturnType<typeof effectScope>;

// 使用真实 Worker 脚本和消息端口，外站响应只交给图片请求。
function preview() {
  const listeners: Record<string, Function[]> = {};
  const origin = 'https://light.test';
  const fetch = vi.fn(async (_url: string, _options: RequestInit) => new Response('icon'));
  const self = {
    location: { origin },
    addEventListener(name: string, listener: Function) {
      (listeners[name] ??= []).push(listener);
    },
  };
  runInNewContext(script, {
    self, URL, Response, fetch, AbortController, setTimeout, clearTimeout, crypto: { randomUUID },
  });
  const postMessage = vi.fn((data, ports) => {
    const source = { url: origin + '/manage/editBookmark/add', id: 'editor' };
    listeners.message.forEach(fn => fn({ source, data, ports }));
  });
  const request = (path: string, clientId = 'editor', destination = 'image') => {
    const respondWith = vi.fn();
    const request = { url: origin + path, method: 'GET', destination, mode: 'no-cors' };
    listeners.fetch.forEach(fn => fn({ request, clientId, respondWith }));
    return respondWith.mock.calls[0][0];
  };
  const serviceWorker = Object.assign(new EventTarget(), { controller: { postMessage } as { postMessage: typeof postMessage } | null });
  vi.stubGlobal('MessageChannel', MessageChannel);
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: serviceWorker });
  const url = ref('');
  const saved = ref('');
  const sites = [{ url: 'https://saved.example.org/page', iconUrl: '/uploads/bookmark-icon-123.png' }];
  const src = scope.run(() => useBookmarkPreviewIcon(url, saved, () => sites))!;
  return { url, src, saved, request, fetch, postMessage, serviceWorker };
}

beforeEach(() => {
  scope = effectScope();
  vi.useFakeTimers();
});

afterEach(() => {
  scope.stop();
  vi.runOnlyPendingTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  vi.useRealTimers();
});

describe('书签编辑临时图标', () => {
  it('域名停稳才请求，不传路径、参数或凭据，同站跳转不重取，离开中止请求', async () => {
    const { url, src, postMessage, request, fetch } = preview();
    url.value = 'https://first.example.org';
    await vi.advanceTimersByTimeAsync(350);
    url.value = 'https://second.example.org/path?key=private#part';
    await vi.advanceTimersByTimeAsync(499);
    expect(postMessage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(src.value).toBeTruthy());
    expect(postMessage.mock.calls[0][0]).toEqual({ type: 'bookmark.previewIcon', host: 'second.example.org' });
    expect(src.value).not.toContain('example.org');
    expect((await request(src.value, 'other')).type).toBe('error');
    expect((await request(src.value, 'editor', 'script')).type).toBe('error');
    expect(fetch).not.toHaveBeenCalled();
    expect((await request(src.value)).ok).toBe(true);
    expect((await request(src.value)).type).toBe('error');
    expect(fetch).toHaveBeenCalledExactlyOnceWith('https://second.example.org/favicon.ico', expect.objectContaining({
      mode: 'no-cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
    }));
    url.value = 'https://second.example.org/another';
    await vi.advanceTimersByTimeAsync(550);
    expect(postMessage).toHaveBeenCalledTimes(1);
    const signal = fetch.mock.calls[0][1].signal;
    expect(signal.aborted).toBe(false);
    scope.stop();
    await vi.waitFor(() => expect(signal.aborted).toBe(true));
  });

  it('编辑原站、轻笺和列表中已有同站图标无需外部请求', async () => {
    const { url, src, saved, postMessage } = preview();
    url.value = 'https://saved.example.org/new';
    saved.value = '/uploads/original.png';
    await vi.advanceTimersByTimeAsync(510);
    expect(src.value).toBe(saved.value);
    saved.value = '';
    await vi.advanceTimersByTimeAsync(510);
    expect(src.value).toBe('/uploads/bookmark-icon-123.png');
    url.value = 'https://boluo66.top';
    await vi.advanceTimersByTimeAsync(510);
    expect(src.value).toContain('/favicon.svg');
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('临时路径超时失效，切站或清空地址立即撤下旧图', async () => {
    const { url, src, request, fetch } = preview();
    url.value = 'https://old.example.org';
    await vi.advanceTimersByTimeAsync(510);
    await vi.waitFor(() => expect(src.value).toBeTruthy());
    await vi.advanceTimersByTimeAsync(5000);
    expect((await request(src.value)).type).toBe('error');
    expect(fetch).not.toHaveBeenCalled();
    url.value = 'https://new.example.org';
    await nextTick();
    expect(src.value).toBe('');
    await vi.advanceTimersByTimeAsync(510);
    await vi.waitFor(() => expect(src.value).toBeTruthy());
    url.value = '';
    await nextTick();
    expect(src.value).toBe('');
  });

  it('首次打开等待浏览器接管，等待期间更换地址只处理当前站点', async () => {
    const { url, src, postMessage, serviceWorker } = preview();
    serviceWorker.controller = null;
    url.value = 'https://first.example.org';
    await vi.advanceTimersByTimeAsync(510);
    url.value = 'https://second.example.org';
    await vi.advanceTimersByTimeAsync(510);
    expect(src.value).toBe('');
    serviceWorker.controller = { postMessage };
    serviceWorker.dispatchEvent(new Event('controllerchange'));
    await vi.waitFor(() => expect(src.value).toBeTruthy());
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage.mock.calls[0][0].host).toBe('second.example.org');
  });

  it('不自动访问 IP、局域网、带凭据或非标准端口的地址', async () => {
    const { url, src, fetch } = preview();
    for (const site of ['127.0.0.1', '[::1]', 'localhost', 'host.local', 'a.internal', 'name@example.org', 'example.org:8080']) {
      url.value = 'https://' + site;
      await vi.advanceTimersByTimeAsync(510);
      expect(src.value).toBe('');
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});
