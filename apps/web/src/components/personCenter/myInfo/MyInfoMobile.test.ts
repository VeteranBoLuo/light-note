import { createApp, h, nextTick, reactive } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { createI18n } from 'vue-i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import zh from '@/i18n/locales/zh-CN';

const state = reactive({ dirty: false, saving: false });
vi.mock('./ProfileEditorForm.vue', () => ({
  default: {
    props: ['initialTab'],
    setup(props: { initialTab?: string }, { expose }: { expose: (value: unknown) => void }) {
      expose(state);
      return () => h('div', `编辑表单:${props.initialTab ?? '默认'}`);
    },
  },
}));
vi.mock('@/components/base/BasicComponents/CommonContainer.vue', () => ({
  default: { template: '<main><slot/></main>' },
}));
import MyInfoMobile from './MyInfoMobile.vue';

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});
async function mount(path = '/myInfo') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<p>首页</p>' } },
      { path: '/myInfo', component: MyInfoMobile },
      { path: '/elsewhere', component: { template: '<p>已离开</p>' } },
    ],
  });
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(RouterView) });
  app.use(router);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  await router.push(path);
  app.mount(host);
  await nextTick();
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return router;
}
describe('移动资料页保存期间的路由保护', () => {
  it.each([true, false])('保存尚未结束时，即使 dirty=%s 也不能离开', async (dirty) => {
    Object.assign(state, { dirty, saving: true });
    const router = await mount();
    await router.push('/elsewhere');
    expect(router.currentRoute.value.path).toBe('/myInfo');
    Object.assign(state, { dirty: false, saving: false });
    await router.push('/elsewhere');
    expect(router.currentRoute.value.path).toBe('/elsewhere');
  });
});

describe('移动资料页的分类入口', () => {
  it.each([
    ['/myInfo?tab=background', '背景'],
    ['/myInfo?tab=unknown', '默认'],
  ])('%s', async (path, tab) => {
    Object.assign(state, { dirty: false, saving: false });
    await mount(path);
    expect(document.body.textContent).toContain(`编辑表单:${tab === '背景' ? 'background' : '默认'}`);
  });
});
