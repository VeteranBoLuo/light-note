import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { manorModel } from '@lightnote/shared/manor';
import zh from '@/i18n/locales/zh-CN';
import MembershipCenter from './MembershipCenter.vue';

const api = vi.hoisted(() => ({
  getMembershipCenter: vi.fn(), claimDailyMemberAi: vi.fn(), getManor: vi.fn(), runManorCommand: vi.fn(),
}));
vi.mock('@/api/membershipApi', () => api);
vi.mock('@/api/manorApi', () => api);
vi.mock('@/store', () => ({
  useUserStore: () => ({ id: 'owner' }),
  bookmarkStore: () => ({ isMobile: true }),
}));
vi.mock('@/composables/useManorAttention', () => ({ refreshManorAttention: vi.fn() }));
vi.mock('@/composables/useMobileTopBar', () => ({ useMobileTopBar: vi.fn() }));
vi.mock('@/composables/useGrowth', () => ({ useGrowth: () => ({ growth: { value: null }, load: vi.fn() }) }));
vi.mock('@/composables/useAiQuotaStatus', () => ({ useAiQuotaStatus: () => ({ load: vi.fn() }) }));
vi.mock('vue-router', () => ({ useRouter: () => ({}) }));
vi.mock('@/components/support/CommercePageShell.vue', () => ({ default: { template: '<main><slot /></main>' } }));
vi.mock('@/components/support/EntitlementPurchaseProgress.vue', () => ({ default: { render: () => null } }));
vi.mock('@/view/entitlementStore/EntitlementCheckoutModal.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/AvatarFramePreview.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/ProfileBackgroundArt.vue', () => ({ default: { render: () => null } }));

let app: ReturnType<typeof createApp>;
afterEach(() => {
  app?.unmount();
  vi.resetAllMocks();
});

const { waterCap, memberWater } = manorModel.RULES;
async function mount(water = 0) {
  const dayKey = '20261216';
  const center = { dayKey, active: true, aiClaimed: false, providers: [] };
  const state = { adopted: true, water, memberSupply: { water: 0, fertilizer: 0, seed: 0 } };
  api.getMembershipCenter.mockImplementation(async () => ({ ...center }));
  api.getManor.mockImplementation(async () => ({ state: { ...state } }));
  api.claimDailyMemberAi.mockImplementation(async () => {
    center.aiClaimed = true;
    return { dayKey, awarded: 5000 };
  });
  api.runManorCommand.mockImplementation(async () => {
    const amount = Math.min(waterCap - water, memberWater);
    state.water += amount;
    state.memberSupply = { water: amount, seed: 1, fertilizer: 1 };
    return { state, result: { ...state.memberSupply, pendingWater: memberWater - amount } };
  });
  const host = document.createElement('div');
  app = createApp(MembershipCenter);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.component('RouterLink', { template: '<span><slot /></span>' });
  app.mount(host);
  await vi.waitFor(() => expect(host.querySelector('.claim-all')).not.toBeNull());
  const click = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!.click();
  const rewards = () => [...host.querySelectorAll('.claim-receipt__reward')].map(el => el.textContent?.trim());
  return { click, host, rewards };
}

it('一键领取只展示一份实际到账明细，关闭后保留一次完成状态', async () => {
  const { click, host, rewards } = await mount();
  click('.claim-all');
  await vi.waitFor(() => expect(rewards()).toEqual(['AI 额度 +5,000', '水滴 +' + memberWater, '肥料 +1', '种子 +1']));
  expect(host.querySelectorAll('.rewards button')).toHaveLength(1);
  expect(host.querySelector('.rewards [role="status"] button')).toBeNull();
  expect(host.textContent?.match(/今日已领完/g)).toHaveLength(1);
  click('.claim-receipt__close');
  await nextTick();
  expect(rewards()).toHaveLength(0);
  expect(host.textContent?.match(/今日已领完/g)).toHaveLength(1);
});

it('水桶满时不显示零水滴或已领完，关闭明细后仍可查看剩余水滴', async () => {
  const { click, host, rewards } = await mount(waterCap);
  click('.claim-all');
  await vi.waitFor(() => expect(rewards()).toEqual(['AI 额度 +5,000', '肥料 +1', '种子 +1']));
  expect(host.textContent).not.toContain('今日已领完');
  expect(host.textContent?.match(/水桶已满/g)).toHaveLength(1);
  click('.claim-receipt__close');
  await nextTick();
  expect(host.textContent).toContain('剩余 ' + memberWater + ' 滴');
});

it('补给失败时保留 AI 到账明细，重试只领取补给', async () => {
  const { click, host, rewards } = await mount();
  api.runManorCommand.mockRejectedValueOnce(new Error('unconfirmed'));
  click('.claim-all');
  await vi.waitFor(() => expect(rewards()).toEqual(['AI 额度 +5,000']));
  expect(host.textContent).toContain('请查看庄园补给的领取状态');
  expect(host.querySelector('.claim-all')).toBeNull();
  click('.manor-reward .claim-one');
  await vi.waitFor(() => expect(rewards()).toEqual(['水滴 +' + memberWater, '肥料 +1', '种子 +1']));
  expect(host.textContent).not.toContain('请查看庄园补给的领取状态');
  expect(api.claimDailyMemberAi).toHaveBeenCalledTimes(1);
  expect(api.runManorCommand).toHaveBeenCalledTimes(2);
});
