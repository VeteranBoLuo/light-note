import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { bookmarkStore, useUserStore } from '@/store';
import CardPanel from './CardPanel.vue';

vi.mock('vue-i18n', async (load) => ({
  ...(await load<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'zh-CN' } }),
}));
vi.mock('vue-router', async (load) => ({
  ...(await load<typeof import('vue-router')>()),
  useRoute: () => ({ query: {}, params: {}, path: '/home' }),
}));
vi.mock('@/router', () => ({ default: { push: vi.fn(), replace: vi.fn(), currentRoute: { value: { query: {} } } } }));

let app: App | undefined;
const tag = { id: 't', name: '工作', bookmarkList: ['a', 'b'] };

async function openLoading(setup: () => void, wait = 300) {
  Object.assign(useUserStore(), { id: 'u', role: 'user' });
  bookmarkStore().bookmarkLoading = true;
  setup();
  const root = document.createElement('div');
  app = createApp(CardPanel);
  app.config.globalProperties.$t = ((key: string) => key) as never;
  app.directive('click-log', {});
  app.mount(root);
  vi.advanceTimersByTime(wait);
  await nextTick();
  return root;
}
/** 每组标题与占位卡片数，与页面从上到下的顺序一致。 */
const layout = (root: HTMLElement) =>
  [...root.querySelectorAll('.bookmark-group')].map((group) => ({
    title: group.querySelector('h2')?.textContent,
    cards: group.querySelectorAll('.is-skeleton').length,
  }));

describe('书签浏览页的加载占位', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
  });
  afterEach(() => {
    app?.unmount();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('置顶和普通书签共用网格，加载前后不重复显示侧栏标题', async () => {
    const root = await openLoading(() => {
      Object.assign(useUserStore(), { bookmarkTotal: 6, bookmarkPinnedTotal: 4 });
    });
    expect(layout(root)).toEqual([{ title: undefined, cards: 6 }]);
    const store = bookmarkStore();
    store.bookmarkList = Array.from({ length: 6 }, (_, i) => ({
      id: String(i + 1),
      name: '书签' + (i + 1),
      url: 'https://example.com/',
      description: '描述' + (i + 1),
      isTop: i < 4,
      hasSnapshot: i === 0,
      hasSummary: i === 0,
    }));
    store.bookmarkTotal = 6;
    store.bookmarkLoading = false;
    await nextTick();
    expect(layout(root)).toEqual([{ title: undefined, cards: 0 }]);
    const cards = [...root.querySelectorAll('[data-bookmark-id]')];
    expect(cards.map((card) => card.getAttribute('data-bookmark-id'))).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(cards.every((card) => card.parentElement === cards[0].parentElement)).toBe(true);
    expect(cards[0].textContent).toContain('描述1');
    expect(cards[0].querySelector('[aria-label="bookmarkMg.readBothHint"]')).not.toBeNull();
    expect(root.querySelectorAll('[aria-label="bookmarkMg.pinned"]')).toHaveLength(4);
  });

  it('按该账号上次的卡片版面占位，没有记录时用常见样子，本机不留书签内容', async () => {
    const shape = (card: Element) => ({
      lines: card.querySelectorAll('.card-description .skeleton-bar').length,
      tags: [...card.querySelectorAll('.footer-tag .skeleton-chip')].map((chip) => chip.textContent?.length),
      archive: !!card.querySelector('.card-archive'),
      pin: !!card.querySelector('.card-pin'),
    });
    const common = { lines: 2, tags: [4], archive: true, pin: false };
    let root = await openLoading(() => (useUserStore().bookmarkTotal = 3));
    expect([...root.querySelectorAll('.is-skeleton')].map(shape)).toEqual([common, common, common]);
    const store = bookmarkStore();
    store.bookmarkList = [
      {
        id: '1',
        name: '私密甲',
        url: 'https://a.example/',
        description: '说明',
        isTop: true,
        tagList: [tag, { id: 'n', name: 'NodeJs' }],
      },
      { id: '2', name: '私密乙', url: 'https://b.example/', hasSnapshot: true },
    ] as never;
    store.bookmarkTotal = 2;
    store.bookmarkLoading = false;
    await nextTick();
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/私密|说明|example/u);

    app?.unmount();
    setActivePinia(createPinia());
    root = await openLoading(() => (useUserStore().bookmarkTotal = 3));
    expect([...root.querySelectorAll('.is-skeleton')].map(shape)).toEqual([
      { lines: 2, tags: [2, 4], archive: false, pin: true },
      { lines: 0, tags: [], archive: true, pin: false },
      common,
    ]);
  });

  it('无置顶也不重复侧栏标题，占位数量有上限', async () => {
    const root = await openLoading(() => {
      useUserStore().bookmarkTotal = 500;
    });
    expect(layout(root)).toEqual([{ title: undefined, cards: 24 }]);
  });

  it('游客的示例说明和注册入口仍可见', async () => {
    const root = await openLoading(() => {
      Object.assign(useUserStore(), { role: 'visitor', bookmarkTotal: 3 });
    });
    expect(layout(root)).toEqual([{ title: 'home.guestDemoTitle', cards: 3 }]);
    expect(root.textContent).toContain('home.guestDemoLink');
    expect(root.textContent).not.toContain('bookmarkMg.pinHint');
  });

  it('标签页不分置顶组，数量取自标签目录', async () => {
    const root = await openLoading(() => {
      Object.assign(useUserStore(), { bookmarkTotal: 6, bookmarkPinnedTotal: 4 });
      Object.assign(bookmarkStore(), {
        type: 'normal',
        tagList: [tag],
        resultScope: { tag, keyword: '', archive: 'all' },
      });
    });
    expect(layout(root)).toEqual([{ title: 'bookmarkMg.matches', cards: 2 }]);
  });

  it('没有书签或标签目录未就绪时只提示加载，不画卡片，也不提前显示空状态', async () => {
    for (const type of ['all', 'normal'] as const) {
      setActivePinia(createPinia());
      const root = await openLoading(() => {
        Object.assign(bookmarkStore(), { type });
      });
      expect(layout(root)).toEqual([]);
      expect(root.textContent).toContain('common.loading');
      expect(root.textContent).not.toContain('bookmarkMg.welcome');
      app?.unmount();
      app = undefined;
    }
  });

  it('等待较久时给出可被读屏读到的说明', async () => {
    const root = await openLoading(() => {
      useUserStore().bookmarkTotal = 3;
    }, 3100);
    const status = root.querySelector('[role="status"]');
    expect(status?.textContent).toBe('common.stillLoading');
    expect(status?.closest('[inert], [aria-hidden="true"]')).toBeNull();
  });
});
