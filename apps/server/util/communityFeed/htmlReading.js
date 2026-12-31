import { createHash } from 'node:crypto';
import { Parser } from 'htmlparser2';
import { detectImageFormat } from '../imagePreview/format.js';
import { putObjectBodyToObs, createDownloadSignedUrl } from '../obsClient.js';
import redis from '../redisClient.js';

const prefix = 'community/html-reader/v1/';
const cacheKey = (post, revision) => 'community:html:v1:' + post + ':' + revision;
const maxImages = 200;
const lifetime = 30 * 86400;

// 只替换真实 img 的 src，保留原始脚本、样式和排版。原稿本身仍然自包含。
export function splitReadingImages(source) {
  const assets = new Map();
  const parts = [];
  let cursor = 0;
  const parser = new Parser({
    onopentag(tag, { src }) {
      if (tag !== 'img' || !src || assets.size >= maxImages) return;
      const match = /^data:(image\/(?:png|jpeg|gif|webp|avif));base64,/i.exec(src);
      if (!match) return;
      const raw = source.slice(parser.startIndex, parser.endIndex + 1);
      const offset = raw.indexOf(src);
      if (offset < 0 || raw.lastIndexOf(src) !== offset || !/\ssrc\s*=\s*["']?$/i.test(raw.slice(0, offset))) return;
      const encoded = src.slice(match[0].length);
      const bytes = Buffer.from(encoded, 'base64');
      const format = detectImageFormat(bytes);
      if (format?.mimeType !== match[1].toLowerCase() || bytes.toString('base64') !== encoded) return;
      const name = createHash('sha256').update(bytes).digest('hex') + '.' + format.type;
      if (!assets.has(name)) assets.set(name, { index: assets.size, bytes, type: format.mimeType });
      const start = parser.startIndex + offset;
      parts.push(source.slice(cursor, start), 'data:,ln-reader-' + assets.get(name).index);
      cursor = start + src.length;
    },
  });
  parser.end(source);
  parts.push(source.slice(cursor));
  return { document: parts.join(''), assets };
}

// 缓存只含正文和内容寻址文件名。必须先在数据库确认当前公开版本与访问权限。
export async function cachedReading(post, revision) {
  if (!redis.isReady) return null;
  try {
    const value = await redis.get(cacheKey(post, revision));
    if (!value) return null;
    const { document, names } = JSON.parse(value);
    if (!names?.length || names.length > maxImages || typeof document !== 'string') return null;
    // 十五分钟内复用同一签名，回看、放大和重新打开可以命中浏览器缓存。
    const expires = 7200 - (Math.floor(Date.now() / 1000) % 900);
    const images = names.map((name) => {
      if (!/^[a-f0-9]{64}\.(?:jpg|png|gif|avif|webp)$/.test(name)) throw new Error('INVALID_ASSET');
      return createDownloadSignedUrl({ objectKey: prefix + name, expires }).url;
    });
    return { document, images };
  } catch {
    return null;
  }
}

// 发布事务外预热。老帖或缓存丢失时也可重建，首次读取无需等待 OBS。
export async function warmReading(post, revision, source) {
  if (!redis.isReady || source.length < 65536) return;
  const key = cacheKey(post, revision);
  try {
    if (!(await redis.set(key + ':building', '1', { NX: true, EX: 300 }))) return;
    const { document, assets } = splitReadingImages(source);
    if (!assets.size || Buffer.byteLength(document) > 512 * 1024) {
      await redis.set(key + ':building', 'skip', { EX: lifetime });
      return;
    }
    const queue = assets.entries();
    let failed = false;
    async function upload() {
      for (const [name, { bytes, type }] of queue) {
        if (failed) return;
        try {
          await putObjectBodyToObs(prefix + name, bytes, type, { cacheControl: 'private, max-age=3600' });
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    }
    await Promise.all(Array.from({ length: 6 }, upload));
    await redis.set(key, JSON.stringify({ document, names: [...assets.keys()] }), { EX: lifetime });
  } catch {
    console.warn('[community] HTML 阅读缓存生成失败，保留单文件读取');
  }
}
