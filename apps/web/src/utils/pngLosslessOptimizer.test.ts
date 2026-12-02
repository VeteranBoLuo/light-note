// @vitest-environment node
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { optimizePngLosslessly } from './pngLosslessOptimizer';

const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const width = 48;
const height = 24;
const scanlines = Buffer.alloc(height * (width * 4 + 1));
for (let row = 0; row < height; row++) {
  for (let column = 0; column < width; column++) {
    const offset = row * (width * 4 + 1) + column * 4 + 1;
    scanlines.set([column % 12, 64, 192, row % 2 ? 255 : 0], offset);
  }
}

function chunk(type: string, data = Buffer.alloc(0)) {
  const block = Buffer.alloc(data.length + 12);
  block.writeUInt32BE(data.length, 0);
  block.write(type, 4, 'ascii');
  data.copy(block, 8);
  block.writeUInt32BE(crc32(block.subarray(4, block.length - 4)), block.length - 4);
  return block;
}

function png(data = deflateSync(scanlines, { level: 0 }), animated = false) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([8, 6], 8); // RGBA, eight bits per channel
  return new Blob(
    [
      signature,
      chunk('IHDR', header),
      chunk('sRGB', Buffer.from([0])),
      ...(animated ? [chunk('acTL', Buffer.from([0, 0, 0, 2, 0, 0, 0, 0]))] : []),
      chunk('IDAT', data.subarray(0, 10)),
      chunk('IDAT', data.subarray(10)),
      chunk('tEXt', Buffer.from('Title\0workshop')),
      chunk('IEND'),
    ],
    { type: 'image/png' },
  );
}

async function decodeChunks(file: Blob) {
  const bytes = Buffer.from(await file.arrayBuffer());
  expect(bytes.subarray(0, 8)).toEqual(signature);
  const result: { type: string; data: Buffer }[] = [];
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const end = offset + 8 + length;
    expect(bytes.readUInt32BE(end)).toBe(crc32(bytes.subarray(offset + 4, end)));
    result.push({ type: bytes.toString('ascii', offset + 4, offset + 8), data: bytes.subarray(offset + 8, end) });
    offset = end + 4;
  }
  return result;
}

describe('PNG 无损优化', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('合并并重压 IDAT，保留透明像素和其他块，重新生成有效校验值', async () => {
    const original = png();
    const result = await optimizePngLosslessly(original);
    const blocks = await decodeChunks(result);
    expect(result.type).toBe('image/png');
    expect(result.size).toBeLessThan(original.size);
    expect(blocks.map(({ type }) => type)).toEqual(['IHDR', 'sRGB', 'IDAT', 'tEXt', 'IEND']);
    expect(inflateSync(blocks.find(({ type }) => type === 'IDAT')!.data)).toEqual(scanlines);
    expect(blocks.filter(({ type }) => type !== 'IDAT')).toEqual(
      (await decodeChunks(original)).filter(({ type }) => type !== 'IDAT'),
    );
  });

  it('已经无法继续缩小时返回原文件', async () => {
    const optimized = await optimizePngLosslessly(png());
    expect(await optimizePngLosslessly(optimized)).toBe(optimized);
  });

  it('流损坏、动画 PNG 或浏览器缺少压缩能力时保留原文件', async () => {
    const broken = png(Buffer.from('not a deflate stream'));
    const animated = png(undefined, true);
    expect(await optimizePngLosslessly(broken)).toBe(broken);
    expect(await optimizePngLosslessly(animated)).toBe(animated);
    vi.stubGlobal('CompressionStream', undefined);
    const original = png();
    expect(await optimizePngLosslessly(original)).toBe(original);
  });
});
