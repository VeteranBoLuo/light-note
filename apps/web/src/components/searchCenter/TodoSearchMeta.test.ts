import { createPinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h } from 'vue';
import { createI18n } from 'vue-i18n';
import ResourceInspectorPanel from './ResourceInspectorPanel.vue';
import TodoSearchMeta from './TodoSearchMeta.vue';
import { mapDisplayItems } from './searchUtils';
import zh from '@/i18n/locales/zh-CN';
import icon from '@/config/icon';

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());
function mount(component: any, props: any) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(component, props) });
  app.use(createPinia());
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.directive('auto-scrollbar', {});
  app.component('svg-icon', { render: () => h('span') });
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}
const base = { id: 'todo', type: 'todo' as const, title: '任务', description: '' };
describe('待办查找与单项操作', () => {
  it.each(['bookmark', 'note', 'file', 'todo'] as const)('存档阅读仅对书签提供，不替换 %s 的原打开动作', (type) => {
    const onOpen = vi.fn();
    const onReadArchive = vi.fn();
    const onDelete = vi.fn();
    const [resource] = mapDisplayItems([{ ...base, type }], '');
    const host = mount(ResourceInspectorPanel, {
      resource,
      iconSrc: icon.bookmarkManage.snapshot,
      typeLabel: type,
      preview: '',
      noteTypeLabel: '',
      onOpen,
      onReadArchive,
      onDelete,
    });
    const buttons = [...host.querySelectorAll('button')];
    const openLabel = type === 'todo' ? '打开待办' : '打开资源';
    buttons.find((button) => button.textContent?.trim() === openLabel)!.click();
    expect(onDelete).not.toHaveBeenCalled();
    const remove = buttons.find((button) => button.getAttribute('aria-label') === '删除资源');
    if (type === 'todo') expect(remove).toBeUndefined();
    else {
      expect(remove?.title).toBe('删除资源');
      remove!.click();
      expect(onDelete).toHaveBeenCalledExactlyOnceWith(resource);
    }
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(resource);
    const read = buttons.find((button) => button.textContent?.trim() === '阅读已存正文');
    if (type === 'bookmark') {
      expect(read).toBeDefined();
      read!.click();
      expect(onReadArchive).toHaveBeenCalledExactlyOnceWith(resource);
    } else expect(read).toBeUndefined();
    expect(icon.bookmarkManage.snapshot).toBeTruthy();
    expect(icon.bookmarkManage.snapshot).not.toBe(icon.nullImg);
  });
  it.each([
    ['pending', '2020-01-01 10:00:00', '已逾期'],
    ['completed', '2020-01-01 10:00:00', '已完成'],
    ['pending', null, '无截止时间'],
    ['pending', '2099-01-01 10:00:00', '未完成'],
  ])('显示 %s / %s 的状态', (status, dueAt, label) => {
    const host = mount(TodoSearchMeta, { item: { ...base, status, dueAt } });
    expect(host.textContent).toContain(label);
    if (status === 'completed') expect(host.textContent).not.toContain('已逾期');
  });
  it.each(['sidebar', 'drawer'] as const)('%s 的待办可切换状态或删除，不提供资料整理操作', (presentation) => {
    const status = presentation === 'sidebar' ? 'pending' : 'completed';
    const [resource] = mapDisplayItems([{ ...base, status }], '');
    const onDelete = vi.fn();
    const onToggleTodo = vi.fn();
    const host = mount(ResourceInspectorPanel, {
      resource, presentation, todoWritable: true, onDelete, onToggleTodo,
      iconSrc: icon.todoWorkspace.checkSquare, typeLabel: '待办', preview: '', noteTypeLabel: '',
    });
    const buttons = [...host.querySelectorAll('button')];
    expect(buttons.map((button) => button.getAttribute('aria-label') || button.textContent?.trim()))
      .toEqual(['删除待办', status === 'pending' ? '标记完成' : '恢复未完成', '打开待办']);
    buttons[1].click();
    expect(onToggleTodo).toHaveBeenCalledExactlyOnceWith(resource);
    buttons[0].click();
    expect(onDelete).toHaveBeenCalledExactlyOnceWith(resource);
  });

  it('只读检查器显示优先级且只提供打开待办', () => {
    const [resource] = mapDisplayItems([{ ...base, status: 'pending', priority: 2 }], '');
    const host = mount(ResourceInspectorPanel, {
      resource,
      iconSrc: icon.todoWorkspace.checkSquare,
      typeLabel: '待办',
      preview: '说明',
      noteTypeLabel: '',
    });
    expect(host.textContent).toContain('优先级');
    expect(host.textContent).toContain('高');
    expect([...host.querySelectorAll('button')].map((button) => button.textContent?.trim())).toEqual(['打开待办']);
    expect(icon.todoWorkspace.checkSquare).toBeTruthy();
    expect(icon.todoWorkspace.checkSquare).not.toBe(icon.nullImg);
  });
});
