import { expect, it, vi } from 'vitest';
import { createApp, nextTick, ref } from 'vue';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';
import * as api from '../api';
import TodoCapture from './TodoCapture.vue';

vi.mock('../useAccountDraft', () => ({
  useExtensionAccountDraft: () => ({
    loading: ref(false),
    error: ref(''),
    save: vi.fn().mockResolvedValue(undefined),
    discard: vi.fn().mockResolvedValue(undefined),
  }),
}));

it('首次创建与重试期间都显示正在创建，失败后才可用同一请求重试', async ({ onTestFinished }) => {
  const first = Promise.withResolvers<never>();
  const request = vi
    .spyOn(api, 'extensionRequest')
    .mockResolvedValueOnce({ previewHash: 'preview' })
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce({ previewHash: 'retry-preview' })
    .mockResolvedValueOnce({ todoId: 'created' });
  const onSuccess = vi.fn();
  const host = document.createElement('div');
  const app = createApp(TodoCapture, {
    ownerId: 'user',
    draftOwnerId: 'user',
    draftId: 'draft',
    active: true,
    onSuccess,
  });
  onTestFinished(() => {
    app.unmount();
    host.remove();
    request.mockRestore();
  });
  document.body.append(host);
  app.component('svg-icon', { render: () => null });
  app
    .use(createPinia())
    .use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }))
    .mount(host);

  const input = host.querySelector<HTMLInputElement>('#extension-todo-title')!;
  input.value = '整理阅读清单';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  const submit = host.querySelector<HTMLButtonElement>('footer button[aria-keyshortcuts]')!;
  expect(submit.textContent?.trim()).toBe('创建待办');
  submit.click();
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(submit.textContent?.trim()).toBe('正在创建…');
  expect(submit.disabled).toBe(true);
  first.reject(new Error('offline'));
  await vi.waitFor(() => expect(submit.textContent?.trim()).toBe('重试创建待办'));
  const recovery = zhCN.browserExtension.todo.unconfirmed;
  expect(host.textContent).toContain(recovery);
  const originalTitle = input.value;
  input.value = '另一条待办';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  expect(submit.textContent?.trim()).toBe('创建待办');
  expect(host.textContent).not.toContain(recovery);
  input.value = originalTitle;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  expect(host.textContent).toContain(recovery);
  expect(submit.disabled).toBe(false);
  submit.click();
  await nextTick();
  expect(submit.textContent?.trim()).toBe('正在创建…');
  await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
  const key = (request.mock.calls[1][1]?.body as { idempotencyKey: string }).idempotencyKey;
  expect(key).toBeTruthy();
  expect(request.mock.calls[3][1]?.body).toMatchObject({ idempotencyKey: key });
});
