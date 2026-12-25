import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, type App } from 'vue';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router';
import type { BookmarkHealthFilter, BookmarkHealthItem } from '@/api/organizeApi';
import zh from '@/i18n/locales/zh-CN';

const api = vi.hoisted(() => ({
  getBookmarkHealth: vi.fn(),
  getOrganizeIssueList: vi.fn(),
  getOrganizeSummary: vi.fn(),
  recheckBookmarkHealth: vi.fn(),
  resolveMovedBookmark: vi.fn(),
}));
const confirm = vi.hoisted(() => vi.fn());
const message = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock('@/api/organizeApi', async (original) => ({ ...(await original<object>()), ...api }));
vi.mock('@/api/organizeSuggestionApi', () => ({ listRuns: async () => ({ status: 200, data: [] }) }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: message }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: confirm } }));
vi.mock('@/components/base/ResourcePageShell.vue', () => ({ default: { template: '<div><slot /></div>' } }));
vi.mock('@/view/organize/OrganizeSuggestionWorkspace.vue', () => ({ default: { template: '<i />' } }));
vi.mock('@/view/inbox/Inbox.vue', () => ({ default: { template: '<i />' } }));
vi.mock('@/components/resourceActions/ResourceBatchTagsDrawer.vue', () => ({ default: { template: '<i />' } }));
vi.mock('@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue', () => ({
  default: { props: ['visible', 'bookmarkId'], template: '<i v-if="visible" class="archive">{{ bookmarkId }}</i>' },
}));
vi.mock('@/components/base/BasicComponents/BVirtualList.vue', () => ({
  default: { props: ['items'], template: '<div><slot v-for="item in items" :key="item.id" :item="item" /></div>' },
}));
const { default: Center } = await import('./OrganizeCenter.vue');

const item = (id: string, effectiveStatus: BookmarkHealthFilter, extra: Partial<BookmarkHealthItem> = {}) => ({
  id,
  name: `书签 ${id}`,
  url: `https://example.com/${id}`,
  effectiveStatus,
  observedCode: '404',
  reason: 'http_missing',
  checkedAt: '2026-12-23T08:00:00Z',
  lastAliveAt: null,
  hasSnapshot: false,
  ...extra,
});
let lists: Record<BookmarkHealthFilter, unknown[]>;
let summary: Record<string, unknown>;
let app: App;
let host: HTMLElement;
let router: Router;

const settle = async () => {
  await new Promise((resolve) => setImmediate(resolve));
  await nextTick();
};
const rows = () =>
  [...host.querySelectorAll('.organize-health-row')].map((row) => row.textContent!.replace(/\s+/g, ' '));
const result = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('button.organize-health-result')].find((el) =>
    el.textContent!.includes(label),
  )!;
const requestedKinds = () => api.getOrganizeIssueList.mock.calls.map(([, params]) => params.kind);
const clickInRow = (index: number, label: string) =>
  [...host.querySelectorAll('.organize-health-row')[index].querySelectorAll('button')]
    .find((el) => el.textContent!.includes(label))!
    .click();

async function mount(query: Record<string, string> = {}) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/organize', component: Center },
      { path: '/elsewhere', component: { template: '<i />' } },
    ],
  });
  await router.push({ path: '/organize', query: { issue: 'bookmark_health', ...query } });
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({ render: () => h(RouterView) });
  app.use(createPinia()).use(router);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.directive('auto-scrollbar', {}).directive('click-log', {});
  app.mount(host);
  await settle();
}

beforeEach(() => {
  vi.clearAllMocks();
  lists = {
    suspect: [item('missing', 'suspect')],
    moved: [],
    unknown: [
      item('slow', 'unknown', { observedCode: 'ECONNABORTED', reason: 'timeout', lastAliveAt: '2026-12-20T08:00:00Z' }),
      item('down', 'unknown', { observedCode: '502', reason: 'server_error' }),
    ],
    local: [item('router', 'local', { observedCode: 'BLOCKED', reason: 'local' })],
  };
  summary = {
    total: 9,
    checked: 9,
    alive: 4,
    userNormal: 1,
    suspectCount: 1,
    unknown: 2,
    local: 1,
    unchecked: 0,
    runStatus: 'succeeded',
    scan: { status: 'succeeded', running: false, total: 9, processed: 9 },
  };
  api.getBookmarkHealth.mockImplementation(async () => ({ status: 200, data: { ...summary } }));
  api.getOrganizeSummary.mockResolvedValue({ status: 200, data: null });
  api.getOrganizeIssueList.mockImplementation(async (_issue: string, { kind }: { kind: BookmarkHealthFilter }) => ({
    status: 200,
    data: { items: lists[kind], nextCursor: null, hasMore: false },
  }));
});
afterEach(() => {
  app.unmount();
  host.remove();
  vi.useRealTimers();
});

describe('书签失效检查', () => {
  it('点数字查看对应书签，并写明每条的原因', async () => {
    await mount();
    expect(rows()[0]).toContain('网页不存在（404）');
    expect(result('疑似失效').getAttribute('aria-pressed')).toBe('true');

    let finish!: (value: unknown) => void;
    api.getOrganizeIssueList.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    result('无法判断').click();
    await settle();
    expect(router.currentRoute.value.query.health).toBe('unknown');
    expect(rows()).toEqual([]);

    finish({ status: 200, data: { items: lists.unknown, nextCursor: null, hasMore: false } });
    await settle();
    expect(host.querySelector('h2')!.textContent).toBe('无法判断 · 2');
    expect(rows()[0]).toContain('连接超时');
    expect(rows()[0]).toContain('境外网站比较常见');
    expect(rows()[0]).toContain('上次能打开 2026年12月20日');
    expect(rows()[1]).toContain('网站暂时打不开（502）');
    expect(rows()[1]).not.toContain('上次能打开');
    expect(requestedKinds()).toEqual(['suspect', 'unknown']);
  });

  it('本机或内网书签只能打开，没有这类书签时不占位置', async () => {
    await mount({ health: 'local' });
    const actions = [...host.querySelectorAll('.organize-health-row button')].map((el) => el.textContent!.trim());
    expect(actions).toEqual(['打开']);

    summary = { ...summary, local: 0 };
    await router.replace({ path: '/organize', query: { issue: 'bookmark_health' } });
    await settle();
    expect(result('本机或内网')).toBeUndefined();
  });

  it('存过网页内容的书签可以直接查看存档，没存过的不显示', async () => {
    lists.suspect = [item('saved', 'suspect', { hasSnapshot: true }), item('missing', 'suspect')];
    await mount();
    expect(rows()[1]).not.toContain('查看存档');
    clickInRow(0, '查看存档');
    await nextTick();
    expect(host.querySelector('.archive')!.textContent).toBe('saved');
  });

  it('离开后从其他入口进来，不会把上次看的列表放在新标题下', async () => {
    await mount({ health: 'unknown' });
    expect(rows()).toHaveLength(2);
    await router.push('/elsewhere');
    await settle();

    let fail!: (reason: unknown) => void;
    api.getOrganizeIssueList.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await router.push({ path: '/organize', query: { issue: 'bookmark_health' } });
    await settle();
    expect(rows()).toEqual([]);
    fail(new Error('offline'));
    await settle();
    expect(rows()).toEqual([]);
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('整理结果加载失败');
  });

  describe('跳到别处', () => {
    const moved = (id: string, extra: Partial<BookmarkHealthItem> = {}) =>
      item(id, 'moved', {
        redirectUrl: `https://new.example.org/${id}`,
        redirectTitle: '新网站',
        reason: null,
        ...extra,
      });
    beforeEach(() => {
      lists.moved = [moved('a'), moved('b', { redirectTitle: null, hasSnapshot: true })];
      summary = { ...summary, moved: 2, local: 0 };
      api.resolveMovedBookmark.mockResolvedValue({ status: 200, data: { duplicated: false } });
    });
    const actions = (index: number) =>
      [
        ...host
          .querySelectorAll('.organize-health-row')
          [index].querySelectorAll('.organize-health-row__actions button'),
      ].map((el) => el.textContent!.trim());

    it('对照收藏时和现在的网址，没有数量时不占位置', async () => {
      await mount({ health: 'moved' });
      expect(host.querySelector('h2')!.textContent).toBe('跳到别处 · 2');
      expect(rows()[0]).toContain('收藏时https://example.com/a现在新网站https://new.example.org/a');
      expect(rows()[0]).not.toContain('检测于');
      expect(host.querySelectorAll('.organize-health-row__moved')[1].querySelector('b')).toBeNull();
      expect(actions(0)).toEqual(['打开', '不用换', '换成新网址']);
      expect(actions(1)).toEqual(['打开', '查看存档', '不用换', '换成新网址']);

      summary = { ...summary, moved: 0 };
      await router.replace({ path: '/organize', query: { issue: 'bookmark_health' } });
      await settle();
      expect(result('跳到别处')).toBeUndefined();
    });

    it('换完留在原位可以撤销，数量随之更新；和另一个书签重复时可以去合并', async () => {
      await mount({ health: 'moved' });
      summary = { ...summary, moved: 1, alive: 5 };
      clickInRow(0, '换成新网址');
      await settle();
      expect(api.resolveMovedBookmark).toHaveBeenLastCalledWith('a', 'replace');
      expect(confirm).not.toHaveBeenCalled();
      expect(rows()[0]).toContain('已换成 https://new.example.org/a');
      expect(actions(0)).toEqual(['撤销']);
      expect(host.querySelector('h2')!.textContent).toBe('跳到别处 · 1');

      clickInRow(0, '撤销');
      await settle();
      expect(api.resolveMovedBookmark).toHaveBeenLastCalledWith('a', 'undo');
      expect(actions(0)).toEqual(['打开', '不用换', '换成新网址']);

      api.resolveMovedBookmark.mockResolvedValueOnce({ status: 200, data: { duplicated: true } });
      clickInRow(0, '换成新网址');
      await settle();
      expect(rows()[0]).toContain('和另一个书签重复');
      clickInRow(0, '去合并');
      await settle();
      expect(router.currentRoute.value.query).toMatchObject({ issue: 'duplicate_bookmark' });
      expect(router.currentRoute.value.query.health).toBeUndefined();
    });

    it('有存档的先确认再换；不用换不需要确认；失败时保持原样', async () => {
      await mount({ health: 'moved' });
      clickInRow(1, '换成新网址');
      expect(api.resolveMovedBookmark).not.toHaveBeenCalled();
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({ content: expect.stringContaining('这个书签有存档') }),
      );
      await confirm.mock.calls[0][0].onOk();
      await settle();
      expect(api.resolveMovedBookmark).toHaveBeenLastCalledWith('b', 'replace');

      api.resolveMovedBookmark.mockRejectedValueOnce(new Error('这个书签刚刚有变化'));
      clickInRow(0, '不用换');
      await settle();
      expect(message.error).toHaveBeenCalledWith('这个书签刚刚有变化');
      expect(actions(0)).toEqual(['打开', '不用换', '换成新网址']);
      clickInRow(0, '不用换');
      await settle();
      expect(rows()[0]).toContain('保留原网址，以后不再提示');
    });

    it('重新检测发现会跳走时如实说明，并移出原来的列表', async () => {
      await mount();
      api.recheckBookmarkHealth.mockResolvedValueOnce({
        status: 200,
        data: { observation: { status: 'alive' }, item: moved('missing') },
      });
      clickInRow(0, '重新检测');
      await settle();
      expect(rows()).toEqual([]);
      expect(message.info).toHaveBeenCalledWith('重新检测完成，能打开，但会跳到别的网站');
    });
  });

  it('连续切换时只保留最后一次的列表', async () => {
    await mount();
    let finish!: (value: unknown) => void;
    api.getOrganizeIssueList.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    result('无法判断').click();
    await settle();
    result('本机或内网').click();
    await settle();
    finish({ status: 200, data: { items: lists.unknown, nextCursor: null, hasMore: false } });
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain('书签 router');
  });

  it('重新检测只更新这一条，结果变了就移出当前列表', async () => {
    await mount({ health: 'unknown' });
    const loaded = api.getOrganizeIssueList.mock.calls.length;
    api.recheckBookmarkHealth.mockResolvedValueOnce({
      status: 200,
      data: {
        observation: { status: 'unknown' },
        item: item('slow', 'unknown', { observedCode: 'CERT_HAS_EXPIRED', reason: 'certificate' }),
      },
    });
    clickInRow(0, '重新检测');
    await settle();
    expect(rows()[0]).toContain('证书有问题');
    expect(message.info).toHaveBeenCalledWith('重新检测完成，暂时无法判断：证书有问题');

    api.recheckBookmarkHealth.mockResolvedValueOnce({
      status: 200,
      data: {
        observation: { status: 'alive' },
        item: { ...item('slow', 'unknown'), effectiveStatus: 'alive', reason: null },
      },
    });
    clickInRow(0, '重新检测');
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain('书签 down');
    expect(message.success).toHaveBeenCalledWith('重新检测完成，现在可以打开');
    expect(api.getOrganizeIssueList).toHaveBeenCalledTimes(loaded);
  });

  it('这次没连上但仍保留原判断时如实说明', async () => {
    await mount();
    api.recheckBookmarkHealth.mockResolvedValueOnce({
      status: 200,
      data: { observation: { status: 'unknown' }, item: lists.suspect[0] },
    });
    clickInRow(0, '重新检测');
    await settle();
    expect(rows()[0]).toContain('网页不存在（404）');
    expect(message.info).toHaveBeenCalledWith('这次没有明确结果，仍保留原来的判断');
  });

  it('检测中先列出首批结果，之后等结束再更新', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const found = lists.suspect;
    lists.suspect = [];
    const scan = { status: 'running', running: true, total: 9, processed: 0 };
    summary = { ...summary, checked: 0, alive: 0, userNormal: 0, suspectCount: 0, unknown: 0, local: 0, scan };
    await mount();
    expect(host.textContent).toContain('检测出结果后会列在这里');

    lists.suspect = found;
    summary = { ...summary, checked: 3, suspectCount: 1 };
    await vi.advanceTimersByTimeAsync(2600);
    await settle();
    expect(rows()).toHaveLength(1);

    const loaded = api.getOrganizeIssueList.mock.calls.length;
    summary = { ...summary, checked: 5, suspectCount: 2 };
    await vi.advanceTimersByTimeAsync(2600);
    await settle();
    expect(api.getOrganizeIssueList).toHaveBeenCalledTimes(loaded);

    lists.suspect = [...found, item('second', 'suspect')];
    summary = { ...summary, checked: 9, scan: { ...scan, status: 'succeeded', running: false, processed: 9 } };
    await vi.advanceTimersByTimeAsync(2600);
    await settle();
    expect(rows()).toHaveLength(2);
  });

  it.each([
    ['从未检测', { checked: 0, scan: null, runStatus: 'idle' }, {}, '还没有检测结果'],
    ['没有疑似失效但有无法判断', {}, {}, '还有 2 个无法判断'],
    ['全部都有结果', { unknown: 0 }, { health: 'unknown' }, '没有无法判断的书签'],
  ])('空列表按情况说明：%s', async (_name, patch, query, expected) => {
    lists = { suspect: [], moved: [], unknown: [], local: [] };
    summary = { ...summary, suspectCount: 0, ...patch };
    await mount(query);
    expect(host.querySelector('.organize-state--empty')!.textContent).toContain(expected);
  });

  it('从未检测时标题不显示数量，避免被看成没有问题', async () => {
    lists = { suspect: [], moved: [], unknown: [], local: [] };
    summary = { ...summary, checked: 0, suspectCount: 0, unknown: 0, local: 0, scan: null, runStatus: 'idle' };
    await mount();
    expect(host.querySelector('h2')!.textContent).toBe('疑似失效');
  });
});
