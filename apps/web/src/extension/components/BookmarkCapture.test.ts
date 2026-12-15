import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';
import Alert from '@/components/base/BasicComponents/BModal/Alert';
import { ExtensionApiError } from '../api';

const mocks = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('../api', () => ({
  EXTENSION_APP_ORIGIN: 'https://example.test',
  extensionRequest: mocks.post,
  isExtensionAuthError: () => false,
  ExtensionApiError: class extends Error {},
}));
vi.mock('../capture', () => ({
  isWebPageUrl: (url: string) => /^https?:/.test(url),
  prepareCurrentPageTextCapture: async () => null,
  captureCurrentPageText: async () => null,
  captureTriggeredPage: async () => ({ url: 'https://example.com/', title: '当前页面', selection: '' }),
  captureCurrentTabAddress: async () => ({ url: 'https://example.com/', title: '当前页面' }),
}));
import BookmarkCapture from './BookmarkCapture.vue';

let app: App | undefined;
let host: HTMLDivElement;
beforeEach(() => {
  mocks.post.mockReset();
  host = document.createElement('div');
  document.body.append(host);
});
afterEach(() => {
  vi.restoreAllMocks();
  app?.unmount();
  app = undefined;
  host.remove();
});

it.each(['formal', 'inbox'])('自动带入不留草稿，%s 模式遇到重复书签时仍保留编辑内容', async (mode) => {
  const onDraft = vi.fn();
  const onSuccess = vi.fn();
  const dialog = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
  mocks.post.mockImplementation(async (url) => {
    if (url !== '/api/bookmark/addBookmark') return [];
    if (mode === 'inbox') return { id: '25', duplicate: true, addedToInbox: true };
    throw Object.assign(new ExtensionApiError('DUPLICATE_URL'), {
      code: 'DUPLICATE_URL',
      data: { duplicate: { id: '25' } },
    });
  });
  app = createApp(BookmarkCapture, {
    ownerId: 'draft-owner',
    initialDraft: null,
    onDraft,
    onSuccess,
    aiAdoption: { setUrl: vi.fn(), prepareSave: () => vi.fn(), reset: vi.fn() },
  });
  app.component('svg-icon', { render: () => null });
  app
    .use(createPinia())
    .use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }))
    .mount(host);
  await vi.waitFor(() =>
    expect(host.querySelector<HTMLInputElement>('#extension-bookmark-name')?.value).toBe('当前页面'),
  );
  if (mode === 'inbox') host.querySelector<HTMLButtonElement>('[aria-pressed="false"]')!.click();
  await nextTick();
  expect(onDraft).not.toHaveBeenCalled();
  const textarea = host.querySelector('textarea')!;
  textarea.value = '这段摘录要保留';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  expect(onDraft).toHaveBeenLastCalledWith(expect.objectContaining({ description: textarea.value }));
  host.querySelector<HTMLButtonElement>('footer button[aria-keyshortcuts]')!.click();
  await vi.waitFor(() => expect(dialog).toHaveBeenCalledOnce());
  expect(dialog.mock.calls[0][0]).toMatchObject({ okText: '查看书签', cancelText: '继续编辑' });
  expect(host.querySelector('textarea')?.value).toBe('这段摘录要保留');
  expect(onSuccess).not.toHaveBeenCalled();
});

it.each([
  { name: '', description: '', matchedTagIds: [], newTags: [] },
  { name: ' ', description: '\n', matchedTagIds: [], newTags: [] },
])('扩展收到空识别结果时保留草稿，不清除标签、不标记 AI 生成或采纳：%j', async (fields) => {
  const filled = vi.fn();
  let resultFields = fields;
  mocks.post.mockImplementation(async (url) => {
    if (url === '/api/support/membership') return { active: true, remaining: { bookmark: 15 } };
    if (url === '/api/bookmark/queryTagList') return [{ id: 'manual', name: '手动标签' }];
    if (url === '/api/ai/skills/execute')
      return {
        protocolVersion: 1,
        requestId: 'c56a4180-65aa-42ec-a945-5fd21dec0538',
        skillId: 'bookmark.parse_url',
        skillVersion: 1,
        status: 'preview_ready',
        result: { kind: 'field_suggestions', fields: resultFields },
        sources: [],
        coverage: null,
        availableActions: [],
        receipt: null,
        error: null,
      };
    throw new Error('Unexpected fixture request');
  });
  const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } });
  app = createApp(BookmarkCapture, {
    ownerId: 'test-user',
    initialDraft: {
      mode: 'formal',
      url: 'https://example.com/',
      name: '手写名称',
      description: '手写说明',
      selectedTagIds: ['manual'],
      selectedNewTags: [],
    },
    aiAdoption: {
      setUrl: vi.fn(),
      begin: () => ({ current: () => true, filled }),
      selectNewTag: vi.fn(),
      prepareSave: () => () => {},
      reset: vi.fn(),
      setOwner: vi.fn(),
    },
  });
  app.component('svg-icon', { render: () => null });
  app.use(createPinia()).use(i18n).mount(host);
  await vi.waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/api/bookmark/queryTagList', expect.any(Object)));
  await nextTick();
  const allowance = host.querySelector('a.member-allowance');
  expect(allowance?.getAttribute('href')).toBe('https://example.test/membership');
  expect(allowance?.textContent).toContain('15/20');
  const button = [...host.querySelectorAll('button')].find((item) =>
    item.textContent?.includes(i18n.global.t('browserExtension.bookmark.aiGenerate')),
  );
  expect(button).toBeDefined();
  button!.click();
  await vi.waitFor(() => expect(host.textContent).toContain(i18n.global.t('browserExtension.bookmark.aiFailed')));
  expect([...host.querySelectorAll('input')].map((input) => input.value)).toContain('手写名称');
  expect(host.querySelector('textarea')?.value).toBe('手写说明');
  expect(host.textContent).toContain('手动标签');
  expect(filled).not.toHaveBeenCalled();
  expect(button!.textContent).toContain(i18n.global.t('browserExtension.bookmark.aiGenerate'));

  resultFields = { name: '有效名称', description: '有效说明', matchedTagIds: ['manual'], newTags: [] };
  button!.click();
  await vi.waitFor(() => expect(filled).toHaveBeenCalledOnce());
  expect(host.querySelector('textarea')?.value).toBe('有效说明');
  expect(button!.textContent).toContain(i18n.global.t('browserExtension.bookmark.aiRegenerate'));
});
