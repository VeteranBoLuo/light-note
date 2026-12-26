import { describe, expect, it, vi } from 'vitest';
import { NOTE_IMPORT_LIMITS } from '@lightnote/shared/note-transfer';
import {
  packNoteImport,
  pickedFromDrop,
  pickedFromInput,
  planNoteImport,
  type PickedImportFile,
} from './noteImportFiles';

const picked = (path: string, body = 'x'): PickedImportFile => ({
  file: new File([body], path.split('/').pop()!),
  path,
});
const sized = (path: string, size: number) => {
  const item = picked(path);
  Object.defineProperty(item.file, 'size', { value: size });
  return item;
};
const failure = (files: PickedImportFile[]) => {
  try {
    planNoteImport(files);
  } catch (error: any) {
    return { code: error.code, ...error.params };
  }
};

describe('选中的文件怎么上传', () => {
  it('几个零散文件直接上传', () => {
    const plan = planNoteImport([picked('会议纪要.md'), picked('周报.docx')]);
    expect(plan).toMatchObject({ archive: null, name: '会议纪要.md', count: 2 });
    expect(plan.files.map((file) => file.name)).toEqual(['会议纪要.md', '周报.docx']);
  });
  it('文件夹按原来的层级打包，认得出是 Obsidian 仓库，不带系统文件', async () => {
    const plan = planNoteImport([
      picked('仓库/.obsidian/app.json'),
      picked('仓库/.obsidian/plugins/a.js'),
      picked('仓库/.trash/旧.md'),
      picked('仓库/旅行/大理.md', '# 大理'),
      picked('仓库/附件/洱海.png'),
      picked('仓库/账本.csv'),
      picked('仓库/旅行/.DS_Store'),
    ]);
    expect(plan).toMatchObject({ files: [], name: '仓库', count: 2 });
    expect(plan.archive).toMatchObject({
      name: '仓库.zip',
      placeholders: ['仓库/.obsidian/app.json', '仓库/账本.csv'],
    });
    const [file] = await packNoteImport(plan, () => undefined);
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    expect(Object.keys(zip.files).sort()).toEqual(
      ['仓库/.obsidian/app.json', '仓库/旅行/大理.md', '仓库/账本.csv', '仓库/附件/洱海.png'].sort(),
    );
    expect(await zip.file('仓库/旅行/大理.md')!.async('string')).toBe('# 大理');
    expect(await zip.file('仓库/账本.csv')!.async('string')).toBe('');
  });
  it('散选的图片和笔记一起打包，图片才对得上', () => {
    const plan = planNoteImport([picked('日记.md'), picked('照片.png')]);
    expect(plan.archive?.entries.map((entry) => entry.path)).toEqual(['日记.md', '照片.png']);
    expect(plan.name).toBe('日记.md');
  });
  it('零散文件里有不能导入的，带上名字让核对页列出来', () => {
    const plan = planNoteImport([picked('日记.md'), picked('合同.pdf')]);
    expect(plan).toMatchObject({ files: [], name: '日记.md', count: 1 });
    expect(plan.archive?.placeholders).toEqual(['合同.pdf']);
  });
  it('压缩包和别的文件一起选时，压缩包原样上传，不再套一层', async () => {
    const plan = planNoteImport([picked('Notion.zip'), picked('合同.pdf'), picked('照片.png')]);
    expect(plan.name).toBe('Notion.zip');
    const files = await packNoteImport(plan, () => undefined);
    expect(files.map((file) => file.name)).toEqual(['Notion.zip', 'lightnote-selection.zip']);
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await files[1].arrayBuffer());
    expect(Object.keys(zip.files).sort()).toEqual(['合同.pdf', '照片.png'].sort());
  });
  it('没有能导入的内容时说明原因，不建任务', () => {
    expect(failure([picked('报告.pdf')])).toEqual({ code: 'unsupported', name: '报告.pdf', extension: 'pdf' });
    expect(failure([picked('照片.png')])).toEqual({ code: 'unsupported', name: '照片.png', extension: 'image' });
    expect(failure([picked('素材/a.png'), picked('素材/b.png')])).toEqual({ code: 'empty' });
    expect(failure([picked('空.md', '')])).toEqual({ code: 'empty' });
    expect(failure([])).toEqual({ code: 'empty' });
  });
  it('太多、太大在本地就拦下', () => {
    const many = Array.from({ length: NOTE_IMPORT_LIMITS.documents + 1 }, (_, i) => picked(`库/${i}.md`));
    expect(failure(many)).toEqual({ code: 'documents', count: many.length });
    expect(failure([sized('大.zip', NOTE_IMPORT_LIMITS.uploadBytes + 1)])).toMatchObject({ code: 'bytes' });
  });
  it('从文件夹选择框来的文件保留相对路径', () => {
    const file = new File(['x'], 'a.md');
    Object.defineProperty(file, 'webkitRelativePath', { value: '库/子/a.md' });
    expect(pickedFromInput([file])[0].path).toBe('库/子/a.md');
  });
  it('拖入文件夹时逐批读完，仓库设置只留标记', async () => {
    const fileEntry = (path: string) => ({
      isFile: true,
      fullPath: path,
      file: (done: (file: File) => void) => done(new File(['x'], path.split('/').pop()!)),
    });
    const settings = vi.fn();
    const folder = (path: string, batches: unknown[][]) => ({
      isDirectory: true,
      fullPath: path,
      createReader: () => ({ readEntries: (done: (list: unknown[]) => void) => done(batches.shift() || []) }),
    });
    const root = folder('/库', [
      [fileEntry('/库/a.md'), { isDirectory: true, fullPath: '/库/.obsidian', createReader: settings }],
      [folder('/库/子', [[fileEntry('/库/子/b.md')]])],
    ]);
    const files = await pickedFromDrop({ items: [{ kind: 'file', webkitGetAsEntry: () => root }], files: [] } as any);
    expect(files.map((item) => item.path)).toEqual(['库/a.md', '库/.obsidian/app.json', '库/子/b.md']);
    expect(settings).not.toHaveBeenCalled();
  });
});
