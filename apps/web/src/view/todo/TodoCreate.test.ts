import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createRouter, createWebHistory, RouterView } from 'vue-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Alert from '@/components/base/BasicComponents/BModal/Alert';
import { installMobileOverlayHistory, resetMobileOverlayHistoryForTests } from '@/utils/mobileOverlayHistory';
import TodoCreate from './TodoCreate.vue';

vi.mock('@/i18n', () => ({ default: { global: { t: (key: string) => key } } }));
vi.mock('@/store', () => ({ useUserStore: () => ({ id: 'author' }) }));
vi.mock('@/store/todo', () => ({ default: vi.fn() }));
vi.mock('@/api/todoApi', () => ({ getTodoPlanV2Config: async () => ({ status: 200 }) }));
vi.mock('@/utils/resourceReadScope', () => ({ resourceEntryKey: () => 'author' }));
vi.mock('@/composables/useGuestGuard', () => ({ blockGuestWrite: () => false }));
vi.mock('@/components/mobile/MobilePageHeader.vue', () => ({
  default: { template: '<button class="back" @click="$emit(\'back\')" />' },
}));
vi.mock('@/components/todo/TodoSimpleEditorForm.vue', () => ({
  default: {
    data: () => ({ draft: '' }),
    methods: {
      isDirty(this: { draft: string }) {
        return Boolean(this.draft);
      },
    },
    template: '<input v-model="draft" />',
  },
}));

let cleanup: () => void;
afterEach(() => {
  Alert.destroy();
  cleanup?.();
  resetMobileOverlayHistoryForTests();
  vi.unstubAllGlobals();
});

describe('移动端新建待办离开确认', () => {
  it.each(['页头', '浏览器'])('%s返回先继续编辑，再放弃一次就回原列表', async (entry) => {
    vi.stubGlobal('innerWidth', 390);
    const source = '/inbox?tab=todo';
    window.history.replaceState(null, '', source);
    installMobileOverlayHistory(() => history.location !== router.currentRoute.value.fullPath);
    const history = createWebHistory();
    const router = createRouter({
      history,
      routes: [
        { path: '/inbox', name: 'inbox', component: { render: () => null } },
        { path: '/todo/new', name: 'todoCreate', component: TodoCreate },
      ],
    });
    const host = document.createElement('div');
    const app = createApp({ render: () => h(RouterView) });
    app.directive('auto-scrollbar', {});
    app.use(createI18n({ legacy: false, locale: 'zh', missingWarn: false, fallbackWarn: false }));
    app.use(router);
    app.mount(host);
    cleanup = () => {
      app.unmount();
      history.destroy();
    };
    await router.isReady();
    const position = window.history.state.position;
    await router.push('/todo/new');
    await nextTick();
    const input = host.querySelector('input')!;
    input.value = '草稿';
    input.dispatchEvent(new Event('input'));
    const exit = async () => {
      if (entry === '页头') host.querySelector<HTMLButtonElement>('.back')!.click();
      else router.back();
      await vi.waitFor(() => expect(document.querySelectorAll('.bAlert')).toHaveLength(1));
    };
    await exit();
    document.querySelectorAll<HTMLButtonElement>('.bAlert button')[0].click();
    await vi.waitFor(() => {
      expect(document.querySelector('.bAlert')).toBeNull();
      expect(location.pathname).toBe('/todo/new');
      expect(window.history.state.__lnMobileOverlayId).toBeUndefined();
    });
    expect(host.querySelector('input')?.value).toBe('草稿');
    await exit();
    document.querySelectorAll<HTMLButtonElement>('.bAlert button')[1].click();
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe(source));
    expect(window.history.state.position).toBe(position);
    expect(document.querySelector('.bAlert')).toBeNull();
    expect(host.querySelector('input')).toBeNull();
  });
});
