import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTextHighlighter, findTextRanges } from './previewTextSearch';

function render(html: string) {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
}
function found(root: Node, query: string) {
  return findTextRanges(root, query).map((match) => {
    const range = document.createRange();
    range.setStart(match.startContainer, match.startOffset);
    range.setEnd(match.endContainer, match.endOffset);
    return range.toString();
  });
}

describe('findTextRanges', () => {
  it('忽略大小写，按出现顺序返回原文，重叠内容不重复计数', () => {
    expect(found(render('<pre>Error one\nERROR two\nerror</pre>'), 'error')).toEqual(['Error', 'ERROR', 'error']);
    expect(found(render('aaaa'), 'aa')).toEqual(['aa', 'aa']);
  });

  it('跨行内标签连续匹配，但不把两段、两行或两个单元格拼在一起', () => {
    const root = render(
      '<p>会议<strong>纪<em>要</em></strong>定稿</p><p>第一段</p><p>第二段</p>甲<br>乙<table><tr><td>丙</td><td>丁</td></tr></table>',
    );
    expect(found(root, '会议纪要定')).toEqual(['会议纪要定']);
    for (const query of ['一段第二', '甲乙', '丙丁']) expect(found(root, query)).toEqual([]);
  });

  it('不查样式表和图形里的文字，空白查询不返回结果', () => {
    const root = render('<style>.color{}</style><svg><text>color</text></svg><p>color a</p>');
    expect(found(root, 'color')).toHaveLength(1);
    expect(findTextRanges(root, '')).toEqual([]);
    expect(findTextRanges(root, '  ')).toEqual([]);
  });

  it('不换行空格按空格匹配，小写后变长的字母不会让后面的位置错开', () => {
    expect(found(render('<p>合计&nbsp;金额</p>'), '合计 金额')).toEqual(['合计\u00a0金额']);
    expect(found(render('<p>İİİ 目标 End</p>'), 'end')).toEqual(['End']);
  });
});

describe('createTextHighlighter', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('结果没变时只重画当前一处，关闭时不清除另一个预览的高亮', () => {
    const registry = new Map<string, unknown>();
    vi.stubGlobal('CSS', { highlights: registry });
    vi.stubGlobal(
      'Highlight',
      class extends Set {
        priority = 0;
      },
    );
    const matches = findTextRanges(render('<p>甲 甲</p>'), '甲');
    const first = createTextHighlighter();
    first(matches, 0);
    const painted = registry.get('preview-find-match');
    first(matches, 1);
    expect(registry.get('preview-find-match')).toBe(painted);
    expect([...(registry.get('preview-find-current') as Set<unknown>)]).toEqual([matches[1]]);

    const second = createTextHighlighter();
    second(findTextRanges(render('<p>乙</p>'), '乙'), 0);
    first([]);
    expect(registry.size).toBe(2);
    second([]);
    expect(registry.size).toBe(0);
  });

  it('浏览器没有高亮接口时不报错', () => {
    vi.stubGlobal('CSS', {});
    expect(() => createTextHighlighter()(findTextRanges(render('甲'), '甲'), 0)).not.toThrow();
  });
});
