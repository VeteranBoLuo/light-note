import { createApp, nextTick } from 'vue';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUserStore } from '@/store';
import zh from '@/i18n/locales/zh-CN';
import TagDetail from './TagDetail.vue';

const api = vi.hoisted(() => ({ detail: vi.fn(), directory: vi.fn(), resources: vi.fn() }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: { error: vi.fn() } }));
vi.mock('@/api/tagSpace', async (original) => ({
  ...(await original<typeof import('@/api/tagSpace')>()),
  fetchTagSpaces: api.directory,
  fetchTagSpace: api.detail,
  fetchTagSpaceResources: api.resources,
}));

const tags = ['阅读', '工作', '灵感'].map((name, index) => ({
  id: String(index + 1),
  name,
  counts: { bookmark: 0, note: 0, file: 0, total: 0 },
  previewResources: [],
}));

describe('标签详情切换', () => {
  let dispose: () => void;
  const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!;

  beforeEach(async () => {
    api.directory.mockResolvedValue({ items: tags, total: tags.length, hasMore: false });
    api.resources.mockResolvedValue({ items: [], total: 0, hasMore: false });
    api.detail.mockImplementation(async (id: string) => ({ tag: tags.find((tag) => tag.id === id) }));
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/tag/:id', name: 'tagDetail', component: TagDetail }],
    });
    const pinia = createPinia();
    const app = createApp(RouterView)
      .use(pinia)
      .use(router)
      .use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
    app.directive('auto-scrollbar', {});
    app.directive('mermaid', {});
    app.component('svg-icon', { render: () => null });
    useUserStore(pinia).$patch({ id: 'switch-user', role: 'user' });
    await router.push('/tag/1');
    const host = document.createElement('div');
    document.body.append(host);
    dispose = () => {
      app.unmount();
      host.remove();
    };
    app.mount(host);
    await vi.waitFor(() => expect(button('.tag-edit')).toBeTruthy());
  });

  afterEach(() => {
    dispose();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  async function switchToWork() {
    let finish!: () => void;
    api.detail.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ tag: tags[1] });
        }),
    );
    document.querySelectorAll<HTMLButtonElement>('.tag-directory-row')[1].click();
    await vi.waitFor(() => expect(button('.tag-edit').disabled).toBe(true));
    return finish;
  }

  it('详情未返回时可新建、搜索和勾选标签，返回后保留选择', async () => {
    const finish = await switchToWork();
    expect(button('.rail-create button').disabled).toBe(false);
    expect(document.querySelector<HTMLInputElement>('.tag-directory-rail input')!.disabled).toBe(false);
    button('.batch-tools .b-batch-toggle').click();
    await nextTick();
    expect(button('.rail-create button').disabled).toBe(true);
    button('.batch-tree .pick').click();
    await nextTick();
    expect(button('.batch-bar .ghost_btn').disabled).toBe(true);
    finish();
    await vi.waitFor(() => expect(button('.batch-bar .ghost_btn').disabled).toBe(false));
    expect(button('.desktop-tag-title').textContent).toBe('工作');
  });

  it('快速切回原标签后忽略较晚完成的上一次详情', async () => {
    const finish = await switchToWork();
    document.querySelectorAll<HTMLButtonElement>('.tag-directory-row')[0].click();
    await vi.waitFor(() => expect(button('.tag-edit').disabled).toBe(false));
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(button('.desktop-tag-title').textContent).toBe('阅读');
  });

  async function openRelated(relatedTags: typeof tags) {
    api.detail.mockResolvedValueOnce({ tag: tags[1], relatedTags, relatedTotal: relatedTags.length });
    document.querySelectorAll<HTMLButtonElement>('.tag-directory-row')[1].click();
    await vi.waitFor(() => expect(button('.desktop-tag-title').textContent).toBe('工作'));
    expect(api.detail).toHaveBeenCalledWith('2', 20, { relatedOrder: 'shared' });
    button('.space-primary-tab:last-child').click();
    await nextTick();
  }

  function result(title: string) {
    return { items: [{ type: 'file', id: 'f', title, tags: [] }], page: 1, total: 1, hasMore: false };
  }

  function pendingResources() {
    let finish!: (value: ReturnType<typeof result>) => void;
    api.resources.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    return (title: string) => finish(result(title));
  }

  it('目录切换失败后恢复在途的原筛选，迟到的响应不能覆盖恢复结果', async () => {
    const finish = pendingResources();
    button('.resource-tab--file').click();
    await nextTick();
    const region = button('.resource-scroll-region');
    expect(region.getAttribute('aria-busy')).toBe('true');
    api.detail.mockRejectedValueOnce(new Error('offline'));
    api.resources.mockResolvedValueOnce(result('目标资料')).mockResolvedValueOnce(result('恢复资料'));
    document.querySelectorAll<HTMLButtonElement>('.tag-directory-row')[1].click();
    await vi.waitFor(() => expect(region.textContent).toContain('恢复资料'));
    expect(api.resources).toHaveBeenLastCalledWith(expect.objectContaining({ id: '1', type: 'file', page: 1 }));
    expect(button('.desktop-tag-title').textContent).toBe('阅读');
    expect(region.getAttribute('aria-busy')).toBe('false');
    finish('过期资料');
    await nextTick();
    await nextTick();
    expect(region.textContent).toContain('恢复资料');
  });

  it('关键词变更立即丢弃旧响应，防抖不计入提示时间，结果到达立即撤销提示', async () => {
    api.resources.mockResolvedValueOnce(result('原资料'));
    button('.resource-tab--file').click();
    const region = button('.resource-scroll-region');
    await vi.waitFor(() => expect(region.textContent).toContain('原资料'));
    vi.useFakeTimers();
    const input = document.querySelector<HTMLInputElement>('.resource-search input')!;
    const type = async (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await nextTick();
    };
    const late = pendingResources();
    const latest = pendingResources();
    await type('a');
    await vi.advanceTimersByTimeAsync(260);
    expect(api.resources).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: 'a' }));
    await type('ab');
    late('错误匹配');
    await vi.advanceTimersByTimeAsync(259);
    expect(region.textContent).toContain('原资料');
    expect(region.hasAttribute('inert')).toBe(true);
    expect(button('.tag-switching-status')).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(api.resources).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: 'ab' }));
    expect(button('.tag-switching-status')).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(button('.tag-switching-status').textContent).toContain('加载中');
    await vi.advanceTimersByTimeAsync(2800);
    expect(button('.tag-switching-status').textContent).toContain('加载时间较长');
    latest('正确匹配');
    await vi.advanceTimersByTimeAsync(0);
    expect(region.textContent).toContain('正确匹配');
    expect(region.hasAttribute('inert')).toBe(false);
    expect(button('.tag-switching-status')).toBeNull();
  });

  it('共同资料按类型与 ID 去重，切回时保留页次和位置，换选项后同步替换摘要与资料', async () => {
    api.resources
      .mockResolvedValueOnce(result('工作资料'))
      .mockResolvedValueOnce({ ...result('首版'), hasMore: true, total: 2 });
    await openRelated([tags[0], tags[2]]);
    const list = button('.shared-list');
    await vi.waitFor(() => expect(list.textContent).toContain('首版'));
    api.resources.mockResolvedValueOnce({
      items: [...result('新版').items, { type: 'note', id: 'f', title: '同 ID 笔记', tags: [] }],
      page: 2,
      total: 2,
      hasMore: false,
    });
    Object.defineProperty(list, 'clientHeight', { value: 100 });
    list.dispatchEvent(new Event('scroll'));
    await vi.waitFor(() => expect(list.textContent).toContain('新版'));
    expect(list.querySelectorAll('.tag-space-resource-row')).toHaveLength(2);
    expect(list.textContent).toContain('同 ID 笔记');
    list.scrollTop = 80;
    button('.space-primary-tab').click();
    await nextTick();
    button('.space-primary-tab:last-child').click();
    await nextTick();
    expect(button('.shared-list').scrollTop).toBe(80);
    expect(api.resources).toHaveBeenLastCalledWith(expect.objectContaining({ sharedTagId: '1', page: 2 }));
    const finish = pendingResources();
    button('.relation-choice[title="灵感"]').click();
    await nextTick();
    expect(list.hasAttribute('inert')).toBe(true);
    expect(button('.relation-summary').textContent).toContain('阅读');
    expect(list.textContent).toContain('新版');
    expect(button('.shared-loading')).toBeNull();
    finish('灵感资料');
    await vi.waitFor(() => expect(list.textContent).toContain('灵感资料'));
    expect(list.scrollTop).toBe(0);
    expect(button('.relation-summary').textContent).toContain('灵感');
    expect(list.hasAttribute('inert')).toBe(false);
    expect(list.textContent).not.toContain('同 ID 笔记');
  });

  it('切换共同资料时保持当前标签，较慢的旧交集不会覆盖新选择', async () => {
    let finish!: () => void;
    api.resources.mockImplementation(async ({ sharedTagId }) => {
      if (!sharedTagId) return { items: [], total: 0 };
      const item = { type: 'file', id: sharedTagId, title: '资料' + sharedTagId, tags: [] };
      if (sharedTagId === '1')
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
      return { items: [item], total: 1, hasMore: false };
    });
    await openRelated([tags[0], tags[2]]);
    expect(api.resources).toHaveBeenCalledWith({ id: '2', sharedTagId: '1', page: 1, pageSize: 20 });
    button('.relation-choice[title="灵感"]').click();
    await vi.waitFor(() => expect(button('.shared-list').textContent).toContain('资料3'));
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(button('.shared-list').textContent).not.toContain('资料1');
    expect(button('.desktop-tag-title').textContent).toBe('工作');
    button('.visit').click();
    await vi.waitFor(() => expect(button('.desktop-tag-title').textContent).toBe('灵感'));
  });

  it('只有一项关联时直接呈现共同资料，查询失败后可在原位重试', async () => {
    api.resources
      .mockImplementationOnce(async () => ({ items: [], total: 0 }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: [{ type: 'file', id: 'f', title: '重试成功' }], total: 1 });
    await openRelated([tags[0]]);
    await vi.waitFor(() => expect(button('.shared-list [role="alert"] button')).toBeTruthy());
    button('.shared-list [role="alert"] button').click();
    await vi.waitFor(() => expect(button('.shared-list').textContent).toContain('重试成功'));
    expect(button('.relation-strip')).toBeNull();
    expect(button('.relation-summary.single').textContent).toContain('阅读');
    expect(api.resources).toHaveBeenLastCalledWith({ id: '2', sharedTagId: '1', page: 1, pageSize: 20 });
  });

  it('从更多中搜索首屏外的相关标签，选中后保持可见并查询正确交集', async () => {
    const first = Array.from({ length: 20 }, (_, i) => ({ ...tags[0], name: '标签' + i, id: 'tag-' + i }));
    api.detail.mockResolvedValueOnce({ tag: tags[1], relatedTags: first, relatedTotal: 21 });
    document.querySelectorAll<HTMLButtonElement>('.tag-directory-row')[1].click();
    await vi.waitFor(() => expect(button('.desktop-tag-title').textContent).toBe('工作'));
    button('.space-primary-tab:last-child').click();
    await nextTick();
    expect(document.querySelectorAll('.relation-choice')).toHaveLength(5);
    button('.relation-more').click();
    await vi.waitFor(() => expect(button('.relation-picker input')).toBeTruthy());
    api.detail.mockResolvedValueOnce({ tag: tags[1], relatedTags: [tags[2]], relatedTotal: 1 });
    const input = document.querySelector<HTMLInputElement>('.relation-picker input')!;
    input.value = '灵感';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(button('.relation-options button[title="灵感"]')).toBeTruthy());
    expect(api.detail).toHaveBeenLastCalledWith('2', 20, {
      relatedOrder: 'shared',
      relatedPage: 1,
      relatedKeyword: '灵感',
    });
    button('.relation-options button[title="灵感"]').click();
    await nextTick();
    expect(button('.relation-choice[aria-pressed="true"]').title).toBe('灵感');
    expect(api.resources).toHaveBeenLastCalledWith({ id: '2', sharedTagId: '3', page: 1, pageSize: 20 });
  });

  it('无相关标签时说明如何建立关联，不额外查询交集', async () => {
    await openRelated([]);
    expect(button('.resource-state--compact').textContent).toContain('暂无相关标签');
    expect(api.resources.mock.calls.every(([request]) => !request.sharedTagId)).toBe(true);
  });
});
