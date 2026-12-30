// Run from a verified Web stage with the server's installed SDK. No credentials in dist or CI.
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile, lstat } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const Bucket = 'light-note-static-cn';
const endpoint = 'https://obs.cn-south-1.myhuaweicloud.com';
const origin = 'https://' + Bucket + '.obs.cn-south-1.myhuaweicloud.com';
const cache = 'public, max-age=31536000, immutable';
const types = new Map([
  ['.webp', 'image/webp'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.mp3', 'audio/mpeg'],
]);
const manor = '/manor/knowledge-garden-v19/';
const marker = 'const STATIC_MEDIA = null;';
const digest = (algo, data, format) => createHash(algo).update(data).digest(format);

// Never scan uploads or a whole dist. Old APKs and inherited assets are not release inputs.
export async function collectMedia(dist) {
  const files = new Map();
  const paths = {};
  async function add(path, group) {
    if (!/^\/[\w./-]+$/.test(path) || path.includes('/.')) throw Error('Invalid media path');
    const file = join(dist, path);
    if (!(await lstat(file)).isFile()) throw Error('Unexpected link in media');
    const body = await readFile(file);
    if (!body.length) throw Error('Empty media');
    const hash = digest('sha256', body, 'base64url');
    const key = group + '/v1/' + hash + extname(path);
    paths[path] = key;
    files.set(key, { path, size: body.length, type: types.get(extname(path)), md5: digest('md5', body, 'hex') });
  }
  async function directory(path) {
    if (!(await lstat(join(dist, path))).isDirectory()) throw Error('Unexpected directory link');
  }
  async function walk(dir, group, match) {
    await directory(dir);
    for (const entry of await readdir(join(dist, dir), { withFileTypes: true })) {
      const path = dir + entry.name;
      if (entry.isDirectory()) await walk(path + '/', group, match);
      else if (!entry.isFile()) throw Error('Unexpected link in media');
      else if (match.test(path)) await add(path, group);
    }
  }
  await directory('/manor');
  await walk(manor, 'manor', /\.(webp|png|svg|mp3)$/);
  if (!files.size) throw Error('Missing manor media');
  await directory('/assets');
  const releaseFiles = await readFile(join(dist, '.lightnote-release-assets'), 'utf8');
  for (const name of releaseFiles.split('\n')) {
    if (/^assets\/[\w-]+-[\w-]{8}\.webp$/.test(name)) await add('/' + name, 'artwork');
  }
  await walk('/screenshots/', 'screenshots', /\.webp$/);
  await add('/og-card.png', 'brand');
  return { files, config: { base: origin + '/', paths } };
}

export async function syncMedia(dist, files, client, head = fetch) {
  let uploaded = 0;
  const queue = [...files];
  async function worker() {
    while (queue.length) {
      const [Key, file] = queue.pop();
      const metadata = await client.getObjectMetadata({ Bucket, Key });
      if (metadata.CommonMsg.Status === 404) {
        const Body = await readFile(join(dist, file.path));
        if (digest('sha256', Body, 'base64url') !== Key.split('/').pop().split('.')[0]) throw Error('Media changed');
        const result = await client.putObject({
          Bucket,
          Key,
          SourceFile: join(dist, file.path),
          ACL: 'public-read',
          ContentType: file.type,
          CacheControl: cache,
          ContentMD5: Buffer.from(file.md5, 'hex').toString('base64'),
        });
        if (result.CommonMsg.Status !== 200)
          throw Error('OBS upload failed ' + result.CommonMsg.Status + ' ' + result.CommonMsg.Code + ' ' + file.path);
        uploaded++;
      } else if (metadata.CommonMsg.Status !== 200) throw Error('OBS metadata unavailable');
      // Anonymous access, CORS and byte identity must all work before switching dist.
      const response = await head(origin + '/' + Key, {
        method: 'HEAD',
        redirect: 'error',
        headers: { Origin: 'https://boluo66.top' },
        signal: AbortSignal.timeout(12000),
      });
      const headers = response.headers;
      if (
        response.status !== 200 ||
        headers.get('etag') !== '"' + file.md5 + '"' ||
        Number(headers.get('content-length')) !== file.size ||
        headers.get('content-type') !== file.type ||
        headers.get('cache-control') !== cache ||
        headers.get('access-control-allow-origin') !== '*'
      ) {
        throw Error('OBS public check failed: ' + file.path);
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  return uploaded;
}

// First visits and crawlers can load the public landing art before the SW takes control.
async function preparePublicPages(dist, { base, paths }) {
  const direct = Object.fromEntries(Object.entries(paths).filter(([path]) => path.startsWith('/screenshots/')));
  const data = '<script id="lightnote-media" type="application/json">' + JSON.stringify(direct) + '</script>';
  for (const page of [
    'index.html',
    '__seo/root/index.html',
    'download/android/index.html',
    'browser-extension/index.html',
    'updateLogs/index.html',
  ]) {
    const file = join(dist, page);
    const html = await readFile(file, 'utf8').catch((error) => {
      if (page !== 'index.html' && error.code === 'ENOENT') return null;
      throw error;
    });
    if (!html) continue;
    let output = html.replaceAll('https://boluo66.top/og-card.png', base + paths['/og-card.png']);
    // Keep the prerendered src/srcset and client render identical to prevent duplicate first loads.
    if (html.includes('/screenshots/')) {
      output = output
        .replace(/\/screenshots\/[\w/-]+\.webp/g, (path) => (direct[path] ? base + direct[path] : path))
        .replace('</head>', () => data + '</head>');
    }
    await writeFile(file, output);
  }
}

export async function publish(dist, client, head) {
  const sw = join(dist, 'light-note-sw.js');
  const source = await readFile(sw, 'utf8');
  if (source.split(marker).length !== 2) throw Error('Missing SW media marker');
  const { files, config } = await collectMedia(dist);
  const uploaded = await syncMedia(dist, files, client, head);
  await preparePublicPages(dist, config);
  await writeFile(
    sw,
    source.replace(marker, () => 'const STATIC_MEDIA = ' + JSON.stringify(config) + ';'),
  );
  console.log('公共素材 OBS 校验完成', {
    paths: Object.keys(config.paths).length,
    objects: files.size,
    uploaded,
  });
}

if (process.argv[1] === '-' || (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)) {
  try {
    if (process.argv[2] !== '--sync' || !process.argv[3]) throw Error('Expected --sync <dist>');
    const require = createRequire(resolve('package.json'));
    const env = require('dotenv').parse(await readFile('.env'));
    if (!env.OBS_AK || !env.OBS_SK) throw Error('Missing OBS credentials');
    const Obs = require('esdk-obs-nodejs');
    const client = new Obs({
      access_key_id: env.OBS_AK,
      secret_access_key: env.OBS_SK,
      server: endpoint,
    });
    await publish(resolve(process.argv[3]), client);
    client.close();
  } catch (error) {
    console.error(
      '公共素材 OBS 同步中止',
      error.message?.startsWith('OBS public check failed:') ? error.message : error.name,
    );
    process.exit(1);
  }
}
