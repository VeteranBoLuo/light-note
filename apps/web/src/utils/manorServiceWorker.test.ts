import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const source = readFileSync(resolve(process.cwd(), 'public/light-note-sw.js'), 'utf8');
function harness(media?: Record<string, string>) {
  const paths = Object.fromEntries(Object.entries(media || {}).map(([name, hash]) => [
    '/manor/' + name, 'manor/v1/' + hash + name.slice(name.lastIndexOf('.')),
  ]));
  const config = { base: 'https://media.test/', paths };
  const listeners: Record<string, Function> = {};
  const fetch = vi.fn().mockResolvedValue(new Response('public asset'));
  const match = vi.fn().mockResolvedValue(new Response('offline asset'));
  runInNewContext(media ? source.replace('const STATIC_MEDIA = null;', 'const STATIC_MEDIA = ' + JSON.stringify(config) + ';') : source, {
    AbortController, setTimeout, clearTimeout,
    self: { location: { origin: 'https://light.test' }, addEventListener: (name, fn) => { listeners[name] = fn; } },
    URL, Response, fetch, caches: { match },
  });
  const dispatch = (request: Pick<Request, 'url' | 'method' | 'mode'>, preloadResponse?: Promise<Response>) => {
    const respondWith = vi.fn();
    listeners.fetch({ request, preloadResponse, respondWith });
    return respondWith;
  };
  return { fetch, match, dispatch };
}

describe('庄园公开素材的 Service Worker 网络转发', () => {
  it('保留原 Request 的缓存与凭据模式，直接返回网络层的图片响应', async () => {
    const h = harness(), response = new Response('image bytes', { headers: { 'Content-Type': 'image/webp' } });
    h.fetch.mockResolvedValueOnce(response);
    const request = new Request('https://light.test/manor/knowledge-garden-v19/courtyard/pc-scene-r58.webp', {
      cache: 'force-cache', credentials: 'omit',
    });
    const respond = h.dispatch(request);
    expect(respond).toHaveBeenCalledOnce();
    expect(await respond.mock.calls[0][0]).toBe(response);
    expect(h.fetch).toHaveBeenCalledExactlyOnceWith(request);
    expect(request.cache).toBe('force-cache');
    expect(request.credentials).toBe('omit');
    expect(h.match).not.toHaveBeenCalled();
  });

  it('账号 API、跨域同名路径和非 GET 请求保持原处理边界', () => {
    const h = harness();
    for (const request of [
      new Request('https://light.test/api/growth/manor'),
      new Request('https://external.test/manor/picture-r1.webp'),
      new Request('https://light.test/manor/picture-r1.webp', { method: 'POST' }),
    ]) expect(h.dispatch(request)).not.toHaveBeenCalled();
    expect(h.fetch).not.toHaveBeenCalled();
    expect(h.match).not.toHaveBeenCalled();
  });

  it('场景文档导航继续复用导航预加载响应', async () => {
    const h = harness(), response = new Response('<html>scene</html>');
    const respond = h.dispatch({ url: 'https://light.test/manor/index.html?bridge=fixture', method: 'GET', mode: 'navigate' }, Promise.resolve(response));
    expect(await respond.mock.calls[0][0]).toBe(response);
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('原有离线图标继续读取离线缓存', async () => {
    const h = harness(), request = new Request('https://light.test/icon-192.png?v=7');
    const respond = h.dispatch(request);
    expect(await (await respond.mock.calls[0][0]).text()).toBe('offline asset');
    expect(h.match).toHaveBeenCalledExactlyOnceWith(request, { ignoreSearch: true });
    expect(h.fetch).not.toHaveBeenCalled();
  });
});

describe('发布后的庄园 OBS 分发', () => {
  const hash = 'a'.repeat(43);
  const image = 'https://light.test/manor/scene.webp';
  const fixture = () => harness({ 'scene.webp': hash, 'track.mp3': hash });
  it('仅匹配清单中的公开资源，使用不带凭据的内容地址和完整性校验', async () => {
    const h = fixture();
    h.fetch.mockResolvedValueOnce(new Response('art', {
      headers: { 'Content-Type': 'image/webp', 'Content-Disposition': 'attachment' },
    }));
    const result = await h.dispatch(new Request(image)).mock.calls[0][0];
    expect(h.fetch).toHaveBeenCalledWith('https://media.test/manor/v1/' + hash + '.webp', expect.objectContaining({
      credentials: 'omit', redirect: 'error', cache: 'force-cache', integrity: 'sha256-' + hash + '=',
    }));
    expect(result.headers.has('Content-Disposition')).toBe(false);
    expect(await result.text()).toBe('art');
    for (const url of [image + '?custom=1', 'https://light.test/manor/runtime.js']) {
      const req = new Request(url);
      await h.dispatch(req).mock.calls[0][0];
      expect(h.fetch).toHaveBeenLastCalledWith(req);
    }
  });
  it('OBS 不可用时回退原始请求，前台已取消则不再发起下载', async () => {
    const h = fixture();
    const req = new Request(image);
    h.fetch.mockRejectedValueOnce(new TypeError('integrity'));
    await h.dispatch(req).mock.calls[0][0];
    expect(h.fetch).toHaveBeenLastCalledWith(req);
    const controller = new AbortController();
    const active = fixture();
    active.fetch.mockRejectedValueOnce(new Error('aborted'));
    const result = active.dispatch(new Request(image, { signal: controller.signal })).mock.calls[0][0];
    controller.abort();
    await expect(result).rejects.toThrow('aborted');
    expect(active.fetch).toHaveBeenCalledTimes(1);
  });
  it('音频只返回所需字节并支持开放结尾', async () => {
    const h = fixture();
    for (const [range, content] of [['bytes=0-1','ab'],['bytes=2-','cdef']]) {
      h.fetch.mockResolvedValueOnce(new Response('abcdef', { headers: { 'Content-Type': 'audio/mpeg' } }));
      const result = await h.dispatch(new Request('https://light.test/manor/track.mp3', { headers: { Range: range } })).mock.calls[0][0];
      expect(result.status).toBe(206);
      expect(result.headers.get('Content-Length')).toBe(String(content.length));
      expect(await result.text()).toBe(content);
    }
  });
});
