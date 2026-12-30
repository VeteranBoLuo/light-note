const CACHE_NAME = 'light-note-pwa-v3';
const OFFLINE_URL = '/pwa-offline.html';
const OFFLINE_ASSETS = [OFFLINE_URL, '/icon-192.png?v=7'];
const OFFLINE_STATIC_PATHS = new Set(['/icon-192.png']);
// 构建产物按内容哈希命名、永不同址改写，可缓存优先；改为 false 并发布即可让所有客户端停用并清空资源缓存。
const ASSET_CACHE_ENABLED = true;
const ASSET_CACHE_PREFIX = 'light-note-assets-';
const ASSET_CACHE = `${ASSET_CACHE_PREFIX}v1`;
// 只保留当前与上一版本的资源，与服务器保留的版本范围一致。
const RELEASE_STATE_KEY = '/__light-note-sw/release-assets';
const RELEASE_MANIFEST_URL = '/.lightnote-release-assets';
// App 由原生出错页处理导航失败；分享文件等原生拦截路径也不能经过 Service Worker。
const APP_MODE = /[?&]app=1(?:&|$)/.test(self.location.search || '');

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(OFFLINE_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      // App 不接管页面导航，导航预加载只会多出一次无人使用的页面请求。
      APP_MODE ? self.registration.navigationPreload?.disable() : self.registration.navigationPreload?.enable(),
      caches
        .keys()
        .then((cacheNames) =>
          Promise.all(
            cacheNames
              .filter(
                (cacheName) =>
                  (cacheName.startsWith('light-note-pwa-') && cacheName !== CACHE_NAME) ||
                  (cacheName.startsWith(ASSET_CACHE_PREFIX) && (!ASSET_CACHE_ENABLED || cacheName !== ASSET_CACHE)),
              )
              .map((cacheName) => caches.delete(cacheName)),
          ),
        ),
    ]),
  );
});

function isAssetRequest(request, requestUrl) {
  return (
    ASSET_CACHE_ENABLED &&
    requestUrl.origin === self.location.origin &&
    requestUrl.pathname.startsWith('/assets/') &&
    request.mode !== 'navigate' &&
    !request.headers?.has?.('range')
  );
}

async function cacheFirst(request, url) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetchPublicMedia(request, url);
  // 只保存完整的同源成功响应；写入失败（如配额不足）不影响本次请求。
  if (response.status === 200 && (response.type === 'basic' || response.type === 'default')) {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

// 预览仅让当前页面的 <img> 显示站点图标。一次性路径不含域名，不读写 Cache Storage。
const PREVIEW_ICON_PATH = '/__light-note-sw/bookmark-icon/';
const pendingIcons = new Map();
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'bookmark.previewIcon' || !event.ports?.[0] || !event.source?.id) return;
  if (new URL(event.source.url).origin !== self.location.origin) return;
  const host = event.data.host;
  // 只接受主机名，排除 IP、端口、单段地址与常见内网后缀，路径固定为 /favicon.ico。
  if (typeof host !== 'string' || host.length > 253 || !/^(?:[a-z0-9-]+\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(host)
    || /\.(?:localhost|local|lan|home|internal|intranet|corp|arpa|onion|test|invalid)$/.test(host)) return;

  const path = PREVIEW_ICON_PATH + crypto.randomUUID();
  const port = event.ports[0];
  const controller = new AbortController();
  const cancel = () => {
    clearTimeout(timer);
    pendingIcons.delete(path);
    controller.abort();
    port.close();
  };
  const timer = setTimeout(cancel, 5000);
  port.onmessage = cancel;
  pendingIcons.set(path, { clientId: event.source.id, host, signal: controller.signal });
  port.postMessage(path);
});

// 发布时只在 OBS 全量校验通过后写入。未接管的页面和本地构建沿用原站。
const STATIC_MEDIA = null;
const bookmarkBitmap = /^\/uploads\/bookmark-icon-([a-f0-9]{64})\.(?:png|ico|jpe?g|webp)$/;
let retryMediaAt = 0;

async function fetchPublicMedia(request, url, iconHash) {
  if (!STATIC_MEDIA || url.search || Date.now() < retryMediaAt || request.signal.aborted) return fetch(request);
  const path = url.pathname;
  const key = iconHash ? 'bookmark-icons/v1/' + iconHash + '.webp' : STATIC_MEDIA.paths[path];
  if (!key) return fetch(request);
  const hash = key.split('/').pop().split('.')[0];
  const range = request.headers.get('range');
  const interval = range?.match(/^bytes=(\d+)-(\d*)$/);
  if (range && (!interval || !path.endsWith('.mp3'))) return fetch(request);

  // OBS 的不可变地址共用浏览器 HTTP 缓存。校验完整内容后只转交媒体，不透传附件头。
  const controller = new AbortController();
  const cancel = () => controller.abort();
  request.signal.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, iconHash ? 3000 : 8000);
  try {
    const response = await fetch(STATIC_MEDIA.base + key, {
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
      cache: 'force-cache', signal: controller.signal,
      // 图标以原图哈希寻址，返回的是重新编码的小图。
      integrity: iconHash ? '' : 'sha256-' + hash.replace(/-/g, '+').replace(/_/g, '/') + '=',
    });
    if (response.status !== 200) {
      if (response.status === 404 || response.status === 403) return fetch(request);
      throw Error('Media unavailable');
    }
    const blob = await response.blob();
    if (!blob.size || (iconHash && (blob.size > 128 * 1024 || blob.type !== 'image/webp')) ||
        !/^(image\/(png|webp|svg\+xml)|audio\/mpeg)$/.test(blob.type)) throw Error('Invalid media');
    const headers = { 'Content-Type': blob.type, 'Content-Length': String(blob.size) };
    // Safari 音频探测与跳转使用单段 Range，复用已校验的整曲。
    if (interval) {
      const start = Number(interval[1]);
      const end = Math.min(Number(interval[2] || blob.size - 1), blob.size - 1);
      if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } });
      return new Response(blob.slice(start, end + 1), { status: 206, headers: {
        ...headers, 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${blob.size}`,
      } });
    }
    return new Response(blob, { headers });
  } catch (error) {
    if (request.signal.aborted) throw error;
    retryMediaAt = Date.now() + 30000;
    return fetch(request);
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener('abort', cancel);
  }
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin === self.location.origin && requestUrl.pathname.startsWith(PREVIEW_ICON_PATH)) {
    const preview = pendingIcons.get(requestUrl.pathname);
    if (!preview || preview.clientId !== event.clientId || event.request.destination !== 'image' || event.request.mode !== 'no-cors') {
      event.respondWith(Response.error());
      return;
    }
    pendingIcons.delete(requestUrl.pathname);
    // 不读取跨域响应内容，由浏览器直接解码，解析失败时页面继续显示首字母。
    event.respondWith(fetch(`https://${preview.host}/favicon.ico`, {
      mode: 'no-cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: preview.signal,
    }));
    return;
  }
  if (STATIC_MEDIA && requestUrl.origin === self.location.origin && !requestUrl.search &&
      event.request.destination === 'image' && !event.request.headers.has('range')) {
    const hash = bookmarkBitmap.exec(requestUrl.pathname)?.[1];
    if (hash || requestUrl.pathname.startsWith('/screenshots/') || requestUrl.pathname === '/og-card.png') {
      event.respondWith(fetchPublicMedia(event.request, requestUrl, hash));
      return;
    }
  }
  if (isAssetRequest(event.request, requestUrl)) {
    event.respondWith(cacheFirst(event.request, requestUrl));
    return;
  }
  if (
    requestUrl.origin === self.location.origin &&
    requestUrl.pathname.startsWith('/manor/') &&
    event.request.mode !== 'navigate'
  ) {
    // Forward public manor subresources explicitly. In WebKit, falling through
    // a controlling fetch handler can bypass the HTTP cache on iframe reloads.
    event.respondWith(fetchPublicMedia(event.request, requestUrl));
    return;
  }
  if (requestUrl.origin === self.location.origin && OFFLINE_STATIC_PATHS.has(requestUrl.pathname)) {
    event.respondWith(
      (async () => {
        return (await caches.match(event.request, { ignoreSearch: true })) || fetch(event.request);
      })(),
    );
    return;
  }

  if (event.request.mode !== 'navigate' || APP_MODE) return;
  event.respondWith(
    (async () => {
      try {
        const preloadResponse = await event.preloadResponse;
        return preloadResponse || (await fetch(event.request));
      } catch {
        return (await caches.match(OFFLINE_URL)) || Response.error();
      }
    })(),
  );
});

async function readReleaseState(cache) {
  try {
    const stored = await cache.match(RELEASE_STATE_KEY);
    const state = stored ? await stored.json() : null;
    if (Array.isArray(state?.current) && Array.isArray(state?.previous)) return state;
  } catch {
    // 状态损坏时按首次同步处理。
  }
  return { current: [], previous: [] };
}

// 页面启动后读取线上发布清单：版本变化时把旧的当前版本降为上一版本，并删除两版之外的缓存。
async function syncReleaseAssets() {
  if (!ASSET_CACHE_ENABLED) return { enabled: false };
  const response = await fetch(RELEASE_MANIFEST_URL, { cache: 'no-cache', credentials: 'same-origin' });
  if (!response.ok) return { enabled: true, synced: false };
  const current = (await response.text())
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^assets\/[\w./-]+$/.test(line))
    .map((line) => `/${line}`)
    .sort();
  if (!current.length) return { enabled: true, synced: false };
  const cache = await caches.open(ASSET_CACHE);
  const state = await readReleaseState(cache);
  if (state.current.join('\n') !== current.join('\n')) {
    state.previous = state.current;
    state.current = current;
    await cache.put(
      RELEASE_STATE_KEY,
      new Response(JSON.stringify(state), { headers: { 'Content-Type': 'application/json' } }),
    );
  }
  const keep = new Set([...state.current, ...state.previous, RELEASE_STATE_KEY]);
  let pruned = 0;
  for (const request of await cache.keys()) {
    if (keep.has(new URL(request.url).pathname)) continue;
    await cache.delete(request);
    pruned++;
  }
  return { enabled: true, synced: true, pruned };
}

let assetSyncSerial = Promise.resolve();
self.addEventListener('message', (event) => {
  if (!event.source?.url || new URL(event.source.url).origin !== self.location.origin) return;
  if (event.data?.type !== 'assets.sync') return;
  const result = assetSyncSerial.then(syncReleaseAssets);
  assetSyncSerial = result.catch(() => {});
  event.waitUntil(
    result
      .then((summary) => event.ports[0]?.postMessage(summary))
      .catch(() => event.ports[0]?.postMessage({ error: 'ASSET_SYNC_FAILED' })),
  );
});

// Push state contains only this installation's binding and short-lived dedup IDs.
// No notification bodies or private API responses are cached.
function pushStore(mode, operation) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('light-note-push', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('state');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction('state', mode);
      const request = operation(tx.objectStore('state'));
      tx.oncomplete = () => {
        db.close();
        resolve(request?.result);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
const readPushBinding = () => pushStore('readonly', (store) => store.get('binding'));
const matchesBinding = (binding, data) =>
  binding &&
  binding.id === data.subscriptionId &&
  binding.generation === data.generation &&
  binding.userId === data.userId;
let pushSerial = Promise.resolve();
function serializePush(action) {
  const result = pushSerial.then(action);
  pushSerial = result.catch(() => {});
  return result;
}
self.addEventListener('message', (event) => {
  if (!event.source?.url || new URL(event.source.url).origin !== self.location.origin) return;
  if (!['push.binding.get', 'push.binding.set'].includes(event.data?.type)) return;
  event.waitUntil(
    serializePush(async () => {
      if (event.data.type === 'push.binding.set') {
        const binding = event.data.binding || null;
        await pushStore('readwrite', (store) => store.put(binding, 'binding'));
        for (const notification of await self.registration.getNotifications()) {
          if (!matchesBinding(binding, notification.data || {})) notification.close();
        }
      }
      event.ports[0]?.postMessage({ binding: await readPushBinding() });
    }).catch(() => event.ports[0]?.postMessage({ error: 'PUSH_STORAGE_FAILED' })),
  );
});
self.addEventListener('push', (event) => {
  event.waitUntil(
    serializePush(async () => {
      let data;
      try {
        data = event.data?.json();
      } catch {
        return;
      }
      if (data?.version !== 1 || !/^[a-f0-9-]{36}$/i.test(data.notificationId || '')) return;
      if (!matchesBinding(await readPushBinding(), data)) return;
      const key = `${data.generation}:${data.notificationId}`;
      const seen = (await pushStore('readonly', (store) => store.get('seen'))) || {};
      if (seen[key]) return;
      await self.registration.showNotification(data.title || '轻笺', {
        body: data.body || '',
        icon: '/icon-192.png?v=7',
        tag: `light-note:${key}`,
        renotify: false,
        data: {
          notificationId: data.notificationId,
          subscriptionId: data.subscriptionId,
          generation: data.generation,
          userId: data.userId,
        },
      });
      seen[key] = Date.now();
      for (const id of Object.keys(seen)) if (seen[id] < Date.now() - 2 * 86400000) delete seen[id];
      await pushStore('readwrite', (store) => store.put(seen, 'seen'));
      for (const client of await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
        client.postMessage({ type: 'push.received', userId: data.userId });
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    serializePush(async () => {
      const data = event.notification.data || {};
      if (!matchesBinding(await readPushBinding(), data)) return;
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const client =
        clients.find((item) => item.focused && new URL(item.url).origin === self.location.origin) ||
        clients.find((item) => new URL(item.url).origin === self.location.origin);
      if (client) {
        await client.focus();
        // Acknowledgement avoids losing a click while an existing tab is still booting.
        const delivered = await new Promise((resolve) => {
          const channel = new MessageChannel();
          const timeout = setTimeout(() => resolve(false), 1500);
          channel.port1.onmessage = (event) => {
            clearTimeout(timeout);
            channel.port1.close();
            resolve(event.data === 'handled');
          };
          client.postMessage({ type: 'push.open', ...data }, [channel.port2]);
        });
        if (delivered) return;
      }
      const url = `/notifications?notificationId=${encodeURIComponent(data.notificationId)}&pushOwner=${encodeURIComponent(data.userId)}`;
      if (client) await client.navigate(url);
      else await self.clients.openWindow(url);
    }),
  );
});
