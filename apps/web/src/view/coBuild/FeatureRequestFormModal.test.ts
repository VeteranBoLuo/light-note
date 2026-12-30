import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import zh from '@/i18n/locales/zh-CN';
import type { FeatureRequestItem } from '@/api/featureRequestApi';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  plan: vi.fn(),
  edit: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}));
vi.mock('@/store', async () => {
  const { reactive } = await import('vue');
  const user = reactive({ id: 'account-a', role: 'user' });
  const bookmark = reactive({ isMobile: false, isDesktop: true, isTablet: false });
  return { useUserStore: () => user, bookmarkStore: () => bookmark };
});
vi.mock('@/api/featureRequestApi', () => ({
  createFeatureRequest: mocks.create,
  createOfficialFeatureRequest: mocks.plan,
  editFeatureRequest: mocks.edit,
}));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: mocks.success, info: mocks.info, error: vi.fn() },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<i />' } }));

import FeatureRequestFormModal from './FeatureRequestFormModal.vue';
import { useUserStore } from '@/store';

async function settle() {
  for (let index = 0; index < 8; index++) {
    await Promise.resolve();
    await nextTick();
  }
}
let cleanup: (() => void) | undefined;
const saved = vi.fn();
async function open(
  mode: 'user' | 'plan' | 'edit' = 'user',
  source?: Partial<FeatureRequestItem>,
  initialTitle?: string,
) {
  cleanup?.();
  document.body.innerHTML = '<div id="host"></div>';
  const state = reactive({ visible: true });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:rest(.*)*', component: { render: () => null } }],
  });
  const app = createApp({
    render: () =>
      h(FeatureRequestFormModal, {
        mode,
        initialTitle,
        source: source as FeatureRequestItem,
        visible: state.visible,
        'onUpdate:visible': (visible: boolean) => (state.visible = visible),
        onSaved: saved,
      }),
  });
  app.use(router);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount('#host');
  cleanup = () => app.unmount();
  await settle();
  return state;
}
const title = () => document.querySelector<HTMLInputElement>('form input')!;
const content = () => document.querySelector<HTMLTextAreaElement>('form textarea')!;
const submit = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
async function fill(titleText: string, contentText: string) {
  title().value = titleText;
  title().dispatchEvent(new Event('input', { bubbles: true }));
  content().value = contentText;
  content().dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}
async function send() {
  document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
}

let account = 0;
beforeEach(() => {
  vi.resetAllMocks();
  // 草稿按账号保存在组件之外，每个用例换一个账号。
  Object.assign(useUserStore(), { id: `account-${++account}` });
  for (const mock of [mocks.create, mocks.plan, mocks.edit]) mock.mockResolvedValue({ status: 200, data: {} });
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('提建议', () => {
  it('字数不够时说明最少字数，不能提交', async () => {
    await open();
    const hints = () =>
      [...document.querySelectorAll('.co-build-form__label .is-shown')].map((hint) => hint.textContent);
    expect(hints()).toEqual([]);
    await fill('短', '不够');
    expect(hints()).toEqual(['至少 4 个字', '至少 10 个字']);
    expect(submit().disabled).toBe(true);
    await send();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('搜索词只预填空草稿，关闭后保留编辑，提交成功后清空', async () => {
    await open('user', undefined, '笔记绘图');
    expect(title().value).toBe('笔记绘图');
    await fill('笔记里画流程图', '整理方案时要来回切换，希望直接画');
    document.querySelector<HTMLButtonElement>('.modal-close')!.click();
    await vi.waitFor(() => expect(mocks.info).toHaveBeenCalledWith('草稿已保留，下次打开继续写'));
    const state = await open('user', undefined, '另一个搜索词');
    expect(title().value).toBe('笔记里画流程图');
    await send();
    expect(mocks.create).toHaveBeenCalledWith({
      title: '笔记里画流程图',
      content: '整理方案时要来回切换，希望直接画',
      category: 'experience',
      showIdentity: true,
    });
    expect(saved).toHaveBeenCalledOnce();
    expect(state.visible).toBe(false);
    await open();
    expect(title().value).toBe('');
  });

  it('提交失败时弹窗和内容都保留，可以直接重试', async () => {
    mocks.create.mockRejectedValueOnce(new Error('offline'));
    const state = await open();
    await fill('笔记里画流程图', '整理方案时要来回切换，希望直接画');
    await send();
    expect(state.visible).toBe(true);
    expect(content().value).toBe('整理方案时要来回切换，希望直接画');
    expect(submit().disabled).toBe(false);
    await send();
    expect(mocks.create).toHaveBeenCalledTimes(2);
  });

  it('换账号后看不到上一个账号的草稿', async () => {
    await open();
    await fill('笔记里画流程图', '整理方案时要来回切换，希望直接画');
    Object.assign(useUserStore(), { id: `account-${++account}` });
    await open();
    expect(title().value).toBe('');
  });

  it('开发者发布规划不问昵称，编辑时带入原文并只保存公开内容', async () => {
    await open('plan');
    expect(document.querySelector('[role="checkbox"]')).toBeNull();
    await fill('全文搜索', '先支持带文字的 PDF 文件');
    await open('edit', { id: 'a', title: '原来的标题', content: '原来的正文内容写在这里', category: 'cloud' });
    expect(title().value).toBe('原来的标题');
    await fill('改后的标题', '改后的正文内容写在这里');
    await send();
    expect(mocks.edit).toHaveBeenCalledWith('a', {
      title: '改后的标题',
      content: '改后的正文内容写在这里',
      category: 'cloud',
    });
    await open('plan');
    expect(title().value).toBe('全文搜索');
    await send();
    expect(mocks.plan).toHaveBeenCalledWith({
      title: '全文搜索',
      content: '先支持带文字的 PDF 文件',
      category: 'experience',
    });
  });
});
