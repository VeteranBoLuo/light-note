import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, reactive, type App } from 'vue';
import { createI18n } from 'vue-i18n';
import zh from '@/i18n/locales/zh-CN';
import AutoTags from './AutoTags.vue';

const user = reactive({ id: 'one', role: 'user', adminContext: false });
const service = vi.hoisted(() => vi.fn());
vi.mock('@/api/memberServices', () => ({ membershipService: service }));
vi.mock('@/store', () => ({ bookmarkStore: () => ({ isMobile: false }), useUserStore: () => user }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }), onBeforeRouteLeave: vi.fn() }));
vi.mock('@/composables/useMobileTopBar', () => ({ useMobileTopBar: vi.fn() }));
vi.mock('@/components/support/CommercePageShell.vue', () => ({
  default: { template: '<main><slot name="actions"/><slot/></main>' },
}));
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: {
    props: ['visible'],
    template: '<section v-if="visible"><slot name="title" /><slot /><slot name="footer" /></section>',
  },
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: vi.fn() } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { error: vi.fn(), success: vi.fn() },
}));
vi.mock('./ServiceEvents.vue', () => ({ default: { render: () => null } }));
vi.mock('./TagEditor.vue', () => ({
  default: { props: ['modelValue'], template: '<output>{{ modelValue.name }}</output>' },
}));

let app: App;
const host = document.createElement('div');
const state = { enabled: false, revision: 0, create: false, rules: [], tags: [], ignored: [] };
const tick = async () => {
  await nextTick();
  await Promise.resolve();
  await nextTick();
};
async function mount() {
  app = createApp(AutoTags);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  await tick();
}
afterEach(() => {
  app.unmount();
  service.mockReset();
  user.id = 'one';
});
it('取消授权不会改变总开关，选择模板只预填草稿', async () => {
  service.mockResolvedValueOnce(state).mockResolvedValueOnce([]);
  await mount();
  const toggle = host.querySelector<HTMLElement>('[role="switch"]')!;
  toggle.click();
  await tick();
  const button = (text: string) =>
    Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes(text))!;
  const choice = host.querySelector<HTMLElement>('[role="checkbox"]')!;
  choice.click();
  button('了解智能识别').click();
  await tick();
  expect(choice.getAttribute('aria-checked')).toBe('true');
  expect(button('收起说明').getAttribute('aria-expanded')).toBe('true');
  button('取消').click();
  await tick();
  toggle.click();
  await tick();
  expect(host.querySelector('[role="checkbox"]')?.getAttribute('aria-checked')).toBe('false');
  expect(button('了解智能识别').getAttribute('aria-expanded')).toBe('false');
  button('取消').click();
  await tick();
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  button('添加此规则').click();
  await tick();
  expect(host.querySelector('output')?.textContent).toContain('GitHub');
  expect(service.mock.calls.map(([action]) => action)).toEqual(['read', 'recommend']);
});
it('切换账号后忽略旧账号迟到的个性化推荐', async () => {
  let done!: (value: unknown) => void;
  service
    .mockResolvedValueOnce({ ...state, enabled: true })
    .mockReturnValueOnce(
      new Promise((resolve) => {
        done = resolve;
      }),
    )
    .mockResolvedValueOnce(state)
    .mockResolvedValueOnce([]);
  await mount();
  user.id = 'two';
  await tick();
  done([{ host: 'first.example', tag: 'old', hits: 7, count: 8 }]);
  await tick();
  expect(host.textContent).not.toContain('first.example');
  expect(host.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false');
  expect(service.mock.calls.map(([action]) => action)).toEqual(['read', 'recommend', 'read', 'recommend']);
});

it('切换范围时丢弃过期预览，失败可重试，确认时只发送一次历史授权', async () => {
  let resolve!: (data: { total: number }) => void;
  service
    .mockResolvedValueOnce(state)
    .mockResolvedValueOnce([])
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    )
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ total: 6 })
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({ ...state, enabled: true });
  await mount();
  host.querySelector<HTMLElement>('[role="switch"]')!.click();
  await tick();
  const btn = (name: string) =>
    Array.from(host.querySelectorAll<HTMLButtonElement>('.tag-settings button,.b-modal-actions button')).find(
      (b) => b.textContent?.trim() === name,
    )!;
  btn('全部书签').click();
  await tick();
  btn('仅新收藏').click();
  await tick();
  resolve({ total: 12 });
  await tick();
  expect(host.querySelector('.scope-block')?.textContent).not.toContain('12');
  btn('全部书签').click();
  await tick();
  expect(btn('确认开启').disabled).toBe(true);
  btn('重试').click();
  await tick();
  expect(host.querySelector('.scope-block')?.textContent).toContain('6');
  host.querySelector<HTMLElement>('.tag-choice')!.click();
  await tick();
  btn('开启并开始整理').click();
  await tick();
  expect(service.mock.calls.filter(([name]) => name === 'configure')).toEqual([
    [
      'configure',
      expect.objectContaining({
        tagScope: 'all',
        historyConsent: true,
        enabled: true,
        create: true,
        batch: null,
        revision: 0,
      }),
    ],
  ]);
});
