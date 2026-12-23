import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive, ref, type App } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';

const user = reactive({ id: 'u', role: 'user', adminContext: null });
const growth = ref<unknown>(null);
const growthError = ref(false);
const claimable = ref<unknown>(null);
const claimableError = ref(false);
const quota = ref<unknown>(null);
const unavailable = ref(false);
const stub = { default: { render: () => null } };
const slot = {
  default: {
    render(this: any) {
      return h('button', this.$slots.default?.());
    },
  },
};
vi.doMock('@/store', () => ({
  bookmarkStore: () => ({ isMobile: false, isDesktop: true }),
  inboxStore: () => ({}),
  useUserStore: () => user,
}));
vi.doMock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), currentRoute: ref({ fullPath: '/workbenches' }) }),
}));
vi.doMock('@/composables/useGrowth.ts', () => ({
  useGrowth: () => ({
    growth,
    growthError,
    claimable,
    claimableError,
    claimableLoading: ref(false),
    claimingRewards: ref(false),
    load: vi.fn(),
    loadClaimable: vi.fn(),
  }),
}));
vi.doMock('@/composables/useAiQuotaStatus', () => ({
  formatAiQuotaTokens: String,
  useAiQuotaStatus: () => ({ status: quota, loading: ref(false), unavailable, remainingPercent: ref(0), load: vi.fn() }),
}));
vi.doMock('./useMemberRewardHint', () => ({ useMemberRewardHint: () => ref(false) }));
vi.doMock('./todayTodoEditorLoader', () => ({ loadTodayTodoEditor: vi.fn() }));
vi.doMock('@/utils/common', () => ({ generateUUID: () => 'id' }));
vi.doMock('@/composables/useGuestGuard', () => ({ blockGuestWrite: () => false }));
vi.doMock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.doMock('@/components/base/BasicComponents/BButton.vue', () => slot);
vi.doMock('@/components/base/BasicComponents/BTooltip.vue', () => slot);
vi.doMock('@/components/base/BasicComponents/BMessage/BMessage', () => stub);
vi.doMock('@/components/base/SvgIcon/src/SvgIcon.vue', () => stub);
vi.doMock('@/view/membership/MembershipBadge.vue', () => stub);
const { default: WorkbenchGrowth } = await import('./WorkbenchGrowth.vue');
const { default: TodayActionSection } = await import('./TodayActionSection.vue');

let app: App;
let host: HTMLElement;
function render(component: any, props: () => Record<string, unknown>) {
  host = document.createElement('div');
  app = createApp({ render: () => h(component, props()) });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.directive('click-log', {});
  app.mount(host);
}
const bones = () => host.querySelectorAll('.desk-bone').length;
beforeEach(() => {
  growth.value = claimable.value = quota.value = null;
  growthError.value = claimableError.value = unavailable.value = false;
});
afterEach(() => app.unmount());

describe('工作台卡片占位', () => {
  it('成长数据返回前保留卡片和真实指标名，会员账号先用会员底色', () => {
    render(WorkbenchGrowth, () => ({ desk: true, memberHint: true }));
    const card = host.querySelector('.growth-card--desk')!;
    expect(card.getAttribute('aria-busy')).toBe('true');
    expect(card.classList).toContain('growth-card--member');
    for (const label of [zhCN.workbench.desk.daily, zhCN.workbench.desk.ai, zhCN.growth.assetPointsLabel])
      expect(card.textContent).toContain(label);
    expect(card.textContent).not.toMatch(/\d/);
  });

  it('成长先到时，任务和额度各自等待，不先显示 0 / 3，失败后也不停在占位', async () => {
    growth.value = { level: 2, name: '书生', exp: 573, expToNext: 427, progress: 15, points: 100 };
    render(WorkbenchGrowth, () => ({ desk: true }));
    const metrics = () => host.querySelector('.desk-metrics')!;
    expect(metrics().querySelectorAll('.desk-bone')).toHaveLength(2);
    expect(metrics().textContent).not.toContain('0 / 3');
    claimable.value = { count: 0, today: { completed: 1, total: 3 } };
    quota.value = { dailyRemaining: 1200 };
    await nextTick();
    expect(bones()).toBe(0);
    expect(metrics().textContent).toContain('1 / 3');
    claimable.value = quota.value = null;
    claimableError.value = unavailable.value = true;
    await nextTick();
    expect(bones()).toBe(0);
  });

  it('成长读取失败，或不在工作台使用时，不留占位卡', async () => {
    const props = reactive({ desk: true });
    render(WorkbenchGrowth, () => props);
    expect(host.querySelector('.growth-card')).not.toBeNull();
    growthError.value = true;
    await nextTick();
    expect(host.querySelector('.growth-card')).toBeNull();
    growthError.value = false;
    props.desk = false;
    await nextTick();
    expect(host.querySelector('.growth-card')).toBeNull();
  });

  it('待办按预计条数占位且不超过首页上限，没有待办的账号不占位', async () => {
    const props = reactive({ desk: true, showHeader: false, todos: [], inboxItems: [], placeholders: Infinity });
    render(TodayActionSection, () => props);
    const rows = () => host.querySelectorAll('.today-action-row--placeholder').length;
    const section = host.querySelector<HTMLElement>('.today-actions')!;
    expect(rows()).toBe(3);
    expect(section.style.display).toBe('');
    props.placeholders = 1;
    await nextTick();
    expect(rows()).toBe(1);
    props.placeholders = 0;
    await nextTick();
    expect(rows()).toBe(0);
    expect(section.style.display).toBe('none');
  });
});
