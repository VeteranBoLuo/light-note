import { describe, expect, it } from 'vitest';
import {
  FEATURE_ANNOUNCEMENTS,
  getFeatureAnnouncement,
  isFeatureAnnouncementActive,
  SITE_COMPLIANCE,
  normalizeMarkdownBlockquoteEntities,
  resolveBookmarkUrlInput,
  extractBookmarkBatch,
} from './index.js';

describe('extractBookmarkBatch', () => {
  it('keeps text order, exact parameters and markdown names, merging only identical URLs', () => {
    const result = extractBookmarkBatch('资料 example.org，https://a.test/p?t=1&utm_source=doc。\n[例子](https://EXAMPLE.org/) https://a.test/p?t=1 https://a.test/p?t=2');
    expect(result.duplicates).toBe(1);
    expect(result.items).toEqual([
      { url: 'https://example.org', label: '例子', count: 2, similar: false },
      { url: 'https://a.test/p?t=1&utm_source=doc', label: '', count: 1, similar: true },
      { url: 'https://a.test/p?t=1', label: '', count: 1, similar: true },
      { url: 'https://a.test/p?t=2', label: '', count: 1, similar: false },
    ]);
  });

  it('rejects private credentials, unsupported schemes, email and oversized links without extracting fragments', () => {
    const result = extractBookmarkBatch('hello@example.org ftp://x.example.org https://alice:private@a.test https://a.test/' + 'v'.repeat(260));
    expect(result).toMatchObject({ items: [], invalid: 3, overflow: 0 });
  });

  it('keeps balanced path delimiters and separates adjacent links from files', () => {
    const input = '[页面](https://example.org/wiki/Title_(book)) https://a.test/p,https://b.test/x?a=1,2 a.test:8443/ok 草案.pdf';
    expect(extractBookmarkBatch(input).items.map(({ url }) => url)).toEqual([
      'https://example.org/wiki/Title_(book)', 'https://a.test/p', 'https://b.test/x?a=1,2', 'https://a.test:8443/ok',
    ]);
    expect(resolveBookmarkUrlInput('https://example.org/wiki/Title_(book)').canonicalUrl)
      .toBe('https://example.org/wiki/Title_(book)');
  });

  it('reports limits without changing the single-bookmark picker', () => {
    const text = Array.from({ length: 103 }, (_, i) => 'https://example.org/' + i).join(' ');
    expect(extractBookmarkBatch(text).items).toHaveLength(100);
    expect(extractBookmarkBatch(text).overflow).toBe(3);
    expect(resolveBookmarkUrlInput(text).candidates).toHaveLength(5);
    expect(extractBookmarkBatch('x'.repeat(60001))).toMatchObject({ tooLong: true, items: [] });
  });
});

describe('SITE_COMPLIANCE', () => {
  it('明确区分产品品牌、网站 ICP 和网站公安备案信息', () => {
    expect(SITE_COMPLIANCE).toMatchObject({
      productName: '轻笺',
      websiteFilingName: '轻笺知识库',
      websiteIcpNumber: '蜀ICP备2026017699号-1',
      miitQueryUrl: 'https://beian.miit.gov.cn/',
      publicSecurityFilingNumber: '川公网安备51200002001211号',
      publicSecurityQueryUrl: 'https://beian.mps.gov.cn/#/query/webSearch?code=51200002001211',
      publicSecurityBadgePath: '/public-security-filing-badge.png',
    });
  });
});

describe('FEATURE_ANNOUNCEMENTS', () => {
  it('用绝对发布时间和失效时间限制上新提示', () => {
    const announcement = getFeatureAnnouncement(FEATURE_ANNOUNCEMENTS.ANNUAL_REPORT_2026.id);

    expect(announcement).toBe(FEATURE_ANNOUNCEMENTS.ANNUAL_REPORT_2026);
    expect(isFeatureAnnouncementActive(announcement, new Date('2026-12-31T15:59:59.999Z'))).toBe(false);
    expect(isFeatureAnnouncementActive(announcement, new Date('2026-12-31T16:00:00.000Z'))).toBe(true);
    expect(isFeatureAnnouncementActive(announcement, new Date('2027-01-31T15:59:59.999Z'))).toBe(true);
    expect(isFeatureAnnouncementActive(announcement, new Date('2027-01-31T16:00:00.000Z'))).toBe(false);
  });
});

describe('resolveBookmarkUrlInput', () => {
  it.each([
    ['http://xhslink.cn/o/7rNw5RKnE8e', 'https://xhslink.cn/o/7rNw5RKnE8e'],
    ['http://xhslink.com/o/7rNw5RKnE8e', 'https://xhslink.com/o/7rNw5RKnE8e'],
  ])('把支持 HTTPS 的小红书分享短链从 HTTP 安全升级: %s', (input, canonicalUrl) => {
    expect(resolveBookmarkUrlInput(input, { allowTextExtraction: false })).toMatchObject({
      state: 'normalized',
      canonicalUrl,
    });
  });

  it('不擅自升级未知站点的 HTTP 地址', () => {
    expect(resolveBookmarkUrlInput('http://example.com/path', { allowTextExtraction: false })).toMatchObject({
      state: 'valid',
      canonicalUrl: 'http://example.com/path',
    });
  });

  it.each(['12', 'https:12', '2130706433', '127.1', '0x7f.0.0.1'])(
    '拒绝被 URL 标准解释为 IPv4 的含混简写: %s',
    (input) => {
      expect(resolveBookmarkUrlInput(input).state).toBe('invalid');
    },
  );

  it('保留显式点分十进制 IPv4 地址', () => {
    expect(
      resolveBookmarkUrlInput('http://192.0.2.12/path', {
        allowTextExtraction: false,
      }),
    ).toMatchObject({
      state: 'valid',
      canonicalUrl: 'http://192.0.2.12/path',
    });
  });

  it('从小红书整段分享文案提取候选时直接给出可在 App 内打开的 HTTPS 地址', () => {
    const resolution = resolveBookmarkUrlInput(
      'GPT5.6 过度防御给气笑了😅显着他会SHA256 最近真的被... http://xhslink.cn/o/7rNw5RKnE8e 复制后打开【小红书】查看笔记！',
      { allowTextExtraction: true },
    );

    expect(resolution).toMatchObject({
      state: 'needs_confirmation',
      candidates: [{ url: 'https://xhslink.cn/o/7rNw5RKnE8e', source: 'explicit' }],
    });
  });
});

describe('normalizeMarkdownBlockquoteEntities', () => {
  it('恢复行首和列表后的被转义引用标记', () => {
    expect(normalizeMarkdownBlockquoteEntities('&gt; 2026-07-24 星期五')).toBe('> 2026-07-24 星期五');
    expect(normalizeMarkdownBlockquoteEntities('&GT; 大小写实体同样恢复')).toBe('> 大小写实体同样恢复');
    expect(normalizeMarkdownBlockquoteEntities('- &gt; 列表中的引用')).toBe('- > 列表中的引用');
    expect(normalizeMarkdownBlockquoteEntities('&gt; &gt; 嵌套引用')).toBe('> > 嵌套引用');
  });

  it('保留非引用语法、缩进代码和围栏代码中的实体', () => {
    const source = [
      '说明中保留 &gt; 符号。',
      '    &gt; four-space code',
      '```md',
      '&gt; fenced code',
      '```',
      '&gt; 实际引用',
    ].join('\n');
    expect(normalizeMarkdownBlockquoteEntities(source)).toBe(
      [
        '说明中保留 &gt; 符号。',
        '    &gt; four-space code',
        '```md',
        '&gt; fenced code',
        '```',
        '> 实际引用',
      ].join('\n'),
    );
  });

  it('保持换行格式和已正确的 Markdown 不变', () => {
    expect(normalizeMarkdownBlockquoteEntities('> already correct\r\n\r\n&gt; repair')).toBe(
      '> already correct\r\n\r\n> repair',
    );
  });
});
