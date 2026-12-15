import { createApp, h, type App } from 'vue';
import { describe, it, expect, vi, afterEach } from 'vitest';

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
    methods: { refreshWorkbench: refresh },
    render(this: any) {
      return h('span', this.mobile ? 'mobile' : 'desktop');
    },
  },
}));
const { default: Today } = await import('./MobileTodayView.vue');
let app: App;
afterEach(() => app.unmount());
describe('移动今日', () => {
  it('下拉刷新作用于当前工作台', async () => {
    const host = document.createElement('div');
    app = createApp(Today);
    app.mount(host);
    expect(host.textContent).toBe('mobile');
    expect(pull.getScrollContainer()).toBe(host.firstElementChild);
    await pull.onRefresh();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
