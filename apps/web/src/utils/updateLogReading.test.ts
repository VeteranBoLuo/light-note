import { describe, expect, it } from 'vitest';
import type { UpdateLogItem } from '@/api/updateLogApi';
import {
  checkUpdateLogVersion,
  findUpdateLog,
  formatUpdateLogDate,
  formatUpdateLogMonth,
  groupUpdateLogs,
  prepareUpdateLogHtml,
  searchUpdateLogs,
  splitHits,
  updateLogKey,
  updateLogTitle,
} from './updateLogReading';

const log = (id: string, rest: Partial<UpdateLogItem> = {}): UpdateLogItem => ({
  id,
  title: `标题 ${id}`,
  publishDate: '2026-10-30',
  productVersion: '',
  summary: '',
  highlights: [],
  tags: [],
  contentMarkdown: '',
  imageKeys: [],
  status: 'published',
  ...rest,
});

describe('更新日志分组', () => {
  it('草稿单列，只剩要点的旧记录合并，给旧记录补正文不会把前后记录带回目录', () => {
    const items = [
      log('draft', { status: 'draft' }),
      log('v2', { productVersion: '2.0.0', contentMarkdown: '正文' }),
      log('v1', { contentMarkdown: '正文' }),
      log('old-a'),
      log('old-b', { contentMarkdown: '后来补的正文' }),
      log('old-c'),
    ];
    const { drafts, entries, archive } = groupUpdateLogs(items);
    expect(drafts.map((item) => item.id)).toEqual(['draft']);
    expect(entries.map((item) => item.id)).toEqual(['v2', 'v1']);
    expect(archive.map((item) => item.id)).toEqual(['old-a', 'old-b', 'old-c']);
  });

  it('全是旧记录时最新一条仍单独可读', () => {
    const { entries, archive } = groupUpdateLogs([log('a'), log('b')]);
    expect(entries.map((item) => item.id)).toEqual(['a']);
    expect(archive.map((item) => item.id)).toEqual(['b']);
  });
});

describe('每一版的网址', () => {
  const items = [
    log('a', { productVersion: '1.1.0', publishDate: '2026-11-12' }),
    log('b', { publishDate: '2026-09-18' }),
    log('c', { publishDate: '2026-08-01' }),
    log('d', { publishDate: '2026-08-01' }),
  ];
  it.each([
    ['有版本号用版本号', 0, '1.1.0'],
    ['没有版本号用日期', 1, '2026-09-18'],
    ['同一天多条用 id', 2, 'c'],
  ])('%s', (_, index, key) => {
    expect(updateLogKey(items[index], items)).toBe(key);
    expect(findUpdateLog(key, items)).toBe(items[index]);
  });
  it('不认识的参数不猜测', () => expect(findUpdateLog('9.9.9', items)).toBeUndefined());
});

it.each([
  ['轻笺 1.1.0 · 新年版本', '1.1.0', '新年版本'],
  ['轻笺 1.1.0 · 新年版本', '1.0.0', '轻笺 1.1.0 · 新年版本'],
  ['🎉 社区上线 && 🚀 体验升级', '', '社区上线，体验升级'],
  ['「今日」上线', '', '「今日」上线'],
  ['v2.2.0', '2.2.0', 'v2.2.0'],
])('显示标题：%s（版本 %s）', (title, productVersion, expected) => {
  expect(updateLogTitle({ title, productVersion })).toBe(expected);
});

describe('搜索', () => {
  const items = [
    log('body', { contentMarkdown: '## 云空间\n\n- 支持 **拖拽** 上传，详见 [说明](https://example.com/secret)' }),
    log('list', { highlights: ['云空间容量提升'] }),
    log('title', { title: '云空间改版', contentMarkdown: '正文' }),
    log('draft', { title: '无关' }),
  ];
  it('覆盖标题、正文和旧记录要点，只命中标题时没有片段', () => {
    const results = searchUpdateLogs(items, ' 云空间 ');
    expect(results.map(({ item }) => item.id)).toEqual(['body', 'list', 'title']);
    expect(results[0].snippet).toBe('云空间 支持 拖拽 上传，详见 说明');
    expect(results[2].snippet).toBe('');
  });
  it('不搜链接地址，空关键词没有结果', () => {
    expect(searchUpdateLogs(items, 'secret')).toEqual([]);
    expect(searchUpdateLogs(items, '  ')).toEqual([]);
  });
  it('完整版本号可带 v 前缀，命中原文数字，普通关键词保留 v', () => {
    const releases = [log('release', { productVersion: '1.2.1' })];
    expect(searchUpdateLogs(releases, ' v1.2.1 ')).toEqual(searchUpdateLogs(releases, '1.2.1'));
    expect(splitHits('1.2.1', 'V1.2.1')).toEqual([{ text: '1.2.1', hit: true }]);
    expect(searchUpdateLogs(releases, 'v1')).toEqual([]);
  });
  it('片段从命中处前面一点开始', () => {
    const [{ snippet }] = searchUpdateLogs([log('x', { summary: `${'前'.repeat(40)}目标${'后'.repeat(200)}` })], '目标');
    expect(snippet.startsWith('…')).toBe(true);
    expect(snippet).toContain('前目标后');
    expect(snippet.length).toBeLessThan(90);
  });
  it('切分命中时不分大小写并保留原文', () => {
    expect(splitHits('PDF 与 pdf', 'pdf')).toEqual([
      { text: 'PDF', hit: true },
      { text: ' 与 ', hit: false },
      { text: 'pdf', hit: true },
    ]);
    expect(splitHits('a.b', '.')).toEqual([
      { text: 'a', hit: false },
      { text: '.', hit: true },
      { text: 'b', hit: false },
    ]);
  });
});

describe('正文处理', () => {
  it('取最上面一级标题作为小节，并与正文标记对应', () => {
    const { html, sections } = prepareUpdateLogHtml('<h2>甲</h2><h3>子标题</h3><h2>乙</h2>');
    expect(sections).toEqual(['甲', '乙']);
    expect(html).toBe('<h2 data-section="0">甲</h2><h3>子标题</h3><h2 data-section="1">乙</h2>');
    expect(prepareUpdateLogHtml('<h3>只有三级</h3>').sections).toEqual(['只有三级']);
  });
  it('只标记文字，不改链接地址和图表源码', () => {
    const { html } = prepareUpdateLogHtml(
      '<p>笔记 <a href="/笔记">看笔记</a></p><pre><code class="language-mermaid">笔记</code></pre>',
      '笔记',
    );
    expect(html).toBe(
      '<p><mark>笔记</mark> <a href="/笔记">看<mark>笔记</mark></a></p><pre><code class="language-mermaid">笔记</code></pre>',
    );
  });
  it('正文里的尖括号仍是文字', () => {
    expect(prepareUpdateLogHtml('<p>&lt;img onerror=1&gt; 笔记</p>', '笔记').html).toBe(
      '<p>&lt;img onerror=1&gt; <mark>笔记</mark></p>',
    );
  });
});

it('日期按日历日显示', () => {
  expect(formatUpdateLogDate('2026-12-04', 'zh-CN')).toBe('2026 年 12 月 4 日');
  expect(formatUpdateLogDate('2026-12-04', 'zh-CN', false)).toBe('12 月 4 日');
  expect(formatUpdateLogDate('2026-12-04', 'en-US')).toBe('Dec 4, 2026');
  expect(formatUpdateLogMonth('2024-12-20', 'zh-CN')).toBe('2024 年 12 月');
  expect(formatUpdateLogDate('', 'zh-CN')).toBe('');
});

describe('版本号核对', () => {
  const others = [log('used', { productVersion: '1.2.0' })];
  it.each([
    ['标题写着另一个版本', 'v2.2.0', '2.0.0', { titleVersion: '2.2.0', repeated: false, duplicate: undefined }],
    ['标题重复版本号', '轻笺 2.0.0 · 新版', '2.0.0', { titleVersion: undefined, repeated: true, duplicate: undefined }],
    ['版本号已被使用', '新版', 'v1.2.0', { titleVersion: undefined, repeated: false, duplicate: others[0] }],
    ['四段数字不当成版本号', '地址 10.0.0.1', '', { titleVersion: undefined, repeated: false, duplicate: undefined }],
  ])('%s', (_, title, version, expected) => {
    expect(checkUpdateLogVersion(title, version, others)).toEqual(expected);
  });
});
