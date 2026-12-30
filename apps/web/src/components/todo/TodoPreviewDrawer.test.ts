import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import type { TodoItem } from '@/api/todoApi';
import zhCN from '@/i18n/locales/zh-CN';
import TodoPreviewDrawer from './TodoPreviewDrawer.vue';

const routerPush = vi.fn();
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ push: routerPush, currentRoute: { value: { fullPath: '/inbox?tab=todo' } } }),
}));

const editorModalSource = readFileSync(resolve(process.cwd(), 'src/components/todo/TodoEditorModal.vue'), 'utf8');
let cleanup: (() => void) | undefined;

const todo: TodoItem = {
  id: 'todo-preview-1',
  title: '发布待办详情预览',
  description: '先查看完整信息，再决定是否编辑。',
  checklist: [{ id: 'check-1', text: '检查关联资料', done: false }],
  priority: 2,
  status: 'pending',
  startAt: '2026-08-20 09:00:00',
  dueAt: '2026-08-20 18:00:00',
  reminder: { mode: 'once_per_instance', channels: ['in_app'], nextAt: '2026-08-20 17:00:00' },
  createdAt: '2026-08-19 08:00:00',
  updatedAt: '2026-08-20 07:30:00',
  resourceRefs: [
    {
      type: 'note',
      id: 'note-preview-1',
      title: '开发文档',
      snapshotTitle: '开发文档',
      available: true,
    },
  ],
};

function mountPreview(focusRef = '', item: TodoItem = todo, inline = false) {
  const visible = ref(true);
  const deleting = ref(false);
  const reopening = ref(false);
  const onReopen = vi.fn();
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  const onClosed = vi.fn();
  const onLeaveForResource = vi.fn();
  const onUpdateChecklist = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup() {
      return () =>
        h(TodoPreviewDrawer, {
          item,
          inline,
          visible: visible.value,
          deleting: deleting.value,
          reopening: reopening.value,
          onReopen,
          focusRef,
          'onUpdate:visible': (value: boolean) => (visible.value = value),
          onEdit,
          onDelete,
          onClosed,
          onLeaveForResource,
          onUpdateChecklist,
        });
    },
  });
  app.component('OriginalIcon', { render: () => h('span', { 'aria-hidden': 'true' }) });
  app.directive('auto-scrollbar', {});
  app.use(createPinia());
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
    document.querySelectorAll('.b-drawer-wrapper').forEach((element) => element.remove());
  };
  return { visible, deleting, reopening, onReopen, onEdit, onDelete, onClosed, onLeaveForResource, onUpdateChecklist };
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.unstubAllGlobals();
  routerPush.mockReset();
});

describe('TodoPreviewDrawer', () => {
  it('议程侧栏标明逾期、所属清单与标签，完整详情入口仍可用', () => {
    mountPreview('', {
      ...todo,
      dueAt: '2020-01-01 18:00:00',
      startAt: null,
      tags: [{ id: 'tag-1', name: '交付' }],
    }, true);
    const panel = document.querySelector('.todo-preview-inline')!;
    expect(panel.querySelector('.todo-preview__status')?.textContent?.trim()).toBe('已逾期');
    expect(panel.querySelector('.todo-preview__schedule')?.textContent).toContain('所属清单');
    expect(panel.querySelector('.todo-preview__tag')?.textContent).toBe('交付');
    expect(panel.querySelector('.todo-preview__expand')?.textContent).toContain('待办详情');
  });

  it('完整详情也标明逾期并强调截止时间', async () => {
    mountPreview('', { ...todo, dueAt: '2020-01-01 18:00:00' });
    await nextTick();
    expect(document.querySelector('.todo-preview__status')?.textContent?.trim()).toBe('已逾期');
    expect(document.querySelector('.todo-preview__schedule dd.is-overdue')?.textContent).toContain('18:00');
  });

  it('用独立详情布局展示说明、清单、时间提醒和关联资料', async () => {
    mountPreview();
    await nextTick();

    const drawer = document.querySelector('.todo-preview')!;
    expect(drawer.querySelector('h2')?.textContent).toBe(todo.title);
    expect(drawer.querySelector('.todo-preview__description')?.textContent).toContain(todo.description);
    expect(drawer.querySelector('.todo-subitems')?.textContent).toContain('检查关联资料');
    expect(drawer.querySelector('.todo-preview__schedule')?.textContent).toContain('提醒时间');
    expect(drawer.querySelector('.todo-resource-link__title')?.textContent).toBe('开发文档');
  });

  it('失效引用保留名称，可用数量、禁用状态和恢复后的标题同步变化', async () => {
    const refs = reactive([
      { type: 'file' as const, id: 'f', title: '', snapshotTitle: '计划.txt', available: false },
      { type: 'note' as const, id: 'n', title: '进度', snapshotTitle: '进度', available: false },
    ]);
    mountPreview('file:f', { ...todo, resourceRefs: refs });
    await nextTick();
    const section = document.querySelector('.todo-preview__resources')!;
    const hint = () => section.querySelector('.todo-preview__section-head span')?.textContent;
    const links = () => [...section.querySelectorAll<HTMLButtonElement>('.todo-resource-link__open')];
    expect(hint()).toBe('2 项暂不可用');
    expect(links().every((button) => button.disabled)).toBe(true);
    expect(links()[0].textContent).toContain('计划.txt已不可用');
    links()[0].click();
    expect(routerPush).not.toHaveBeenCalled();

    Object.assign(refs[0], { available: true, title: '修改后的计划.txt' });
    await nextTick();
    expect(hint()).toBe('1 项可打开，1 项暂不可用');
    expect(links().map((button) => button.disabled)).toEqual([false, true]);
    expect(links()[0].getAttribute('aria-label')).toContain('修改后的计划.txt');
    expect(links()[1].textContent).toContain('进度已不可用');

    refs[1].available = true;
    await nextTick();
    expect(hint()).toBe('已定位到此引用');
    expect(links().every((button) => !button.disabled)).toBe(true);
    expect(section.textContent).not.toContain('不可用');
  });

  it('深链打开详情时定位并强调对应的参考资料', async () => {
    mountPreview('note:note-preview-1');
    await nextTick();

    const section = document.querySelector('.todo-preview__resources');
    const resource = document.querySelector('.todo-resource-link');
    expect(section?.classList.contains('is-focused')).toBe(true);
    expect(section?.textContent).toContain('已定位到此引用');
    expect(resource?.classList.contains('is-focused')).toBe(true);
    expect(resource?.getAttribute('aria-current')).toBe('true');
  });

  it('手机全屏预览的标题关联对话框，返回只关闭预览并保留编辑、删除入口', async () => {
    vi.stubGlobal('innerWidth', 390);
    const { visible, onDelete, onEdit } = mountPreview();
    await nextTick();
    const dialog = document.querySelector('[role="dialog"]')!;
    const title = document.getElementById(dialog.getAttribute('aria-labelledby')!)!;
    expect(title.textContent).toBe(zhCN.inbox.todoPreviewTitle);
    const header = title.closest('header')!;
    expect(header.querySelector('[aria-label="更多操作"]')).not.toBeNull();
    expect(header.querySelector('[aria-label="编辑待办"]')).not.toBeNull();
    header.querySelector<HTMLButtonElement>('[aria-label="返回"]')!.click();
    await vi.waitFor(() => expect(visible.value).toBe(false));
    expect(onDelete).not.toHaveBeenCalled();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('预览内清单可快速勾选，删除收进更多菜单，进入编辑保留待办快照', async () => {
    const { visible, onEdit, onDelete, onUpdateChecklist } = mountPreview();
    await nextTick();

    document.querySelector<HTMLElement>('.todo-subitems__panel .b-checkbox')!.click();
    expect(onUpdateChecklist).toHaveBeenCalledWith(todo, [{ ...todo.checklist[0], done: true }]);

    const deleteButton = document.querySelector<HTMLButtonElement>('.todo-preview__more')!;
    const editButton = document.querySelector<HTMLButtonElement>('.todo-preview__edit')!;
    expect(deleteButton.getAttribute('aria-label')).toBe('更多操作');
    expect(editButton.getAttribute('aria-label')).toBe('编辑待办');
    expect(deleteButton.textContent?.trim()).toBe('');
    expect(editButton.textContent?.trim()).toBe('');

    deleteButton.click();
    await nextTick();
    expect(onDelete).not.toHaveBeenCalled();
    const action = document.querySelector<HTMLButtonElement>('[role="menuitem"]')!;
    expect(action.textContent?.trim()).toBe('删除待办');
    action.click();
    expect(onDelete).toHaveBeenCalledWith(todo);
    expect(visible.value).toBe(true);

    editButton.click();
    await vi.waitFor(() => expect(onEdit).toHaveBeenCalledWith(todo));
    const editedItem = onEdit.mock.calls[0]?.[0] as TodoItem;
    expect(editedItem).not.toBe(todo);
    expect(editedItem.checklist).not.toBe(todo.checklist);
    expect(visible.value).toBe(false);
  });

  it('删除进行中只在更多按钮显示 loading，并禁用两个写操作', async () => {
    const { deleting } = mountPreview();
    await nextTick();

    deleting.value = true;
    await nextTick();

    const deleteButton = document.querySelector<HTMLButtonElement>('.todo-preview__more')!;
    const editButton = document.querySelector<HTMLButtonElement>('.todo-preview__edit')!;
    expect(deleteButton.disabled).toBe(true);
    expect(deleteButton.querySelector('.btn-spinner')).not.toBeNull();
    expect(editButton.disabled).toBe(true);
  });

  it('点击详情抽屉外的遮罩会直接关闭预览', async () => {
    const { visible, onClosed } = mountPreview();
    await nextTick();

    document.querySelector<HTMLElement>('.b-drawer-mask')!.click();
    await nextTick();

    expect(visible.value).toBe(false);
    expect(onClosed).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onClosed).toHaveBeenCalledOnce());
  });

  it('预览与编辑器内的关联资料都接入统一路由，并先安全关闭当前抽屉', async () => {
    const { onLeaveForResource, visible } = mountPreview();
    await nextTick();

    document.querySelector<HTMLButtonElement>('.todo-resource-link__open')!.click();
    await vi.waitFor(() =>
      expect(routerPush).toHaveBeenCalledWith({
        path: '/noteLibrary/note-preview-1',
        query: { from: '/inbox?tab=todo&todoId=todo-preview-1&focusRef=note%3Anote-preview-1' },
      }),
    );

    expect(visible.value).toBe(false);
    expect(onLeaveForResource).toHaveBeenCalledWith(routerPush.mock.calls[0][0].query.from);
    expect(onLeaveForResource).toHaveBeenCalledBefore(routerPush);
    expect(editorModalSource).toContain('@open-resource="openResourceRef"');
    expect(editorModalSource).toContain('closeCurrentMobileOverlayThen');
    expect(editorModalSource).toContain('resolveTodoResourceReturnPath(');
    expect(editorModalSource).toContain('const target = resolveResourceRoute(resource, { noteReturnPath })');
  });
});

it.each(['once', 'once_per_instance', 'repeat', 'nudge'] as const)('详情按提醒模式 %s 区分时间标签', async (mode) => {
  mountPreview('', { ...todo, reminder: { ...todo.reminder, mode, channels: ['in_app', 'email'], nextAt: '2026-09-27 09:00:00' } as TodoItem['reminder'] });
  await nextTick();
  const labels = Array.from(document.querySelectorAll('.todo-preview__schedule dt')).map(node => node.textContent);
  const single = mode === 'once' || mode === 'once_per_instance';
  expect(labels).toContain(single ? '提醒时间' : '下一次提醒');
  expect(labels).not.toContain(single ? '下一次提醒' : '提醒时间');
});

it('已完成详情显示撤回完成按钮，点击不关闭抽屉，处理中不能重复提交', async () => {
  const item = { ...todo, status: 'completed' as const, completedAt: '2026-01-02 15:15:00' };
  const { visible, reopening, onReopen } = mountPreview('', item);
  await nextTick();
  const button = document.querySelector<HTMLButtonElement>('.todo-preview__reopen')!;
  expect(document.querySelector('.todo-preview__schedule')?.textContent).toContain('完成时间');
  expect(document.querySelector('.todo-preview__status')?.textContent).not.toContain('已逾期');
  expect(button.getAttribute('aria-label')).toBe('撤回完成');
  expect(button.textContent?.trim()).toBe('撤回完成');
  expect(document.querySelector('.todo-preview__edit')).toBeNull();
  button.click(); expect(onReopen).toHaveBeenCalledWith(item); expect(visible.value).toBe(true);
  reopening.value = true; await nextTick();
  expect(button.disabled).toBe(true); button.click();expect(onReopen).toHaveBeenCalledTimes(1);
});
