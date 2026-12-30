import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import zh from '@/i18n/locales/zh-CN';
import ProfileBackgroundShop from './ProfileBackgroundShop.vue';

const mocks = vi.hoisted(() => ({ growth: null as any, confirm: vi.fn() }));
vi.mock('@/composables/useGrowth', () => ({ useGrowth: () => mocks.growth }));
vi.mock('@/store', () => ({ useUserStore: () => ({ id: 'local' }) }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: mocks.confirm } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { render: () => null } }));
vi.mock('./ProfileBackgroundArt.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/communityChat/ChatUserProfileContent.vue', () => ({
  default: {
    props: ['profile'],
    setup: (props: any) => () => h('div', { class: 'identity' }, props.profile.backgroundId || 'default'),
  },
}));

let app: ReturnType<typeof createApp>;
const mountain = 'background_mountains';
const sky = 'background_sky';
function mount(points = 509, readOnly = false) {
  const shop = ref({
    points,
    level: 2,
    purchaseEnabled: true,
    economyVersion: 'test',
    equippedBackground: sky,
    items: [
      { id: mountain, effect: 'background', cost: 600, owned: false, equipped: false, canBuy: points >= 600 },
      { id: sky, effect: 'background', cost: 800, owned: true, equipped: true, canBuy: false },
    ],
  });
  const buyItem = vi.fn(async () => {
    shop.value.items[0].owned = true;
    return { status: 200, data: { ok: true } };
  });
  const equipBackground = vi.fn().mockResolvedValue({ status: 200, data: { ok: true } });
  const setGoal = vi.fn().mockResolvedValue(true);
  mocks.growth = { shop, growth: ref(null), buyItem, equipBackground };
  const host = document.createElement('div');
  document.body.append(host);
  app = createApp(ProfileBackgroundShop, { readOnly, availableGoals: [mountain], setGoal });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  return { buyItem, equipBackground, setGoal };
}
const find = (sel: string) => document.querySelector<HTMLElement>(sel)!;
async function click(sel: string) {
  find(sel).click();
  await nextTick();
  await nextTick();
}
const open = '[data-shop-item-id="background_mountains"] .background-shop__image';
const action = '.preview-footer button';
afterEach(() => {
  app.unmount();
  document.body.replaceChildren();
  vi.clearAllMocks();
});
describe('个人背景', () => {
  it('按当前使用状态排序，换背景保留场景，恢复默认传 null', async () => {
    const { equipBackground } = mount();
    expect(find('.background-shop__item').dataset.shopItemId).toBe(sky);
    await click(open);
    await click('.background-preview .tab:nth-child(2)');
    await click('.preview-option:last-child');
    expect(find('.identity').textContent).toBe('default');
    expect(find('.background-preview [aria-selected="true"]').textContent).toBe('公开主页');
    await click(action);
    expect(equipBackground).toHaveBeenCalledWith(null);
  });
  it('积分不足只保存当前商品目标，不发起购买', async () => {
    const { setGoal, buyItem } = mount();
    await click(open);
    expect(find('.preview-footer').textContent).toContain('还差 91 积分');
    await click(action);
    expect(setGoal).toHaveBeenCalledWith(mountain);
    expect(buyItem).not.toHaveBeenCalled();
  });
  it('确认后按显示的价格兑换，需要再点使用才切换背景', async () => {
    const { buyItem, equipBackground } = mount(1200);
    await click(open);
    await click(action);
    expect(buyItem).not.toHaveBeenCalled();
    await mocks.confirm.mock.calls[0][0].onOk();
    await nextTick();
    expect(buyItem).toHaveBeenCalledWith(mountain, { economyVersion: 'test', expectedCost: 600 });
    expect(equipBackground).not.toHaveBeenCalled();
    await click(action);
    expect(equipBackground).toHaveBeenCalledWith(mountain);
  });
  it('只读预览不允许设置目标、使用或购买', async () => {
    const { buyItem, setGoal, equipBackground } = mount(509, true);
    await click(open);
    await click(action);
    await click('.preview-option:last-child');
    await click(action);
    expect(setGoal).not.toHaveBeenCalled();
    expect(buyItem).not.toHaveBeenCalled();
    expect(equipBackground).not.toHaveBeenCalled();
  });
});
