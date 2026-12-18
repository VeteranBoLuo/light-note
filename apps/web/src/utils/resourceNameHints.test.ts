import { describe, expect, it } from 'vitest';
import { withNameHints } from './resourceNameHints';
import { mapDisplayItems } from '@/components/searchCenter/searchUtils';

describe('同名资料提示', () => {
  it('父级相同时补到可区分的一层，根标签保留原名，不修改原始顺序和 ID', () => {
    const rows = [[], ['资料'], ['项目', '旅行', '今年'], ['项目', '工作', '今年']].map((parents, id) => ({
      type: 'tag', id, title: '资料', raw: { tagPath: [...parents, '资料'] },
    }));
    const items = withNameHints(rows);
    expect(items.map((item) => item.id)).toEqual([0, 1, 2, 3]);
    expect(items.map((item) => item.nameHint?.short)).toEqual([undefined, '资料', '旅行 / 今年', '工作 / 今年']);
    expect(items[2].nameHint?.full).toBe('项目 / 旅行 / 今年 / 资料');
    expect(withNameHints(rows.slice(2, 3))[0]).toBe(rows[2]);
  });

  it('短路径用尽后，只有仍重名的分支继续补充上级，原始链接保持不变', () => {
    const paths = ['/intro', '/a/intro', '/b/intro', '/c/other', '/a/intro?q=2'];
    const rows = paths.map((path) => ({ type: 'bookmark', title: '指南', url: 'https://docs.example' + path }));
    const items = withNameHints(rows);
    expect(items.map((item) => item.nameHint?.short)).toEqual([
      'intro · docs.example', 'a/intro · docs.example', 'b/intro · docs.example',
      'other · docs.example', 'a/intro · docs.example',
    ]);
    expect(items.map((item) => item.url)).toEqual(rows.map((row) => row.url));
  });

  it('同站点补区分路径，完整搜索与快捷入口共用，排除账号、查询串和锚点', () => {
    const rows = ['a.example/a/intro', 'a.example/b/intro', 'b.example/b/intro'].map((value, id) => ({
      id: String(id), type: 'bookmark' as const, title: '很长的书签标题'.repeat(20),
      description: '', url: 'https://user:pass@' + value + '?key=secret#token',
    }));
    const display = mapDisplayItems(rows.map((row) => ({ ...row, description: row.url, snippet: row.url })), '');
    expect(display[0].description).toBe('a.example/a/intro');
    expect(display[0].snippet).toBe('a/intro · a.example');
    expect(display[0].url).toBe(rows[0].url);
    const hints = display.map((item) => item.nameHint);
    expect(hints.map((hint) => hint?.short)).toEqual(['a/intro · a.example', 'b/intro · a.example', 'b.example']);
    expect(hints.map((hint) => hint?.full)).toEqual(['a.example/a/intro', 'a.example/b/intro', 'b.example/b/intro']);
    expect(withNameHints([rows[0], { ...rows[1], origin: 'public' }])[0].nameHint).toBeUndefined();
    expect(withNameHints([{ ...rows[0], url: 'invalid' }, rows[1]])[0].nameHint).toBeUndefined();
  });
});
