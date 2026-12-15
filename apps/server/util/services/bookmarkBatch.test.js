import { describe, expect, it, vi } from 'vitest';
import { findSavedBookmarkUrls } from './bookmarkService.js';
import { createBookmarkExactUrlHash } from './bookmarkExactUrlService.js';

describe('findSavedBookmarkUrls', () => {
  it('scopes a single indexed lookup to the owner and rechecks the full URL bytes', async () => {
    const url = 'https://a.test/Path?v=1';
    const query = vi.fn().mockResolvedValue([[{ url: Buffer.from(url) }, { url: url.toLowerCase() }]]);
    const matches = await findSavedBookmarkUrls({ userId: 'owner', urls: [url, url], database: { query } });
    expect(matches).toEqual([url]);
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/user_id = .*del_flag = 0.*url_exact_hash/), [
      'owner',
      createBookmarkExactUrlHash(url),
    ]);
  });

  it('rejects an invalid or oversized batch before touching storage', async () => {
    const query = vi.fn();
    for (const urls of [[], ['hello https://a.test'], ['https://user:password@a.test'], Array(101).fill('a.test')]) {
      await expect(findSavedBookmarkUrls({ userId: 'owner', urls, database: { query } })).rejects.toThrow();
    }
    expect(query).not.toHaveBeenCalled();
  });
});
