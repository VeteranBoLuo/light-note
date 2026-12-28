import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseImportFiles, safeArchivePath, readZip } from './parser.js';
import { NOTE_EXPORT_ARCHIVE_COMMENT, NOTE_IMPORT_LIMITS, NOTE_IMPORT_SELECTION_NAME } from '@lightnote/shared/note-transfer';
import { writeJson, readJson } from './storage.js';
import { zipFiles as zip } from './testZip.js';
let dir;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ln-import-'));
  await fs.mkdir(path.join(dir, 'uploads'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});
async function upload(name, content, key = 'input') {
  await fs.writeFile(path.join(dir, 'uploads', key), content);
  await writeJson(path.join(dir, 'uploads', key + '.json'), { key, name });
}
describe('note import parser', () => {
  it('preserves Markdown code, tasks and repeated text while replacing real missing images', async () => {
    const source = '# 中文\n\n- [ ] task\n\n```md\n![code](missing.png)\n```\n\n![real](missing.png)\n';
    await upload('笔记.md', source);
    const [item] = await parseImportFiles(dir);
    const body = await readJson(path.join(dir, item.id + '.json'));
    expect(body.content).toContain('![code](missing.png)');
    expect(body.content).toContain('- [ ] task');
    expect(body.content).toContain('[real]');
    expect(item.warnings).toContain('missing_image');
  });
  it('Markdown 表格照常导入，表头和单元格里的图片、链接一起处理', async () => {
    await upload('a.md', '# 民宿\n\n| 名字 | 图 |\n| --- | --- |\n| [清单](b.md) | ![](海街.png) |\n', 'a');
    await upload('b.md', '# 清单\n\n内容', 'b');
    const [item, linked] = await parseImportFiles(dir);
    expect(item.errorCode).toBeUndefined();
    const { content } = await readJson(path.join(dir, `${item.id}.json`));
    expect(content).toContain(`| [清单](https://note-import.invalid/note/${linked.id}) | [海街.png] |`);
  });
  it('strips active HTML and keeps tables', async () => {
    await upload(
      'test.html',
      '<html><head><style>body{color:red}</style></head><body><script>alert(1)</script><table><tr><td>Hello</td></tr></table><img src="javascript:alert(1)" onerror="x()"></body></html>',
    );
    const [i] = await parseImportFiles(dir);
    const { content } = await readJson(path.join(dir, i.id + '.json'));
    expect(content).toContain('<table>');
    expect(content).not.toMatch(/script|onerror|javascript|<style/);
  });
  it('resolves Unicode relative ZIP assets and deduplicates shared images', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=',
      'base64',
    );
    await upload('notes.zip', zip({ '目录/a.md': '![a](../图片.png)\n\n![b](../图片.png)', '图片.png': png }));
    const [folder, i] = await parseImportFiles(dir);
    expect(folder).toMatchObject({ type: 'folder', title: '目录' });
    expect(i.errorCode).toBeUndefined();
    expect(i.images).toHaveLength(1);
    expect(i.warnings).not.toContain('missing_image');
    const { content } = await readJson(path.join(dir, i.id + '.json'));
    expect(content.match(/note-import.invalid/g)).toHaveLength(2);
  });
  it('rejects traversal and expansion budgets', async () => {
    expect(() => safeArchivePath('../a.md')).toThrow();
    expect(() => safeArchivePath('C:\\a.md')).toThrow();
    await expect(readZip(zip({ 'a.md': 'abc' }), { entries: NOTE_IMPORT_LIMITS.entries, bytes: 0 })).rejects.toThrow();
  });
  it('reports bad encoding per file', async () => {
    await upload('bad.md', Buffer.from([0xc3, 0x28]));
    const [i] = await parseImportFiles(dir);
    expect(i.errorCode).toBe('NOTE_IMPORT_ENCODING');
  });
  it('uses task-specific stable item identities', async () => {
    await upload('a.md', 'a');
    const [first] = await parseImportFiles(dir);
    const [again] = await parseImportFiles(dir);
    expect(again.id).toBe(first.id);
  });
  it('converts Word paragraphs and tables to HTML', async () => {
    await upload(
      'word.docx',
      zip({
        '[Content_Types].xml':
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        '_rels/.rels':
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        'word/document.xml':
          '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello Word</w:t></w:r></w:p></w:body></w:document>',
      }),
    );
    const [i] = await parseImportFiles(dir);
    expect(i.errorCode).toBeUndefined();
    const { content } = await readJson(path.join(dir, i.id + '.json'));
    expect(content).toContain('<p>Hello Word</p>');
  });
});

describe('image source diagnostics', () => {
  it('ignores only empty closed lightbox scaffolding and preserves dialog prose', async () => {
    await upload(
      'test.html',
      '<p>Body</p><dialog><button>Close</button><img alt="Zoom"></dialog><dialog><p>Keep me</p><img></dialog>',
    );
    const [item] = await parseImportFiles(dir);
    const output = await readJson(path.join(dir, `${item.id}.json`));
    expect(item.warnings).not.toContain('missing_image');
    expect(item.warnings).toContain('image_source_missing');
    expect(output.content).not.toContain('Zoom');
    expect(output.content).not.toContain('Close');
    expect(output.content).toContain('Keep me');
  });
  it('distinguishes missing files, source-less nodes and external links with safe detail', async () => {
    await upload('test.html', '<img src="/private/secret/photo.png"><img><img src="https://example.com/a.png">');
    const [item] = await parseImportFiles(dir);
    expect(item.warnings).toEqual(expect.arrayContaining(['missing_image', 'image_source_missing', 'external_image']));
    expect(item.warningDetails.find((d) => d.code === 'missing_image')).toEqual({
      code: 'missing_image',
      count: 1,
      sources: ['photo.png'],
    });
    expect(JSON.stringify(item.warningDetails)).not.toContain('/private');
    expect(item.images).toHaveLength(0);
  });
  it('reports document and image stages without executing source scripts', async () => {
    await upload('test.html', '<p>Hello</p><img src="https://example.com/a.png"><script>throw Error()</script>');
    const progress = [];
    await parseImportFiles(dir, (value) => progress.push(value));
    expect(progress.map((p) => p.stage)).toEqual(
      expect.arrayContaining(['reading', 'extracting_images', 'sanitizing', 'parsed']),
    );
    expect(progress.at(-1)).toMatchObject({ filesDone: 1, filesTotal: 1, imagesDone: 1, imagesTotal: 1 });
  });
});

it('does not label unsupported embedded formats as missing local files', async () => {
  await upload('image.html', '<img src="data:image/svg+xml;base64,PHN2Zy8+">');
  const [item] = await parseImportFiles(dir);
  expect(item.warnings).toContain('unsupported_image');
  expect(item.warnings).not.toContain('missing_image');
});

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=',
  'base64',
);
const NOTE = 'https://note-import.invalid/note/';
async function parse() {
  const items = await parseImportFiles(dir);
  const { source } = await readJson(path.join(dir, 'parsed.json'));
  const body = (title) => readJson(path.join(dir, `${items.find((item) => item.title === title).id}.json`));
  const tree = items.map((item) => [items.find((parent) => parent.id === item.parentId)?.title || null, item.title, item.type]);
  return { items, source, body, tree, id: (title) => items.find((item) => item.title === title).id };
}

describe('来源与层级', () => {
  it('Obsidian：去掉仓库外壳，还原层级、双链、图片、属性和标签', async () => {
    await upload(
      '我的仓库.zip',
      zip({
        '我的仓库/.obsidian/app.json': '{}',
        '我的仓库/.trash/旧.md': 'x',
        '我的仓库/画布.canvas': '{}',
        '我的仓库/附件/湖.png': PNG,
        '我的仓库/旅行/洱海.md':
          '---\ntitle: 洱海环线\ntags: [旅行, 骑行/环湖]\ncreated: 2026-10-02\ncssclass: wide\n---\n# 洱海环线\n看 [[行李清单|清单]] 和 [[没写的]]\n\n![[湖.png|300]]\n\n> [!note]- 提醒\n> 带外套\n\n==重点== %%私密%%\n\n`[[代码]]`\n\n```\n[[代码]] ==不动==\n```\n',
        '我的仓库/旅行/行李清单.md': '- [ ] 充电宝\n',
      }),
    );
    const { source, tree, body, items, id } = await parse();
    expect(source).toMatchObject({ kind: 'obsidian', name: '我的仓库', files: 2, skippedCount: 1 });
    expect(source.skipped).toEqual([{ extension: 'canvas', name: '画布.canvas' }]);
    expect(tree).toEqual([
      [null, '旅行', 'folder'],
      ['旅行', '洱海环线', 'markdown'],
      ['旅行', '行李清单', 'markdown'],
    ]);
    const { content, links } = await body('洱海环线');
    expect(content).toContain('> **created** 2026-10-02');
    expect(content).not.toMatch(/cssclass|# 洱海环线/);
    expect(content).toContain(`[清单](${NOTE}${id('行李清单')}) 和 没写的`);
    expect(content).toMatch(/!\[\]\(https:\/\/note-import\.invalid\/[0-9a-f]{64}\.png\)/);
    expect(content).toContain('> **提醒**\n>\n> 带外套');
    expect(content).toContain('<mark>重点</mark> <!--私密-->');
    expect(content).toContain('`[[代码]]`');
    expect(content).toContain('[[代码]] ==不动==');
    expect(links).toEqual([id('行李清单')]);
    expect((await body('行李清单')).linkedFrom).toEqual([id('洱海环线')]);
    const item = items.find((entry) => entry.title === '洱海环线');
    expect(item.tags).toEqual(['旅行', '骑行/环湖']);
    expect(item.warningDetails).toEqual([{ code: 'local_link', count: 1, sources: ['没写的'] }]);
  });
  it('Notion：套两层压缩包也能读，去掉编号，父页面和子文件夹合成一页', async () => {
    const a = '1f2e3d4c5b6a79808f9e0d1c2b3a4f5e';
    const b = '0a1b2c3d4e5f60718293a4b5c6d7e8f9';
    const inner = zip({
      [`主页 ${a}.md`]: `# 主页\n\n[读书](%E4%B8%BB%E9%A1%B5/%E8%AF%BB%E4%B9%A6%20${b}.md) [自己](https://www.notion.so/team/Home-${a}?pvs=4) [表](x%20${b}.csv)\n\n<aside>\n💡 提示\n</aside>\n`,
      [`主页/读书 ${b}.md`]: '# 📖 读书\n\nTags: 效率, 阅读\n作者: 某人\n\n正文\n',
      [`主页/书单 ${b}.csv`]: '1',
      [`主页/书单 ${b}_all.csv`]: '1',
    });
    await upload('0f1e2d3c-aaaa_Export-1.zip', zip({ 'ExportBlock-0a1b-Part-1.zip': inner }));
    const { source, tree, body, items, id } = await parse();
    expect(source).toMatchObject({ kind: 'notion', name: 'Notion', skippedCount: 1 });
    expect(source.skipped[0].name).toBe('书单.csv');
    expect(tree).toEqual([
      [null, '主页', 'markdown'],
      ['主页', '📖 读书', 'markdown'],
    ]);
    const { content } = await body('主页');
    expect(content).toContain(`[读书](${NOTE}${id('📖 读书')}) [自己](#) 表`);
    expect(content).toContain('> 💡 提示');
    expect((await body('📖 读书')).content.trim()).toBe('> **作者** 某人\n\n正文');
    expect(items[1].tags).toEqual(['效率', '阅读']);
    expect(items[1].sourceName).toBe('主页/读书.md');
  });
  it('压缩包旁边只列着不能导入的文件名：来源不受影响，名字照样列出来', async () => {
    await upload(
      'lightnote-notes.zip',
      zip({ '甲.md': '# 甲\n\nx' }, { comment: NOTE_EXPORT_ARCHIVE_COMMENT, comments: { '甲.md': 'old-1' } }),
    );
    await upload(`${NOTE_IMPORT_SELECTION_NAME}.zip`, zip({ '合同.pdf': '' }), 'other');
    const { source, tree } = await parse();
    expect(source).toMatchObject({ kind: 'lightnote', name: 'lightnote-notes', skippedCount: 1 });
    expect(source.skipped[0]).toEqual({ extension: 'pdf', name: '合同.pdf' });
    expect(tree).toEqual([[null, '甲', 'markdown']]);
  });
  it('轻笺备份包里的恢复数据不当作笔记，也不列为不能导入', async () => {
    await upload(
      '轻笺备份.zip',
      zip({ '笔记/甲.md': '# 甲\n\nx', '恢复数据/manifest.json': '{}', '恢复数据/notes.jsonl': '{}\n', '文件/合同.pdf': '' }),
    );
    const { source } = await parse();
    expect(source.skipped).toEqual([{ extension: 'pdf', name: '合同.pdf' }]);
  });
  it('轻笺导出包：保持导出顺序，并把站内链接换成新笔记', async () => {
    await upload(
      'lightnote-notes.zip',
      zip(
        { '乙.md': '# 乙\n\n[甲](/noteLibrary/old-1) [别处](/noteLibrary/other)', '甲.md': '# 甲\n\nx', '甲/子.md': '# 子\n\nx' },
        { comment: NOTE_EXPORT_ARCHIVE_COMMENT, comments: { '乙.md': 'old-2', '甲.md': 'old-1' } },
      ),
    );
    const { source, tree, body, id } = await parse();
    expect(source.kind).toBe('lightnote');
    expect(tree.map(([parent, title]) => [parent, title])).toEqual([
      [null, '乙'],
      [null, '甲'],
      ['甲', '子'],
    ]);
    expect((await body('乙')).content.trim()).toBe(`[甲](${NOTE}${id('甲')}) [别处](/noteLibrary/other)`);
  });
  it('分开选的文件能认出彼此的链接，没有上级', async () => {
    await upload('甲.md', '[乙](./乙.md)', 'one');
    await upload('乙.md', 'x', 'two');
    await upload('会议.txt', '第一行\n  缩进\n\n<b>第二段</b>', 'three');
    const { source, tree, body, id } = await parse();
    expect(source).toMatchObject({ kind: 'files', name: null, files: 3 });
    expect(tree.every(([parent]) => parent === null)).toBe(true);
    expect((await body('甲')).content).toBe(`[乙](${NOTE}${id('乙')})`);
    expect((await body('会议')).content).toBe('<p>第一行<br />\u00a0\u00a0缩进</p>\n<p>&lt;b&gt;第二段&lt;/b&gt;</p>');
  });
});

describe('编码与不能导入的情况', () => {
  const gbk = { 旅行: 'c2c3d0d0', 洱海: 'b6fdbaa3', 湖: 'bafe' };
  const hex = (...names) => Buffer.concat(names.map((name) => (gbk[name] ? Buffer.from(gbk[name], 'hex') : Buffer.from(name))));
  it('Windows 旧压缩方式的中文文件名和 GBK 正文不乱码', async () => {
    await upload(
      '资料.zip',
      zip(
        { 'a.md': '![](湖.png)', 'b.png': PNG, 'c.txt': Buffer.from('c4e3bac3', 'hex') },
        { names: { 'a.md': hex('旅行', '/', '洱海', '.md'), 'b.png': hex('旅行', '/', '湖', '.png'), 'c.txt': hex('湖', '.txt') } },
      ),
    );
    const { items, body } = await parse();
    expect(items.map((item) => item.title)).toEqual(['旅行', '洱海', '湖']);
    expect(items[1].images).toHaveLength(1);
    expect((await body('湖')).content).toBe('<p>你好</p>');
  });
  it('按网页声明的编码读取，Word 损坏只影响这一篇', async () => {
    await upload('页.html', Buffer.concat([Buffer.from('<meta charset="big5"><p>'), Buffer.from('a7da', 'hex')]), 'one');
    await upload('坏.docx', 'not a zip', 'two');
    const { items, body } = await parse();
    expect((await body('页')).content).toContain('我');
    expect(items.find((item) => item.title === '坏').errorCode).toBe('NOTE_IMPORT_BAD_DOCUMENT');
  });
  it.each([
    ['没有笔记', { 'a.png': PNG }, 'NOTE_IMPORT_NO_DOCUMENTS'],
    ['篇数超限', Object.fromEntries(Array.from({ length: NOTE_IMPORT_LIMITS.documents + 1 }, (_, i) => [`${i}.md`, 'x'])), 'NOTE_IMPORT_DOCUMENT_LIMIT'],
  ])('%s', async (_, files, code) => {
    await upload('x.zip', zip(files));
    await expect(parseImportFiles(dir)).rejects.toMatchObject({ code });
  });
  it('压缩包损坏时给出明确原因', async () => {
    await upload('x.zip', 'broken');
    await expect(parseImportFiles(dir)).rejects.toMatchObject({ code: 'NOTE_IMPORT_BAD_ARCHIVE' });
  });
  it('引用块里的多行内容也能找到图片', async () => {
    await upload('x.zip', zip({ '甲.md': '> 第一行 ![a](湖.png)\n> 第二行 [乙](乙.md)', '乙.md': 'x', '湖.png': PNG }));
    const { body, items } = await parse();
    expect(items.every((item) => !item.warnings.length)).toBe(true);
    expect((await body('甲')).content.match(/note-import\.invalid/g)).toHaveLength(2);
  });
});
