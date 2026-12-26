import path from 'node:path';
import yauzl from 'yauzl';
import { NOTE_IMPORT_LIMITS as LIMIT } from '@lightnote/shared/note-transfer';
import { importError } from './storage.js';

const strictText = (encoding, buffer) => new TextDecoder(encoding, { fatal: true }).decode(buffer);

export function safeArchivePath(name) {
  const value = String(name).replaceAll('\\', '/');
  if (
    !value ||
    value.startsWith('/') ||
    /^[a-z]:/i.test(value) ||
    value.includes('\0') ||
    value.split('/').includes('..')
  )
    throw importError('NOTE_IMPORT_UNSAFE_ARCHIVE');
  return value.replace(/^\.\//, '').normalize('NFC');
}

/** Windows 自带的压缩按系统编码存文件名且不打标记，中文名要按 GBK 读，否则图片也会对不上。 */
function entryName(entry) {
  const raw = entry.fileNameRaw;
  const marked = entry.generalPurposeBitFlag & 0x800 || entry.extraFields.some((field) => field.id === 0x7075);
  if (marked) return yauzl.getFileNameLowLevel(entry.generalPurposeBitFlag, raw, entry.extraFields, false);
  for (const encoding of ['utf-8', 'gb18030']) {
    try {
      return strictText(encoding, raw);
    } catch {
      // 换下一种编码。
    }
  }
  return yauzl.getFileNameLowLevel(0, raw, [], false);
}

const readComment = (raw) => {
  try {
    return strictText('utf-8', raw);
  } catch {
    return '';
  }
};

/** 读取压缩包。`select` 决定哪些条目需要展开，其余只留下文件名。 */
export async function readArchive(buffer, budget, limits = LIMIT, select = () => true) {
  const zip = await new Promise((resolve, reject) =>
    yauzl.fromBuffer(buffer, { lazyEntries: true, decodeStrings: false, validateEntrySizes: true }, (error, result) =>
      error ? reject(importError('NOTE_IMPORT_BAD_ARCHIVE')) : resolve(result),
    ),
  );
  const files = new Map();
  const comments = new Map();
  const skipped = [];
  let scanned = 0;
  return new Promise((resolve, reject) => {
    const fail = (error) => {
      zip.close();
      reject(/^NOTE_IMPORT_/.test(error?.code) ? error : importError('NOTE_IMPORT_BAD_ARCHIVE'));
    };
    zip.on('error', fail);
    zip.on('end', () => resolve({ files, comments, skipped, comment: readComment(zip.comment) }));
    zip.on('entry', async (entry) => {
      try {
        const name = safeArchivePath(entryName(entry));
        if (++scanned > limits.entries * 10) throw importError('NOTE_IMPORT_ENTRY_LIMIT');
        if (((entry.externalFileAttributes >>> 16) & 0o170000) === 0o120000)
          throw importError('NOTE_IMPORT_UNSAFE_ARCHIVE');
        if (name.endsWith('/') || !select(name)) {
          if (!name.endsWith('/')) skipped.push(name);
          zip.readEntry();
          return;
        }
        if (entry.generalPurposeBitFlag & 1) throw importError('NOTE_IMPORT_ENCRYPTED_ARCHIVE');
        if (++budget.entries > limits.entries) throw importError('NOTE_IMPORT_ENTRY_LIMIT');
        if (files.has(name)) throw importError('NOTE_IMPORT_DUPLICATE_PATH');
        budget.bytes += entry.uncompressedSize;
        if (budget.bytes > limits.expandedBytes) throw importError('NOTE_IMPORT_EXPANDED_LIMIT');
        const stream = await new Promise((done, failed) =>
          zip.openReadStream(entry, (error, value) => (error ? failed(error) : done(value))),
        );
        const chunks = [];
        let size = 0;
        for await (const chunk of stream) {
          size += chunk.length;
          if (size > entry.uncompressedSize || size > limits.expandedBytes)
            throw importError('NOTE_IMPORT_EXPANDED_LIMIT');
          chunks.push(chunk);
        }
        files.set(name, Buffer.concat(chunks));
        const comment = readComment(entry.fileCommentRaw);
        if (comment) comments.set(name, comment);
        zip.readEntry();
      } catch (error) {
        fail(error);
      }
    });
    zip.readEntry();
  });
}

export const readZip = async (buffer, budget, limits = LIMIT) => (await readArchive(buffer, budget, limits)).files;

/** 按 BOM、网页声明、UTF-8、GBK 的顺序识别文字编码；都不对就报错，不留下乱码。 */
export function decodeText(buffer, fileName = '') {
  const bom =
    buffer[0] === 0xff && buffer[1] === 0xfe
      ? 'utf-16le'
      : buffer[0] === 0xfe && buffer[1] === 0xff
        ? 'utf-16be'
        : null;
  const declared = /^\.html?$/i.test(path.extname(fileName))
    ? buffer
        .subarray(0, 2048)
        .toString('latin1')
        .match(/<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i)?.[1]
    : null;
  for (const encoding of bom ? [bom] : ['utf-8', declared, 'gb18030'].filter(Boolean)) {
    try {
      const text = strictText(encoding, buffer);
      if (!text.includes('\0')) return text;
    } catch {
      // 换下一种编码。
    }
  }
  throw importError('NOTE_IMPORT_ENCODING');
}
