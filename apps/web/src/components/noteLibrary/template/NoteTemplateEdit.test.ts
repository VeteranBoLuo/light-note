import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import zhCN from '@/i18n/locales/zh-CN';
import type { NoteTemplateWritePayload } from '@/types/noteTemplate';

vi.mock('./NoteTemplateContentEditor.vue', () => ({
  default: {
    props: ['content'],
    emits: ['update:content'],
    template: '<textarea :value="content" @input="$emit(\'update:content\', $event.target.value)" />',
  },
}));
const { default: NoteTemplateEdit } = await import('./NoteTemplateEdit.vue');

describe('模板编辑字段与提交', () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => {
    cleanup?.();
    document.body.innerHTML = '';
  });

  function mountEditor(existing = false, saving = false) {
    const host = document.createElement('div');
    document.body.append(host);
    const save = vi.fn<(payload: NoteTemplateWritePayload) => void>();
    const dirty = vi.fn();
    const app = createApp({
      render: () =>
        h(NoteTemplateEdit, {
          template: existing
            ? {
                id: 'fixture',
                name: '周报',
                titleTemplate: '周报 · {{date}}',
                description: '已有描述',
                type: 'markdown',
                content: '# 内容',
                revision: 2,
              }
            : null,
          saving,
          onSave: save,
          onDirtyChange: dirty,
        }),
    });
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
    app.mount(host);
    cleanup = () => app.unmount();
    return { host, save, dirty };
  }

  it('空描述可展开并获得焦点，展开本身不产生未保存修改', async () => {
    const { host, dirty, save } = mountEditor();
    expect(host.querySelectorAll('input')).toHaveLength(2);
    const add = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('添加描述'))!;
    add.click();
    await nextTick();
    const inputs = host.querySelectorAll('input');
    expect(inputs).toHaveLength(3);
    expect(document.activeElement).toBe(inputs[2]);
    expect(dirty.mock.calls.flat()).not.toContain(true);
    for (const [input, value] of [
      [inputs[0], ' 新模板 '],
      [inputs[1], '记录 · {{date}}'],
      [inputs[2], ' 新描述 '],
    ] as const) {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await nextTick();
    host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(save).toHaveBeenCalledWith({
      name: '新模板',
      titleTemplate: '记录 · {{date}}',
      description: '新描述',
      type: 'html',
      content: '',
    });
    expect(dirty).toHaveBeenLastCalledWith(true);
  });

  it('已有描述直接可编辑，默认标题与格式随提交保留', async () => {
    const { host, save } = mountEditor(true);
    expect([...host.querySelectorAll('input')].map((i) => i.value)).toEqual(['周报', '周报 · {{date}}', '已有描述']);
    expect(host.textContent).not.toContain('添加描述');
    host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await nextTick();
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        titleTemplate: '周报 · {{date}}',
        description: '已有描述',
        type: 'markdown',
        content: '# 内容',
      }),
    );
  });

  it('保存中阻止重复提交，并禁用取消按钮', async () => {
    const { host, save } = mountEditor(true, true);
    expect(
      [...host.querySelectorAll<HTMLButtonElement>('button')]
        .filter((b) => b.textContent?.includes('取消'))
        .every((b) => b.disabled),
    ).toBe(true);
    host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await nextTick();
    expect(save).not.toHaveBeenCalled();
  });
});
