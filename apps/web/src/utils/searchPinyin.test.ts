import { describe, expect, it, vi } from 'vitest';
import { computed } from 'vue';
import { featureShortcutZh } from '@/i18n/locales/featureShortcut';

const LIBRARY = '@lightnote/shared/search-pinyin';
const online = () => vi.importActual<object>(LIBRARY);

// 每条用例都从「词库还没下载」开始，download 替代真实的网络请求。
async function freshSearch(download: () => object | Promise<object>) {
  vi.resetModules();
  vi.doMock(LIBRARY, download);
  const { searchSegments } = await import('./globalSearchHighlight');
  const { matchFeatureShortcuts } = await import('./featureShortcuts');
  const titles = featureShortcutZh.items as Record<string, { title: string }>;
  return {
    highlighted: (title: string, keyword: string) =>
      searchSegments(title, keyword).find((part) => part.highlight)?.text,
    features: (keyword: string) =>
      matchFeatureShortcuts(keyword, { platform: 'desktop', isGuest: false }, (feature) => titles[feature.key].title).map(
        (match) => match.feature.id,
      ),
  };
}

describe('拼音词库按需加载', () => {
  it('到货前只按原文匹配，到货后结果自动补上拼音命中，只下载一次', async () => {
    const download = vi.fn(online);
    const search = await freshSearch(download);
    const title = computed(() => search.highlighted('《知识管理》', 'zsgl'));
    const features = computed(() => search.features('huishou'));
    expect(title.value).toBeUndefined();
    expect(features.value).toEqual([]);
    await vi.waitFor(() => expect(title.value).toBe('知识管理'));
    expect(features.value).toEqual(['trash']);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('中文关键词不下载词库', async () => {
    const download = vi.fn(online);
    const search = await freshSearch(download);
    expect(search.highlighted('知识管理', '知识')).toBe('知识');
    expect(search.features('回收站')).toContain('trash');
    await new Promise((resolve) => setTimeout(resolve));
    expect(download).not.toHaveBeenCalled();
  });

  it('下载失败不影响原文匹配，再次搜索会重新取', async () => {
    const search = await freshSearch(() => {
      throw new Error('offline');
    });
    const { loadSearchPinyin } = await import('./searchPinyin');
    await loadSearchPinyin();
    expect(search.highlighted('Vue 笔记', 'vue')).toBe('Vue');
    expect(search.highlighted('知识管理', 'zsgl')).toBeUndefined();
    vi.doMock(LIBRARY, online);
    await vi.waitFor(() => expect(search.highlighted('知识管理', 'zsgl')).toBe('知识管理'));
  });
});
