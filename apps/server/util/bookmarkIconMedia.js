import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';

// This namespace is keyed by the ORIGINAL public icon digest. Bump the version when changing the recipe.
const Bucket = 'light-note-static-cn';
const prefix = 'bookmark-icons/v1/';
const policy = 'public, max-age=31536000, immutable';
const namePattern = /^bookmark-icon-([a-f0-9]{64})\.(?:png|ico|jpe?g|webp)$/;
export const isBitmapIcon = (name) => namePattern.test(name);

// A single prefix inventory avoids a HEAD per historic icon on every release.
export async function missingBitmapIcons(client, names) {
  const known = new Set();
  let Marker;
  do {
    const page = await client.listObjects({ Bucket, Prefix: prefix, Marker, MaxKeys: 1000 });
    if (page.CommonMsg.Status !== 200) throw Error('ICON_INVENTORY_FAILED');
    const { Contents = [], NextMarker } = page.InterfaceResult;
    for (const item of Contents) known.add(item.Key);
    if (NextMarker && NextMarker === Marker) throw Error('ICON_INVENTORY_STALLED');
    Marker = NextMarker;
  } while (Marker);
  return names.filter((name) => {
    const match = namePattern.exec(name);
    return match && !known.has(prefix + match[1] + '.webp');
  });
}

export function bitmapFrame(bytes) {
  if (bytes.length < 12 || bytes.length > 4 * 1024 * 1024) return;
  if (bytes.readBigUInt64BE() === 0x89504e470d0a1a0an) {
    if (bytes.length < 24 || bytes.readUInt32BE(16) > 4096 || bytes.readUInt32BE(20) > 4096) return;
    return 'png:-[0]';
  }
  if (bytes.readUIntBE(0, 3) === 0xffd8ff) return 'jpeg:-[0]';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'webp:-[0]';
  if (bytes.readUInt32LE() !== 65536) return;
  const count = bytes.readUInt16LE(4);
  if (!count || count > 64 || 6 + count * 16 > bytes.length) return;
  // Prefer the smallest frame >=64px, or the largest available below that.
  let best = -1,
    score = -1;
  for (let i = 0; i < count; i++) {
    const off = 6 + i * 16;
    const length = bytes.readUInt32LE(off + 8);
    const start = bytes.readUInt32LE(off + 12);
    if (start < 6 + count * 16 || !length || start + length > bytes.length) return;
    const size = Math.min(bytes[off] || 256, bytes[off + 1] || 256);
    const value = (size >= 64 ? 512 - size : size) * 65536 + bytes.readUInt16LE(off + 6);
    if (value > score) {
      best = i;
      score = value;
    }
  }
  return 'ico:-[' + best + ']';
}

export async function iconWebp(bytes) {
  // Force a known raster decoder, never pass an external name/URL, SVG or arbitrary format to convert.
  const input = bitmapFrame(bytes);
  if (!input) return;
  const args = [
    '-limit',
    'thread',
    '1',
    '-limit',
    'memory',
    '96MiB',
    '-limit',
    'map',
    '32MiB',
    '-limit',
    'disk',
    '0',
    '-limit',
    'width',
    '4096',
    '-limit',
    'height',
    '4096',
    input,
    '-thumbnail',
    '64x64>',
    '-strip',
    '-quality',
    '84',
    'webp:-',
  ];
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.env.NOTE_IMAGE_MAGICK_BIN || process.env.AI_OCR_MAGICK_BIN || 'convert',
      args,
      {
        timeout: 4000,
        killSignal: 'SIGKILL',
        encoding: 'buffer',
        maxBuffer: 128 * 1024,
        env: { PATH: process.env.PATH, MAGICK_THREAD_LIMIT: '1' },
      },
      (error, result) => {
        if (error || result.toString('latin1', 8, 12) !== 'WEBP') reject(new Error('ICON_CONVERSION_FAILED'));
        else resolve(result);
      },
    );
    child.stdin.on('error', () => {}); // Early decoder exit is reported by execFile.
    child.stdin.end(bytes);
  });
}

// The Worker may fetch dozens of origins concurrently. Serialize image decoders, not OBS I/O.
let decoding = Promise.resolve();
const pending = new Map();
export async function publishIcon(client, name, bytes) {
  const hash = namePattern.exec(name)?.[1];
  if (!hash || createHash('sha256').update(bytes).digest('hex') !== hash) return;
  const Key = prefix + hash + '.webp';
  if (!pending.has(Key)) {
    pending.set(
      Key,
      upload(client, Key, bytes).finally(() => pending.delete(Key)),
    );
  }
  return pending.get(Key);
}

async function upload(client, Key, bytes) {
  const found = await client.getObjectMetadata({ Bucket, Key });
  if (found.CommonMsg.Status === 200) return { Key, uploaded: false };
  if (found.CommonMsg.Status !== 404) throw Error('ICON_METADATA_FAILED');
  const work = decoding.then(() => iconWebp(bytes));
  decoding = work.then(
    () => {},
    () => {},
  );
  const Body = await work;
  if (!Body) return;
  const result = await client.putObject({
    Bucket,
    Key,
    Body: Readable.from([Body]),
    ContentLength: Body.length,
    ACL: 'public-read',
    ContentType: 'image/webp',
    CacheControl: policy,
    ContentMD5: createHash('md5').update(Body).digest('base64'),
  });
  if (result.CommonMsg.Status !== 200) throw Error('ICON_UPLOAD_FAILED');
  return { Key, uploaded: true };
}
