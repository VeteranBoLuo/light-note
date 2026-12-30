import { describe, expect, it } from 'vitest';
import type { FeedPublication } from '@/api/communityFeedApi';
import { groupPublications, publicationHost } from './communityDiscovery';

const entry = (
  id: string,
  minute: number,
  author = 'a',
  kind: FeedPublication['kind'] = 'bookmark',
): FeedPublication => ({
  publicId: id,
  origin: 'public',
  isOwn: false,
  kind,
  title: id,
  summary: '',
  url: '',
  author: { publicId: author, name: author, communityId: author },
  publishedAt: new Date(1800000000000 - minute * 60000).toISOString(),
  version: 1,
  revision: 1,
});

describe('广场公开资源', () => {
  it('跨页只折叠十分钟内同一人的连续同类资源，保留单条数据和锚点', () => {
    const items = [
      entry('1', 0),
      entry('2', 5),
      entry('3', 10),
      entry('4', 11),
      entry('5', 12, 'b'),
      entry('6', 13, 'b', 'note'),
      entry('7', 14, 'b'),
    ];
    expect(groupPublications(items.slice(0, 2))).toHaveLength(1);
    const result = groupPublications(items);
    expect(result.map((item) => item.publicId)).toEqual(['1', '4', '5', '6', '7']);
    expect((result[0] as FeedPublication).group).toEqual(items.slice(0, 3));
    expect(items[0].group).toBeUndefined();
  });

  it('仅显示可访问的网页域名', () => {
    expect(publicationHost('https://example.org/path?q=test')).toBe('example.org');
    expect(publicationHost('javascript:alert(1)')).toBe('');
    expect(publicationHost('/private')).toBe('');
  });
});
