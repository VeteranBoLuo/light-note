import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import zh from '@/i18n/locales/zh-CN';
import KnowledgeBase from './KnowledgeBase.vue';

const { post, success } = vi.hoisted(() => ({ post: vi.fn(), success: vi.fn() }));
vi.mock('@/http/request', () => ({ apiBasePost: post }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage.ts', () => ({ default: { success } }));
vi.mock('@/components/noteLibrary/detail/Editor.vue', () => ({ default: { render: () => null } }));
vi.mock('../admin/components/aiOperations/assistantRoot', async () => {
  const { ref } = await import('vue');
  return { useAssistantRoot: () => ref('root') };
});

const article = {
  id: 'a',
  title: '使用说明',
  category: '帮助中心',
  status: 'public',
  type: 'html',
  helpSection: '标签',
  snapshot: 'revision-a',
};
let cleanup: () => void;
beforeEach(async () => {
  post.mockImplementation(async (url: string) => {
    const data: Record<string, unknown> = {
      list: { items: [article], total: 1 },
      categories: ['帮助中心'],
      get: article,
      create: { id: 'b', auditId: 'test' },
      update: { auditId: 'test' },
    };
    return { status: 200, data: data[url.split('/').pop()!] };
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/knowledgeBase', name: 'knowledgeBase', component: KnowledgeBase }],
  });
  const app = createApp(RouterView);
  app
    .use(createPinia())
    .use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }))
    .use(router);
  await router.push('/knowledgeBase?article=a');
  const host = document.createElement('div');
  document.body.append(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  app.mount(host);
  await vi.waitFor(() => expect(input('.kb-help-section-input')?.value).toBe('标签'));
});
afterEach(() => {
  cleanup?.();
  vi.clearAllMocks();
});

const input = (el: string) => document.querySelector<HTMLInputElement>(el + ' input');
async function fill(el: string, value: string) {
  const field = document.querySelector<HTMLInputElement>(el)!;
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
}
async function click(label: string) {
  const button = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
  expect(button?.disabled).toBe(false);
  button!.click();
  await nextTick();
}
async function save(label: string) {
  await click('保存');
  await fill('.admin-risk-action textarea', '核对知识条目与栏目内容');
  await click(label);
}
it('读取旧链接，编辑时提交栏目和原快照，冲突保留草稿', async () => {
  await fill('.kb-help-section-input input', ' 目录 ');
  post.mockResolvedValueOnce({ status: 409, data: { code: 'KNOWLEDGE_CHANGED' } });
  await save('确认保存');
  expect(post).toHaveBeenCalledWith(
    '/api/knowledgeBase/update',
    expect.objectContaining({ id: 'a', snapshot: 'revision-a', helpSection: '目录' }),
  );
  expect(success).not.toHaveBeenCalled();
  expect(input('.kb-help-section-input')?.value.trim()).toBe('目录');
});
it('切换其他分类隐藏栏目，保存时清空旧值', async () => {
  await fill('.kb-category-input input', 'FAQ');
  expect(input('.kb-help-section-input')).toBeNull();
  await save('确认保存');
  expect(post).toHaveBeenCalledWith(
    '/api/knowledgeBase/update',
    expect.objectContaining({ category: 'FAQ', helpSection: null }),
  );
});
it('新建文章时栏目可编辑，空白栏目使用其他帮助', async () => {
  await click('新建');
  expect(input('.kb-help-section-input')?.value).toBe('其他帮助');
  await fill('.kb-title-input input', '新文');
  await fill('.kb-help-section-input input', '  ');
  await save('确认保存');
  expect(post).toHaveBeenCalledWith(
    '/api/knowledgeBase/create',
    expect.objectContaining({ title: '新文', helpSection: '其他帮助' }),
  );
});
