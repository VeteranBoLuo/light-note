import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import BActionMenu from './BActionMenu.vue';
import { applyUiDensity } from '@/composables/useUiDensity';

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  applyUiDensity('medium');
  document.querySelectorAll('.b-action-menu-panel').forEach((panel) => panel.remove());
  vi.clearAllTimers();
  vi.useRealTimers();
});

function mountMenu(overrides: Record<string, unknown> = {}, slots: Record<string, (...args: any[]) => any> = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const props = reactive({
    items: [
      { key: 'rename', label: '重命名' },
      { key: 'divider', divider: true },
      { key: 'delete', label: '删除', danger: true },
    ],
    triggers: ['hover', 'contextmenu'],
    openDelay: 100,
    closeDelay: 80,
    disabled: false,
    ...overrides,
  });
  let menuApi: { close: () => void } | null = null;
  const onSelect = vi.fn();
  const onOpenChange = vi.fn();
  const app = createApp({
    setup() {
      return () =>
        h(
          BActionMenu,
          {
            ...props,
            onSelect,
            onOpenChange,
            ref: (value: any) => {
              menuApi = value;
            },
          },
          { default: () => h('div', { class: 'test-row' }, '标签'), ...slots },
        );
    },
  });
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return {
    close: () => menuApi?.close(),
    host,
    props,
    onSelect,
    onOpenChange,
    anchor: host.querySelector<HTMLElement>('.b-action-menu-anchor')!,
  };
}

async function advance(ms: number) {
  vi.advanceTimersByTime(ms);
  await nextTick();
  await nextTick();
}

describe('BActionMenu', () => {
  it('忽略旁边面板的滚动，菜单所在列表滚动时仍关闭', async () => {
    const { anchor, host } = mountMenu({ triggers: ['contextmenu'], ignoreUnrelatedScroll: true });
    const otherPanel = document.createElement('div');
    host.append(otherPanel);
    anchor.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await nextTick();
    otherPanel.dispatchEvent(new Event('scroll'));
    expect(anchor.getAttribute('aria-expanded')).toBe('true');
    host.dispatchEvent(new Event('scroll'));
    await nextTick();
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
  });
  it('已打开的数字宽度菜单随密度变化，恢复标准后保持原宽度', async () => {
    const { anchor } = mountMenu({ width: 208, triggers: ['click'] });
    anchor.click();
    await nextTick();
    const panel = document.querySelector<HTMLElement>('.b-action-menu-panel')!;
    expect(panel.style.width).toBe('208px');
    applyUiDensity('small');
    await nextTick();
    expect(panel.style.width).toBe('187px');
    applyUiDensity('large');
    await nextTick();
    expect(panel.style.width).toBe('229px');
    applyUiDensity('medium');
    await nextTick();
    expect(panel.style.width).toBe('208px');
  });
  it('调用方提供的 CSS 宽度不重复转换', async () => {
    applyUiDensity('small');
    const { anchor } = mountMenu({ width: '320px', triggers: ['click'] });
    anchor.click();
    await nextTick();
    expect(document.querySelector<HTMLElement>('.b-action-menu-panel')!.style.width).toBe('320px');
  });
  it('调用方切换同一资源的菜单入口时可关闭已打开的右键菜单', async () => {
    const { anchor, close, onOpenChange } = mountMenu({ triggers: ['contextmenu'] });
    anchor.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await nextTick();
    expect(document.querySelector('.b-action-menu-panel')).not.toBeNull();
    close();
    await nextTick();
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
    expect(onOpenChange).toHaveBeenLastCalledWith(false, 'contextmenu');
  });
  it('自定义节点与默认节点共同支持键盘导航，自定义操作可关闭菜单', async () => {
    const { anchor, onOpenChange, onSelect } = mountMenu(
      { triggers: ['click'] },
      {
        'item-rename': ({ item, close }) =>
          h('div', { role: 'group' }, [
            h('button', { disabled: true }, '不可选'),
            h('button', { class: 'custom-option', onClick: close }, item.label),
          ]),
      },
    );
    anchor.click();
    await nextTick();
    const panel = document.querySelector<HTMLElement>('.b-action-menu-panel')!;
    const custom = panel.querySelector<HTMLButtonElement>('.custom-option')!;
    custom.focus();
    custom.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement?.textContent).toContain('删除');
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(document.activeElement).toBe(custom);
    custom.click();
    await nextTick();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, 'click');
    expect(onSelect).not.toHaveBeenCalled();
  });
  it('整行悬浮达到延迟后打开，移入菜单时保持打开并返回触发来源', async () => {
    vi.useFakeTimers();
    const { anchor, onSelect, onOpenChange } = mountMenu();

    anchor.dispatchEvent(new MouseEvent('mouseenter'));
    await advance(99);
    expect(document.querySelector('.b-action-menu-panel')).toBeNull();

    await advance(1);
    const panel = document.querySelector<HTMLElement>('.b-action-menu-panel:not(.b-action-menu-leave-active)');
    expect(panel?.dataset.source).toBe('hover');
    expect(onOpenChange).toHaveBeenCalledWith(true, 'hover');

    anchor.dispatchEvent(new MouseEvent('mouseleave'));
    panel?.dispatchEvent(new MouseEvent('mouseenter'));
    await advance(100);
    expect(document.querySelector('.b-action-menu-panel:not(.b-action-menu-leave-active)')).not.toBeNull();

    panel?.querySelector<HTMLButtonElement>('button')?.click();
    await nextTick();
    expect(onSelect).toHaveBeenCalledWith('rename', 'hover');
  });

  it('禁用时立即收起，并阻止拖拽期间再次打开', async () => {
    vi.useFakeTimers();
    const { anchor, props, onOpenChange } = mountMenu();

    anchor.dispatchEvent(new MouseEvent('mouseenter'));
    await advance(100);
    expect(document.querySelector('.b-action-menu-panel:not(.b-action-menu-leave-active)')).not.toBeNull();

    props.disabled = true;
    await nextTick();
    expect(document.querySelector('.b-action-menu-panel:not(.b-action-menu-leave-active)')).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, 'hover');

    anchor.dispatchEvent(new MouseEvent('mouseenter'));
    await advance(120);
    expect(document.querySelector('.b-action-menu-panel:not(.b-action-menu-leave-active)')).toBeNull();
  });

  it('保留右键触发，阻止浏览器默认菜单并返回右键来源', async () => {
    const { anchor, onSelect } = mountMenu();
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 120,
      clientY: 80,
    });

    anchor.dispatchEvent(event);
    await nextTick();
    await nextTick();

    expect(event.defaultPrevented).toBe(true);
    const panel = document.querySelector<HTMLElement>('.b-action-menu-panel:not(.b-action-menu-leave-active)');
    expect(panel?.dataset.source).toBe('contextmenu');
    panel?.querySelectorAll<HTMLButtonElement>('.b-action-menu__item')[1]?.click();
    await nextTick();
    expect(onSelect).toHaveBeenCalledWith('delete', 'contextmenu');
  });

  it('点击菜单浮层高于抽屉，并标记为抽屉内部的外置交互层', async () => {
    const { anchor, onSelect } = mountMenu({ triggers: ['click'], zIndex: 800 });

    anchor.click();
    await nextTick();
    await nextTick();

    const panel = document.querySelector<HTMLElement>('.b-action-menu-panel:not(.b-action-menu-leave-active)');
    expect(panel?.style.zIndex).toBe('800');
    expect(panel?.hasAttribute('data-drawer-keep-open')).toBe(true);
    panel?.querySelector<HTMLButtonElement>('.b-action-menu__item')?.click();
    expect(onSelect).toHaveBeenCalledWith('rename', 'click');
  });

  it('支持 Shift+F10 打开、方向键切换和 Escape 关闭', async () => {
    const { anchor } = mountMenu();

    anchor.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }));
    await nextTick();
    await nextTick();

    const buttons = document
      .querySelector<HTMLElement>('.b-action-menu-panel:not(.b-action-menu-leave-active)')!
      .querySelectorAll<HTMLButtonElement>('.b-action-menu__item');
    expect(document.activeElement).toBe(buttons[0]);
    buttons[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(buttons[1]);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await nextTick();
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
  });
});
