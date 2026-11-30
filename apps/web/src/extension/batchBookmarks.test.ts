import { afterEach, describe, expect, it, vi } from 'vitest';
import { readBatchBookmarkTabs } from './batchBookmarks';

afterEach(() => vi.unstubAllGlobals());

describe('批量收藏的当前窗口快照', () => {
  it('按标签栏顺序保留可保存的网址，并按服务端网址规则合并重复项', async () => {
    const query = vi.fn().mockResolvedValue([
      { id: 8, index: 4, title: 'Too long', url: 'https://example.com/' + 'a'.repeat(260) },
      { id: 3, index: 2, title: '重复的页面', url: 'https://example.com/' },
      { id: 1, index: 0, title: '主页', url: 'https://example.com' },
      { id: 2, index: 1, title: '新标签页', url: 'chrome://newtab/' },
      { id: 5, index: 3, title: '', url: 'https://example.com:8443/guide?view=full#intro' },
      { id: 9, index: 5, title: '正在跳转', pendingUrl: 'https://example.com/pending' },
    ]);
    vi.stubGlobal('chrome', { tabs: { query } });

    expect(await readBatchBookmarkTabs()).toEqual({
      items: [
        { tabId: 1, title: '主页', host: 'example.com', url: 'https://example.com' },
        { tabId: 5, title: 'example.com:8443', host: 'example.com:8443', url: 'https://example.com:8443/guide?view=full#intro' },
      ],
      skipped: 3,
      repeated: 1,
    });
    expect(query).toHaveBeenCalledOnce();
    expect(query).toHaveBeenCalledWith({ currentWindow: true, windowType: 'normal' });
  });
});
