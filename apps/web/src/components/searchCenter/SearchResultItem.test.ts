import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import SearchResultItem from './SearchResultItem.vue';
import type { DisplaySearchItem, ResourceView } from './searchUtils.ts';

let cleanup: (() => void) | undefined;

const item: DisplaySearchItem = {
  id: 'note-1',
  type: 'note',
  title: '测试笔记',
  description: '用于验证批量选择行为',
  raw: {},
  originalIndex: 0,
  updatedAtMs: 0,
  updatedAtText: '',
  tagNames: [],
  domain: '',
  fileMeta: '',
  searchScore: 0,
};

async function mountItem(view: ResourceView, selectable: boolean, result = item, compact = false) {
  const onOpen = vi.fn();
  const onToggleSelect = vi.fn();
  const onLocate = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () =>
      h(SearchResultItem, {
        item: result,
        typeLabel: '笔记',
        keyword: '',
        view,
        compact,
        selectable,
        onOpen,
        onToggleSelect,
        onLocate,
      }),
  });
  app.component('svg-icon', { template: '<span data-fallback-icon />' });
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      messages: {
        'zh-CN': {
          publicResources: { public: '站内公开', author: '作者', publicTime: '公开时间' },
          tagManage: { relatedTag: '关联标签' },
          tagGraph: { panel: { updateTime: '更新时间' } },
          resourceCenter: { locateFile: '在云空间定位' },
        },
      },
    }),
  );
  app.mount(host);
  await nextTick();
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { host, onOpen, onToggleSelect, onLocate };
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('SearchResultItem', () => {
  it.each(['card', 'list'] as const)('紧凑视图 %s 把文件信息放入可见的副标题', async (view) => {
    const file = { ...item, type: 'file' as const, title: '清单.md', fileMeta: 'MD · 356 B' };
    const { host } = await mountItem(view, false, file, true);
    expect(host.querySelector(view === 'card' ? '.item-desc' : '.row-hint')?.textContent).toContain(file.fileMeta);
    expect(host.querySelector('.row-title, .item-title')?.textContent).toContain(file.title);
    if (view === 'card') expect(host.querySelector('.item-desc')?.textContent).toContain(file.description);
  });

  it.each(['list', 'card'] as const)(
    '公开结果即使收到 selectable=true 也只能打开，不能进入批量选择：%s',
    async (view) => {
      const result: DisplaySearchItem = {
        ...item,
        origin: 'public',
        publicResource: {
          origin: 'public',
          publicId: 'publication',
          kind: 'note',
          title: item.title,
          summary: item.description,
          author: { publicId: 'author', name: '作者', communityId: 'LN123' },
          publishedAt: '2026-10-21T00:00:00Z',
          revision: 1,
          version: 2,
        },
      };
      const { host, onOpen, onToggleSelect } = await mountItem(view, true, result);
      expect(host.querySelector('[role="checkbox"]')).toBeNull();
      expect(host.querySelector('input[type="checkbox"]')).toBeNull();
      host.querySelector<HTMLButtonElement>('button')!.click();
      await nextTick();
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onToggleSelect).not.toHaveBeenCalled();
    },
  );
  it.each(['card', 'list'] as const)('%s 文件定位只触发定位，不打开或切换选择', async (view) => {
    const file = { ...item, type: 'file' as const, title: '报告.pdf' };
    const { host, onOpen, onToggleSelect, onLocate } = await mountItem(view, false, file);
    const locate = host.querySelector<HTMLButtonElement>('.result-locate__button')!;
    expect(locate.getAttribute('aria-label')).toContain(file.title);
    expect(locate.querySelector('.icon-base64')?.getAttribute('style')).toContain('data:image/svg+xml;base64,');
    expect(locate.querySelector('[data-fallback-icon]')).toBeNull();
    expect(locate.closest('button button')).toBeNull();
    locate.click();
    await nextTick();
    expect(onLocate).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
    expect(onToggleSelect).not.toHaveBeenCalled();
  });

  it.each(['card', 'list'] as const)('%s 批量态文件隐藏定位，正文仍只勾选', async (view) => {
    const { host, onOpen, onToggleSelect, onLocate } = await mountItem(view, true, { ...item, type: 'file' });
    expect(host.querySelector('.result-locate')).toBeNull();
    host.querySelector<HTMLButtonElement>(view === 'card' ? '.result-click-area' : '.result-row')!.click();
    await nextTick();
    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
    expect(onLocate).not.toHaveBeenCalled();
  });
  it.each([
    ['card', '.result-click-area'],
    ['list', '.result-row'],
  ] as const)('批量态点击 %s 正文只切换选择，不打开资源', async (view, selector) => {
    const { host, onOpen, onToggleSelect } = await mountItem(view, true);

    host.querySelector<HTMLButtonElement>(selector)?.click();
    await nextTick();

    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it.each([
    ['card', '.result-click-area'],
    ['list', '.result-row'],
  ] as const)('普通态点击 %s 正文仍打开资源', async (view, selector) => {
    const { host, onOpen, onToggleSelect } = await mountItem(view, false);

    host.querySelector<HTMLButtonElement>(selector)?.click();
    await nextTick();

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onToggleSelect).not.toHaveBeenCalled();
  });

  it('卡片以短日期展示更新时间，保留完整时间和标签', async () => {
    const { host } = await mountItem('card', false, {
      ...item,
      tagNames: ['读书', '写作'],
      extra: '2026-11-30',
      updatedAtMs: new Date(2026, 10, 30, 12, 36, 19).getTime(),
      updatedAtText: '2026-11-30 12:36:19',
    });
    expect(host.textContent).toContain('读书 / 写作');
    expect(host.textContent?.match(/2026-11-30/g)).toHaveLength(1);
    expect(host.querySelector('[title="2026-11-30 12:36:19"]')?.textContent).toBe('2026-11-30');
  });
});
