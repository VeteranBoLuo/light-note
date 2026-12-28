/** 只按需读取 ZIP 里用到的内容：先看目录，再解开需要的那几个文件，不把整个备份读进内存。 */
export interface ZipEntry {
  name: string;
  size: number;
  compressedSize: number;
  crc: number;
  method: number;
  offset: number;
}

export class ZipError extends Error {}

const EOCD = 0x06054b50;
const EOCD64_LOCATOR = 0x07064b50;
const EOCD64 = 0x06064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const FULL_32 = 0xffffffff;
const MAX_ENTRIES = 200_000;

/** 太旧的浏览器没有内置解压能力。 */
export function canReadZip() {
  try {
    return Boolean(new DecompressionStream('deflate-raw'));
  } catch {
    return false;
  }
}

const view = async (blob: Blob, start: number, end: number) => new DataView(await blob.slice(start, end).arrayBuffer());
const big = (data: DataView, offset: number) => Number(data.getBigUint64(offset, true));

function decodeName(bytes: Uint8Array, utf8: boolean) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Windows 自带的压缩工具重新打包后，中文名可能是 GBK。
    return new TextDecoder(utf8 ? 'utf-8' : 'gbk').decode(bytes);
  }
}

async function readDirectoryRange(blob: Blob) {
  const tailStart = Math.max(0, blob.size - 65_557);
  const tail = await view(blob, tailStart, blob.size);
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at, true) !== EOCD) at--;
  if (at < 0) {
    // 开头是 ZIP、结尾却没有目录，说明文件没有下载完。
    const head = blob.size > 4 && (await view(blob, 0, 4)).getUint32(0, true);
    throw new ZipError(head === LOCAL ? 'BROKEN' : 'NOT_ZIP');
  }
  let count = tail.getUint16(at + 10, true);
  let size = tail.getUint32(at + 12, true);
  let offset = tail.getUint32(at + 16, true);
  if (count === 0xffff || size === FULL_32 || offset === FULL_32) {
    const locatorAt = tailStart + at - 20;
    if (locatorAt < 0) throw new ZipError('BROKEN');
    const locator = await view(blob, locatorAt, locatorAt + 20);
    if (locator.getUint32(0, true) !== EOCD64_LOCATOR) throw new ZipError('BROKEN');
    const recordAt = big(locator, 8);
    const record = await view(blob, recordAt, recordAt + 56);
    if (record.byteLength < 56 || record.getUint32(0, true) !== EOCD64) throw new ZipError('BROKEN');
    count = big(record, 32);
    size = big(record, 40);
    offset = big(record, 48);
  }
  if (count > MAX_ENTRIES || offset + size > blob.size) throw new ZipError('BROKEN');
  return { size, offset };
}

export async function readZipEntries(blob: Blob): Promise<Map<string, ZipEntry>> {
  const range = await readDirectoryRange(blob);
  const data = await view(blob, range.offset, range.offset + range.size);
  const entries = new Map<string, ZipEntry>();
  let at = 0;
  while (at + 46 <= data.byteLength && data.getUint32(at, true) === CENTRAL) {
    const flags = data.getUint16(at + 8, true);
    const nameLength = data.getUint16(at + 28, true);
    const extraLength = data.getUint16(at + 30, true);
    const entry = {
      method: data.getUint16(at + 10, true),
      crc: data.getUint32(at + 16, true),
      compressedSize: data.getUint32(at + 20, true),
      size: data.getUint32(at + 24, true),
      offset: data.getUint32(at + 42, true),
    };
    const nameAt = at + 46;
    let extraAt = nameAt + nameLength;
    const extraEnd = extraAt + extraLength;
    if (extraEnd > data.byteLength) throw new ZipError('BROKEN');
    while (extraAt + 4 <= extraEnd) {
      const length = data.getUint16(extraAt + 2, true);
      if (data.getUint16(extraAt, true) === 1) {
        // 只有写满的字段才会放进 Zip64 扩展区，顺序固定。
        let field = extraAt + 4;
        for (const key of ['size', 'compressedSize', 'offset'] as const)
          if (entry[key] === FULL_32 && field + 8 <= extraAt + 4 + length) {
            entry[key] = big(data, field);
            field += 8;
          }
      }
      extraAt += 4 + length;
    }
    const name = decodeName(new Uint8Array(data.buffer, nameAt, nameLength), Boolean(flags & 0x800)).normalize('NFC');
    if (flags & 1) throw new ZipError('ENCRYPTED');
    if (!name.endsWith('/') && !name.startsWith('__MACOSX/')) entries.set(name, { name, ...entry });
    at = extraEnd + data.getUint16(at + 32, true);
  }
  return entries;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

/** 边解开边核对大小和校验值；内容损坏时报错，不把坏文件传上去。 */
function verify(entry: ZipEntry) {
  let crc = FULL_32;
  let size = 0;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.length;
      if (size > entry.size) throw new ZipError('BROKEN');
      for (let index = 0; index < chunk.length; index++) crc = CRC_TABLE[(crc ^ chunk[index]) & 0xff] ^ (crc >>> 8);
      controller.enqueue(chunk);
    },
    flush() {
      if (size !== entry.size || (crc ^ FULL_32) >>> 0 !== entry.crc) throw new ZipError('BROKEN');
    },
  });
}

export async function readZipEntry(blob: Blob, entry: ZipEntry, signal?: AbortSignal): Promise<Blob> {
  const header = await view(blob, entry.offset, entry.offset + 30);
  if (header.byteLength < 30 || header.getUint32(0, true) !== LOCAL) throw new ZipError('BROKEN');
  const start = entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  let stream = blob.slice(start, start + entry.compressedSize).stream() as ReadableStream<Uint8Array>;
  if (entry.method === 8)
    stream = stream.pipeThrough(
      new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>,
    );
  else if (entry.method !== 0) throw new ZipError('BROKEN');
  try {
    return await new Response(stream.pipeThrough(verify(entry), { signal }) as unknown as BodyInit).blob();
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    throw error instanceof ZipError ? error : new ZipError('BROKEN');
  }
}
