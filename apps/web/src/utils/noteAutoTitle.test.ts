import { describe, expect, it } from 'vitest';
import { deriveNoteTitle, isUntitledNoteTitle } from './noteAutoTitle';
import zhCN from '@/i18n/locales/zh-CN';
import enUS from '@/i18n/locales/en-US';

describe('没写标题的笔记自动取标题', () => {
  it('认得两种语言的默认标题，不把用户写的标题当成没写', () => {
    for (const locale of [zhCN, enUS]) {
      expect(isUntitledNoteTitle(locale.note.untitledDoc)).toBe(true);
      expect(isUntitledNoteTitle(locale.note.untitled)).toBe(true);
    }
    expect(isUntitledNoteTitle('  ')).toBe(true);
    expect(isUntitledNoteTitle('未命名文档 2')).toBe(false);
    expect(isUntitledNoteTitle('周会')).toBe(false);
  });

  it.each([
    ['第一段', '<p>周会记录</p><p>参会人</p>', '周会记录'],
    ['段内换行只取第一行', '<p>买菜清单<br>西红柿</p>', '买菜清单'],
    ['跳过空段、图片和分隔线', '<p><br></p><p><img src="/uploads/a.png"></p><hr><h2>旅行计划</h2>', '旅行计划'],
    ['保留行内格式里的文字', '<p><strong>重点</strong>：先看<a href="https://a.com">说明</a></p>', '重点：先看说明'],
    ['列表取第一项，不带子项', '<ul><li>交房租<ul><li>转账</li></ul></li></ul>', '交房租'],
    ['跳过只有网址的行', '<p><a href="https://a.com">https://a.com/x</a></p><p>这篇讲布局</p>', '这篇讲布局'],
    ['跳过只有标点的行', '<p>……</p><p>正文</p>', '正文'],
    ['跳过图表源码', '<pre class="language-mermaid"><code>mindmap root</code></pre><p>说明</p>', '说明'],
    ['转义字符按文字处理', '<p>a &lt; b &amp;&nbsp;c</p>', 'a < b & c'],
  ])('富文本：%s', (_, content, title) => {
    expect(deriveNoteTitle(content, 'html')).toBe(title);
  });

  it.each([
    ['标题行', '\n# 读书笔记\n正文', '读书笔记'],
    ['第一行优先于后面的标题', '随手记一句\n\n# 背景', '随手记一句'],
    ['待办、引用和强调', '> - [ ] **交房租**', '交房租'],
    ['单独的引用', '> 不要重复自己', '不要重复自己'],
    ['跳过图片、分隔线和网址', '![image.png](/uploads/a.png)\n---\nhttps://a.com\n正文', '正文'],
    ['代码只跳过围栏', '```js\nconst a = 1\n```', 'const a = 1'],
    ['跳过图表源码', '```mermaid\nmindmap\n  root\n```\n说明', '说明'],
  ])('Markdown：%s', (_, content, title) => {
    expect(deriveNoteTitle(content, 'markdown')).toBe(title);
  });

  it('句末停顿标点去掉，问号和感叹号保留', () => {
    expect(deriveNoteTitle('<p>会议纪要：</p>')).toBe('会议纪要');
    expect(deriveNoteTitle('<p>今天做什么？</p>')).toBe('今天做什么？');
  });

  it('长段落优先取第一句，否则截断并加省略号', () => {
    const tail = '后面还有很多内容'.repeat(10);
    expect(deriveNoteTitle(`<p>今天去了植物园看花。${tail}</p>`)).toBe('今天去了植物园看花');
    expect(deriveNoteTitle(`<p>好的。${tail}</p>`)).toBe(`好的。${tail}`.slice(0, 60) + '…');
    expect(deriveNoteTitle(`<p>看 https://a.com/x?y=1 ${tail}</p>`)).toMatch(/y=1.*…$/u);
    // 表情不会被切成半个，英文不从单词中间断开。
    expect(deriveNoteTitle(`<p>${'😀'.repeat(80)}</p>`)).toBe(`${'😀'.repeat(60)}…`);
    expect(deriveNoteTitle(`<p>${'read every word '.repeat(8)}</p>`)).toMatch(/ (?:read|every|word)…$/u);
  });

  it('手绘、空白和只有图片的笔记不取', () => {
    expect(deriveNoteTitle('{"v":2,"elements":[]}', 'drawing')).toBe('');
    expect(deriveNoteTitle('<p><br></p>', 'html')).toBe('');
    expect(deriveNoteTitle('<p><img src="a.png"></p>', 'html')).toBe('');
    expect(deriveNoteTitle('![image.png](a.png)', 'markdown')).toBe('');
  });
});
