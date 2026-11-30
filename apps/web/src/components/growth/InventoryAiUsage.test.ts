import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import zh from '@/i18n/locales/zh-CN';
import type { AiQuotaStatus } from '@/composables/useAiQuotaStatus';
import InventoryAiUsage from './InventoryAiUsage.vue';

const fixtures = vi.hoisted(() => ({ quota: {} as Record<string, unknown>, load: vi.fn() }));
vi.mock('@/composables/useAiQuotaStatus', () => ({
  useAiQuotaStatus: () => fixtures.quota,
  formatAiQuotaTokens: (value: number) => String(value),
}));
vi.mock('@/components/aiSkills/AiUsageCenter.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/base/BasicComponents/BLoading.vue', () => ({
  default: { props: ['title'], template: '<span>{{ title }}</span>' },
}));

const status = ref<AiQuotaStatus | null>(null);
const unavailable = ref(false);
const permanentOnly = ref(true);
let cleanup: (() => void) | undefined;

beforeEach(() => {
  status.value = {
    billingMode: 'permanent_only',
    bonusTokens: 167600,
    availableRemaining: 165200,
    pendingReservedTokens: 2400,
  };
  unavailable.value = false;
  permanentOnly.value = true;
  fixtures.load.mockReset();
  fixtures.quota = { status, unavailable, permanentOnly, load: fixtures.load };
});
afterEach(() => cleanup?.());

function mount(readOnly = false) {
  const host = document.createElement('div');
  document.body.append(host);
  const onAcquire = vi.fn();
  const app = createApp(InventoryAiUsage, { readOnly, onAcquire });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  cleanup = () => { app.unmount(); host.remove(); };
  return { host, onAcquire };
}

describe('背包 AI 额度', () => {
  it('当前可用、永久余额和在途预留分别展示，共用获取额度入口', () => {
    const { host, onAcquire } = mount();
    expect(host.querySelector('.ai-quota-metric.is-primary')?.textContent).toContain('165,200');
    expect(host.textContent).toContain('167,600');
    expect(host.querySelector('.ai-quota-metric.is-pending')?.textContent).toContain('2,400');
    host.querySelector<HTMLButtonElement>('.ai-quota-acquire')?.click();
    expect(onAcquire).toHaveBeenCalledOnce();
  });

  it('日额度模式同时展示剩余日额度和永久余额，代管上下文不提供获取操作', () => {
    permanentOnly.value = false;
    status.value = {
      billingMode: 'daily_and_permanent', dailyQuota: 10000, dailyUsed: 1200, dailyRemaining: 8800,
      bonusTokens: 20000, remaining: 28800,
    };
    const { host } = mount(true);
    expect(host.textContent).toContain('今日等级额度');
    expect(host.textContent).toContain('20,000');
    expect(host.textContent).toContain('28,800');
    expect(host.querySelector('.ai-quota-acquire')).toBeNull();
  });

  it('首次加载与失败不伪装成余额为零，失败可重试', async () => {
    status.value = null;
    const { host } = mount();
    expect(host.querySelector('.ai-quota-metric')).toBeNull();
    unavailable.value = true;
    await nextTick();
    const alert = host.querySelector('[role=alert]');
    expect(alert?.textContent).toContain('AI 额度暂时无法获取');
    alert?.querySelector<HTMLButtonElement>('button')?.click();
    expect(fixtures.load).toHaveBeenCalledWith({ force: true });
  });
});
