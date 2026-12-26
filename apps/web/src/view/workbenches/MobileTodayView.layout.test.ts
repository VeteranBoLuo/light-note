import { createApp, h, nextTick, ref, type App } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { describe, it, expect, vi, afterEach } from 'vitest';

const user = { id: 'u1', role: 'user' };
vi.doMock('@/store', () => ({ useUserStore: () => user }));
const loading = ref(true);
const refresh = vi.fn();
let pull: { onRefresh: () => Promise<void>; getScrollContainer: () => HTMLElement };
vi.doMock('@/composables/useAndroidPullRefresh', () => ({
  useAndroidPullRefresh: (options: typeof pull) => {
    pull = options;
    return {};
  },
}));
vi.doMock('@/components/support/CampaignEntry.vue', () => ({ default: { render: () => null } }));
vi.doMock('@/components/growth/annualReport/AnnualReportEntry.vue', () => ({ default: { render: () => null } }));
vi.doMock('./DesktopWorkbenchView.vue', () => ({
  default: {
    props: { mobile: Boolean },
    setup: () => ({ summaryLoading: loading, activeContinueTab: ref('updated') }),
    methods: { refreshWorkbench: refresh },
    render(this: any) {
      return h('button', { onClick: () => { this.activeContinueTab = 'bookmarks'; } }, this.activeContinueTab);
    },
  },
}));
const { default: Today } = await import('./MobileTodayView.vue');
let app: App;
async function mount() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/workbenches', component: Today },
      { path: '/inbox', component: { render: () => null } },
    ],
  });
  const host = document.createElement('div');
  await router.push('/workbenches');
  app = createApp(RouterView).use(router);
  app.mount(host);
  return { host, router };
}
afterEach(() => {
  app.unmount();
  user.id = 'u1';
  loading.value = true;
});
describe('移动今日', () => {
  it('下拉刷新作用于当前工作台', async () => {
    const { host } = await mount();
    expect(host.textContent).toBe('updated');
    expect(pull.getScrollContainer()).toBe(host.firstElementChild);
    await pull.onRefresh();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each(['u1', 'u2'])('从待办返回时按账号恢复页签和加载后的位置：%s', async (id) => {
    const { host, router } = await mount();
    host.querySelector('button')!.click();
    pull.getScrollContainer().scrollTop = 280;
    await router.push('/inbox');
    user.id = id;
    const popped = new Promise<void>((resolve) => router.afterEach(() => resolve()));
    router.back();
    await popped;
    await nextTick();
    expect(pull.getScrollContainer().scrollTop).toBe(0);
    loading.value = false;
    await nextTick();
    expect(host.textContent).toBe(id === 'u1' ? 'bookmarks' : 'updated');
    expect(pull.getScrollContainer().scrollTop).toBe(id === 'u1' ? 280 : 0);
    await router.push('/inbox');
    await router.push('/workbenches');
    expect(host.textContent).toBe('updated');
    expect(pull.getScrollContainer().scrollTop).toBe(0);
  });
});
