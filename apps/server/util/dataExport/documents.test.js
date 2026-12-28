import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
vi.mock('../../db/index.js', () => ({ default: { query: vi.fn() } }));
import { renderNote, createBookmarkWorkbook } from './documents.js';
import { buildPaths } from './resources.js';
import { normalizeDataExportOptions, splitExportText, safeExportName } from '@lightnote/shared/data-export';
import { noteMathHtml } from '@lightnote/shared/note-math';
import { sanitizeNoteHtml } from '../noteHtmlSanitizer.js';
let dir;
beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ln-export-doc-'));
});
afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=',
  'base64',
);
function context(overrides = {}) {
  return {
    options: { noteFormat: 'html', includeImages: true },
    directory: dir,
    owner: 'u',
    db: {},
    signal: new AbortController().signal,
    images: new Map(),
    imageBytes: 0,
    paths: new Map([['target', '笔记/目标.html']]),
    readImage: vi.fn().mockResolvedValue(png),
    ...overrides,
  };
}
describe('portable documents', () => {
  it.each(['html', 'markdown'])('exports %s formulas to offline HTML and recoverable Markdown', async (type) => {
    const formula = String.raw`\frac{a}{b}`;
    const row = { title: '公式', type, content: type === 'html' ? `<p>能量 ${noteMathHtml('E=mc^2')}</p>${noteMathHtml(formula, 'block')}` : `能量 $E=mc^2$\n\n$$\n${formula}\n$$` };
    const html = (await renderNote(row, { path: '笔记/公式.html' }, context())).content;
    expect(html).toContain('class="katex"');
    expect(html).toContain('data:font/woff2;base64,');
    expect(html).not.toContain('<script');
    const md = (await renderNote(row, { path: '笔记/公式.md' }, context({ options: { noteFormat: 'markdown', includeImages: false } }))).content;
    expect(md).toContain('$E=mc^2$');
    expect(md).toContain(`$$\n${formula}\n$$`);
    const reimported = sanitizeNoteHtml(html).html;
    expect(reimported).toContain('data-ln-latex="E=mc^2"');
    expect(reimported).not.toContain('class="katex"');
  });
  it('keeps mixed original formats and resolves cross-format local links', async () => {
    const options = normalizeDataExportOptions({ types: ['notes'], noteFormat: 'original', includeImages: false });
    const notes = [
      { id: 'rich', title: '富文本', type: 'html', content: '<h1>富文本</h1><a href="/noteLibrary/md">文档</a>' },
      { id: 'md', title: '文档', type: 'markdown', content: '# 文档\n\n**正文**\n\n[富文本](/noteLibrary/rich)' },
      { id: 'draw', title: '绘画', type: 'drawing', content: '{"elements":[]}' },
    ];
    const { paths } = buildPaths(notes, [], 'original');
    expect([...paths.values()]).toEqual(['笔记/富文本.html', '笔记/文档.md', '笔记/绘画.json']);
    const ctx = context({ options, paths: new Map(notes.map(n => [n.id, paths.get('notes:' + n.id)])) });
    const output = await Promise.all(notes.map(n => renderNote(n, { path: paths.get('notes:' + n.id) }, ctx)));
    expect(output[0].content).toContain('<html');
    expect(output[0].content).toContain(encodeURIComponent('文档') + '.md');
    expect(output[1].content).toContain('# 文档');
    expect(output[1].content).toContain('**正文**');
    expect(output[1].content).toContain(encodeURIComponent('富文本') + '.html');
    expect(output[1].content).not.toContain('<html');
    expect(output[2].content).toBe(notes[2].content);
  });
  it('downloads and deduplicates images, rewrites links and avoids duplicate title', async () => {
    const ctx = context();
    const result = await renderNote(
      {
        title: '中文',
        type: 'html',
        content:
          '<h1>中文</h1><p>Hello</p><img src="https://example.com/a.png"><img src="https://example.com/a.png"><a href="/noteLibrary/target">目标</a>',
      },
      { path: '笔记/中文.html' },
      ctx,
    );
    expect((result.content.match(/<h1>/g) || []).length).toBe(1);
    expect(result.content).toContain('%E5%9B%BE%E7%89%87/');
    expect(result.content).toContain('%E7%9B%AE%E6%A0%87.html');
    expect(ctx.readImage).toHaveBeenCalledTimes(1);
    expect(result.warnings).toEqual([]);
    expect(await fs.readdir(path.join(dir, '笔记/图片'))).toHaveLength(1);
  });
  it('reads legacy site images stored without a leading slash', async () => {
    const ctx = context();
    const r = await renderNote(
      { title: 'Legacy', type: 'html', content: '<p><img src="uploads/note-1-mceclip0.png"></p>' },
      { path: '笔记/Legacy.html' },
      ctx,
    );
    expect(ctx.readImage).toHaveBeenCalledWith('/uploads/note-1-mceclip0.png', 'u', {}, expect.anything());
    expect(r.warnings).toEqual([]);
    expect(r.content).not.toContain('src="uploads/');
  });
  it('retains unavailable links and reports partial images', async () => {
    const r = await renderNote(
      { title: 'T', type: 'html', content: '<img alt="图" src="https://example.com/missing.png">' },
      { path: '笔记/T.html' },
      context({ readImage: vi.fn().mockRejectedValue(new Error()) }),
    );
    expect(r.content).toContain('https://example.com/missing.png');
    expect(r.warnings).toHaveLength(1);
  });
  it('removes images without fetching and preserves captions in Markdown', async () => {
    const ctx = context({ options: { noteFormat: 'markdown', includeImages: false } });
    const r = await renderNote(
      { title: 'T', type: 'markdown', content: '# T\n\n![图示](https://example.com/x)\n\n- [x] done' },
      { path: '笔记/T.md' },
      ctx,
    );
    expect(r.content).toContain('图示');
    expect(r.content).not.toContain('example.com');
    expect(r.content).toContain('[x]');
    expect(ctx.readImage).not.toHaveBeenCalled();
  });
  it('preserves drawings and rejects unsupported content explicitly', async () => {
    expect((await renderNote({ type: 'drawing', content: '{"elements":[]}' }, {}, context())).content).toBe(
      '{"elements":[]}',
    );
    await expect(renderNote({ type: 'canvas', content: '' }, {}, context())).rejects.toMatchObject({
      code: 'DATA_EXPORT_CONVERSION_FAILED',
    });
  });
  it('turns embedded media into links instead of failing the whole note', async () => {
    const render = (content) => renderNote({ title: '视频', type: 'html', content }, { path: '笔记/视频.html' }, context());
    const external = await render(
      '<p>前文</p><iframe src="//player.bilibili.com/player.html?bvid=1&amp;p=2"></iframe><video><source src="https://example.com/a.mp4"></video><p>后文</p>',
    );
    expect(external.content).toContain('前文');
    expect(external.content).toContain('后文');
    expect(external.content).toContain('href="https://player.bilibili.com/player.html?bvid=1&amp;p=2"');
    expect(external.content).toContain('href="https://example.com/a.mp4"');
    expect(external.content).not.toContain('<iframe');
    expect(external.warnings).toEqual([]);
    // 媒体存在轻笺里、或根本没有地址时，不能冒充完整备份。
    expect((await render('<video src="/uploads/a.mp4"></video>')).warnings).toEqual(['DATA_EXPORT_EMBED_OMITTED']);
    const unsafe = await render('<iframe src="javascript:alert(1)"></iframe>');
    expect(unsafe.warnings).toEqual(['DATA_EXPORT_EMBED_OMITTED']);
    expect(unsafe.content).not.toContain('javascript:');
  });
  describe('Markdown 笔记使用原文', () => {
    const render = (content, overrides = {}) =>
      renderNote(
        { title: '周报', type: 'markdown', content },
        { path: '笔记/周报.md' },
        context({ options: { noteFormat: 'original', includeImages: true }, ...overrides }),
      );
    it('keeps syntax that HTML round trips would damage', async () => {
      const source = [
        '# 周报',
        '',
        '==高亮== 与 <u>下划线</u>',
        '',
        '* 星号列表',
        '- [ ] 待办  ',
        '  换行',
        '',
        '```mermaid',
        'graph TD;A-->B',
        '```',
        '',
        '行内公式 $a_1+b$ ==尾==',
        '<iframe src="https://player.bilibili.com/x"></iframe>',
      ].join('\r\n');
      const result = await render(source);
      expect(result.content).toBe(source);
      expect(result.warnings).toEqual([]);
    });
    it('rewrites only real image and link destinations', async () => {
      const source = [
        '# 周报',
        '![图 (1)](/uploads/a%20b.png "标题") ![](uploads/中文(1).png)',
        '> - ![引用图][ref] [目标](</noteLibrary/target>) [云空间](/cloudSpace?fileId=3&page=2)',
        '<img src="/uploads/c.png?a=1&amp;b=2" width="20"> [外部](https://example.com/x)',
        '`![代码](/uploads/a%20b.png)`',
        '```',
        '![代码块](/uploads/a%20b.png) [x](/noteLibrary/target)',
        '```',
        '正文里提到 /uploads/a%20b.png 不改',
        '',
        '[ref]: https://example.com/r.png',
      ].join('\n');
      const ctx = context({ options: { noteFormat: 'original', includeImages: true } });
      const result = await renderNote({ title: '周报', type: 'markdown', content: source }, { path: '笔记/周报.md' }, ctx);
      const asset = result.images['/uploads/a%20b.png'];
      const local = asset.replace('笔记/', '').split('/').map(encodeURIComponent).join('/');
      expect(result.content).toBe(
        [
          '# 周报',
          `![图 (1)](${local} "标题") ![](${local})`,
          `> - ![引用图][ref] [目标](<${encodeURIComponent('目标')}.html>) [云空间](https://boluo66.top/cloudSpace?fileId=3&page=2)`,
          `<img src="${local}" width="20"> [外部](https://example.com/x)`,
          '`![代码](/uploads/a%20b.png)`',
          '```',
          '![代码块](/uploads/a%20b.png) [x](/noteLibrary/target)',
          '```',
          '正文里提到 /uploads/a%20b.png 不改',
          '',
          `[ref]: ${local}`,
        ].join('\n'),
      );
      expect(Object.keys(result.images)).toEqual([
        '/uploads/a%20b.png',
        'uploads/中文(1).png',
        'https://example.com/r.png',
        '/uploads/c.png?a=1&b=2',
      ]);
      expect(result.warnings).toEqual([]);
    });
    it('adds the note name only when the text has no leading heading or properties', async () => {
      expect((await render('正文')).content).toBe('# 周报\n\n正文');
      expect((await render('')).content).toBe('# 周报\n\n');
      expect((await render('---\ntags: a\n---\n正文')).content).toBe('---\ntags: a\n---\n正文');
    });
    it('reports unavailable images and site media while keeping usable links', async () => {
      const result = await render('# 周报\n\n![图](/uploads/x.png)\n\n<video src="/uploads/a.mp4"></video>', {
        readImage: vi.fn().mockRejectedValue(new Error()),
      });
      expect(result.content).toContain('![图](https://boluo66.top/uploads/x.png)');
      expect(result.content).toContain('src="https://boluo66.top/uploads/a.mp4"');
      expect(result.warnings.sort()).toEqual(['DATA_EXPORT_EMBED_OMITTED', 'DATA_EXPORT_IMAGE_FAILED']);
      expect(result.imageFailures).toEqual(['图片 1（图）']);
      expect(result.images).toEqual({});
    });
  });
  it('exports full long text with safe text cells and links', async () => {
    const file = path.join(dir, 'bookmarks.xlsx'),
      w = createBookmarkWorkbook(file),
      body = '中'.repeat(29999) + '😀' + '文'.repeat(40000);
    w.append({
      title: '=HYPERLINK("bad")',
      url: 'https://example.com',
      description: '说明',
      content: body,
      tags: 'one',
      create_time: new Date('2026-09-21T00:00:00Z'),
    });
    await w.commit();
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(file);
    const sheet = book.getWorksheet('书签'),
      long = book.getWorksheet('长正文');
    // 表头与书签页导入要求的「书签名、网址、描述、标签」一致，备份表可以直接导回。
    expect(sheet.getRow(1).values.slice(1)).toEqual(['书签名', '网址', '描述', '网页正文', '标签', '收藏时间']);
    expect(sheet.getCell('A2').value).toBe('=HYPERLINK("bad")');
    expect(sheet.getCell('D2').value.hyperlink).toContain('长正文');
    const chunks = [];
    long.eachRow((row, n) => {
      if (n > 1) chunks.push(row.getCell(4).value);
    });
    expect(chunks.join('')).toBe(body);
    expect(chunks.every((c) => c.length <= 30000)).toBe(true);
  });
  it('maps duplicate names and nested trees without path traversal', () => {
    const { paths, filePath } = buildPaths(
      [
        { id: '1', title: '../A', type: 'html' },
        { id: '2', title: '../A', type: 'html' },
        { id: '3', title: '子', parent_id: '1', type: 'drawing' },
      ],
      [{ id: 1, name: '资料' }],
      'html',
    );
    expect(new Set(paths.values()).size).toBe(3);
    expect(paths.get('notes:3')).toContain('/子.json');
    expect(filePath({ title: 'x.pdf', folder_id: 1 })).toBe('文件/资料/x.pdf');
    expect(filePath({ title: 'x.pdf', folder_id: 1 })).toContain('(2)');
    expect(safeExportName('CON')).toBe('_CON');
  });
  it('validates shared options and keeps Unicode intact', () => {
    expect(() => normalizeDataExportOptions({ types: [], noteFormat: 'html', includeImages: true })).toThrow();
    expect(splitExportText('a'.repeat(29999) + '😀')).toEqual(['a'.repeat(29999), '😀']);
  });
});
