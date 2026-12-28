// @vitest-environment node
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { DATA_RESTORE_DIRECTORY } from '@lightnote/shared/data-export';
import { openBackup } from './backup';
import { readZipEntries, readZipEntry } from './zip';

// 用服务端打包时的同一个库生成，保证读的就是用户手里的格式。
const archiver = createRequire(new URL('../../../../server/package.json', import.meta.url))('archiver');
async function pack(files: Record<string, string | Buffer>, options: Record<string, unknown> = {}) {
  const archive = archiver('zip', { forceZip64: true, ...options });
  const chunks: Buffer[] = [];
  const done = new Promise((resolve, reject) => archive.on('end', resolve).on('error', reject));
  archive.on('data', (chunk: Buffer) => chunks.push(chunk));
  for (const [name, content] of Object.entries(files)) archive.append(content, { name });
  await archive.finalize();
  await done;
  return new Blob(chunks as unknown as BlobPart[]);
}
const jsonl = (rows: unknown[]) => rows.map((row) => JSON.stringify(row)).join('\n');
const manifest = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: 'lightnote-backup',
    version: 1,
    createdAt: '2026-12-20T02:00:00.000Z',
    account: 'a'.repeat(64),
    types: ['notes', 'bookmarks', 'files'],
    missing: [],
    ...extra,
  });
const backupFiles = (extra: Record<string, unknown> = {}, prefix = '') => ({
  [`${prefix}${DATA_RESTORE_DIRECTORY}/manifest.json`]: manifest(extra),
  [`${prefix}${DATA_RESTORE_DIRECTORY}/notes.jsonl`]: jsonl([
    { id: 'n1', title: '读书', type: 'markdown', content: '# 正文\n第二行', tags: ['t1'], top: true, images: {} },
    { id: 'n1', title: '重复的编号', content: '' },
  ]),
  [`${prefix}${DATA_RESTORE_DIRECTORY}/files.jsonl`]: jsonl([
    { id: 7, name: '合同.pdf', size: 6, path: '文件/合同.pdf', tags: [] },
    { id: 8, name: '没存上.pdf', size: 6, path: '文件/没存上.pdf', tags: [] },
  ]),
  [`${prefix}文件/合同.pdf`]: '合同',
});

describe('读取 ZIP', () => {
  it('Zip64 目录、中文名、压缩与不压缩的内容都能读', async () => {
    const large = '轻笺'.repeat(50_000);
    for (const options of [{}, { store: true }, { forceZip64: false }]) {
      const blob = await pack({ '笔记/一.md': large, 'a.txt': 'a' }, options);
      const entries = await readZipEntries(blob);
      expect([...entries.keys()]).toEqual(['笔记/一.md', 'a.txt']);
      expect(await (await readZipEntry(blob, entries.get('笔记/一.md')!)).text()).toBe(large);
    }
  });

  it('内容被改坏时报错，不交出坏文件', async () => {
    const bytes = new Uint8Array(await (await pack({ 'a.txt': '0123456789' }, { store: true })).arrayBuffer());
    const at = bytes.findIndex((_, index) => String.fromCharCode(...bytes.slice(index, index + 4)) === '0123');
    bytes[at] = 57;
    const blob = new Blob([bytes]);
    const entries = await readZipEntries(blob);
    await expect(readZipEntry(blob, entries.get('a.txt')!)).rejects.toThrow('BROKEN');
  });

  it('停止后立即中断', async () => {
    const blob = await pack({ 'a.txt': 'a'.repeat(1000) });
    const entries = await readZipEntries(blob);
    await expect(readZipEntry(blob, entries.get('a.txt')!, AbortSignal.abort(new Error('停止')))).rejects.toThrow(
      '停止',
    );
  });
});

describe('打开备份', () => {
  it('读出资料，跳过重复编号，包里没有的文件算没存上', async () => {
    const opened = await openBackup(await pack(backupFiles()));
    if (!('backup' in opened)) throw new Error(opened.problem);
    const { backup } = opened;
    expect(backup.notes).toHaveLength(1);
    expect(backup.notes[0]).toMatchObject({ id: 'n1', content: '# 正文\n第二行', top: true, parentId: null });
    expect(backup.files.map((file) => file.id)).toEqual(['7']);
    // 清单里有、包里没有内容的，恢复成备份时的样子也不能移走账号里的那一份。
    expect(backup.missing).toEqual([{ kind: 'files', id: '8', title: '没存上.pdf' }]);
    expect(backup.bookmarks).toEqual([]);
    expect(await (await backup.read('文件/合同.pdf')).text()).toBe('合同');
  });

  it('解压后重新压缩、外面多一层文件夹也能认', async () => {
    const opened = await openBackup(await pack({ ...backupFiles({}, '轻笺备份/'), '__MACOSX/轻笺备份/._x': 'x' }));
    if (!('backup' in opened)) throw new Error(opened.problem);
    expect(await (await opened.backup.read('文件/合同.pdf')).text()).toBe('合同');
  });

  it.each([
    ['以前的备份', async () => pack({ '笔记/一.md': '一', '导出清单.csv': '' }), 'legacy'],
    ['只含书签的旧备份', async () => pack({ '书签.xlsx': 'x' }), 'legacy'],
    ['别的压缩包', async () => pack({ 'readme.md': 'x' }), 'unknown'],
    ['不是压缩包', async () => new Blob(['hello world'.repeat(20)]), 'unknown'],
    ['更新的版本', async () => pack(backupFiles({ version: 2 })), 'newer'],
    ['别的软件的清单', async () => pack(backupFiles({ format: 'other' })), 'unknown'],
    ['清单损坏', async () => pack({ ...backupFiles(), [`${DATA_RESTORE_DIRECTORY}/tags.jsonl`]: '{坏' }), 'broken'],
  ])('%s', async (_, make, problem) => {
    expect(await openBackup(await make())).toEqual({ problem });
  });

  it('没下载完的备份提示文件损坏', async () => {
    const blob = await pack(backupFiles());
    expect(await openBackup(blob.slice(0, blob.size - 200))).toEqual({ problem: 'broken' });
  });
});
