import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  query: vi.fn(),
  resume: vi.fn(),
  sync: vi.fn(),
  credited: vi.fn(),
  cancel: vi.fn(),
  cancelled: vi.fn(),
  alert: vi.fn(),
}));
let user = reactive({ id: 'owner', alias: 'Owner', userName: 'owner' });
vi.mock('@/store', () => ({ useUserStore: () => user }));
vi.mock('@/api/supportApi', () => ({
  createCheckoutIntent: mocks.create,
  queryCheckoutIntent: mocks.query,
  resumeCheckoutIntent: mocks.resume,
  syncAlipayCheckoutIntent: mocks.sync,
  cancelCheckoutIntent: mocks.cancel,
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: mocks.alert } }));
vi.mock('@/composables/useAiQuotaStatus', () => ({ formatAiQuotaTokens: (n: number) => String(n) }));
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: {
    props: ['visible'],
    emits: ['update:visible'],
    template:
      '<section v-if="visible"><header><slot name="title" /></header><button class="close" @click="$emit(\'update:visible\', false)">close</button><slot /></section>',
  },
}));
vi.mock('@/components/base/BasicComponents/BButton.vue', () => ({
  default: { template: '<button><slot /></button>' },
}));
vi.mock('@/components/base/BasicComponents/BLoading.vue', () => ({ default: { template: '<span>loading</span>' } }));
import Progress from './EntitlementPurchaseProgress.vue';
let app: ReturnType<typeof createApp>;
let root: HTMLDivElement;
const flush = async () => {
  for (let i = 0; i < 8; i++) await nextTick();
};
function mount(alipayDesktop = false, alipayWap = false) {
  root = document.createElement('div');
  document.body.append(root);
  app = createApp(Progress, { alipayDesktop, alipayWap, onCredited: mocks.credited, onCancelled: mocks.cancelled });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  return app.mount(root) as unknown as {
    start: (sku: string, version: string, flow?: string, provider?: 'alipay') => Promise<void>;
    showOrder: (id: string) => void;
  };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  sessionStorage.clear();
  user = reactive({ id: 'owner', alias: 'Owner', userName: 'owner' });
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  const params = new URLSearchParams({
    product_type: '1',
    plan_id: 'a'.repeat(32),
    sku: JSON.stringify([{ sku_id: 'b'.repeat(32), count: 1 }]),
    custom_order_id: 'c'.repeat(43),
  });
  mocks.create.mockResolvedValue({ intentId: 'safe-id', url: `https://ifdian.net/order/create?${params}` });
});
afterEach(() => {
  app?.unmount();
  root?.remove();
  vi.useRealTimers();
});
describe('safe checkout recovery', () => {
  it('确认取消后清除付款入口，取消确认时保留原订单', async () => {
    mocks.query.mockResolvedValue({
      intentId: 'safe-id',
      status: 'pending',
      amount: 18,
      benefit: { aiTokens: 20, storageMb: 0 },
    });
    mocks.cancel.mockResolvedValue(undefined);
    const vm = mount();
    await vm.start('sku', 'v1');
    await flush();
    const cancelButton = () =>
      [...root.querySelectorAll('button')].find((button) => button.textContent === '取消订单')!;
    cancelButton().click();
    await flush();
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.alert.mock.lastCall?.[0].content).toContain('¥18');
    mocks.alert.mock.lastCall?.[0].onCancel();
    await flush();
    expect(root.textContent).toContain('前往爱发电付款');
    cancelButton().click();
    await flush();
    mocks.alert.mock.lastCall?.[0].onOk();
    await flush();
    expect(mocks.cancel).toHaveBeenCalledExactlyOnceWith('safe-id');
    expect(mocks.cancelled).toHaveBeenCalledOnce();
    expect(root.textContent).toContain('订单已取消');
    expect(root.textContent).not.toContain('预计到账');
    expect(root.textContent).not.toContain('前往爱发电付款');
  });

  it('不会继续打开旧版自选金额页面', async () => {
    mocks.create.mockResolvedValueOnce({ intentId: 'unsafe', url: 'https://afdian.com/a/test' });
    const vm = mount();
    await vm.start('sku', 'v1');
    await flush();
    expect(root.querySelector('[role="alert"]')).toBeTruthy();
    expect(root.textContent).not.toContain('前往爱发电付款');
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('discards a late credited response after switching accounts and clears recovery state', async () => {
    let resolve!: (v: unknown) => void;
    mocks.query.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const vm = mount();
    await vm.start('sku', 'v1');
    await flush();
    user.id = 'other';
    await flush();
    resolve({ intentId: 'safe-id', status: 'credited', amount: 18, benefit: { aiTokens: 20, storageMb: 0 } });
    await flush();
    expect(mocks.credited).not.toHaveBeenCalled();
    expect(root.textContent).not.toContain('到账');
    expect(sessionStorage.getItem('lightnote:checkout-status:v1')).toBeNull();
  });
  it('stops polling on close and on page hiding, then queries the original intent on reopening', async () => {
    mocks.query.mockResolvedValue({
      intentId: 'safe-id',
      status: 'pending',
      amount: 18,
      benefit: { aiTokens: 20, storageMb: 0 },
    });
    const vm = mount();
    await vm.start('sku', 'v1');
    await flush();
    expect(mocks.query).toHaveBeenCalledTimes(1);
    root.querySelector<HTMLButtonElement>('.close')!.click();
    await flush();
    await vi.advanceTimersByTimeAsync(30000);
    expect(mocks.query).toHaveBeenCalledTimes(1);
    root.querySelector<HTMLButtonElement>('button')!.click();
    await flush();
    expect(mocks.query).toHaveBeenLastCalledWith('safe-id');
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(30000);
    expect(mocks.query).toHaveBeenCalledTimes(2);
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('手机支付宝在点击后才打开，回到前台只核对原单，续付=%s', async (resume) => {
    const intentId = '11111111-1111-4111-8111-111111111111';
    const pending = { intentId, status: 'pending', paymentProvider: 'alipay', amount: 49.9,
      skuId: 'lifetime-member', benefit: { aiTokens: 0, storageMb: 512 } };
    const target = 'http://localhost:15173/store?paymentOrder=' + intentId;
    const params = new URLSearchParams({
      method: 'alipay.trade.wap.pay', sign: 'example', return_url: target,
      biz_content: JSON.stringify({ quit_url: target, product_code: 'QUICK_WAP_WAY',
        out_trade_no: 'LN_' + intentId.replaceAll('-', '') }),
    });
    const url = 'https://openapi-sandbox.dl.alipaydev.com/gateway.do?' + params;
    mocks.create.mockResolvedValue({ intentId, url });
    mocks.query.mockResolvedValue(pending);
    mocks.sync.mockResolvedValue(pending);
    mocks.resume.mockResolvedValue(url);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    try {
      const vm = mount(false, true);
      if (resume) vm.showOrder(intentId);
      else await vm.start('lifetime-member', 'v', undefined, 'alipay');
      await flush();
      expect(mocks.create).toHaveBeenCalledTimes(resume ? 0 : 1);
      if (resume) expect(mocks.resume).toHaveBeenCalledExactlyOnceWith(intentId, 'wap');
      expect(open).not.toHaveBeenCalled();
      expect(root.querySelector('iframe')).toBeNull();
      expect(root.textContent).not.toContain('电脑');
      [...root.querySelectorAll('button')].find(button => button.textContent === '前往支付宝付款')!.click();
      expect(open).toHaveBeenCalledExactlyOnceWith(url, '_blank', 'noopener,noreferrer');
      expect(mocks.credited).not.toHaveBeenCalled();
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(6000);
      expect(mocks.sync).toHaveBeenCalledTimes(1);
      mocks.sync.mockResolvedValue({ ...pending, status: 'credited' });
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      document.dispatchEvent(new Event('visibilitychange'));
      await flush();
      expect(mocks.credited).toHaveBeenCalledOnce();
      expect(root.textContent).toContain('永久会员已开通');
      expect(root.textContent).not.toContain('前往支付宝付款');
    } finally {
      open.mockRestore();
    }
  });

  it('恢复支付宝订单时在弹窗展示二维码，超过一分钟仍查询并在到账后移除二维码', async () => {
    const pending = {
      intentId: 'alipay-id',
      paymentProvider: 'alipay',
      status: 'pending',
      amount: 6,
      benefit: { aiTokens: 300000, storageMb: 0 },
      expiresAt: new Date(Date.now() + 30 * 60000).toISOString(),
    };
    const params = new URLSearchParams({
      method: 'alipay.trade.page.pay',
      biz_content: JSON.stringify({ qr_pay_mode: '4' }),
    });
    const url = `https://openapi-sandbox.dl.alipaydev.com/gateway.do?${params}`;
    mocks.query.mockResolvedValue(pending);
    mocks.sync.mockResolvedValue(pending);
    mocks.resume.mockResolvedValue(url);
    const open = vi.spyOn(window, 'open');
    try {
      const vm = mount(true);
      vm.showOrder(pending.intentId);
      await flush();
      expect(root.querySelector('iframe')?.src).toBe(url);
      expect(root.querySelector('iframe')?.getAttribute('sandbox')).not.toContain('allow-top-navigation');
      expect(mocks.resume).toHaveBeenCalledExactlyOnceWith(pending.intentId);
      const refreshedUrl = `${url}&timestamp=refresh`;
      mocks.resume.mockResolvedValue(refreshedUrl);
      const refreshButton = [...root.querySelectorAll('button')].find((button) => button.textContent === '刷新二维码')!;
      refreshButton.click();
      await flush();
      expect(root.querySelector('iframe')?.src).toBe(refreshedUrl);
      expect(mocks.resume).toHaveBeenNthCalledWith(2, pending.intentId);
      await vi.advanceTimersByTimeAsync(75000);
      expect(mocks.sync.mock.calls.length).toBeGreaterThan(12);
      mocks.sync.mockResolvedValue({ ...pending, status: 'credited' });
      await vi.advanceTimersByTimeAsync(15000);
      expect(root.querySelector('iframe')).toBeNull();
      expect(root.textContent).toContain('已到账');
      expect(root.textContent).toContain('AI 额度');
      expect(root.textContent).not.toContain('0 MB');
      expect(root.textContent).not.toContain('刷新');
      expect(mocks.credited).toHaveBeenCalledOnce();
      const done = [...root.querySelectorAll('button')].find((button) => button.textContent === '完成')!;
      done.click();
      await flush();
      expect(root.querySelector('section')).toBeNull();
      expect(open).not.toHaveBeenCalled();
    } finally {
      open.mockRestore();
    }
  });
});
