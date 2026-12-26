import { describe, expect, it } from 'vitest';
import { addedNoteSections, pickNoteMaterial, splitNoteSections } from './weeklyReportMaterial.js';

const week = { start: '2026-12-21', end: '2026-12-23' };
const note = (sections, updated = false) => ({ id: 'n', title: '笔记', updated, sections });

describe('周报取材', () => {
  it('按主要标题拆节，子标题留在所属小节，代码和内嵌图片不作为素材', () => {
    const sections = splitNoteSections(
      '# 手册\n目录见下。\n\n## 评测\n只在本机验证。\n### 结果\n通过 370 题。\n```bash\n# 这不是标题\nrm -rf tmp\n```\n## 部署\n![图](data:image/png;base64,AAAA)尚未上线。',
      'markdown',
    );
    expect(sections.map(({ heading }) => heading)).toEqual(['手册', '评测', '部署']);
    expect(sections[1].sentences).toEqual(['只在本机验证。', '结果', '通过 370 题。']);
    expect(JSON.stringify(sections)).not.toMatch(/rm -rf|base64|这不是标题/);
  });
  it('富文本同样按标题拆节，没有标题时整篇作为一节', () => {
    const rich = splitNoteSections('<h2>周一</h2><p>定了方案。</p><h2>周二</h2><p>已上线。</p><pre>npm run x</pre>', 'html');
    expect(rich).toEqual([
      { heading: '周一', sentences: ['定了方案。'] },
      { heading: '周二', sentences: ['已上线。'] },
    ]);
    expect(splitNoteSections('<p>随手记一句</p>', 'html')).toEqual([{ heading: '', sentences: ['随手记一句'] }]);
    expect(splitNoteSections('', 'html')).toEqual([]);
    // 未闭合的代码块到文末都算代码。
    expect(splitNoteSections('结论。\n```\ncode', 'markdown')).toEqual([{ heading: '', sentences: ['结论。'] }]);
  });
  it('只留下新增和改写的句子，移动段落和调整排版不算', () => {
    const before = '## 甲\n旧结论。\n\n## 乙\n**另一条**旧内容。';
    const after = '## 乙\n另一条旧内容。\n\n## 甲\n旧结论。\n改成新结论。\n\n## 丙\n本周新增。';
    expect(addedNoteSections(splitNoteSections(after, 'markdown'), before, 'markdown')).toEqual([
      { heading: '甲', sentences: ['改成新结论。'] },
      { heading: '丙', sentences: ['本周新增。'] },
    ]);
    expect(addedNoteSections(splitNoteSections(before, 'markdown'), before, 'markdown')).toEqual([]);
  });
  it('短笔记完整保留，长笔记不会占掉它们的篇幅', () => {
    const long = Array.from({ length: 60 }, (_, index) => ({
      heading: `第 ${index} 节`,
      sentences: Array.from({ length: 10 }, () => '点击设置里的开关再保存一次。'),
    }));
    const [short, picked] = pickNoteMaterial([note([{ heading: '', sentences: ['早上写东西效率更高。'] }]), note(long)], week, 1200);
    expect(short.sections).toEqual([{ heading: '', text: '早上写东西效率更高。' }]);
    const total = picked.sections.reduce((sum, { text }) => sum + text.length, 0);
    expect(total).toBeGreaterThan(300);
    expect(total).toBeLessThanOrEqual(1200);
  });
  it('放不下时优先保留有结果的小节和句子，并保住说明范围的第一句', () => {
    const filler = Array.from({ length: 30 }, () => '打开页面后按提示逐项填写并点击确定按钮。');
    const sections = [
      { heading: '目录', sentences: filler },
      { heading: '评测', sentences: ['仅在 Mac 离线验证。', ...filler, '标准测试从 370 → 410，长档案仍然失败。'] },
    ];
    const [{ sections: picked }] = pickNoteMaterial([note(sections)], week, 300);
    expect(picked).toHaveLength(1);
    expect(picked[0].heading).toBe('评测');
    expect(picked[0].text).toMatch(/^仅在 Mac 离线验证。.*370 → 410/);
    expect(picked[0].text.length).toBeLessThanOrEqual(300);
  });
  it('整篇导入的长笔记优先取本周和靠后的小节，写明更早日期的排在最后', () => {
    const section = (heading, text) => ({ heading, sentences: [text, ...Array.from({ length: 12 }, () => '通过率从 10 → 20，仍有问题待办。')] });
    const sections = [
      section('旧一', '2026-12-19 完成。'),
      section('旧二', '12 月 20 日验证。'),
      section('没写日期', '范围说明。'),
      section('本周', '2026-12-23 独立验收。'),
      section('将来', '1 月 6 日排期。'),
    ];
    const headings = (value, total) => pickNoteMaterial([value], week, total)[0].sections.map(({ heading }) => heading);
    expect(headings(note(sections), 300)).toEqual(['本周']);
    expect(headings(note(sections), 900)).toEqual(['没写日期', '本周', '将来']);
    // 旧笔记的新增内容由版本比对得出，提到旧日期也不降级。
    expect(headings(note([section('复盘', '12 月 18 日的事故。'), section('杂项', '说明。')], true), 300)).toHaveLength(1);
    // 跨年时“12 月”指去年。
    const january = { start: '2027-01-04', end: '2027-01-10' };
    const [{ sections: picked }] = pickNoteMaterial([note([section('去年', '12 月 28 日完成。'), section('今年', '说明。')])], january, 300);
    expect(picked.map(({ heading }) => heading)).toEqual(['今年']);
  });
  it('正文日期都早于本周的成篇笔记排在最后，只占少量篇幅', () => {
    const old = Array.from({ length: 3 }, (_, index) => ({ heading: `旧 ${index}`, sentences: Array.from({ length: 40 }, () => '2026-12-19 已完成选型。') }));
    const fresh = [{ heading: '', sentences: Array.from({ length: 40 }, () => '本周决定先做导出。') }];
    const [first, second] = pickNoteMaterial([note(old), note(fresh)], week, 1500);
    expect([first.earlier, second.earlier]).toEqual([false, true]);
    expect(first.sections[0].text.length).toBeGreaterThan(300);
    expect(second.sections.reduce((sum, { text }) => sum + text.length, 0)).toBeLessThanOrEqual(800);
    // 只有一两节的回顾照常处理。
    expect(pickNoteMaterial([note(old.slice(0, 1))], week)[0].earlier).toBe(false);
  });
});
