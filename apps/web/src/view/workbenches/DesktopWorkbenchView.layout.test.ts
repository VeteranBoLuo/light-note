import { resetSearchIdentity } from '@/api/searchCache';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, reactive, ref, type App } from 'vue';
import { createI18n } from 'vue-i18n';
import { readDeskShape, recordDeskVisit, saveDeskPins, saveDeskShape } from '@/utils/deskHistory';
import zhCN from '@/i18n/locales/zh-CN';

const user = reactive({ id: 'u', role: 'user', adminContext: null as null | { mode: string } });
const inbox = reactive({
  captureRevision: 0,
  refreshCount: vi.fn(),
  resetForOwner: vi.fn(),
  openQuickCapture: vi.fn(),
});
const post = vi.fn();
const push = vi.fn();
const growth = ref<null | { memberActive: boolean }>(null);
const loadGrowth = vi.fn();
const refreshProgress = vi.fn();
const stub = { render: () => null };
vi.doMock('@/store', () => ({
  useUserStore: () => user,
  inboxStore: () => inbox,
  cloudSpaceStore: () => ({}),
  organizeStore: () => ({ attentionCount: 4, resetForOwner: vi.fn(), loadSummary: vi.fn() }),
}));
vi.doMock('@/http/request', () => ({ apiBasePost: post }));
vi.doMock('vue-router', () => ({ useRouter: () => ({ push, currentRoute: ref({ fullPath: '/workbenches' }) }) }));
vi.doMock('@/composables/useManorAttention', () => ({ useManorAttention: () => ({}) }));
vi.doMock('@/composables/useGrowth', () => ({
  useGrowth: () => ({
    growth,
    loadDashboard: vi.fn(),
    loadGrowthTasks: vi.fn(),
    loadClaimable: vi.fn(),
    refreshProgress,
    load: loadGrowth,
  }),
}));
vi.doMock('@/composables/useForegroundRefresh', () => ({ useForegroundRefresh: vi.fn() }));
vi.doMock('@/composables/useDailyReview', () => ({ useDailyReview: () => ({ loadDailyReview: vi.fn() }) }));
vi.doMock('@/composables/useGuestGuard', () => ({ blockGuestWrite: () => false }));
vi.doMock('@/utils/openBookmark', () => ({ openBookmarkUrl: vi.fn() }));
vi.doMock('@/utils/common', () => ({ formatStorageSize: String }));
vi.doMock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.doMock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: stub }));
vi.doMock('@/components/base/BasicComponents/BButton.vue', () => ({
  default: {
    render(this: any) {
      return h('button', this.$slots.default?.());
    },
  },
}));
vi.doMock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: { props: ['visible'], template: '<section v-if="visible" role="dialog"><slot /></section>' },
}));
vi.doMock('@/components/base/BasicComponents/BDrawer.vue', () => ({ default: stub }));
vi.doMock('@/components/workbenches/WorkbenchCharts.vue', () => ({ __esModule: true, default: stub }));
vi.doMock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: { info: vi.fn() } }));
vi.doMock('@/components/workbenches/WorkbenchGrowth.vue', () => ({
  default: { props: ['memberHint'], template: '<div class="growth" :data-member="memberHint"></div>' },
}));
vi.doMock('@/components/workbenches/WorkbenchTodos.vue', () => ({
  default: {
    props: ['placeholders'],
    template: '<div class="todos" :data-placeholders="placeholders" @click="$emit(\'refresh\')"></div>',
  },
}));
for (const component of ['WorkshopProjectEntry', 'DailyReviewCard']) {
  vi.doMock('@/components/workbenches/' + component + '.vue', () => ({ default: stub }));
}
for (const component of ['DailyQuests', 'GrowthTasks'])
  vi.doMock('@/components/growth/' + component + '.vue', () => ({ default: stub }));
const { default: Welcome } = await import('@/components/workbenches/WorkbenchWelcome.vue');
vi.doMock('@/components/workbenches/DailyBriefCard.vue', () => ({
  default: {
    props: { starter: Boolean },
    methods: { refresh: vi.fn() },
    render(this: any) {
      return this.starter ? h(Welcome, { onStart: () => this.$emit('onboardingCreate'), onDismiss: () => this.$emit('onboardingDismiss') }) : h('div', 'focus');
    },
  },
}));
vi.doMock('@/components/workbenches/WorkbenchImports.vue', () => ({
  default: {
    render(this: any) {
      return h('div', { class: 'imports', onClick: () => this.$emit('imported', { text: '导入完成' }) }, 'imports');
    },
  },
}));
const { default: Desk } = await import('./DesktopWorkbenchView.vue');
let app: App;
let host: HTMLElement;
const populated = {
  emptyWorkspace: false,
  recentNotes: [{ id: 'n1', title: '笔记', updateTime: '2026-12-11' }],
  recentFiles: [{ id: 'f1', fileName: '文件', uploadTime: '2026-12-12' }],
};
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
async function render(mobile = false) {
  host = document.createElement('div');
  app = createApp(Desk, { mobile }).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.mount(host);
  await flush();
}
beforeEach(() => {
  vi.clearAllMocks();
  resetSearchIdentity();
  localStorage.clear();
  user.id = 'u';
  user.adminContext = null;
  user.role = 'user';
  inbox.captureRevision = 0;
  growth.value = null;
  post.mockResolvedValue({ status: 200, data: populated });
});
afterEach(() => {
  app.unmount();
});
describe('工作台首屏', () => {
  it.each([false, true])('只有示例仍可快速开始，跳过仅作用于当前账号，手机=%s', async (mobile) => {
    post.mockResolvedValue({ status: 200, data: { ...populated, showStarter: true } });
    await render(mobile);
    expect(host.textContent).toContain(zhCN.workbench.desk.quickStart);
    host.querySelector<HTMLButtonElement>('.guide-actions button:last-child')!.click();
    await flush();
    expect(host.querySelector('.guide-actions')).toBeNull();
    recordDeskVisit(user, 'note', 'n1');
    user.id = 'other';
    await flush();
    expect(host.querySelector('.guide-actions')).not.toBeNull();
    user.id = 'u';
    await flush();
    expect(host.querySelector('.guide-actions')).toBeNull();
  });

  it('导入入口在页面底部，完成后把顶部的结果滚进视野', async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
    post.mockResolvedValue({ status: 200, data: { ...populated, showStarter: true } });
    await render();
    host.querySelector<HTMLElement>('.imports')!.click();
    await flush();
    const receipt = host.querySelector('.inline-receipt')!;
    expect(receipt.textContent).toContain('导入完成');
    expect(scrollIntoView.mock.instances).toEqual([receipt]);
  });

  it('有历史的空库不重复引导，同名标签按路径显示并打开对应 ID', async () => {
    const hotTags = ['工作', '旅行'].map((name, id) => ({ id: String(id + 1), name: '资料', tagPath: [name, '资料'] }));
    post.mockResolvedValueOnce({ status: 200, data: { emptyWorkspace: true, showStarter: false, hotTags } });
    await render();
    expect(host.querySelector('.guide-actions')).toBeNull();
    expect(host.textContent).toContain('待处理 4');
    const tags = host.querySelectorAll<HTMLButtonElement>('.tags button');
    expect(tags[0].textContent).toContain('工作 / 资料');
    expect(tags[1].textContent).toContain('旅行 / 资料');
    tags[1].click();
    expect(push).toHaveBeenCalledWith('/tag/2');
  });

  it.each([false, true])('空账号从快速开始打开通用添加弹框，首次保存后原位更新继续工作，手机=%s', async (mobile) => {
    post.mockResolvedValueOnce({ status: 200, data: { emptyWorkspace: true } });
    await render(mobile);
    expect(post.mock.calls[0][0]).toBe(mobile ? '/api/workbench/today' : '/api/workbench/summary');
    const heading = Array.from(host.querySelectorAll('h2')).find((el) => el.textContent === '继续工作');
    expect(heading).toBeDefined();
    expect(host.textContent).toContain(zhCN.workbench.desk.empty);
    expect(host.textContent).toContain('imports');
    const start = Array.from(host.querySelectorAll('button')).find((el) => el.textContent === zhCN.workbench.desk.quickStart);
    start!.click();
    expect(inbox.openQuickCapture).toHaveBeenCalledWith();
    inbox.captureRevision++;
    await flush();
    expect(host.textContent).toContain('focus');
    expect(host.contains(heading!)).toBe(true);
    expect(host.textContent).not.toContain('imports');
    expect(host.textContent).not.toContain(zhCN.workbench.desk.quickStart);
    expect(Array.from(host.querySelectorAll('.item strong'), (n) => n.textContent)).toEqual(['文件', '笔记']);
    host.querySelectorAll<HTMLButtonElement>('.item-main')[1].click();
    expect(push).toHaveBeenCalledWith({ path: '/noteLibrary/n1', query: { from: '/workbenches' } });
  });
  it.each([
    { mobile: false, count: 7 },
    { mobile: true, count: 4 },
  ])('按更新时间展示前 $count 条资料，手机=$mobile', async ({ mobile, count }) => {
    const recentNotes = Array.from({ length: 9 }, (_, i) => ({
      id: 'n' + i,
      title: '笔记' + i,
      updateTime: '2026-12-0' + (i + 1),
    }));
    post.mockResolvedValueOnce({ status: 200, data: { ...populated, recentNotes } });
    await render(mobile);
    const titles = Array.from(host.querySelectorAll('.item strong'), (node) => node.textContent);
    expect(titles).toEqual(['文件', '笔记8', '笔记7', '笔记6', '笔记5', '笔记4', '笔记3'].slice(0, count));
  });

  it('按跨模块访问顺序重排，已有资料无需重取，陌生资料通过摘要补齐', async () => {
    recordDeskVisit(user, 'file', 'f1');
    await render();
    const titles = () => Array.from(host.querySelectorAll('.item strong'), (n) => n.textContent);
    expect(titles()).toEqual(['文件']);
    recordDeskVisit(user, 'note', 'n1');
    await flush();
    expect(titles()).toEqual(['笔记', '文件']);
    expect(post).toHaveBeenCalledTimes(1);
    post.mockResolvedValueOnce({
      status: 200,
      data: { ...populated, desk: { notes: [], files: [], bookmarks: [{ id: 'b', name: '书签' }] } },
    });
    recordDeskVisit(user, 'bookmark', 'b');
    await flush();
    expect(post.mock.calls.at(-1)?.[1].deskKeys).toEqual(['bookmark-b', 'note-n1', 'file-f1']);
    expect(titles()).toEqual(['书签', '笔记', '文件']);
  });

  it.each(['visitor', 'readonly'])('空工作台不向 %s 展示个人引导或导入', async (mode) => {
    if (mode === 'visitor') user.role = 'visitor';
    else user.adminContext = { mode };
    post.mockResolvedValueOnce({ status: 200, data: { emptyWorkspace: true } });
    await render();
    expect(host.textContent).toContain('继续工作');
    expect(host.textContent).not.toContain(zhCN.workbench.desk.quickStart);
    expect(host.textContent).not.toContain('imports');
  });
  it('只读上下文不显示创建和固定操作', async () => {
    user.adminContext = { mode: 'readonly' };
    await render();
    expect(host.querySelector('.actions')).toBeNull();
    expect(host.querySelector('.pin-button')).toBeNull();
  });
  it('固定只保存标识，切换账号清除上一账号的固定项', async () => {
    await render();
    host.querySelector<HTMLButtonElement>('.pin-button')!.click();
    await flush();
    expect(host.querySelector('.pin-copy')?.textContent).toContain('文件');
    expect(JSON.stringify(localStorage)).not.toContain('文件');
    user.id = 'other';
    await flush();
    expect(host.querySelector('.pin-copy')).toBeNull();
    expect(post.mock.calls.at(-1)?.[1].deskKeys).toEqual([]);
  });
  it('每次进入工作台都重取经验，不沿用离开前的缓存', async () => {
    await render();
    expect(loadGrowth).toHaveBeenCalledExactlyOnceWith(true);
  });

  it.each(['存完资料', '处理待办'])('%s后等摘要返回再重取经验和奖励，摘要失败也不漏', async (change) => {
    await render();
    expect(refreshProgress).not.toHaveBeenCalled();
    let respond!: (value: unknown) => void;
    post.mockImplementationOnce(() => new Promise((resolve) => (respond = resolve)));
    if (change === '存完资料') inbox.captureRevision++;
    else host.querySelector<HTMLElement>('.todos')!.click();
    await flush();
    expect(refreshProgress).not.toHaveBeenCalled();
    respond({ status: 500 });
    await flush();
    expect(refreshProgress).toHaveBeenCalledOnce();
  });

  it.each(['user', 'visitor'])('空历史区分本机和游客，刷新不跳页签，可返回最近更新，身份 %s', async (role) => {
    user.role = role;
    await render();
    host.querySelector<HTMLElement>('[role="tab"]')!.click();
    await flush();
    host.querySelector<HTMLButtonElement>('.date')!.click();
    await flush();
    expect(host.textContent).toContain(role === 'user' ? zhCN.workbench.desk.noHistory : zhCN.workbench.desk.guestHistoryHint);
    expect(host.querySelector('.tabs > button')).toBeNull();
    host.querySelector<HTMLButtonElement>('.list button')!.click();
    await flush();
    expect(host.querySelector('.item strong')?.textContent).toBe('文件');
  });

  it('常用书签失败时留在当前页签，重试无结果可进入书签管理', async () => {
    await render(true);
    post.mockRejectedValueOnce(new Error('offline'));
    host.querySelectorAll<HTMLElement>('[role="tab"]')[2].click();
    await flush();
    expect(host.querySelector('[aria-selected="true"]')?.textContent).toBe(zhCN.workbench.desk.frequent);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(zhCN.workbench.desk.bookmarksFailed);
    post.mockResolvedValueOnce({ status: 200, data: { commonBookmarks: [] } });
    host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    await flush();
    expect(post.mock.calls.at(-1)?.[1]).toEqual({ section: 'bookmarks' });
    expect(host.textContent).toContain(zhCN.workbench.desk.noFrequent);
    host.querySelector<HTMLButtonElement>('.list button')!.click();
    expect(push).toHaveBeenCalledWith('/manage/bookmarkMg');
  });

  it('统计失败后在弹窗内重试，成功后恢复真实数量', async () => {
    await render();
    post.mockResolvedValueOnce({ status: 503 });
    host.querySelector<HTMLButtonElement>('.links button:last-child')!.click();
    await flush();
    expect(host.querySelector('[role="dialog"]')?.textContent).toContain(zhCN.workbench.desk.statsFailed);
    expect(host.querySelector('.summary-grid')).toBeNull();
    post.mockResolvedValueOnce({ status: 200, data: { counts: { bookmarkTotal: 28 } } });
    host.querySelector<HTMLButtonElement>('[role="dialog"] button')!.click();
    await flush();
    expect(post.mock.calls.at(-1)?.[1]).toEqual({ section: 'stats' });
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector('.summary-entry strong')?.textContent).toBe('28');
  });

  it('资料统计按需请求，四种快捷操作保持固定顺序', async () => {
    await render();
    expect(post).toHaveBeenCalledTimes(1);
    host.querySelectorAll<HTMLButtonElement>('.actions button').forEach((button) => button.click());
    expect(inbox.openQuickCapture.mock.calls.flat()).toEqual(['bookmark', 'note', 'file', 'todo']);
    host.querySelector<HTMLButtonElement>('.links button:last-child')!.click();
    await flush();
    expect(post.mock.calls.at(-1)?.[1]).toEqual({ section: 'stats' });
  });
});

describe('首屏占位', () => {
  let respond: (value: unknown) => void;
  const shape = { rows: 9, todos: 3, tags: true, starter: false, member: false };
  const count = (selector: string) => host.querySelectorAll(selector).length;
  const data = (selector: string, key: string) => host.querySelector<HTMLElement>(selector)!.dataset[key];
  beforeEach(() => {
    post.mockImplementation(() => new Promise((resolve) => (respond = resolve)));
  });

  it.each([
    { mobile: false, rows: 7, tags: 4 },
    { mobile: true, rows: 4, tags: 2 },
  ])('接口返回前就有完整版面，返回后换成内容，手机=$mobile', async ({ mobile, rows, tags }) => {
    await render(mobile);
    expect(host.querySelector('.desk-body')!.getAttribute('aria-busy')).toBe('true');
    expect(host.textContent).toContain('继续工作');
    expect(count('.links button')).toBe(2);
    expect(count('.item.placeholder')).toBe(rows);
    expect(count('.tags > .desk-bone')).toBe(tags);
    expect(count('.growth, .todos')).toBe(2);
    expect(host.querySelector('.empty')).toBeNull();
    respond({ status: 200, data: populated });
    await flush();
    expect(count('.desk-bone')).toBe(0);
    expect(count('.item')).toBe(2);
    expect(host.querySelector('.desk-body')!.getAttribute('aria-busy')).toBe('false');
  });

  it('按账号上次的资料数量、标签、会员和固定项预留，切换账号后跟着换', async () => {
    saveDeskShape(user, { rows: 2, todos: 0, tags: false, starter: false, member: true });
    saveDeskPins(user, ['note-n1']);
    await render();
    expect(count('.item.placeholder')).toBe(2);
    expect(count('.pin.placeholder')).toBe(1);
    expect(host.querySelector('.tags')).toBeNull();
    expect(data('.todos', 'placeholders')).toBe('0');
    expect(data('.growth', 'member')).toBe('true');
    user.id = 'other';
    await flush();
    expect(count('.item.placeholder')).toBe(7);
    expect(count('.pin.placeholder')).toBe(0);
    expect(count('.tags')).toBe(1);
    expect(data('.growth', 'member')).toBe('false');
  });

  it('上次还在新手阶段时直接显示欢迎区，跳过引导后不再显示', async () => {
    saveDeskShape(user, { ...shape, starter: true });
    await render();
    expect(host.querySelector('.guide-actions')).not.toBeNull();
    host.querySelector<HTMLButtonElement>('.guide-actions button:last-child')!.click();
    await flush();
    expect(host.querySelector('.guide-actions')).toBeNull();
    app.unmount();
    await render();
    expect(host.querySelector('.guide-actions')).toBeNull();
  });

  it('资料和成长都返回后才记录版面，只存数量和开关', async () => {
    await render();
    respond({ status: 200, data: { ...populated, hotTags: [{ id: 't', name: '私人标签' }] } });
    await flush();
    expect(localStorage.length).toBe(0);
    growth.value = { memberActive: true };
    await flush();
    expect(readDeskShape(user)).toEqual({ rows: 2, todos: 0, tags: true, starter: false, member: true });
    expect(JSON.stringify(localStorage)).not.toMatch(/私人标签|笔记|文件/);
  });

  it.each([false, true])('同一账号回访保留内容并复用尚未结束的校验，手机=%s', async (mobile) => {
    await render(mobile);
    respond({ status: 200, data: populated });
    await flush();
    for (let i = 0; i < 2; i++) {
      app.unmount();
      await render(mobile);
      expect(count('.desk-bone')).toBe(0);
      expect(count('.item')).toBe(2);
    }
    expect(post).toHaveBeenCalledTimes(2);
    respond({ status: 200, data: { ...populated, recentNotes: [] } });
    await flush();
    expect(count('.item')).toBe(1);
  });

  it('刷新时保留原内容，不再换回占位', async () => {
    await render();
    respond({ status: 200, data: populated });
    await flush();
    inbox.captureRevision++;
    await flush();
    expect(post).toHaveBeenCalledTimes(2);
    expect(count('.desk-bone')).toBe(0);
    expect(count('.item')).toBe(2);
  });

  it('首次请求失败后收起占位并提供重试，不说成没有资料', async () => {
    await render();
    respond({ status: 500 });
    await flush();
    expect(count('.desk-bone')).toBe(0);
    expect(host.querySelector('.empty')).toBeNull();
    expect(host.textContent).toContain(zhCN.common.retry);
  });

  it('超过 3 秒仍未返回时说明还在加载', async () => {
    vi.useFakeTimers();
    try {
      const mounting = render();
      await vi.advanceTimersByTimeAsync(2900);
      await mounting;
      expect(host.textContent).not.toContain(zhCN.common.stillLoading);
      await vi.advanceTimersByTimeAsync(200);
      expect(host.querySelector('.list [role=status]')?.textContent).toContain(zhCN.common.stillLoading);
      expect(count('.item.placeholder')).toBe(7);
    } finally {
      vi.useRealTimers();
    }
  });
});
