import { describe, expect, it } from 'vitest';
import type { NoteImportItem } from '@lightnote/shared/note-transfer';
import { isPermanentImportError, noteImportErrorKey, noteImportPauseKey } from './noteImportError';
import { buildNoteImportRows, noteImportDay, noteImportMarks, noteImportName } from './noteImportPresentation';

const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key);
const item = (id: string, parentItemId: string | null = null, extra: Partial<NoteImportItem> = {}): NoteImportItem =>
  ({
    id,
    parentItemId,
    title: id,
    sourceName: `${id}.md`,
    type: 'markdown',
    status: 'ready',
    selected: true,
    imageCount: 0,
    warnings: [],
    noteId: null,
    errorCode: null,
    ...extra,
  }) as NoteImportItem;
const items = [
  item('旅行', null, { type: 'folder' as any, sourceName: '旅行' }),
  item('大理', '旅行', {
    sourceName: '旅行/大理.md',
    warnings: ['missing_image'],
    warningDetails: [{ code: 'missing_image', count: 2, sources: [] }] as any,
  }),
  item('清单', '大理', { sourceName: '旅行/大理/清单.md', selected: false }),
  item('坏文件', '旅行', {
    sourceName: '旅行/坏文件.md',
    status: 'failed',
    selected: false,
    errorCode: 'NOTE_IMPORT_ENCODING',
  }),
];
const build = (options = {}) =>
  buildNoteImportRows(items, { mode: 'review', keepFolders: true, folded: new Set(), source: null, ...options }, t);

describe('核对清单', () => {
  it('按层级排开，文件夹半选，读不出来的单独放在最后', () => {
    expect(build().map((row) => [row.kind, row.title, row.depth, row.check])).toEqual([
      ['folder', '旅行', 0, 'half'],
      ['note', '大理', 1, 'on'],
      ['note', '清单', 2, 'off'],
      ['heading', 'noteTransfer.cannotImport', 0, 'off'],
      ['broken', '坏文件', 0, 'off'],
    ]);
    expect(build()[1].hint).toContain('"count":2');
    expect(build()[4].hint).toBe('noteTransfer.error.encoding');
  });
  it('收起后隐藏整个下级', () => {
    expect(build({ folded: new Set(['旅行']) }).map((row) => row.title)).toEqual([
      '旅行',
      'noteTransfer.cannotImport',
      '坏文件',
    ]);
  });
  it('不保留层级时平铺，用小字写出原来的位置', () => {
    const rows = build({ keepFolders: false });
    expect(rows.map((row) => [row.title, row.depth, row.path]).slice(0, 2)).toEqual([
      ['大理', 0, '旅行'],
      ['清单', 0, '旅行 / 大理'],
    ]);
  });
  it('只看需要留意的', () => {
    expect(build({ onlyAttention: true }).map((row) => row.title)).toEqual([
      '大理',
      'noteTransfer.cannotImport',
      '坏文件',
    ]);
  });
  it('没有导入的文件说明原因，超出的只报数量', () => {
    const rows = build({
      source: {
        kind: 'notion',
        name: '导出',
        files: 9,
        skippedCount: 5,
        skipped: [{ name: '任务.csv', extension: 'csv' }],
      },
    });
    expect(rows.slice(-2).map((row) => [row.kind, row.title, row.hint])).toEqual([
      ['skipped', '任务.csv', 'noteTransfer.skip.table'],
      ['skipped', 'noteTransfer.skippedMore:{"count":4}', ''],
    ]);
  });
  it('结果里只列选中的，不留空文件夹', () => {
    const rows = buildNoteImportRows(items, { mode: 'result', keepFolders: true }, t);
    expect(rows.map((row) => row.title)).toEqual(['旅行', '大理']);
  });
});

describe('写入进度', () => {
  const list = [item('a'), item('b'), item('c', null, { selected: false }), item('d')];
  it('正在写的那篇之前算完成，之后算等待，没选的不出现', () => {
    expect([...noteImportMarks(list, 'b', true)]).toEqual([
      ['a', 'done'],
      ['b', 'current'],
      ['d', 'waiting'],
    ]);
  });
  it('还不知道写到哪篇时都在等待；结束后按各自结果', () => {
    expect([...noteImportMarks(list, undefined, true).values()]).toEqual(['waiting', 'waiting', 'waiting']);
    const done = [item('a', null, { status: 'completed' }), item('b', null, { status: 'failed' })];
    expect([...noteImportMarks(done, undefined, false).values()]).toEqual(['done', 'failed']);
  });
});

describe('名称、日期和原因', () => {
  it('优先用文件夹名，零散文件用第一篇', () => {
    expect(noteImportName({ kind: 'obsidian', name: '知识库' } as any, '甲', 3, t)).toBe('知识库');
    expect(noteImportName(null, '甲', 1, t)).toBe('甲');
    expect(noteImportName(null, '甲', 3, t)).toContain('noteTransfer.nameWithMore');
    expect(noteImportName(null, null, 0, t)).toBe('noteTransfer.kind.files');
  });
  it('按本地日期分今天、昨天、明天', () => {
    const now = new Date(2026, 11, 26, 0, 30);
    expect(noteImportDay(new Date(2026, 11, 25, 23, 50), now)).toBe('yesterday');
    expect(noteImportDay(new Date(2026, 11, 26, 0, 1), now)).toBe('today');
    expect(noteImportDay(new Date(2026, 11, 27, 9), now)).toBe('tomorrow');
    expect(noteImportDay(new Date(2026, 11, 1), now)).toBe('earlier');
  });
  it('不把错误码直接给用户看；自己停下的不算出错', () => {
    expect(noteImportErrorKey('NOTE_IMPORT_ENCRYPTED_ARCHIVE')).toBe('noteTransfer.error.encrypted');
    expect(noteImportErrorKey('NOTE_TREE_PARENT_NOT_FOUND')).toBe('noteTransfer.error.target');
    expect(noteImportErrorKey('ER_SOMETHING')).toBe('noteTransfer.error.other');
    expect(noteImportPauseKey(null)).toBe('noteTransfer.stoppedHint');
    expect(noteImportPauseKey('NOTE_IMPORT_PAUSED')).toBe('noteTransfer.stoppedHint');
    expect(noteImportPauseKey('NOTE_IMPORT_TARGET_CHANGED')).toBe('noteTransfer.error.targetChanged');
    expect(isPermanentImportError('NOTE_IMPORT_ENCODING')).toBe(true);
    expect(isPermanentImportError('NOTE_IMPORT_FAILED')).toBe(false);
  });
  it('每个错误码都有中英文文案', async () => {
    const { noteTransferZh, noteTransferEn } = await import('@/i18n/locales/noteTransfer');
    const { readFileSync } = await import('node:fs');
    const source = readFileSync('src/utils/noteImportError.ts', 'utf8');
    for (const [, key] of source.matchAll(/: '(\w+)',\n/g)) {
      expect((noteTransferZh.error as any)[key], key).toBeTruthy();
      expect((noteTransferEn.error as any)[key], key).toBeTruthy();
    }
  });
});
