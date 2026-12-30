import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { SUPPORT_PACKAGE_CATALOG, SUPPORT_PACKAGE_CATALOG_VERSION } from '@lightnote/shared';
import zhCN from '@/i18n/locales/zh-CN';

const routeState = vi.hoisted(() => ({ name: 'entitlementStore', fullPath: '/store?category=combo', query: {} as Record<string, string> }));
const mocks = vi.hoisted(() => ({
  getCatalog: vi.fn(),
  getUsedSpace: vi.fn(),
  getMembership: vi.fn(),
  quota: { billingMode: 'permanent_only', availableRemaining: 125000, remaining: 135000 },
  beforeHandoff: vi.fn(),
  device: { isMobile: false, openAuthModal: vi.fn() },
  adminContext: false,
  getState: vi.fn(),
  getOrders: vi.fn(),
  createIntent: vi.fn<typeof import('@/api/supportApi').createCheckoutIntent>(async () => ({
    intentId: '11111111-1111-4111-8111-111111111111',
    url: `https://ifdian.net/order/create?${new URLSearchParams({
      product_type: '1',
      plan_id: 'a'.repeat(32),
      sku: JSON.stringify([{ sku_id: 'b'.repeat(32), count: 1 }]),
      custom_order_id: 'c'.repeat(43),
    })}`,
  })),
  queryIntent: vi.fn(async () => ({
    intentId: '11111111-1111-4111-8111-111111111111',
    status: 'pending',
    amount: 10,
    benefit: { aiTokens: 720000, storageMb: 256 },
  })),
  resumeIntent: vi.fn(),
  openCheckout: vi.fn(() => true),
  recordOperation: vi.fn(() => Promise.resolve()),
  routerBack: vi.fn(),
  routerPush: vi.fn(() => Promise.resolve()),
  routerReplace: vi.fn(() => Promise.resolve()),
  messageWarning: vi.fn(),
}));

vi.mock('@/config/support', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config/support')>()),
  openAfdianPackageCheckout: mocks.openCheckout,
}));
vi.mock('@/utils/mobileOverlayHistory', () => ({
  installMobileOverlayHistory: vi.fn(),
  closeCurrentMobileOverlayThen: async (close: () => void, next: () => void) => {
    close();
    await nextTick();
    await mocks.beforeHandoff();
    return next();
  },
}));
vi.mock('@/api/supportApi', () => ({
  getEntitlementStoreCatalog: mocks.getCatalog,
  getEntitlementStoreState: mocks.getState,
  getEntitlementOrders: mocks.getOrders,
  getCampaignEntry: vi.fn(async () => null),
  createCheckoutIntent: mocks.createIntent,
  queryCheckoutIntent: mocks.queryIntent,
  resumeCheckoutIntent: mocks.resumeIntent,
}));
vi.mock('@/components/mobile/MobileTopBar.vue', () => ({ default: { render: () => null } }));
vi.mock('@/api/membershipApi', () => ({
  getMembershipCenter: mocks.getMembership,
}));
vi.mock('@/api/commonApi', () => ({ recordOperation: mocks.recordOperation }));
vi.mock('@/composables/useAiQuotaStatus', async (original) => ({
  ...(await original<typeof import('@/composables/useAiQuotaStatus')>()),
  useAiQuotaStatus: () => ({ status: { value: mocks.quota }, load: vi.fn() }),
}));
vi.mock('@/store', () => ({
  cloudSpaceStore: () => ({ usedSpace: 512, maxSpace: 2048, getUsedSpace: mocks.getUsedSpace }),
  bookmarkStore: () => mocks.device,
  useUserStore: () => ({ adminContext: mocks.adminContext, id: 'light-note-user-1', alias: '菠萝', userName: 'root' }),
}));
vi.mock('vue-router', async (importOriginal) => {
  const original = await importOriginal<typeof import('vue-router')>();
  return {
    ...original,
    useRouter: () => ({
      back: mocks.routerBack,
      push: mocks.routerPush,
      replace: mocks.routerReplace,
    }),
    useRoute: () => routeState,
  };
});
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { warning: mocks.messageWarning },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { name: 'SvgIconStub', template: '<i />' },
}));
vi.mock('@/composables/useMobileTopBar', () => ({
  useMobileTopBar: vi.fn(),
  getMobileTopBarBinding: vi.fn(() => null),
}));

import EntitlementStore from './EntitlementStore.vue';

const state = {
  authenticated: true,
  orderSyncAvailable: true,
  orderCount: 2,
  totalAmount: '94.00',
  grantedTokens: 7_100_000,
  grantedStorageMb: 2_048,
  lastPurchaseAt: '2026-08-25 12:00:00',
  recentOrders: [
    {
      id: 'purchase-1',
      amount: '88.00',
      month: 1,
      productType: 0,
      optionKey: null,
      orderPurpose: 'entitlement_purchase',
      ownershipSource: 'checkout',
      confirmedAt: '2026-08-25 12:00:00',
      rewardStatus: 'credited',
      rewardReasonCode: null,
      rewardTokens: 6_500_000,
      grantedTokens: 6_500_000,
      rewardStorageMb: 2_048,
      grantedStorageMb: 2_048,
      intentType: 'permanent',
      skuId: 'combo-88',
      firstPurchaseApplied: true,
    },
  ],
};
const comboPackage = {
  skuId: 'combo-10',
  category: 'combo',
  firstPurchaseScope: 'ai_account',
  amount: 10,
  base: { aiTokens: 600_000, storageMb: 256 },
  firstPurchase: { aiTokens: 720_000, storageMb: 256 },
  comboSavings: 2,
  firstPurchaseStatus: 'available',
  checkoutAvailable: true,
};
const campaign = {
  campaignId: '11111111-1111-4111-8111-111111111111',
  campaignKey: 'anniversary',
  campaignVersion: 2,
  catalogVersion: 'campaign:11111111-1111-4111-8111-111111111111:v2',
  campaignTitle: '周年加量季',
  description: '独立活动权益',
  startsAt: '2026-08-01 00:00:00',
  endsAt: '2026-09-01 00:00:00',
  campaignSkuId: '22222222-2222-4222-8222-222222222222',
  skuId: 'anniversary-combo',
  title: '周年组合包',
  category: 'combo',
  amount: 30,
  benefit: { aiTokens: 2_500_000, storageMb: 640 },
  perUserLimit: 1,
  completedCount: 0,
  remainingPurchases: 1,
  limitReached: false,
  hasActiveCheckout: false,
  checkoutAvailable: true,
};

let cleanup: (() => void) | undefined;

async function mountStore() {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(EntitlementStore);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.directive('auto-scrollbar', {});
  app.component('RouterLink', { props: ['to'], template: '<a :href="to"><slot /></a>' });
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  await vi.waitFor(() => expect(mocks.getCatalog).toHaveBeenCalled());
  await nextTick();
  return host;
}

describe('独立资源商店', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.device.isMobile = false;
    mocks.adminContext = false;
    mocks.getUsedSpace.mockResolvedValue(true);
    mocks.getMembership.mockResolvedValue({ active: false, amount: 49.9 });
    mocks.quota.billingMode = 'permanent_only';
    routeState.query = { category: 'combo' };
    mocks.getState.mockResolvedValue(state);
    mocks.getOrders.mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 });
    mocks.getCatalog.mockResolvedValue({
      catalogVersion: 'support-packages-v4',
      catalogEnabled: true,
      checkoutEnabled: true,
      grantEnabled: true,
      campaignsEnabled: true,
      packages: [comboPackage],
      campaigns: [campaign],
    });
  });
  afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    vi.unstubAllEnvs();
  });

  it.each([true, false])('仅在本机开发环境展示未开通的爱发电预览 (DEV=%s)', async (dev) => {
    vi.stubEnv('DEV', dev);
    vi.stubEnv('VITE_ENV', 'local');
    routeState.query = { category: 'ai' };
    mocks.getCatalog.mockResolvedValue({
      catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
      catalogEnabled: true,
      checkoutEnabled: false,
      grantEnabled: true,
      campaignsEnabled: false,
      packages: [{ ...SUPPORT_PACKAGE_CATALOG[0], checkoutAvailable: false, alipayPcAvailable: true }],
      campaigns: [],
    });
    const host = await mountStore();
    await vi.waitFor(() => expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(false));
    host.querySelector<HTMLButtonElement>('.store-buy')?.click();
    await nextTick();
    const modal = document.body.querySelector('.checkout-modal')!;
    expect(modal.textContent).toContain('支付宝扫码付款');
    const preview = [...modal.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((option) =>
      option.textContent?.includes('仅本机预览'),
    );
    expect(Boolean(preview)).toBe(dev);
    if (preview) {
      preview.click();
      await nextTick();
      const action = modal.querySelector<HTMLButtonElement>('.checkout-modal__confirm')!;
      expect(action.disabled).toBe(true);
      expect(action.textContent).toContain('本机暂不可付款');
      action.click();
      expect(mocks.createIntent).not.toHaveBeenCalled();
    }
  });

  it.each([
    [false, 'alipay'], [true, 'alipay'], [false, 'afdian'], [true, 'afdian'],
  ] as const)('手机 %s 可切换支付方式并提交所选渠道 %s', async (mobile, paymentProvider) => {
    mocks.device.isMobile = mobile;
    routeState.query = { category: 'ai' };
    mocks.getCatalog.mockResolvedValue({
      catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
      catalogEnabled: true,
      checkoutEnabled: true,
      grantEnabled: true,
      campaignsEnabled: false,
      alipayWapAvailable: true,
      packages: SUPPORT_PACKAGE_CATALOG.map((item) => ({
        ...item,
        checkoutAvailable: true,
        alipayPcAvailable: item.amount <= 50,
        firstPurchaseStatus: 'not_applicable',
      })),
      campaigns: [],
    });
    const host = await mountStore();
    await vi.waitFor(() => expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(false));
    host.querySelector<HTMLButtonElement>('.store-buy')?.click();
    await nextTick();
    const options = [...document.body.querySelectorAll<HTMLButtonElement>('.checkout-modal [role="radio"]')];
    expect(options.map((option) => option.querySelector('strong')?.textContent)).toEqual(['支付宝', '爱发电']);
    const selected = paymentProvider === 'alipay' ? options[0] : options[1];
    selected.click();
    await nextTick();
    expect(selected.getAttribute('aria-checked')).toBe('true');
    document.body.querySelector<HTMLButtonElement>('.checkout-modal__confirm')?.click();
    await vi.waitFor(() => {
      const [skuId, , , provider] = mocks.createIntent.mock.calls[0] ?? [];
      expect(skuId).toBe('ai-6');
      expect(provider ?? 'afdian').toBe(paymentProvider);
      expect(mocks.createIntent.mock.calls[0][4]).toBe(mobile && provider === 'alipay' ? 'wap' : undefined);
    });
  });

  it('旧 v4 目录仍展示原首购快照，核对后创建可查询原单', async () => {
    const host = await mountStore();
    expect(host.textContent).toContain('永久有效');
    expect(host.textContent).not.toContain('周年组合包');
    const action = host.querySelector<HTMLButtonElement>('.store-buy');
    action?.click();
    await nextTick();
    expect(document.querySelector('.pay-user')?.textContent?.replace(/\s/g, '')).toBe('到账账号菠萝');
    expect(document.body.querySelector('.checkout-modal')?.textContent).toContain('72万 AI 额度 + 256 MB 云空间');
    expect(mocks.createIntent).not.toHaveBeenCalled();
    document.body.querySelector<HTMLButtonElement>('.checkout-modal__confirm')?.click();
    await vi.waitFor(() =>
      expect(mocks.createIntent).toHaveBeenCalledWith('combo-10', 'support-packages-v4', undefined),
    );
    expect(mocks.openCheckout).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(document.body.textContent).toContain('前往爱发电付款'));
  });

  it('本地只读目录完整显示云空间套餐并保持结算关闭', async () => {
    routeState.query = { category: 'storage' };
    mocks.getCatalog.mockResolvedValueOnce({
      catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
      catalogEnabled: true,
      checkoutEnabled: false,
      grantEnabled: false,
      campaignsEnabled: false,
      previewMode: true,
      packages: SUPPORT_PACKAGE_CATALOG.map((item) => ({
        ...item,
        base: { ...item.base },
        firstPurchase: { ...item.firstPurchase },
        firstPurchaseStatus: item.firstPurchaseScope === 'none' ? 'not_applicable' : 'login_required',
      })),
      campaigns: [],
    });
    const host = await mountStore();
    await vi.waitFor(() => expect(host.textContent).toContain('当前环境关闭支付'));
    expect(host.textContent).not.toContain('套餐预览');
    const cards = host.querySelectorAll<HTMLElement>('[role="tabpanel"][aria-hidden="false"] .tier');
    expect(cards).toHaveLength(4);
    expect([...cards].every((card) => (card as HTMLButtonElement).disabled)).toBe(true);
    expect([...cards].map((card) => card.textContent)).toEqual([
      expect.stringContaining('256 MB'),
      expect.stringContaining('768 MB'),
      expect.stringContaining('2 GB'),
      expect.stringContaining('4 GB'),
    ]);
    for (const card of cards) {
      expect(card.querySelectorAll('.tier-value')).toHaveLength(1);
      expect(card.textContent).not.toContain('首购');
    }
    expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(true);
  });

  it('固定空间只确认一次容量，不提示首购资格，按新版目录创建订单', async () => {
    routeState.query = { category: 'storage' };
    const definition = SUPPORT_PACKAGE_CATALOG.find((item) => item.skuId === 'storage-6')!;
    mocks.getCatalog.mockResolvedValueOnce({
      catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
      catalogEnabled: true,
      checkoutEnabled: true,
      grantEnabled: true,
      campaignsEnabled: false,
      packages: [{ ...definition, firstPurchaseStatus: 'not_applicable', checkoutAvailable: true }],
      campaigns: [],
    });
    const host = await mountStore();
    await vi.waitFor(() => expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(false));
    expect(host.querySelector('.tier-value')?.textContent?.trim()).toBe('256 MB');
    await vi.waitFor(() => expect(host.querySelector('.store-balance')?.textContent).toContain('512 MB / 2 GB'));
    expect(host.querySelector('.store-summary')?.textContent).toContain('一次购买，永久扩容');
    expect(host.querySelector('#store-quota-help')).toBeNull();
    host.querySelector<HTMLButtonElement>('.store-buy')?.click();
    await nextTick();
    const modal = document.body.querySelector('.checkout-modal')!;
    expect(modal.textContent).toContain('支付方式爱发电');
    expect(modal.textContent).not.toContain('首购');
    expect(modal.textContent).not.toContain('基础到账');
    expect(modal.textContent?.match(/256 MB 云空间/g)).toHaveLength(1);
    expect(modal.querySelector('.checkout-modal__amount')?.textContent).toBe('¥6.00');
    expect(modal.querySelector('.checkout-modal__confirm')?.textContent?.trim()).toBe('前往爱发电付款 · ¥6.00');
    expect(modal.textContent).not.toContain('1 个月');
    modal.querySelector<HTMLButtonElement>('.checkout-modal__confirm')?.click();
    await vi.waitFor(() =>
      expect(mocks.createIntent).toHaveBeenCalledWith('storage-6', SUPPORT_PACKAGE_CATALOG_VERSION, undefined),
    );
  });

  it.each(['ai', 'combo'])('%s 固定显示四档 AI 额度，取消首购展示并按 v5 目录创建订单', async (category) => {
    routeState.query = { category };
    mocks.getCatalog.mockResolvedValueOnce({
      catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
      catalogEnabled: true,
      checkoutEnabled: true,
      grantEnabled: true,
      campaignsEnabled: false,
      packages: SUPPORT_PACKAGE_CATALOG.map((item) => ({
        ...item,
        firstPurchaseStatus: 'not_applicable',
        checkoutAvailable: true,
      })),
      campaigns: [],
    });
    const host = await mountStore();
    await vi.waitFor(() => expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(false));
    const cards = [...host.querySelectorAll<HTMLElement>('[role="tabpanel"][aria-hidden="false"] .tier')];
    expect(cards).toHaveLength(4);
    const quotaLabels = ['30万', '90万', '250万', '500万'];
    const prices = category === 'ai' ? [6, 18, 50, 100] : [10, 30, 88, 168];
    cards.forEach((card, index) => {
      expect(card.querySelector('.tier-value')?.textContent?.replace(/\s+/g, '')).toContain(quotaLabels[index]);
      expect(card.querySelector('.package-card__price')?.textContent).toBe(`¥${prices[index]}`);
      expect(card.querySelectorAll('.tier-value')).toHaveLength(1);
      expect(card.getAttribute('aria-pressed')).toBe(String(index === 0));
      expect(card.textContent?.replace(/\s/g, '').split('¥' + prices[index])).toHaveLength(2);
      expect(card.textContent).not.toContain('首购');
    });
    // 历史已到账订单继续展示原发放事实，不被当前目录额度覆盖。
    mocks.getOrders.mockResolvedValue({ items: state.recentOrders, page: 1, pageSize: 10, total: 1 });
    const orders = [...host.querySelectorAll<HTMLButtonElement>('.commerce-page__actions button')].find(
      (button) => button.textContent?.trim() === '订单记录',
    );
    expect(orders).toBeDefined();
    orders!.click();
    await vi.waitFor(() => expect(document.querySelector('.order-records')?.textContent).toContain('650万 AI 额度'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await nextTick();
    host.querySelector<HTMLButtonElement>('.store-buy')!.click();
    await nextTick();
    const modal = document.body.querySelector('.checkout-modal')!;
    expect(modal.textContent).toContain('30万 AI 额度');
    expect(modal.textContent).not.toContain('首购');
    expect(modal.textContent).not.toContain('基础到账');
    if (category === 'combo') expect(modal.textContent).toContain('256 MB 云空间');
    modal.querySelector<HTMLButtonElement>('.checkout-modal__confirm')?.click();
    await vi.waitFor(() =>
      expect(mocks.createIntent).toHaveBeenCalledWith(
        category === 'ai' ? 'ai-6' : 'combo-10',
        SUPPORT_PACKAGE_CATALOG_VERSION,
        undefined,
      ),
    );
  });

  it('分类切换保留原卡片，仅开放当前分类的浏览与购买', async () => {
    mocks.getCatalog.mockResolvedValueOnce({
      catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
      catalogEnabled: true,
      checkoutEnabled: true,
      grantEnabled: true,
      campaignsEnabled: false,
      packages: SUPPORT_PACKAGE_CATALOG.map((item) => ({
        ...item,
        firstPurchaseStatus: 'not_applicable',
        checkoutAvailable: true,
      })),
      campaigns: [],
    });
    const host = await mountStore();
    await vi.waitFor(() => expect(host.querySelectorAll('.tier')).toHaveLength(12));
    expect(host.querySelector('.store-balance')?.textContent).toContain('12.5万');
    expect(host.querySelector('.store-summary')?.textContent).not.toContain('每日免费');
    const originalCards = [...host.querySelectorAll('.tier')];
    const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
    for (const [index, label] of ['AI 额度', '云空间', '组合套餐'].entries()) {
      tabs[index]?.click();
      await nextTick();
      const panels = [...host.querySelectorAll('[role="tabpanel"]')];
      expect(panels.filter((panel) => panel.getAttribute('aria-hidden') === 'false')).toHaveLength(1);
      const activePanel = panels[index]!;
      expect(activePanel.getAttribute('aria-label')).toBe(label);
      expect(activePanel.hasAttribute('inert')).toBe(false);
      expect(activePanel.querySelectorAll('.tier')).toHaveLength(4);
      for (const panel of panels.filter((panel) => panel !== activePanel))
        expect(panel.hasAttribute('inert')).toBe(true);
      expect([...host.querySelectorAll('.tier')]).toEqual(originalCards);
    }
    const secondTier = host.querySelectorAll<HTMLButtonElement>('[role="tabpanel"][aria-hidden="false"] .tier')[1]!;
    secondTier.click();
    await nextTick();
    tabs[0]!.click();
    await nextTick();
    host.querySelectorAll<HTMLButtonElement>('[aria-hidden="false"] .tier')[2]!.click();
    await nextTick();
    expect(host.querySelector('.store-buy')?.textContent).toContain('¥50');
    tabs[2]!.click();
    await nextTick();
    expect(secondTier.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('.store-summary [aria-hidden="false"]')?.textContent).toContain('90万 AI 额度 + 768 MB 云空间');
    expect(host.querySelector('.store-buy')?.textContent).toContain('¥30');
    expect(document.body.querySelector('.checkout-modal')).toBeNull();
    host.querySelector<HTMLButtonElement>('.store-buy')!.click();
    await nextTick();
    expect(document.body.querySelector('.checkout-modal')?.textContent).toContain('90万 AI 额度 + 768 MB 云空间');
    expect(mocks.getCatalog).toHaveBeenCalledTimes(1);
    expect(mocks.createIntent).not.toHaveBeenCalled();
  });

  it('只在需要时读取空间，失败不显示默认容量，会员零次与每日计费按实际状态展示', async () => {
    routeState.query = { category: 'ai' };
    mocks.getCatalog.mockResolvedValueOnce({
      catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION, catalogEnabled: true, checkoutEnabled: true,
      packages: SUPPORT_PACKAGE_CATALOG.map((item) => ({ ...item, checkoutAvailable: true })), campaigns: [],
    });
    mocks.quota.billingMode = 'daily_and_permanent';
    mocks.getMembership.mockResolvedValue({ active: true, aiClaimed: true, remaining: { bookmark: 0 } });
    mocks.getUsedSpace.mockResolvedValue(false);
    const host = await mountStore();
    await vi.waitFor(() => expect(host.textContent).toContain('剩余 0 / 20 次'));
    expect(host.textContent).toContain('已领取 5,000');
    expect(host.querySelector('.store-summary [aria-hidden="false"]')?.textContent).toContain('每日免费');
    expect(mocks.getUsedSpace).not.toHaveBeenCalled();
    host.querySelectorAll<HTMLElement>('[role="tab"]')[1]!.click();
    await vi.waitFor(() => expect(mocks.getUsedSpace).toHaveBeenCalledTimes(1));
    expect(host.querySelector('.store-balance')?.textContent).toContain('—');
    expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(false);
  });

  it('订单按渠道展示，已关闭的订单不显示预计到账，关闭后恢复焦点', async () => {
    mocks.getOrders.mockResolvedValue({
      items: [
        { ...state.recentOrders[0], paymentProvider: 'afdian' },
        { ...state.recentOrders[0], id: 'closed', paymentProvider: 'alipay', closedStatus: 'cancelled' },
      ],
      page: 1, pageSize: 10, total: 2,
    });
    const host = await mountStore();
    const entry = host.querySelector<HTMLButtonElement>('.store-history')!;
    entry.focus();
    entry.click();
    await vi.waitFor(() => expect(document.querySelectorAll('.purchase-order')).toHaveLength(2));
    const [credited, closed] = document.querySelectorAll('.purchase-order');
    expect(credited.textContent).toContain('爱发电');
    expect(credited.textContent).toContain('650万 AI 额度');
    expect(closed.textContent).toContain('支付宝');
    expect(closed.textContent).toContain('已取消');
    expect(closed.textContent).not.toContain('650万 AI 额度');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await vi.waitFor(() => expect(document.activeElement).toBe(entry));
  });

  it('订单记录链接只读取资源购买，不再出现历史赞助', async () => {
    routeState.query = { records: 'purchase' };
    await mountStore();
    await vi.waitFor(() => expect(mocks.getOrders).toHaveBeenLastCalledWith(1));
    expect(mocks.routerReplace).toHaveBeenCalledWith({ query: {} });
    expect(document.body.textContent).not.toContain('历史赞助');
    expect(document.querySelector('[role="tab"][aria-selected]')?.textContent ?? '').not.toContain('资源购买');
  });

  it('从订单记录打开较早的待支付订单并继续原单，无需重新下单', async () => {
    routeState.query = { records: 'purchase' };
    const pendingItems = [18, 6].map((amount) => ({
      intentId: `order-${amount}`,
      intentType: 'permanent',
      skuId: `ai-${amount}`,
      amount,
      benefit: { aiTokens: amount * 50_000, storageMb: 0 },
      createdAt: '2026-12-07T03:00:00.000Z',
      expiresAt: '2027-01-06T03:00:00.000Z',
    }));
    mocks.getOrders.mockResolvedValue({ items: [], pendingItems, page: 1, pageSize: 10, total: 0 });
    mocks.queryIntent.mockResolvedValueOnce({ ...pendingItems[1], status: 'pending' });
    const { url } = await mocks.createIntent();
    mocks.createIntent.mockClear();
    mocks.resumeIntent.mockResolvedValueOnce(url);
    await mountStore();
    const rows = () => [...document.querySelectorAll<HTMLLIElement>('.purchase-history__section li')];
    await vi.waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows().map((row) => row.querySelector('.purchase-order__end strong')?.textContent)).toEqual(['¥18.00', '¥6.00']);
    rows()[1].querySelector('button')?.click();
    await vi.waitFor(() => expect(mocks.resumeIntent).toHaveBeenCalledWith('order-6'));
    expect(mocks.queryIntent).toHaveBeenCalledWith('order-6');
    expect(document.querySelector('.purchase-progress')?.textContent).toContain('¥6');
    const pay = [...document.querySelectorAll<HTMLButtonElement>('.purchase-progress button')].find(
      (button) => button.textContent?.trim() === '继续付款',
    );
    expect(pay).toBeTruthy();
    pay?.click();
    expect(mocks.openCheckout).toHaveBeenCalledWith(url);
    expect(mocks.createIntent).not.toHaveBeenCalled();
  });

  it('支付宝回跳清理第三方参数，只查询原订单，不采信链接中的金额和结果', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    routeState.query = { paymentOrder: id, trade_status: 'TRADE_SUCCESS', total_amount: '0', sign: 'example' };
    mocks.queryIntent.mockResolvedValueOnce({ intentId: id, status: 'expired', amount: 18,
      benefit: { aiTokens: 0, storageMb: 0 } });
    await mountStore();
    await vi.waitFor(() => expect(mocks.queryIntent).toHaveBeenCalledWith(id));
    expect(mocks.routerReplace).toHaveBeenCalledWith({ query: {} });
    expect(document.querySelector('.purchase-progress')?.textContent).toContain('¥18');
    expect(mocks.createIntent).not.toHaveBeenCalled();
    expect(mocks.resumeIntent).not.toHaveBeenCalled();
  });

  it('旧的历史赞助与爱发电回跳参数只清理地址，不打开订单记录', async () => {
    routeState.query = { records: 'history', afdian: 'bound' };
    await mountStore();
    await vi.waitFor(() => expect(mocks.routerReplace).toHaveBeenCalledWith({ query: {} }));
    expect(mocks.getOrders).not.toHaveBeenCalled();
  });

  it.each([
    { alipayPcAvailable: true, checkoutAvailable: false, hint: 'desktopPayment' },
    { alipayPcAvailable: false, checkoutAvailable: false, hint: 'noPayment' },
    { alipayPcAvailable: true, checkoutAvailable: true, hint: null },
  ] as const)('手机按真实渠道展示可购买状态 $hint', async ({ alipayPcAvailable, checkoutAvailable, hint }) => {
    mocks.device.isMobile = true;
    mocks.getCatalog.mockResolvedValueOnce({
      catalogEnabled: true,
      checkoutEnabled: true,
      packages: [{ ...comboPackage, alipayPcAvailable, checkoutAvailable }],
      campaigns: [],
    });
    const host = await mountStore();
    const action = host.querySelector<HTMLButtonElement>('.store-buy')!;
    expect(action.disabled).toBe(Boolean(hint));
    const summary = host.querySelector('.store-summary')?.textContent;
    if (hint === 'desktopPayment') expect(host.querySelector('.tier-unavailable')?.textContent).toBe('仅电脑端');
    if (hint) expect(summary).toContain(zhCN.entitlementStore.layout[hint]);
    else expect(action.textContent).toContain('¥10');
    expect(host.querySelector('.store-notice[role="alert"]')).toBeNull();
    expect(mocks.createIntent).not.toHaveBeenCalled();
  });

  it('代管会话只读套餐，不请求购买状态', async () => {
    mocks.adminContext = true;
    const host = await mountStore();
    await vi.waitFor(() => expect(host.textContent).toContain(zhCN.entitlementStore.layout.managedAccess));
    expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(true);
    expect(mocks.getState).not.toHaveBeenCalled();
    expect(mocks.getOrders).not.toHaveBeenCalled();
  });

  it('旧后端目录没有固定商品绑定时禁止购买', async () => {
    mocks.getCatalog.mockResolvedValueOnce({
      catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
      catalogEnabled: true,
      checkoutEnabled: true,
      grantEnabled: true,
      campaignsEnabled: false,
      packages: [{ ...comboPackage, checkoutAvailable: undefined }],
      campaigns: [],
    });
    const host = await mountStore();
    await vi.waitFor(() => expect(host.textContent).toContain('暂不可购买'));
    expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(true);
    expect(mocks.createIntent).not.toHaveBeenCalled();
  });

  it('未登录时仍可浏览目录，但不能创建购买订单', async () => {
    mocks.getState.mockResolvedValueOnce({
      authenticated: false,
      orderSyncAvailable: true,
      orderCount: 0,
      totalAmount: '0.00',
      grantedTokens: 0,
      grantedStorageMb: 0,
      recentOrders: [],
    });
    const host = await mountStore();
    await vi.waitFor(() => expect(host.textContent).toContain('登录后购买'));
    host.querySelector<HTMLButtonElement>('.store-buy')!.click();
    expect(mocks.device.openAuthModal).toHaveBeenCalledWith('登录', 'preview_guide', routeState.fullPath);
    expect(mocks.createIntent).not.toHaveBeenCalled();
    expect(mocks.openCheckout).not.toHaveBeenCalled();
  });

  it('购买状态读取失败时明确报错并失败关闭，不把登录用户误报成未登录', async () => {
    mocks.getState.mockRejectedValueOnce(new Error('state unavailable'));
    const host = await mountStore();
    await vi.waitFor(() => expect(host.textContent).toContain('账号与购买状态暂时无法读取'));
    expect(host.textContent).toContain('账号状态暂不可用');
    expect(host.textContent).not.toContain('登录后购买');
    expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(true);
    expect(mocks.openCheckout).not.toHaveBeenCalled();
  });

  it('确认后关闭弹窗期间目录已刷新，不能按旧商品信息发起支付', async () => {
    const host = await mountStore();
    host.querySelector<HTMLButtonElement>('.store-buy')?.click();
    await nextTick();
    const baseTime = Date.now();
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(baseTime + 31_000);
    try {
      mocks.getCatalog.mockResolvedValueOnce({
        catalogVersion: 'support-packages-v4', catalogEnabled: true, checkoutEnabled: true,
        packages: [{ ...comboPackage, checkoutAvailable: false }], campaigns: [],
      });
      let resume!: () => void;
      mocks.beforeHandoff.mockReturnValueOnce(new Promise<void>((resolve) => { resume = resolve; }));
      document.body.querySelector<HTMLButtonElement>('.checkout-modal__confirm')?.click();
      await nextTick();
      expect(mocks.beforeHandoff).toHaveBeenCalledOnce();
      window.dispatchEvent(new Event('focus'));
      await vi.waitFor(() => expect(mocks.getCatalog).toHaveBeenCalledTimes(2));
      await nextTick();
      resume();
      await nextTick();
      expect(mocks.createIntent).not.toHaveBeenCalled();
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('后台恢复重新核验账号时暂停结算，不沿用旧的已登录状态继续下单', async () => {
    const baseTime = Date.now();
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(baseTime);
    try {
      const host = await mountStore();
      await vi.waitFor(() => expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(false));
      host.querySelectorAll<HTMLButtonElement>('.store-buy')[0]?.click();
      await nextTick();
      expect(document.body.querySelector<HTMLButtonElement>('.checkout-modal__confirm')?.disabled).toBe(false);
      mocks.getCatalog.mockResolvedValueOnce({
        catalogVersion: 'support-packages-v4',
        catalogEnabled: true,
        checkoutEnabled: true,
        grantEnabled: true,
        campaignsEnabled: true,
        packages: [{ ...comboPackage, firstPurchaseStatus: 'used' }],
        campaigns: [campaign],
      });

      let finishRefresh: ((value: typeof state) => void) | undefined;
      mocks.getState.mockImplementationOnce(
        () =>
          new Promise<typeof state>((resolve) => {
            finishRefresh = resolve;
          }),
      );
      nowSpy.mockReturnValue(baseTime + 31_000);
      window.dispatchEvent(new Event('focus'));

      await vi.waitFor(() => expect(mocks.getState).toHaveBeenCalledTimes(2));
      await nextTick();
      expect(host.textContent).toContain('正在确认购买资格');
      expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(true);
      expect(document.body.querySelector<HTMLButtonElement>('.checkout-modal__confirm')?.disabled).toBe(true);
      document.body.querySelector<HTMLButtonElement>('.checkout-modal__confirm')?.click();
      expect(mocks.openCheckout).not.toHaveBeenCalled();

      finishRefresh?.(state);
      await vi.waitFor(() => expect(host.querySelector<HTMLButtonElement>('.store-buy')?.disabled).toBe(false));
      expect(document.body.querySelector<HTMLButtonElement>('.checkout-modal__confirm')?.disabled).toBe(false);
      expect(document.body.querySelector('.checkout-modal')?.textContent).toContain('60万 AI 额度 + 256 MB 云空间');
      expect(document.body.textContent).toContain(zhCN.entitlementStore.confirm.usedNotice);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('旧 v4 首购加量已用时，确认弹窗仍按旧基础权益给出预计到账', async () => {
    mocks.getCatalog.mockResolvedValueOnce({
      catalogVersion: 'support-packages-v4',
      catalogEnabled: true,
      checkoutEnabled: true,
      grantEnabled: true,
      campaignsEnabled: false,
      packages: [{ ...comboPackage, firstPurchaseStatus: 'used' }],
      campaigns: [],
    });
    const host = await mountStore();
    await vi.waitFor(() => expect(host.textContent).toContain('首购加量已用'));
    expect(host.querySelector('.package-card__benefit-row--primary')).toBeNull();
    expect(host.querySelectorAll('.tier-legacy')).toHaveLength(1);
    expect(host.querySelector('.package-card__benefit-row--base')?.textContent).toContain(
      '基础到账60万 AI 额度 + 256 MB 云空间',
    );
    host.querySelector<HTMLButtonElement>('.store-buy')?.click();
    await nextTick();
    expect(document.body.querySelector('.checkout-modal')?.textContent).toContain('60万 AI 额度 + 256 MB 云空间');
    expect(document.body.textContent).toContain(zhCN.entitlementStore.confirm.usedNotice);
    expect(document.body.querySelector('.checkout-modal')?.textContent).not.toContain('72万 AI 额度 + 256 MB 云空间');
  });
});
