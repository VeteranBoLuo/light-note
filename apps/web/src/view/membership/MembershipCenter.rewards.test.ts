import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import { manorModel } from '@lightnote/shared/manor';
import zh from '@/i18n/locales/zh-CN';
import MembershipCenter from './MembershipCenter.vue';

const api = vi.hoisted(() => ({
  getMembershipCenter: vi.fn(), claimDailyMemberAi: vi.fn(), getManor: vi.fn(), runManorCommand: vi.fn(),
}));
vi.mock('@/components/personCenter/help/guideArticles', () => ({
  useGuideArticles: () => ({ guides: { value: [{ id: 'ai-guide-tag' }] } }),
}));
vi.mock('@/api/memberServices',()=>({membershipService:vi.fn().mockResolvedValue({counts:null})}));
vi.mock('@/api/membershipApi', () => api);
vi.mock('@/api/manorApi', () => api);
const user = reactive({ id: 'owner', role: 'user', adminContext: false });
const device = reactive({ isMobile: true, isTablet: false, isMobileDevice: false, openAuthModal: vi.fn() });
vi.mock('@/store', () => ({
  useUserStore: () => user,
  bookmarkStore: () => device,
}));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/composables/useManorAttention', () => ({ refreshManorAttention: vi.fn() }));
vi.mock('@/composables/useMobileTopBar', () => ({ useMobileTopBar: vi.fn() }));
const growthApi = vi.hoisted(() => ({
  growth: { value: null as Record<string, unknown> | null },
  load: vi.fn(), equipFrame: vi.fn(), equipBackground: vi.fn(), equipChatBubble: vi.fn(),
}));
vi.mock('@/composables/useGrowth', () => ({ useGrowth: () => growthApi }));
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: { props: ['visible'], template: '<div v-if="visible" class="modal"><slot /></div>' },
}));
vi.mock('@/composables/useAiQuotaStatus', () => ({ useAiQuotaStatus: () => ({ load: vi.fn() }) }));
vi.mock('vue-router', () => ({ useRouter: () => ({ currentRoute: { value: { fullPath: '/membership?from=store' } } }) }));
vi.mock('@/components/support/CommercePageShell.vue', () => ({ default: { template: '<main><slot /><slot name="overlays" /></main>' } }));
vi.mock('@/components/support/EntitlementPurchaseProgress.vue', () => ({ default: { render: () => null } }));
vi.mock('@/view/entitlementStore/EntitlementCheckoutModal.vue', () => ({
  default: { props: ['visible', 'providers', 'canConfirm'], template: '<output v-if="visible && canConfirm">{{ providers.join() }}</output>' },
}));
vi.mock('@/api/entitlementEvents',()=>({recordEntitlementEvent:vi.fn()}));
vi.mock('./MemberServices.vue', () => ({ default: { template: '<i class="auto-check" />' } }));
vi.mock('@/components/growth/AvatarFramePreview.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/growth/ProfileBackgroundArt.vue', () => ({ default: { render: () => null } }));

let app: ReturnType<typeof createApp>;
afterEach(() => {
  app?.unmount();
  Object.assign(user, { id: 'owner', role: 'user', adminContext: false });
  Object.assign(device, { isMobile: true, isTablet: false, isMobileDevice: false });
  growthApi.growth.value = null;
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const { waterCap, memberWater } = manorModel.RULES;
function renderPage() {
  const host = document.createElement('div');
  app = createApp(MembershipCenter);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.component('RouterLink', { template: '<span><slot /></span>' });
  app.mount(host);
  return host;
}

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
  const host = renderPage();
  await vi.waitFor(() => expect(host.querySelector('.claim:not(:disabled)')?.textContent).toContain('一键领取'));
  const click = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!.click();
  const rewards = () => [...host.querySelectorAll('.claim-receipt__reward')].map(el => el.textContent?.trim());
  return { click, host, rewards };
}

it('一键领取只展示一份实际到账明细，关闭后保留一次完成状态', async () => {
  const { click, host, rewards } = await mount();
  expect(host.querySelectorAll('.gifts button')).toHaveLength(1);
  click('.claim');
  await vi.waitFor(() => expect(rewards()).toEqual(['AI 额度 +5,000', '水滴 +' + memberWater, '肥料 +1', '种子 +1']));
  expect(host.querySelectorAll('.gifts button')).toHaveLength(1);
  expect(host.querySelector('.gifts [role="status"] button')).toBeNull();
  expect(host.querySelector('.gifts')?.textContent).toContain('本次到账');
  expect(host.textContent).not.toContain('今日已领完');
  click('.claim-receipt__close');
  await nextTick();
  expect(rewards()).toHaveLength(0);
  expect(host.textContent?.match(/今日已领完/g)).toHaveLength(1);
});

it('水桶满时不显示零水滴或已领完，关闭明细后仍可查看剩余水滴', async () => {
  const { click, host, rewards } = await mount(waterCap);
  click('.claim');
  await vi.waitFor(() => expect(rewards()).toEqual(['AI 额度 +5,000', '肥料 +1', '种子 +1']));
  expect(host.textContent).not.toContain('今日已领完');
  expect(host.textContent?.match(/水桶已满/g)).toHaveLength(1);
  click('.claim-receipt__close');
  await nextTick();
  expect(host.textContent).toContain('剩余 ' + memberWater + ' 滴');
  expect(host.textContent).not.toContain('今日已领完');
  expect(host.querySelector('.claim')).toBeNull();
});

it('补给失败时保留 AI 到账明细，重试只领取补给', async () => {
  const { click, host, rewards } = await mount();
  api.runManorCommand.mockRejectedValueOnce(new Error('unconfirmed'));
  click('.claim');
  await vi.waitFor(() => expect(rewards()).toEqual(['AI 额度 +5,000']));
  expect(host.textContent).toContain(zh.membership.claimFailed);
  expect(host.querySelector('.claim')!.textContent!.trim()).toBe('领取');
  click('.claim');
  await vi.waitFor(() => expect(rewards()).toEqual(['水滴 +' + memberWater, '肥料 +1', '种子 +1']));
  expect(host.textContent).not.toContain(zh.membership.claimFailed);
  expect(api.claimDailyMemberAi).toHaveBeenCalledTimes(1);
  expect(api.runManorCommand).toHaveBeenCalledTimes(2);
});

it('庄园读不到时照样能领 AI 额度，重试成功后补给也能领', async () => {
  api.getMembershipCenter.mockResolvedValue({ dayKey: '20261216', active: true, aiClaimed: false, providers: [] });
  api.getManor.mockRejectedValueOnce(new Error()).mockResolvedValue({ state: { adopted: true, water: 0, memberSupply: null } });
  const host = renderPage();
  await vi.waitFor(() => expect(host.querySelector('.manor-gift')?.textContent).toContain(zh.membership.manorUnread));
  expect(host.querySelector('.claim:not(:disabled)')!.textContent!.trim()).toBe('领取');
  host.querySelector<HTMLButtonElement>('.manor-gift button')!.click();
  await vi.waitFor(() => expect(host.querySelector('.claim:not(:disabled)')?.textContent?.trim()).toBe('一键领取'));
  expect(host.querySelector('.manor-gift button')).toBeNull();
});

const offer = { active: false, amount: 49.9, providers: ['alipay'] };

it('查看全部权益把焦点交给对比表，减少动态效果时直接定位，访客无需登录', async () => {
  user.role = 'visitor';
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const host = renderPage();
  document.body.append(host);
  try {
    const table = host.querySelector('table')!;
    table.scrollIntoView = vi.fn();
    host.querySelector<HTMLButtonElement>('.jump')!.click();
    expect(document.activeElement).toBe(table);
    expect(table.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
    expect(device.openAuthModal).not.toHaveBeenCalled();
  } finally {
    host.remove();
  }
});

it('访客只读权益，登录后刷新，退出时丢弃迟到的结果', async () => {
  user.role = 'visitor';
  let resolve!: (data: typeof offer) => void;
  api.getMembershipCenter.mockReturnValueOnce(new Promise(r => { resolve = r; }));
  const host = renderPage();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(host.textContent).toContain(zh.membership.signIn);
  expect(host.querySelector('.member-error, .offer-price strong, .auto-check')).toBeNull();
  expect(host.textContent).not.toContain(zh.aiGuide.heading);
  expect(host.textContent).toContain(zh.membership.resourceRule);
  expect(host.textContent).toContain(zh.autoServices.historyOffer);
  expect(host.textContent).toContain(zh.autoServices.historyTagOffer);
  expect(host.querySelector('.demos .sample')).toBeNull();
  expect(api.getMembershipCenter).not.toHaveBeenCalled();
  host.querySelector<HTMLButtonElement>('.hero-buy')!.click();
  expect(device.openAuthModal).toHaveBeenCalledWith('登录', 'preview_guide', '/membership?from=store');
  user.role = 'user';
  await nextTick();
  expect(api.getMembershipCenter).toHaveBeenCalledTimes(1);
  user.id = '';
  await nextTick();
  resolve(offer);
  await nextTick();
  await nextTick();
  expect(host.textContent).toContain(zh.membership.signIn);
  expect(host.querySelector('.offer-price strong')).toBeNull();
  expect(api.getManor).not.toHaveBeenCalled();
});

it('代管不读取会员、不开登录或购买入口', () => {
  user.adminContext = true;
  const host = renderPage();
  expect(host.textContent).toContain(zh.entitlementStore.layout.managedAccess);
  expect(host.querySelector('.hero-buy, .member-error')).toBeNull();
  expect(api.getMembershipCenter).not.toHaveBeenCalled();
});

it.each([
  { mobile: true, tablet: false, providers: ['alipay'], hint: 'desktopPayment' },
  { mobile: false, tablet: true, providers: ['alipay'], hint: 'desktopPayment' },
  { mobile: false, tablet: false, providers: [], hint: 'noPayment' },
] as const)('不可付款时按设备和渠道解释原因 $hint', async ({ mobile, tablet, providers, hint }) => {
  device.isMobile = mobile;
  device.isTablet = tablet;
  api.getMembershipCenter.mockResolvedValue({ ...offer, providers });
  const host = renderPage();
  await vi.waitFor(() => expect(host.textContent).toContain(zh.entitlementStore.layout[hint]));
  expect(host.querySelector('.hero-buy, .member-error, .buy-bar')).toBeNull();
});

it('手机首屏的开通按钮滚出视野后，底部购买条接上，点了直接结算', async () => {
  let report!: (entries: { isIntersecting: boolean }[]) => void;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof report) { report = callback; }
    observe() {}
    disconnect() {}
  });
  api.getMembershipCenter.mockResolvedValue({ ...offer, providers: ['afdian'] });
  const host = renderPage();
  await vi.waitFor(() => expect(host.querySelector('.buy-bar')).not.toBeNull());
  const shown = () => host.querySelector('.buy-bar')!.classList.contains('is-shown');
  report([{ isIntersecting: true }]);
  await nextTick();
  expect(shown()).toBe(false);
  report([{ isIntersecting: false }]);
  await nextTick();
  expect(shown()).toBe(true);
  expect(host.querySelector('.buy-bar')!.textContent).toContain('¥49.90');
  host.querySelector<HTMLButtonElement>('.buy-bar button')!.click();
  await nextTick();
  expect(host.querySelector('output')?.textContent).toBe('afdian');
  device.isMobile = false;
  await nextTick();
  expect(host.querySelector('.buy-bar')).toBeNull();
});

it.each([
  { mobile: true, expected: 'afdian', wap: false },
  { mobile: true, expected: 'alipay,afdian', wap: true },
  { mobile: false, expected: 'alipay,afdian', wap: false },
])('会员读取失败可重试，结算只传可用渠道 $expected', async ({ mobile, expected, wap }) => {
  device.isMobile = mobile;
  api.getMembershipCenter.mockRejectedValueOnce(new Error()).mockResolvedValue({ ...offer, alipayWapAvailable: wap, providers: ['alipay', 'afdian'] });
  const host = renderPage();
  await vi.waitFor(() => expect(host.textContent).toContain(zh.membership.loadFailed));
  host.querySelector<HTMLButtonElement>('.member-error button')!.click();
  await vi.waitFor(() => expect(host.querySelector('.hero-buy:not(:disabled)')).not.toBeNull());
  host.querySelector<HTMLButtonElement>('.hero-buy')!.click();
  await nextTick();
  expect(host.querySelector('output')?.textContent).toBe(expected);
  user.id = '';
  await nextTick();
  expect(host.querySelector('output, .offer-price strong')).toBeNull();
});

it('回访可先看旧报价，校验最新渠道前不能打开结算', async () => {
  device.isMobile = false;
  api.getMembershipCenter.mockResolvedValueOnce(offer);
  const first = renderPage();
  await vi.waitFor(() => expect(first.querySelector('.hero-buy:not(:disabled)')).not.toBeNull());
  app.unmount();
  let finish!: (data: typeof offer) => void;
  api.getMembershipCenter.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const host = renderPage();
  expect(host.querySelector('.offer-price strong')).not.toBeNull();
  const button = host.querySelector<HTMLButtonElement>('.hero-buy')!;
  expect(button.disabled).toBe(true);
  button.click();
  await nextTick();
  expect(host.querySelector('output')).toBeNull();
  finish({ ...offer, providers: [] });
  await vi.waitFor(() => expect(host.textContent).toContain(zh.entitlementStore.layout.noPayment));
  expect(host.querySelector('.hero-buy, output')).toBeNull();
});

it('对比表说明自动检测和每项数量，电脑上末尾也能开通', async () => {
  device.isMobile = false;
  api.getMembershipCenter.mockResolvedValue(offer);
  const host = renderPage();
  await vi.waitFor(() => expect(host.querySelectorAll('.hero-buy:not(:disabled)')).toHaveLength(2));
  const rows = Object.fromEntries(
    [...host.querySelectorAll('tbody tr:not(.group)')].map((row) => [
      row.querySelector('th span')!.textContent!.trim(),
      [...row.querySelectorAll('td')].map((cell) => cell.textContent!.trim()),
    ]),
  );
  expect(Object.keys(rows)).toHaveLength(16);
  expect(rows[zh.membership.tagBenefit]).toEqual(['手动添加','智能识别或按规则添加']);
  expect(rows[zh.membership.autoCheck]).toEqual(['手动检查', '每周自动查']);
  expect(rows[zh.bookmarkMg.snapshot]).toEqual(['新增时保存', '漏存的自动补']);
  expect(rows[zh.membership.dailyAi]).toEqual(['—', '每天 5,000']);
  expect(rows[zh.membership.bookmark]).toEqual(['扣 AI 额度', '每天免费 20 次']);
  expect(rows[zh.membership.freeFishing]).toEqual(['每天 3 次', '每天 5 次']);
  expect(rows[zh.membership.morePerks]).toEqual(['—', '上线即可用']);
  expect(host.querySelector('.none')!.getAttribute('aria-label')).toBe(zh.membership.notIncluded);
  expect(host.querySelector('tbody .guide')?.textContent).toContain(zh.aiGuide.heading);
  expect(host.querySelector('tfoot')!.textContent).toContain('¥49.90 · 永久有效');
  host.querySelectorAll<HTMLButtonElement>('.hero-buy')[1].click();
  await nextTick();
  expect(host.querySelector('output')?.textContent).toBe('alipay');
  device.isMobile = true;
  await nextTick();
  expect(host.querySelector('.hero-buy')).toBeNull();
});

it('结算中切换为仅支持手机的布局后，关闭不可用的电脑扫码结算', async () => {
  device.isMobile = false;
  api.getMembershipCenter.mockResolvedValue(offer);
  const host = renderPage();
  await vi.waitFor(() => expect(host.querySelector('.hero-buy:not(:disabled)')).not.toBeNull());
  host.querySelector<HTMLButtonElement>('.hero-buy')!.click();
  await nextTick();
  expect(host.querySelector('output')?.textContent).toBe('alipay');
  device.isMobile = true;
  await nextTick();
  expect(host.textContent).toContain(zh.entitlementStore.layout.desktopPayment);
  device.isMobile = false;
  await nextTick();
  expect(host.querySelector('output')).toBeNull();
});

it('已开通页展示开通日期、没用上的装扮、剩余次数和权益数字，并给出帮助入口', async () => {
  growthApi.growth.value = { equippedFrame: 'frame_member_sail', equippedBackground: null, equippedChatBubble: null };
  api.getMembershipCenter.mockResolvedValue({
    ...offer, active: true, activatedAt: '2026-12-12 10:00:00', aiClaimed: true,
    remaining: { bookmark: 2, workshop: 1, resource: 0 },
  });
  api.getManor.mockResolvedValue({ state: { adopted: false } });
  const host = renderPage();
  await vi.waitFor(() => expect(host.querySelector('.uses .exhausted')?.textContent).toContain(zh.membership.resource));
  expect(host.querySelector('.stage-who')!.textContent).toContain('2026年12月12日开通');
  expect(host.querySelector('.stage-who')!.textContent).toContain('还有 2 件没用上');
  await vi.waitFor(() => expect(host.querySelector('.manor-gift')!.textContent).toContain('去庄园领养'));
  expect(host.querySelector('.claim')).toBeNull();
  expect([...host.querySelectorAll('.member-perks dd')].map((el) => el.textContent!.trim())).toEqual([
    '512 MB', '100 个版本', '180 天', '+2 次', '+1 次', '1 张',
  ]);
  expect(host.querySelector('.auto-check')).not.toBeNull();
  const uses = host.querySelector('.uses')!;
  expect(uses.compareDocumentPosition(host.querySelector('.auto-check')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(uses.textContent).toContain(zh.membership.bookmarkShared);
  expect(host.querySelectorAll('.uses .exhausted')).toHaveLength(1);
  expect(host.textContent).toContain(zh.aiGuide.heading);
  expect(host.textContent).toContain(zh.membership.morePerksComing);
  expect(host.querySelector('.buy-bar')).toBeNull();
});

async function openDressing(growth: Record<string, unknown>) {
  growthApi.growth.value = growth;
  api.getMembershipCenter.mockResolvedValue({ ...offer, active: true, aiClaimed: true });
  api.getManor.mockResolvedValue({ state: { adopted: false } });
  const host = renderPage();
  await vi.waitFor(() => expect(host.querySelector('.manage')).not.toBeNull());
  host.querySelector<HTMLButtonElement>('.manage')!.click();
  await vi.waitFor(() => expect(host.querySelector('.modal')).not.toBeNull());
  const boxes = () => [...host.querySelectorAll<HTMLElement>('.modal [role="checkbox"]')];
  return {
    host,
    boxes,
    checked: () => boxes().map((box) => box.getAttribute('aria-checked')),
    own: () => host.querySelector('.modal .is-own .bubble')!.classList,
    save: () => host.querySelector<HTMLButtonElement>('.modal button')!.click(),
  };
}

it('管理装扮可以单独换聊天气泡，只保存改过的那一件', async () => {
  const { host, boxes, checked, own, save } = await openDressing({
    equippedFrame: 'frame_member_sail', equippedBackground: null, equippedChatBubble: null,
  });
  expect(checked()).toEqual(['true', 'false', 'false']);
  expect(own().contains('is-member-bubble')).toBe(false);
  boxes()[2].click();
  await nextTick();
  expect(own().contains('is-member-bubble')).toBe(true);
  growthApi.equipChatBubble.mockResolvedValue({ status: 200, data: { ok: true, equipped: 'bubble_member_sail' } });
  save();
  await vi.waitFor(() => expect(host.querySelector('.modal')).toBeNull());
  expect(growthApi.equipChatBubble).toHaveBeenCalledWith('bubble_member_sail');
  expect(growthApi.equipFrame).not.toHaveBeenCalled();
  expect(growthApi.equipBackground).not.toHaveBeenCalled();
});

it('正在用别的装扮时照实预览，不勾选就不改动它；保存失败保留弹窗', async () => {
  const { host, boxes, checked, own, save } = await openDressing({
    equippedFrame: 'frame_other', equippedBackground: 'background_member_sail', equippedChatBubble: 'bubble_summit',
  });
  expect(checked()).toEqual(['false', 'true', 'false']);
  expect(own().contains('is-summit-bubble')).toBe(true);
  boxes()[1].click();
  await nextTick();
  growthApi.equipBackground.mockResolvedValue({ status: 500 });
  save();
  await vi.waitFor(() => expect(growthApi.equipBackground).toHaveBeenCalledWith(null));
  await nextTick();
  expect(host.querySelector('.modal')).not.toBeNull();
  expect(growthApi.equipFrame).not.toHaveBeenCalled();
  expect(growthApi.equipChatBubble).not.toHaveBeenCalled();
});
