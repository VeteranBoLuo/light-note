import { describe, expect, it, vi } from 'vitest';
import { Marked } from 'marked';
import { readMarkdownReferences } from './markdownSource.js';

describe('readMarkdownReferences', () => {
  it('不让解析库累积每个片段的返回值，长文的耗时才不会成倍增加', () => {
    const marked = new Marked();
    const walk = vi.spyOn(marked, 'walkTokens');
    const source = '正文 ![图](/uploads/a.png) [链接](/noteLibrary/b)\n\n- 列表 <img src="/uploads/c.png" alt="丙">\n\n|表|\n|-|\n|[格](/noteLibrary/d)|';
    const { images, links } = readMarkdownReferences(marked, source);
    expect([...images]).toEqual([['/uploads/a.png', '图'], ['/uploads/c.png', '丙']]);
    expect([...links]).toEqual(['/noteLibrary/b', '/noteLibrary/d']);
    expect(walk.mock.results.map((result) => result.value.length)).toEqual(walk.mock.results.map(() => 0));
  });
});
