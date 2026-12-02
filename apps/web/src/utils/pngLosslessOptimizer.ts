// PNG stores one zlib stream across consecutive IDAT chunks. Repacking that
// stream preserves scanline bytes, bit depth, transparency and color metadata.
const IHDR = 0x49484452;
const IDAT = 0x49444154;
const IEND = 0x49454e44;
const ACTL = 0x6163544c;
const CHUNK_OVERHEAD = 12;
const MAX_CHUNKS = 65_536;
const MAX_SCANLINE_BYTES = 200 * 1024 * 1024;

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function idatChecksum(type: Uint8Array, data: Uint8Array) {
  let crc = 0xffffffff;
  for (const bytes of [type, data]) {
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function readImageData(file: Blob) {
  const header = new DataView(await file.slice(0, 33).arrayBuffer());
  if (
    header.byteLength !== 33 ||
    header.getUint32(0) !== 0x89504e47 ||
    header.getUint32(4) !== 0x0d0a1a0a ||
    header.getUint32(8) !== 13 ||
    header.getUint32(12) !== IHDR
  ) {
    return;
  }
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  if (!width || !height) return;
  // RGBA16 uses at most 8 bytes per pixel. Adam7 uses up to seven filter bytes per row.
  const scanlineLimit = Math.min(MAX_SCANLINE_BYTES, width * height * 8 + height * 7);
  const parts: Blob[] = [];
  let start = -1;
  let end = -1;
  let offset = header.byteLength;
  for (let chunks = 0; chunks < MAX_CHUNKS && offset + CHUNK_OVERHEAD <= file.size; chunks++) {
    const chunk = new DataView(await file.slice(offset, offset + 8).arrayBuffer());
    const length = chunk.getUint32(0);
    const kind = chunk.getUint32(4);
    const next = offset + length + CHUNK_OVERHEAD;
    if (next > file.size || kind === ACTL) return;
    if (kind === IDAT) {
      if (start === -1) start = offset;
      else if (offset !== end) return; // IDAT chunks must be consecutive.
      parts.push(file.slice(offset + 8, next - 4));
      end = next;
    }
    if (kind === IEND) {
      if (length || !parts.length) return;
      return { parts, start, end, scanlineLimit };
    }
    offset = next;
  }
}

function limitStreamBytes(limit: number) {
  let total = 0;
  return new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(bytes, controller) {
      total += bytes.byteLength;
      if (total > limit) throw new RangeError('PNG stream exceeded its size limit');
      controller.enqueue(bytes);
    },
  });
}

export async function optimizePngLosslessly(file: Blob): Promise<Blob> {
  if (typeof CompressionStream === 'undefined' || typeof DecompressionStream === 'undefined') return file;
  try {
    const imageData = await readImageData(file);
    if (!imageData) return file;
    const { parts, start, end, scanlineLimit } = imageData;
    const maxCompressedBytes = end - start - CHUNK_OVERHEAD - 1;
    if (maxCompressedBytes <= 0) return file;
    const stream = new Blob(parts)
      .stream()
      .pipeThrough(new DecompressionStream('deflate'))
      .pipeThrough(limitStreamBytes(scanlineLimit))
      .pipeThrough(new CompressionStream('deflate'))
      .pipeThrough(limitStreamBytes(maxCompressedBytes));
    const data = await new Response(stream).arrayBuffer();
    const header = new Uint8Array(8);
    const view = new DataView(header.buffer);
    view.setUint32(0, data.byteLength);
    view.setUint32(4, IDAT);
    const crc = new ArrayBuffer(4);
    new DataView(crc).setUint32(0, idatChecksum(header.subarray(4), new Uint8Array(data)));
    return new Blob([file.slice(0, start), header, data, crc, file.slice(end)], { type: 'image/png' });
  } catch {
    // A failed optimization leaves an already usable file available for download.
    return file;
  }
}
