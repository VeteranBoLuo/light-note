import { afterEach, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import i18n from '@/i18n';
import { useUserStore } from '@/store';
import { MOBILE_LAYOUT_CONTEXT } from '@/composables/useMobileLayout';
import TagEditorDialog from './TagEditorDialog.vue';

const post = vi.hoisted(() => vi.fn());
vi.mock('@/http/request', () => ({ apiBasePost: post }));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@iconify/vue', () => ({ Icon: () => null }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: { success: vi.fn() } }));

const pending = { id: 't1', title: '核对进度', status: 'pending', recurring: true, tagCount: 2 };
const done = { ...pending, id: 't2', title: '已提交', status: 'completed' };
const data = {
  tag: { id: 'tag1', name: '记录', description: '', iconUrl: '' },
  resources: [
    { type: 'note', rawId: 'n', name: '周报' },
    { type: 'file', rawId: 'f', name: '年报.pdf' },
  ],
  selectedIds: { note: ['n'] },
  todos: {
    selected: [done],
    items: [pending, { ...pending, id: 't3', tagCount: 4 }, done],
    totals: { pending: 2, completed: 1 },
    more: false,
  },
};
let cleanup: () => void;
afterEach(() => {
  cleanup?.();
  vi.resetAllMocks();
});
async function mount() {
  const saved = vi.fn();
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/',
        component: {
          render: () => h(TagEditorDialog, { tagId: 'tag1', visible: true, onSaved: saved }),
        },
      },
    ],
  });
  await router.push('/');
  const app = createApp(RouterView);
  app.use(createPinia()).use(router).use(i18n);
  app.provide(MOBILE_LAYOUT_CONTEXT, ref(false));
  app.directive('click-log', {});
  app.directive('auto-scrollbar', {});
  useUserStore().setUserInfo({ id: 'owner', role: 'user' });
  const host = document.body.appendChild(document.createElement('div'));
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return saved;
}
const el = (s: string) => document.querySelector<HTMLElement>('.tag-editor-dialog ' + s);
async function click(selector: string) {
  expect(el(selector)).toBeTruthy();
  el(selector)!.click();
  await nextTick();
}
const save = '.actions button:last-child';

it('在图标下拉中选择、取消和恢复默认，保存前只改变表单草稿', async () => {
  post.mockResolvedValueOnce({ status: 200, data });
  await mount();
  const panel = () => document.querySelector<HTMLElement>('.tag-icon-overlay[data-open]');
  await vi.waitFor(() => expect(el('.tag-emblem')).toBeTruthy());
  const label = () => el('.tag-emblem')!.textContent?.trim();
  expect(label()).toBe('选择图标');
  await click('.tag-emblem-text');
  await vi.waitFor(() => expect(panel()?.querySelector('.symbol')).toBeTruthy());
  expect(document.querySelectorAll('.modal-view')).toHaveLength(1);
  panel()!.querySelector<HTMLButtonElement>('.symbol')!.click();
  await vi.waitFor(() => expect(panel()).toBeNull());
  expect(label()).toBe('更换图标');
  expect(el(save)).toHaveProperty('disabled', false);

  await click('.tag-emblem-icon');
  await vi.waitFor(() => expect(panel()?.querySelector('.symbol[aria-pressed=true]')).toBeTruthy());
  panel()!.querySelector<HTMLButtonElement>('footer button:last-child')!.click();
  await vi.waitFor(() => expect(panel()).toBeNull());
  expect(label()).toBe('更换图标');
  expect(el(save)).toHaveProperty('disabled', false);
  await click('.tag-emblem');
  await vi.waitFor(() => expect(panel()).toBeTruthy());
  panel()!.querySelector<HTMLButtonElement>('footer button')!.click();
  await vi.waitFor(() => expect(el(save)).toHaveProperty('disabled', true));
  expect(label()).toBe('选择图标');
  expect(post).toHaveBeenCalledTimes(1);
});

it('打开图标库只显示推荐，主动搜索后保留原词且不显示内部翻译词', async () => {
  const translatedQuery = 'search engine search magnifying glass';
  post.mockResolvedValueOnce({ status: 200, data }).mockResolvedValueOnce({
    status: 200,
    data: { icons: ['mdi:magnify'], translatedQuery, page: 0, hasMore: false },
  });
  await mount();
  await vi.waitFor(() => expect(el('.tag-emblem')).toBeTruthy());
  await click('.tag-emblem');
  const selector = '.tag-icon-overlay[data-open]';
  const panel = document.querySelector<HTMLElement>(selector)!;
  const input = panel.querySelector<HTMLInputElement>('.search-row input')!;
  expect(input.value).toBe('');
  expect(panel.querySelector('.symbol')).toBeTruthy();
  expect(panel.querySelector('.search-row button')).toHaveProperty('disabled', true);
  input.value = '搜索引擎';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  expect(post).toHaveBeenCalledTimes(1);
  panel.querySelector<HTMLButtonElement>('.search-row button')!.click();
  await vi.waitFor(() => expect(panel.querySelector('.result-icon')).toBeTruthy());
  expect(input.value).toBe('搜索引擎');
  expect(panel.textContent).not.toContain(translatedQuery);

  panel.querySelector<HTMLButtonElement>('footer button:last-child')!.click();
  await vi.waitFor(() => expect(document.querySelector(selector)).toBeNull());
  await click('.tag-emblem');
  expect(document.querySelector(selector + ' .search-row input')).toHaveProperty('value', '');
  expect(document.querySelector(selector + ' .symbol')).toBeTruthy();
  expect(post).toHaveBeenCalledTimes(2);
});

it('清空图标关键词后忽略迟到的响应，无结果时可返回推荐', async () => {
  let finish!: (value: unknown) => void;
  const empty = { status: 200, data: { icons: [], page: 0, hasMore: false } };
  post
    .mockResolvedValueOnce({ status: 200, data })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce(empty);
  await mount();
  await vi.waitFor(() => expect(el('.tag-emblem')).toBeTruthy());
  await click('.tag-emblem');
  const panel = document.querySelector<HTMLElement>('.tag-icon-overlay[data-open]')!;
  const input = panel.querySelector<HTMLInputElement>('.search-row input')!;
  input.value = data.tag.name;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await nextTick();
  expect(post.mock.calls[1]).toEqual([
    '/api/tagIcon/search',
    expect.objectContaining({ query: data.tag.name, page: 0 }),
    expect.anything(),
  ]);
  panel.querySelector<HTMLElement>('.input-clear-btn')!.click();
  await nextTick();
  finish(empty);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(panel.querySelector('.symbol')).toBeTruthy();
  expect(panel.querySelector('.icon-empty')).toBeNull();
  input.value = '无匹配项';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  panel.querySelector<HTMLButtonElement>('.search-row button')!.click();
  await vi.waitFor(() => expect(panel.querySelector('.icon-empty')).toBeTruthy());
  panel.querySelector<HTMLButtonElement>('.icon-section button')!.click();
  await nextTick();
  expect(input.value).toBe('');
  expect(panel.querySelector('.symbol')).toBeTruthy();
  expect(el(save)).toHaveProperty('disabled', true);
  expect(post).toHaveBeenCalledTimes(3);
});

it('跨分类核对、撤销，提交失败保留选择，仅发送变更的待办实例', async () => {
  post
    .mockResolvedValueOnce({ status: 200, data })
    .mockResolvedValueOnce({ status: 409, msg: '待办已变化' })
    .mockResolvedValueOnce({ status: 200 });
  const saved = await mount();
  await vi.waitFor(() => expect(el('.tag-choice.note')?.getAttribute('aria-checked')).toBe('true'));
  expect(el(save)).toHaveProperty('disabled', true);
  await click('.segments button:last-child');
  expect(el('.tag-choice.todo')?.getAttribute('aria-disabled')).toBe('true');
  expect(el('.tag-choice.todo')?.getAttribute('aria-checked')).toBe('true');
  await click('.task-filters button');
  expect(el('.tag-choice.todo:last-child')?.getAttribute('aria-disabled')).toBe('true');
  await click('.tag-choice.todo');
  await click('.summary .review');
  expect(document.querySelectorAll('.tag-choice.chosen')).toHaveLength(3);
  await click('.tag-choice.note');
  await click('.undo button');
  expect(post).toHaveBeenCalledTimes(1);
  await click(save);
  await vi.waitFor(() => expect(el('[role="alert"]')?.textContent).toContain('待办已变化'));
  expect(saved).not.toHaveBeenCalled();
  expect(document.querySelectorAll('.tag-choice.chosen')).toHaveLength(3);
  await click(save);
  await vi.waitFor(() => expect(saved).toHaveBeenCalledWith('tag1', '记录'));
  expect(post.mock.calls[2][1]).toEqual({ ...data.tag, todoChanges: { add: ['t1'], remove: [] } });
});

it('初始化失败时禁止空表单覆盖，重试后保留未加载页的已关联待办', async () => {
  post
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({
      status: 200,
      data: {
        ...data,
        todos: { items: [pending], more: true, selected: [done], totals: { pending: 1, completed: 70 } },
      },
    })
    .mockResolvedValueOnce({ status: 200 });
  const saved = await mount();
  await vi.waitFor(() => expect(el('.tag-editor-retry button')).toBeTruthy());
  expect(el(save)).toBeNull();
  await click('.tag-editor-retry button');
  await vi.waitFor(() => expect(el('.tag-choice.note')).toBeTruthy());
  await click('.summary .review');
  expect(el('.tag-choice.todo')?.textContent).toContain(done.title);
  await click('.tag-choice.note');
  await click(save);
  await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  expect(post.mock.calls[2][1]).toEqual({ ...data.tag, noteList: [] });
});
