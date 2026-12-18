import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, reactive, ref, type App } from 'vue';
import { createI18n } from 'vue-i18n';
import { recordDeskVisit } from '@/utils/deskHistory';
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
    growth: ref(null),
    loadDashboard: vi.fn(),
    loadGrowthTasks: vi.fn(),
    loadClaimable: vi.fn(),
    load: vi.fn(),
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
vi.doMock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({ default: stub }));
vi.doMock('@/components/base/BasicComponents/BDrawer.vue', () => ({ default: stub }));
vi.doMock('@/components/base/BasicComponents/BTabs.vue', () => ({ default: stub }));
vi.doMock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: { info: vi.fn() } }));
for (const component of ['WorkshopProjectEntry', 'WorkbenchGrowth', 'DailyReviewCard', 'WorkbenchTodos']) {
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
vi.doMock('@/components/workbenches/WorkbenchImports.vue', () => ({ default: { render: () => h('div', 'imports') } }));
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
  localStorage.clear();
  user.id = 'u';
  user.adminContext = null;
  user.role = 'user';
  inbox.captureRevision = 0;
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
