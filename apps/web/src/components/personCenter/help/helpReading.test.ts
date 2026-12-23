import { describe, expect, it, vi } from 'vitest';
import { followHelpLink, prepareHelpHtml, splitHelpHits } from './helpReading';

const hits = (text: string, terms: string[]) =>
  splitHelpHits(text, terms)
    .map(({ text: part, hit }) => (hit ? `[${part}]` : part))
    .join('');

describe('搜索命中标亮', () => {
  it('不区分大小写，相邻或重叠的词合成一段', () => {
    expect(hits('导出笔记为 HTML', ['导出', '笔记', 'html'])).toBe('[导出笔记]为 [HTML]');
    expect(hits('笔记本', ['笔记', '记本'])).toBe('[笔记本]');
  });

  it('没有命中、空词和空文本都原样返回', () => {
    expect(hits('云空间', ['书签', ''])).toBe('云空间');
    expect(hits('', ['书签'])).toBe('');
  });

  it('转小写后长度变化的文本不标亮，避免错位', () => {
    expect(hits('İ 导出', ['导出'])).toBe('İ 导出');
  });
});

describe('正文整理', () => {
  it('去掉正文开头重复的标题，其余一级标题降为小节', () => {
    const { html, sections } = prepareHelpHtml('<h1>标题</h1><p>说明</p><h1>一</h1><h2>二</h2><h2>三</h2>');
    expect(html).not.toContain('<h1');
    expect(html).not.toContain('标题');
    expect(html).toContain('<h2 data-section="0">一</h2>');
    expect(sections).toEqual(['一', '二', '三']);
  });

  it('不超过两节时不列本页内容，空标题不算小节', () => {
    expect(prepareHelpHtml('<h2>一</h2><h2>二</h2>').sections).toEqual([]);
    expect(prepareHelpHtml('<h2>一</h2><h2> </h2><h2>二</h2>').sections).toEqual([]);
  });
});

describe('页内链接', () => {
  const click = (init: MouseEventInit = {}) => {
    const event = new MouseEvent('click', { cancelable: true, ...init });
    const action = vi.fn();
    followHelpLink(event, action);
    return { prevented: event.defaultPrevented, opened: action.mock.calls.length };
  };

  it('普通点击在页内切换，组合键和中键交给浏览器', () => {
    expect(click()).toEqual({ prevented: true, opened: 1 });
    for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      expect(click(init)).toEqual({ prevented: false, opened: 0 });
    }
  });
});
