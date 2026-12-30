import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, rm, symlink, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { collectMedia, syncMedia, publish } from './lib/static-obs.mjs';

test('庄园仅分发公开媒体，按内容去重、增量更新且校验匿名访问', async (t) => {
  const dist = await mkdtemp(join(tmpdir(), 'ln-media-'));
  t.after(() => rm(dist, { recursive: true, force: true }));
  const root = join(dist, 'manor/knowledge-garden-v19');
  await mkdir(root, { recursive: true });
  for (const name of ['a.webp', 'b.webp', 'private.json', 'runtime.js']) await writeFile(join(root, name), 'first');
  await mkdir(join(dist, 'assets'));
  await mkdir(join(dist, 'screenshots'));
  await writeFile(join(dist, '.lightnote-release-assets'), 'assets/frame-AbCdE5_2.webp\nassets/main-12345678.js');
  await writeFile(join(dist, 'assets/frame-AbCdE5_2.webp'), 'art');
  await writeFile(join(dist, 'assets/old-12345678.webp'), 'old');
  await writeFile(join(dist, 'screenshots/demo.webp'), 'shot');
  await writeFile(join(dist, 'og-card.png'), 'card');
  await writeFile(
    join(dist, 'index.html'),
    '<head>https://boluo66.top/og-card.png</head><img src="/screenshots/demo.webp">',
  );
  const sw = join(dist, 'light-note-sw.js');
  await writeFile(sw, 'const STATIC_MEDIA = null;');
  const store = new Map();
  const client = {
    getObjectMetadata: async ({ Key }) => ({ CommonMsg: { Status: store.has(Key) ? 200 : 404 } }),
    putObject: async (opts) => {
      assert.equal(opts.ACL, 'public-read');
      assert.equal(opts.Bucket, 'light-note-static-cn');
      assert.equal(store.has(opts.Key), false);
      const data = await readFile(opts.SourceFile);
      store.set(opts.Key, {
        'content-type': opts.ContentType,
        'content-length': data.length,
        'cache-control': opts.CacheControl,
        etag: '"' + Buffer.from(opts.ContentMD5, 'base64').toString('hex') + '"',
        'access-control-allow-origin': '*',
      });
      return { CommonMsg: { Status: 200 } };
    },
  };
  const head = async (url) => new Response(null, { headers: store.get(new URL(url).pathname.slice(1)) });
  const { files, config } = await collectMedia(dist);
  assert.deepEqual(Object.keys(config.paths).sort(), [
    '/assets/frame-AbCdE5_2.webp',
    ...['a.webp', 'b.webp'].map((n) => '/manor/knowledge-garden-v19/' + n),
    '/og-card.png',
    '/screenshots/demo.webp',
  ]);
  assert.equal(files.size, 4);
  assert.equal(await syncMedia(dist, files, client, head), 4);
  assert.equal(await syncMedia(dist, files, client, head), 0);
  await writeFile(join(root, 'a.webp'), 'second');
  const next = await collectMedia(dist);
  assert.notEqual(
    next.config.paths['/manor/knowledge-garden-v19/a.webp'],
    config.paths['/manor/knowledge-garden-v19/a.webp'],
  );
  assert.equal(await syncMedia(dist, next.files, client, head), 1);
  assert.equal(store.size, 5);
  await assert.rejects(
    syncMedia(dist, files, client, async () => new Response(null, { status: 403 })),
    /public check failed/,
  );
  await assert.rejects(publish(dist, client, async () => new Response(null, { status: 403 })));
  assert.equal(await readFile(sw, 'utf8'), 'const STATIC_MEDIA = null;');
  const downloadPath = '/downloads/android/light-note-1.apk';
  await mkdir(join(dist, 'downloads/android'), { recursive: true });
  await writeFile(join(dist, downloadPath), 'apk');
  await publish(dist, client, head);
  assert.match(await readFile(sw, 'utf8'), /light-note-static-cn/);
  assert.doesNotMatch(await readFile(sw, 'utf8'), /apk/);
  const page = await readFile(join(dist, 'index.html'), 'utf8');
  assert.match(page, /id="lightnote-media"/);
  assert.ok(page.includes('src="' + config.base + config.paths['/screenshots/demo.webp'] + '"'));
  store.get(next.config.paths['/og-card.png']).etag = 'wrong';
  await assert.rejects(syncMedia(dist, files, client, head), /public check failed/);
  await symlink(join(root, 'private.json'), join(root, 'leak.webp'));
  await assert.rejects(collectMedia(dist), /link/);
});
