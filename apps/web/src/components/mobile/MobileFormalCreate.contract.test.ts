import { createApp, h, nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';
import { mobileCreateAction } from '@/utils/mobileResourceHubActions';
import icon from '@/config/icon';
import FormalNoteCreateModal from '@/components/noteLibrary/library/FormalNoteCreateModal.vue';

vi.mock('@/http/request', () => ({ apiBasePost: vi.fn().mockResolvedValue({ status: 200, data: [] }) }));
vi.mock('@/composables/useGuestGuard', () => ({ blockGuestWrite: () => false }));
vi.mock('@/components/noteLibrary/library/NewNotePickerModal.vue', () => ({
  default: {
    template: `<div>
      <button v-for="type in ['html','markdown','drawing']" :class="type" @click="$emit('selectBlank', type)" />
      <button class="builtin" @click="$emit('selectBuiltin', { key: 'daily', type: 'markdown' })" />
      <button class="mine" @click="$emit('selectMine', { id: 'mine', type: 'html' })" />
      <button class="manage" @click="$emit('manage')" />
      <button class="cancel" @click="$emit('update:visible', false)" />
    </div>`,
  },
}));

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function mount() {
  const host = document.createElement('div');
  const navigate = vi.fn();
  const cancel = vi.fn();
  const app = createApp({ render: () => h(FormalNoteCreateModal, { visible: true, onNavigate: navigate, onCancel: cancel }) });
  app.mount(host);
  cleanup = () => {
    app.unmount();
    localStorage.removeItem('note-template-recent-usage');
  };
  return { navigate, cancel, click: (name: string) => host.querySelector<HTMLButtonElement>('.' + name)!.click() };
}

describe('正式创建与快速添加的职责边界', () => {
  it.each([
    ['html', { type: 'html' }],
    ['markdown', { type: 'markdown' }],
    ['drawing', { type: 'drawing' }],
    ['builtin', { type: 'markdown', builtin: 'daily' }],
    ['mine', { type: 'html', templateId: 'mine' }],
  ] as const)('选择 %s 独立创建笔记，不带入快速草稿或目录', async (mode, query) => {
    const { navigate, click } = mount();
    await nextTick();
    click(mode);
    expect(navigate).toHaveBeenCalledWith({ path: '/noteLibrary/add', query });
  });

  it('取消后不跳转，管理模板保留独立入口', () => {
    const { navigate, cancel, click } = mount();
    click('cancel');
    expect(cancel).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
    click('manage');
    expect(navigate).toHaveBeenCalledWith({ path: '/noteLibrary/templates' });
  });

  it('各模块创建操作都提供明确名称、说明和有效图标', () => {
    const { t } = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }).global;
    for (const kind of ['bookmark', 'note', 'file', 'tag', 'todo'] as const) {
      const action = mobileCreateAction(t, kind);
      expect(action.primary).toBe(true);
      expect(action.label).not.toContain('.');
      expect(action.description).not.toContain('createHub.');
      expect(action.icon).toBeTruthy();
      expect(action.icon).not.toBe(icon.nullImg);
    }
    expect(icon.ai.sourceExternal).toBeTruthy();
    expect(icon.ai.sourceExternal).not.toBe(icon.nullImg);
  });
});
