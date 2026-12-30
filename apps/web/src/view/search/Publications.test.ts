import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import { publicResourcesZh } from '@/i18n/locales/publicResources';
const mocks = vi.hoisted(() => ({
  scope: {} as any,
  get: vi.fn(),
  preview: vi.fn(),
  prepare: vi.fn(),
  resolve: vi.fn(),
  send: vi.fn(),
  alert: vi.fn(),
  push: vi.fn(),
}));
vi.mock('@/store', () => ({
  bookmarkStore: () => ({ isMobile: false }),
  useUserStore: () => ({ id: 'a', role: 'user' }),
}));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/store/publicResourceScope', () => ({ usePublicResourceScope: () => mocks.scope }));
vi.mock('vue-router', async (load) => ({
  ...(await load<any>()),
  onBeforeRouteLeave: vi.fn(),
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('@/composables/useMobileTopBar', () => ({ useMobileTopBar: vi.fn() }));
vi.mock('@/composables/useForegroundRefresh', () => ({ useForegroundRefresh: vi.fn() }));
vi.mock('@/api/publicResources', () => ({
  publicGet: (...args: any[]) => mocks.get(...args),
  previewPublication: (...args: any[]) => mocks.preview(...args),
  preparePublications: (...args: any[]) => mocks.prepare(...args),
  sendPublicResourceBatch: (...args: any[]) => mocks.send(...args),
  publicOperation: () => Object.assign(vi.fn(), { resolve: vi.fn() }),
  resolvePublications: (...args: any[]) => mocks.resolve(...args),
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({
  default: { alert: (...args: any[]) => mocks.alert(...args), destroy: vi.fn() },
}));
vi.mock('@/components/base/BasicComponents/BVirtualList.vue', () => ({
  default: {
    props: ['items'],
    setup: (props: any, { slots, expose }: any) => {
      expose({ scrollToTop: vi.fn(), captureScrollAnchor: () => null, restoreScrollAnchor: vi.fn() });
      return () =>
        h(
          'div',
          props.items.map((item: any) => slots.default?.({ item })),
        );
    },
  },
}));
import Publications from './Publications.vue';
let app: ReturnType<typeof createApp>, host: HTMLElement;
const rows = Array.from({ length: 3 }, (_, i) => ({
  kind: 'note',
  sourceId: String(i),
  title: '笔记' + i,
  updatedAt: '2026-10-22T10:00:00Z',
  sourceUnavailable: false,
  publication: null,
}));
let catalogue: any[] = [];
const publication = (sourceId: string, status: string, revisions: [number | null, number | null]) => ({
  publicId: 'publication-' + sourceId,
  kind: 'note',
  sourceId,
  title: '笔记' + sourceId,
  version: 1,
  status,
  reason: status === 'rejected' ? '请移除联系方式' : '',
  oldVersionPublic: false,
  updatedAt: '2026-10-22T10:00:00Z',
  publishedAt: null,
  pendingRevision: revisions[0],
  publishedRevision: revisions[1],
  latestRevision: 1,
});
const settle = async () => {
  for (let i = 0; i < 25; i++) await nextTick();
};
const listed = () => [...host.querySelectorAll<HTMLElement>('.publication-row')];
const open = async (index: number) => {
  listed()[index].querySelector('button')!.click();
  await settle();
};
const checkbox = (label: string) => document.querySelector<HTMLElement>(`[role=checkbox][aria-label="${label}"]`)!;
const batchToggle = () => host.querySelector<HTMLButtonElement>('.b-batch-toggle')!;
const button = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent?.trim() === text)!;
async function mount() {
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({ render: () => h(Publications) });
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      missingWarn: false,
      fallbackWarn: false,
      messages: { 'zh-CN': { publicResources: publicResourcesZh, common: { close: '关闭' } } },
    }),
  );
  app.directive('auto-scrollbar', {});
  app.component('svg-icon', { render: () => h('span') });
  app.mount(host);
  await settle();
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.scope = reactive({
    identity: 'a',
    eligible: true,
    loaded: true,
    caps: { enabled: true, submissionsEnabled: true },
    ensure: vi.fn(),
  });
  catalogue = rows.map((row) => ({ ...row }));
  mocks.get.mockImplementation(async (path: string, query: any) => {
    const own = catalogue.find((item) => path === 'own/' + item.publication?.publicId);
    if (own)
      return { publicId: own.publication.publicId, kind: own.kind, version: own.publication.version, revisions: [] };
    const submitted = catalogue.filter((item) => item.publication),
      unpublished = catalogue.filter((item) => !item.publication),
      items = query.status === 'unpublished' ? unpublished : submitted;
    return {
      items,
      totals: { submitted: submitted.length, unpublished: unpublished.length },
      total: items.length,
      page: 1,
      pageSize: 1000,
      hasMore: false,
    };
  });
  mocks.preview.mockImplementation(async (_kind, id) => ({
    kind: 'note',
    title: '笔记' + id,
    body: '预览正文' + id,
    fingerprint: 'fp' + id,
    expectedVersion: 0,
  }));
  mocks.prepare.mockImplementation(async (items) => ({
    items: items.map((item: any) => ({ ...item, fingerprint: 'fp' + item.sourceId, expectedVersion: 0, code: '' })),
  }));
  mocks.send.mockImplementation(async (items) => ({
    items: items.map((item: any) => ({
      requestId: item.requestId,
      state: 'success',
      result: { publicId: item.body.sourceId, version: 1 },
    })),
  }));
});
it('权限检查尚未返回时离开并重进，只有仍在显示的页面发起列表查询', async () => {
  let finish!: () => void;
  const checking = new Promise<void>((resolve) => { finish = resolve; });
  mocks.scope.ensure.mockReturnValue(checking);
  await mount();
  app.unmount();
  host.remove();
  await mount();
  expect(mocks.get).not.toHaveBeenCalled();
  finish();
  await settle();
  expect(mocks.get.mock.calls.filter(([path, query]) => path === 'workspace' && query.status === 'submitted')).toHaveLength(1);
});

afterEach(() => {
  vi.useRealTimers();
  app?.unmount();
  // The floating bar is teleported and may still be running its leave transition.
  document.body.replaceChildren();
});
it('没提交过内容时直接列出可提交的资源和公开说明，不替用户预览', async () => {
  await mount();
  expect(mocks.get.mock.calls.map(([, query]) => query.status)).toEqual(['submitted', 'unpublished']);
  expect(mocks.get.mock.calls[0]).toEqual(['workspace', expect.objectContaining({ page: 1, pageSize: 1000 })]);
  expect(listed()).toHaveLength(3);
  expect(document.body.textContent).toContain(publicResourcesZh.guide.review);
  expect(mocks.preview).not.toHaveBeenCalled();
});

it('提交过内容时默认看已提交，并打开排在最前的一项', async () => {
  catalogue[1].publication = publication('1', 'rejected', [null, null]);
  await mount();
  expect(mocks.get.mock.calls[0][1].status).toBe('submitted');
  expect(listed()).toHaveLength(1);
  expect(document.body.textContent).toContain('请移除联系方式');
  expect(document.body.textContent).toContain('预览正文1');
  expect(button('重新提交')).toBeDefined();
});

it('每份资源单独显示累计人数，列表隐藏零值，切换详情不沿用上一份资源的数字', async () => {
  catalogue[0].publication = { ...publication('0', 'published', [null, 1]), saveCount: 2 };
  catalogue[1].kind = 'bookmark';
  catalogue[1].publication = { ...publication('1', 'withdrawn', [null, null]), kind: 'bookmark', saveCount: 1 };
  catalogue[2].publication = { ...publication('2', 'published', [null, 1]), saveCount: 0 };
  await mount();
  const pane = () => host.querySelector('.publication-reading-pane')?.textContent;
  expect(listed()[0].textContent).toContain('2 人保存');
  expect(listed()[1].textContent).toContain('1 人收藏');
  expect(listed()[2].textContent).not.toContain('0 人保存');
  expect(pane()).toContain('累计 2 人保存');
  await open(1);
  expect(pane()).toContain('累计 1 人收藏');
  expect(pane()).not.toContain('2 人保存');
  await open(2);
  expect(pane()).toContain('累计 0 人保存');
});

it('输入停顿后才搜索，拼音未上屏时不搜索，清空后恢复列表', async () => {
  await mount();
  vi.useFakeTimers();
  const input = host.querySelector<HTMLInputElement>('input[type=search]')!;
  const type = async (value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  mocks.get.mockClear();
  await type('笔');
  await type('笔记');
  expect(mocks.get).not.toHaveBeenCalled();
  vi.runAllTimers();
  await settle();
  expect(mocks.get).toHaveBeenCalledExactlyOnceWith('workspace', expect.objectContaining({ q: '笔记' }));
  input.dispatchEvent(new Event('compositionstart', { bubbles: true }));
  await type('笔记b');
  vi.runAllTimers();
  await settle();
  expect(mocks.get).toHaveBeenCalledTimes(1);
  input.value = '笔记本';
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new Event('compositionend', { bubbles: true }));
  vi.runAllTimers();
  await settle();
  expect(mocks.get).toHaveBeenLastCalledWith('workspace', expect.objectContaining({ q: '笔记本' }));
  await type('');
  vi.runAllTimers();
  await settle();
  expect(mocks.get).toHaveBeenLastCalledWith('workspace', expect.objectContaining({ q: '', page: 1 }));
});

it('单项提交：打开后直接提交，确认一次，完成后给出结果并接着看下一项', async () => {
  await mount();
  await open(0);
  expect(document.body.textContent).toContain('预览正文0');
  button('提交审核').click();
  await settle();
  expect(mocks.alert).toHaveBeenCalledTimes(1);
  expect(mocks.send).not.toHaveBeenCalled();
  mocks.send.mockImplementationOnce(async (items) => {
    catalogue[0].publication = publication('0', 'pending_review', [1, null]);
    return { items: items.map((item: any) => ({ requestId: item.requestId, state: 'success', result: {} })) };
  });
  mocks.alert.mock.calls[0][0].onOk();
  await settle();
  expect(mocks.prepare).toHaveBeenCalledTimes(1);
  expect(mocks.send).toHaveBeenCalledTimes(1);
  expect(mocks.send.mock.calls[0][0]).toHaveLength(1);
  expect(listed()).toHaveLength(2);
  expect(document.body.textContent).toContain('已提交 1 项，等待审核');
  expect(document.body.textContent).toContain('预览正文1');
  button('查看').click();
  await settle();
  expect(mocks.get.mock.calls.filter(([path]) => path === 'workspace').at(-1)![1].status).toBe('reviewing');
});

it('原稿在预览后又改过时不提交，直接在这一项里说明', async () => {
  mocks.prepare.mockImplementationOnce(async (items) => ({
    items: items.map((item: any) => ({ ...item, fingerprint: 'changed', expectedVersion: 0, code: '' })),
  }));
  await mount();
  await open(0);
  button('提交审核').click();
  await settle();
  expect(mocks.alert).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain(publicResourcesZh.materialChanged);
  expect(mocks.preview).toHaveBeenCalledTimes(2);
});

it('批量提交未完成的项留在原列表并保持选中，可只看未完成项再返回', async () => {
  mocks.prepare.mockImplementationOnce(async (items) => ({
    items: items.map((item: any) => ({
      ...item,
      code: item.sourceId === '1' ? 'PUBLIC_RESOURCE_TEXT_ONLY' : '',
      fingerprint: 'fp' + item.sourceId,
      expectedVersion: 0,
    })),
  }));
  await mount();
  batchToggle().click();
  await settle();
  checkbox('全选这 3 项').click();
  await settle();
  button('提交审核 3 项').click();
  await settle();
  expect(mocks.alert.mock.calls[0][0].title).toBe('提交 2 项审核？');
  mocks.alert.mock.calls[0][0].onOk();
  await settle();
  expect(mocks.send.mock.calls[0][0]).toHaveLength(2);
  expect(document.body.textContent).toContain('2 项已完成，1 项未完成');
  expect(document.body.textContent).toContain(publicResourcesZh.textOnly);
  button('查看未完成项').click();
  await settle();
  expect(listed()).toHaveLength(1);
  button('返回全部资源').click();
  await settle();
  expect(listed()).toHaveLength(3);
  expect(button('提交审核 1 项')).toBeDefined();
});

it('取消确认不投稿；切换账号后，原确认框不能再提交', async () => {
  await mount();
  await open(0);
  button('提交审核').click();
  await settle();
  mocks.alert.mock.calls[0][0].onCancel();
  await settle();
  expect(mocks.send).not.toHaveBeenCalled();
  button('提交审核').click();
  await settle();
  const intent = mocks.alert.mock.calls[1][0];
  mocks.scope.eligible = false;
  mocks.scope.identity = 'b';
  await settle();
  intent.onOk();
  await settle();
  expect(mocks.send).not.toHaveBeenCalled();
  expect(document.body.textContent).not.toContain('预览正文0');
});

it.each([
  ['审核中', publication('0', 'pending_review', [1, null]), '撤回提交', '撤回这次提交？', '已撤回 1 项提交'],
  ['已公开', publication('0', 'published', [null, 1]), '取消公开', '取消公开？', '已取消公开 1 项'],
])('%s的内容按实际后果确认，完成后说明结果', async (_, record, action, title, result) => {
  catalogue[0].publication = record;
  mocks.resolve.mockResolvedValue({ items: [record], unavailableIds: [] });
  await mount();
  button(action).click();
  await settle();
  expect(mocks.alert.mock.calls[0][0]).toMatchObject({ title, okText: action });
  mocks.alert.mock.calls[0][0].onOk();
  await settle();
  expect(mocks.send.mock.calls[0][0][0].path).toBe('own/publication-0/withdraw');
  expect(document.body.textContent).toContain(result);
});

it.each([true, false])('不把未变化的内容算作提交成功：全部未变化=%s', async (allReused) => {
  mocks.send.mockImplementation(async (items) => ({
    items: items.map((item: any, index: number) => ({
      requestId: item.requestId,
      state: allReused || index > 0 ? 'reused' : 'success',
      result: { publicId: item.body.sourceId, version: 1, reused: allReused || index > 0 },
    })),
  }));
  await mount();
  batchToggle().click();
  await settle();
  checkbox('全选这 3 项').click();
  await settle();
  button('提交审核 3 项').click();
  await settle();
  mocks.alert.mock.calls[0][0].onOk();
  await settle();
  expect(document.body.textContent).toContain(
    allReused ? publicResourcesZh.flow.unchanged : '新提交 1 项，2 项内容未变化、未重新送审',
  );
  expect(document.body.textContent).not.toContain('已提交 3 项');
  expect(Boolean(button('查看'))).toBe(!allReused);
});

it('按 Esc 退出批量并清空选择', async () => {
  await mount();
  batchToggle().click();
  await settle();
  checkbox('选择资源：笔记0').click();
  await settle();
  expect(button('提交审核 1 项')).toBeDefined();
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await settle();
  expect(batchToggle().getAttribute('aria-pressed')).toBe('false');
  expect(listed()[0].querySelector('[role=checkbox]')).toBeNull();
});

it('驳回时能核对旧版，切换只读内容不允许重新提交且不追加请求', async () => {
  catalogue[0].publication = {
    ...publication('0', 'rejected', [null, 1]),
    oldVersionPublic: true, latestRevision: 2, publishedAt: '2026-10-20T00:00:00Z',
  };
  const get = mocks.get.getMockImplementation()!;
  mocks.get.mockImplementation((path: string, query: any) => path === 'own/publication-0'
    ? Promise.resolve({ version: 1, revisions: [
        { revision: 1, fingerprint: 'old', title: '旧标题', body: '公开正文', status: 'approved' },
        { revision: 2, fingerprint: 'rejected', title: '提交标题', body: '未通过正文', status: 'rejected' },
      ] })
    : get(path, query));
  await mount();
  expect(listed()[0].textContent).toContain('旧版仍公开');
  expect(host.textContent).toContain('预览正文0');
  const count = mocks.get.mock.calls.length;
  button('查看公开版').click();
  await settle();
  expect(host.textContent).toContain('旧标题');
  expect(host.textContent).toContain('公开正文');
  expect(host.textContent).not.toContain('预览正文0');
  expect(button(publicResourcesZh.manage.resubmit)).toBeUndefined();
  button('返回原稿').click();
  await settle();
  expect(button(publicResourcesZh.manage.resubmit)).toBeTruthy();
  expect(mocks.get).toHaveBeenCalledTimes(count);
  expect(mocks.send).not.toHaveBeenCalled();
});
