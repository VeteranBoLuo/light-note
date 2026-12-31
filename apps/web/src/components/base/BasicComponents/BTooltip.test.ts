import { createApp, defineComponent, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BTooltip from './BTooltip.vue';

describe('BTooltip 交互状态', () => {
  let app: ReturnType<typeof createApp> | null = null;
  let host: HTMLElement | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  });

  afterEach(() => {
    app?.unmount();
    host?.remove();
    document.querySelectorAll('.b-tooltip-popup').forEach((popup) => popup.remove());
    app = null;
    host = null;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function mountScrollTooltip(delay = 0, followCursor = false, shortcut?: string, placement?: 'top' | 'bottom') {
    host = document.createElement('div');
    document.body.append(host);
    app = createApp(
      defineComponent({
        components: { BTooltip },
        setup: () => ({ delay, followCursor, shortcut, placement }),
        template:
          '<div id="scroll-container"><BTooltip title="定位提示" :shortcut="shortcut" :delay="delay" :follow-cursor="followCursor" :placement="placement"><button>入口</button></BTooltip></div><div id="unrelated-panel"></div>',
      }),
    );
    app.mount(host);
    const trigger = host.querySelector('.b-tooltip-wrap') as HTMLElement;
    const popup = document.querySelector('.b-tooltip-popup') as HTMLElement;
    const container = host.querySelector('#scroll-container') as HTMLElement;
    const unrelated = host.querySelector('#unrelated-panel') as HTMLElement;
    return { trigger, popup, container, unrelated };
  }

  it('单独显示提示文字和快捷键', async () => {
    const { trigger, popup } = mountScrollTooltip(0, false, 'Ctrl + \\');
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(1);
    expect(popup.querySelector('span')?.textContent).toBe('定位提示');
    expect(popup.querySelector('kbd')?.textContent).toBe('Ctrl + \\');
    expect(popup.textContent).not.toContain('·');
  });

  it.each([false, true])('容器滚动立即关闭提示，重新悬停可恢复（跟随鼠标：%s）', async (followCursor) => {
    const { trigger, popup, container } = mountScrollTooltip(0, followCursor);
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(1);
    expect(popup.style.display).not.toBe('none');
    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    container.dispatchEvent(new Event('scroll'));
    await nextTick();
    expect(popup.style.display).toBe('none');
    expect(vi.getTimerCount()).toBe(0);

    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(1);
    expect(popup.style.display).not.toBe('none');
    // 外层祖先和直接滚动容器都应关闭提示。
    host!.dispatchEvent(new Event('scroll'));
    await nextTick();
    expect(popup.style.display).toBe('none');
  });

  it.each([false, true])('同一轮悬停后滚动取消等待显示（跟随鼠标：%s）', async (followCursor) => {
    const { trigger, popup, container } = mountScrollTooltip(1000, followCursor);
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    container.dispatchEvent(new Event('scroll'));
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(1200);
    expect(popup.style.display).toBe('none');

    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(popup.style.display).not.toBe('none');
  });

  it('页面滚动关闭提示，无关容器滚动不影响等待和已显示的提示', async () => {
    const { trigger, popup, unrelated } = mountScrollTooltip(1000);
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    unrelated.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(popup.style.display).not.toBe('none');
    unrelated.dispatchEvent(new Event('scroll'));
    await nextTick();
    expect(popup.style.display).not.toBe('none');
    document.dispatchEvent(new Event('scroll'));
    await nextTick();
    expect(popup.style.display).toBe('none');
  });

  it('指定下方时优先显示在入口下方，底部空间不足时翻到上方', async () => {
    const { trigger, popup } = mountScrollTooltip(0, false, undefined, 'bottom');
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 200, 26, 26));
    Object.defineProperty(popup, 'offsetHeight', { configurable: true, value: 28 });
    const height = vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(300);
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(1);
    expect(popup.style.top).toBe('232px');

    height.mockReturnValue(240);
    window.dispatchEvent(new Event('resize'));
    await nextTick();
    height.mockRestore();
    expect(popup.style.top).toBe('166px');
  });

  it('窗口尺寸变化仍重定位，关闭后停止定位', async () => {
    const { trigger, popup } = mountScrollTooltip();
    let top = 200;
    const measure = vi
      .spyOn(trigger, 'getBoundingClientRect')
      .mockImplementation(() => ({
        left: 100,
        top,
        bottom: top + 30,
        width: 60,
        height: 30,
        right: 160,
        x: 100,
        y: top,
        toJSON() {},
      }));
    Object.defineProperty(popup, 'offsetHeight', { configurable: true, value: 40 });
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(1);
    expect(popup.style.top).toBe('154px');
    top = 150;
    window.dispatchEvent(new Event('resize'));
    await nextTick();
    expect(popup.style.top).toBe('104px');
    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    await vi.advanceTimersByTimeAsync(151);
    measure.mockClear();
    window.dispatchEvent(new Event('resize'));
    expect(measure).not.toHaveBeenCalled();
  });

  it('等待期间离开或卸载时清理滚动监听和计时', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const { trigger } = mountScrollTooltip(1000);
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    const scrollHandler = add.mock.calls.find(([type]) => type === 'scroll')?.[1];
    expect(scrollHandler).toBeTypeOf('function');
    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    expect(remove).toHaveBeenCalledWith('scroll', scrollHandler, true);
    expect(vi.getTimerCount()).toBe(0);
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    remove.mockClear();
    app!.unmount();
    app = null;
    expect(remove).toHaveBeenCalledWith('scroll', scrollHandler, true);
    expect(vi.getTimerCount()).toBe(0);
    add.mockRestore();
    remove.mockRestore();
  });

  it('关闭时保留触发内容但不显示浮层，重新启用后可正常显示', async () => {
    const disabled = ref(true);
    host = document.createElement('div');
    document.body.append(host);
    app = createApp(
      defineComponent({
        components: { BTooltip },
        setup: () => ({ disabled }),
        template: '<BTooltip title="领取构成" :disabled="disabled"><button id="claim">领取</button></BTooltip>',
      }),
    );
    app.mount(host);

    const trigger = host.querySelector('.b-tooltip-wrap') as HTMLElement;
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    vi.runAllTimers();
    await nextTick();
    expect(document.querySelector<HTMLElement>('.b-tooltip-popup')?.style.display).toBe('none');

    disabled.value = false;
    await nextTick();
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    vi.runAllTimers();
    await nextTick();
    expect(document.querySelector<HTMLElement>('.b-tooltip-popup')?.style.display).not.toBe('none');
  });

  it('点击触发内容后立即收起，并在指针离开前不重新遮挡目标名称', async () => {
    host = document.createElement('div');
    document.body.append(host);
    app = createApp(
      defineComponent({
        components: { BTooltip },
        template: '<BTooltip title="更多入口"><button id="more">更多</button></BTooltip>',
      }),
    );
    app.mount(host);

    const trigger = host.querySelector('.b-tooltip-wrap') as HTMLElement;
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    vi.runAllTimers();
    await nextTick();
    const popup = document.querySelector<HTMLElement>('.b-tooltip-popup');
    expect(popup?.style.display).not.toBe('none');

    host.querySelector<HTMLButtonElement>('#more')?.click();
    await nextTick();
    expect(popup?.style.display).toBe('none');

    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    vi.runAllTimers();
    await nextTick();
    expect(popup?.style.display).toBe('none');

    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    vi.runAllTimers();
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    vi.runAllTimers();
    await nextTick();
    expect(popup?.style.display).not.toBe('none');
  });

  function mountCursorTooltip() {
    host = document.createElement('div');
    document.body.append(host);
    app = createApp(
      defineComponent({
        components: { BTooltip },
        template: '<BTooltip title="调整宽度" follow-cursor :delay="1000"><button>拖动</button></BTooltip>',
      }),
    );
    app.mount(host);
    const trigger = host.querySelector('.b-tooltip-wrap') as HTMLElement;
    const popup = document.querySelector('.b-tooltip-popup') as HTMLElement;
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1280 });
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 800 });
    Object.defineProperty(popup, 'offsetWidth', { configurable: true, value: 200 });
    Object.defineProperty(popup, 'offsetHeight', { configurable: true, value: 40 });
    return { trigger, popup };
  }

  it('等待 1 秒后使用最新鼠标位置，显示后持续跟随', async () => {
    const { trigger, popup } = mountCursorTooltip();
    trigger.dispatchEvent(new MouseEvent('mouseenter', { clientX: 100, clientY: 100 }));
    await vi.advanceTimersByTimeAsync(999);
    expect(popup.style.display).toBe('none');
    trigger.dispatchEvent(new MouseEvent('mousemove', { clientX: 300, clientY: 250 }));
    await vi.advanceTimersByTimeAsync(1);
    expect(popup.style.display).not.toBe('none');
    expect(popup.style.left).toBe('312px');
    expect(popup.style.top).toBe('262px');
    trigger.dispatchEvent(new MouseEvent('mousemove', { clientX: 400, clientY: 350 }));
    await nextTick();
    expect(popup.style.left).toBe('412px');
    expect(popup.style.top).toBe('362px');
  });

  it('在右下边缘翻转并保持在视口内', async () => {
    const { trigger, popup } = mountCursorTooltip();
    trigger.dispatchEvent(new MouseEvent('mouseenter', { clientX: 1278, clientY: 798 }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(parseFloat(popup.style.left)).toBeCloseTo(1278 - 12 - 200);
    expect(parseFloat(popup.style.top)).toBeCloseTo(798 - 12 - 40);
  });

  it('离开取消等待；按下立即关闭，拖动经过时不重新显示', async () => {
    const { trigger, popup } = mountCursorTooltip();
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(500);
    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(popup.style.display).toBe('none');
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(1000);
    trigger.querySelector('button')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, buttons: 1 }));
    await nextTick();
    expect(popup.style.display).toBe('none');
    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    trigger.dispatchEvent(new MouseEvent('mouseenter', { buttons: 1 }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(popup.style.display).toBe('none');
    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(popup.style.display).not.toBe('none');
  });
});
