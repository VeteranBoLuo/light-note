import { describe, expect, it } from 'vitest';
import { buildNoteCardPreview, extractNoteCardPreviewImage, NOTE_CARD_PREVIEW_MAX_TEXT } from './noteCardPreview.js';

describe('笔记卡片预览', () => {
  it('一次生成纯文本摘要，并保留首图在正文中的原始顺序', () => {
    const preview = buildNoteCardPreview(
      '<p>图片上方第一段</p><p>图片上方第二段</p><img src="/uploads/note-flow.png"><p>图片下方正文</p>',
      'html',
    );

    expect(preview).toEqual({
      summary: '图片上方第一段\n图片上方第二段\n图片下方正文',
      beforeImage: '图片上方第一段\n图片上方第二段',
      afterImage: '图片下方正文',
      imageUrl: 'https://boluo66.top/uploads/note-flow.png',
      imageLocated: true,
      hasContent: true,
    });
  });

  it('Markdown 摘要不执行 raw HTML，也不把代码和外链图片当成本站首图', () => {
    const preview = buildNoteCardPreview(
      [
        '# 标题',
        '',
        '<script>不应显示</script>',
        '',
        '`![伪图片](/uploads/note-fake.png)` ![外链](https://example.com/external.png) 本站图片之前',
        '![本站图片](/uploads/note-real.webp) 本站图片之后',
      ].join('\n'),
      'markdown',
    );

    expect(preview.summary).toContain('标题');
    expect(preview.summary).toContain('本站图片之前');
    expect(preview.summary).toContain('本站图片之后');
    expect(preview.summary).not.toContain('不应显示');
    expect(preview.imageUrl).toBe('https://boluo66.top/uploads/note-real.webp');
    expect(preview.imageLocated).toBe(true);
  });

  it('提取 HTML 正文开头的本站图片，不返回外链图片', () => {
    expect(
      extractNoteCardPreviewImage(
        '<h2>周报</h2><p>本周进展</p><img src="https://boluo66.top/uploads/note-1-cover.png" />',
        'html',
      ),
    ).toBe('https://boluo66.top/uploads/note-1-cover.png');
    expect(extractNoteCardPreviewImage('<img src="https://evil.example/cover.png" />', 'html')).toBe('');
  });

  it('图片离正文开头过远时不再把它误当卡片封面', () => {
    const longIntro = '正文'.repeat(Math.ceil(NOTE_CARD_PREVIEW_MAX_TEXT / 2) + 10);
    expect(
      extractNoteCardPreviewImage(`${longIntro}<img src="https://boluo66.top/uploads/note-late.png" />`, 'html'),
    ).toBe('');
  });

  it('图文布局的包装、空段落不挤掉开头图片，仍保留前后文顺序', () => {
    const preview = buildNoteCardPreview(
      '<section><div><h1>慢一点，看看身边的颜色</h1><p><em>生活图文示例</em></p>' +
        '<p><br></p><section><div><figure><p><img src="/uploads/note-weekend.webp"></p></figure>' +
        '<div><p>树影落在石板上</p></div></div></section></div></section>',
      'html',
    );
    expect(preview).toMatchObject({
      imageUrl: 'https://boluo66.top/uploads/note-weekend.webp',
      imageLocated: true,
      beforeImage: '慢一点，看看身边的颜色\n生活图文示例',
      afterImage: '树影落在石板上',
    });
  });

  it('按实际正文段落限制首图距离，不受嵌套层级影响', () => {
    const paragraphs = '<div><p>第一段</p><p>第二段</p><p>第三段</p></div>';
    expect(
      extractNoteCardPreviewImage(`${paragraphs}<figure><img src="/uploads/note-near.png"></figure>`, 'html'),
    ).toBe('https://boluo66.top/uploads/note-near.png');
    expect(extractNoteCardPreviewImage(`${paragraphs}<p>第四段</p><img src="/uploads/note-far.png">`, 'html')).toBe('');
    expect(extractNoteCardPreviewImage(`${paragraphs}<p>第四段<img src="/uploads/note-inline.png"></p>`, 'html')).toBe(
      '',
    );
  });

  it('忽略代码中的伪图片，并支持 Markdown 图片与 raw HTML 图片', () => {
    const markdown = [
      '# 标题',
      '',
      '`![不是图片](https://boluo66.top/uploads/note-fake.png)`',
      '',
      '![封面](https://boluo66.top/uploads/note-real.webp)',
    ].join('\n');
    expect(extractNoteCardPreviewImage(markdown, 'markdown')).toBe('https://boluo66.top/uploads/note-real.webp');
    expect(extractNoteCardPreviewImage('<figure><img src="/uploads/note-relative.jpg"></figure>', 'markdown')).toBe(
      'https://boluo66.top/uploads/note-relative.jpg',
    );
    expect(extractNoteCardPreviewImage('![旧格式封面](/uploads/note-legacy.jpg)', 'md')).toBe(
      'https://boluo66.top/uploads/note-legacy.jpg',
    );
  });

  it('不把 SVG、脚本内容或普通图片文字当成卡片图片', () => {
    expect(extractNoteCardPreviewImage('<svg><image href="/uploads/note-vector.png" /></svg>', 'html')).toBe('');
    expect(extractNoteCardPreviewImage('<code>&lt;img src="/uploads/note-code.png"&gt;</code>', 'html')).toBe('');
    expect(extractNoteCardPreviewImage('图片：https://boluo66.top/uploads/note-plain.png', 'markdown')).toBe('');
  });

  it('统一识别空富文本占位、代码正文与无文字视觉内容', () => {
    expect(buildNoteCardPreview('<p><br></p><p>&nbsp;</p>', 'html').hasContent).toBe(false);
    expect(buildNoteCardPreview('<script>仅元数据</script><style>.x{color:red}</style>', 'html').hasContent).toBe(
      false,
    );
    expect(buildNoteCardPreview('<pre><code>const answer = 42;</code></pre>', 'html').hasContent).toBe(true);
    expect(buildNoteCardPreview('<svg viewBox="0 0 10 10"></svg>', 'html').hasContent).toBe(true);
    expect(buildNoteCardPreview('   \n\t', 'markdown').hasContent).toBe(false);
    expect(buildNoteCardPreview('```js\nconst answer = 42;\n```', 'markdown').hasContent).toBe(true);
  });

  it('HTML 卡片保留首张表格的表头、前三行和空单元格，仅返回单元格文字', () => {
    const preview = buildNoteCardPreview(
      '<p>简短说明</p><table><thead><tr><th>日期</th><th>重量</th><th>备注</th><th>来源</th><th>其他</th></tr></thead>' +
        '<tbody><tr><td>12-01</td><td><strong>60.2</strong></td><td>早<br>上</td><td></td><td>不在预览中</td></tr>' +
        '<tr><td>12-02</td><td>59.8</td><td></td></tr>' +
        '<tr><td>12-03</td><td>60.1</td><td>甲 &amp; 乙<script>隐藏文字</script></td></tr>' +
        '<tr><td>12-04</td><td>61.0</td><td>第四行</td></tr></tbody></table>' +
        '<table><tr><td>第二张表</td></tr></table>',
      'html',
    );

    expect(preview.table).toEqual({
      header: ['日期', '重量', '备注', '来源'],
      rows: [
        ['12-01', '60.2', '早 上', ''],
        ['12-02', '59.8', ''],
        ['12-03', '60.1', '甲 & 乙'],
      ],
    });
    expect(preview.summary).toContain('简短说明');
  });

  it('Markdown 表格共用现有解析，HTML 无表头时首行仍是数据', () => {
    const markdown = '| 日期 | 备注 |\n| --- | --- |\n| 12-01 | **完成** |';
    expect(buildNoteCardPreview(markdown, 'markdown').table).toEqual({
      header: ['日期', '备注'],
      rows: [['12-01', '完成']],
    });

    const longText = '长'.repeat(100);
    const html = `<table><tr><td>12-01</td><td>${longText}</td></tr></table>`;
    expect(buildNoteCardPreview(html, 'html').table).toEqual({
      header: null,
      rows: [['12-01', `${longText.slice(0, 36)}…`]],
    });
  });

  it('合并单元格回退至摘要，已有首图保持原预览顺序', () => {
    const merged = buildNoteCardPreview('<table><tr><td colspan="2">合并文字</td></tr></table>', 'html');
    expect(merged.table).toBeUndefined();
    expect(merged.summary).toBe('合并文字');

    const withImage = buildNoteCardPreview(
      '<p>图片前文字</p><img src="/uploads/note-cover.png"><table><tr><td>图片后文字</td></tr></table>',
      'html',
    );
    expect(withImage).toMatchObject({ beforeImage: '图片前文字', afterImage: '图片后文字', imageLocated: true });
    expect(withImage.table).toBeUndefined();
  });
});
