import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareRevealedHover } from '@/utils/revealedHover';
import BPopover from './BPopover.vue';
import BSelect from './BSelect.vue';
import { createI18n } from 'vue-i18n';

class ResizeObserverStub {
  observe() {}
  disconnect() {}
}

describe('BPopover 键盘关闭', () => {
  const mounted: Array<{ app: ReturnType<typeof createApp>; host: HTMLElement }> = [];

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  });

  afterEach(() => {
    mounted.splice(0).forEach(({ app, host }) => {
      app.unmount();
      host.remove();
    });
    document.querySelectorAll('.b-popover-panel').forEach((panel) => panel.remove());
    vi.unstubAllGlobals();
  });

  function mountPopover(id: string, destroyOnClose = true) {
    const host = document.createElement('div');
    document.body.append(host);
    const App = defineComponent({
      components: { BPopover },
      setup() {
        return { open: ref(false), id, destroyOnClose };
      },
      template: `
        <BPopover v-model:open="open" :destroy-on-close="destroyOnClose" trigger="click" class="external-popover" data-testid="popover-trigger">
          <button :id="id + '-trigger'" type="button">打开</button>
          <template #content><button :id="id + '-content'" type="button">内容</button></template>
        </BPopover>
      `,
    });
    const app = createApp(App);
    app.mount(host);
    mounted.push({ app, host });
    return host;
  }

  async function waitForLeaveTransition() {
    await new Promise((resolve) => setTimeout(resolve, 180));
    await nextTick();
  }

  it('把外部属性透传给可见触发器而不是 Teleport 根节点', () => {
    const host = mountPopover('attrs');
    const trigger = host.querySelector<HTMLElement>('.b-popover-trigger');

    expect(trigger?.classList.contains('external-popover')).toBe(true);
    expect(trigger?.dataset.testid).toBe('popover-trigger');
  });

  it('按 Escape 关闭浮层、阻止事件穿透并把焦点还给触发按钮', async () => {
    const host = mountPopover('single');
    const trigger = host.querySelector('#single-trigger') as HTMLButtonElement;
    trigger.click();
    await nextTick();
    const content = document.querySelector('#single-content') as HTMLButtonElement;
    content.focus();
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' });

    expect(content.dispatchEvent(event)).toBe(false);
    await waitForLeaveTransition();

    expect(document.querySelector('#single-content')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it.each(['single', 'multiple'] as const)('内部 %s 选择器先消费 Escape，再允许关闭外层', async (mode) => {
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      render: () =>
        h(
          BPopover,
          { trigger: 'click' },
          {
            default: () => h('button', { id: 'nested-trigger' }, 'Open'),
            content: () => h(BSelect, { mode, showSearch: true, options: [{ label: 'One', value: 'one' }] }),
          },
        ),
    });
    app.use(
      createI18n({
        legacy: false,
        locale: 'en',
        messages: { en: { common: { pleaseSelect: 'Select', searchPlaceholder: 'Search' } } },
      }),
    );
    app.mount(host);
    mounted.push({ app, host });
    host.querySelector<HTMLButtonElement>('button')!.click();
    await nextTick();
    const trigger = document.querySelector<HTMLElement>('.select-trigger')!;
    trigger.click();
    await nextTick();
    const input = document.querySelector<HTMLInputElement>(
      mode === 'multiple' ? '.select-search-input' : '.select-search-inline',
    )!;
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await waitForLeaveTransition();
    expect(document.querySelector('.b-popover-panel')).not.toBeNull();
    expect(document.querySelector<HTMLElement>('.select-dropdown')!.style.display).toBe('none');
    trigger.focus();
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await waitForLeaveTransition();
    expect(document.querySelector('.b-popover-panel')).toBeNull();
    expect(document.activeElement).toBe(host.querySelector('#nested-trigger'));
  });

  it('同时存在多个浮层时一次 Escape 只关闭最上层', async () => {
    const firstHost = mountPopover('first');
    const secondHost = mountPopover('second');
    const firstTrigger = firstHost.querySelector('#first-trigger') as HTMLButtonElement;
    const secondTrigger = secondHost.querySelector('#second-trigger') as HTMLButtonElement;
    firstTrigger.click();
    secondTrigger.click();
    await nextTick();

    const secondContent = document.querySelector('#second-content') as HTMLButtonElement;
    secondContent.focus();
    secondContent.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' }));
    await waitForLeaveTransition();

    expect(document.querySelector('#second-content')).toBeNull();
    expect(document.querySelector('#first-content')).toBeTruthy();
    expect(document.activeElement).toBe(secondTrigger);
  });

  it('保留已关闭的面板内容，同时让 Escape 关闭仍打开的面板', async () => {
    const first = mountPopover('active').querySelector<HTMLButtonElement>('button')!;
    const second = mountPopover('retained', false).querySelector<HTMLButtonElement>('button')!;
    expect(document.querySelector('#retained-content')).toBeNull();
    first.click();
    second.click();
    await nextTick();
    const retainedContent = document.querySelector('#retained-content')!;
    second.click();
    await nextTick();

    expect(retainedContent.closest('.b-popover-panel')?.hasAttribute('hidden')).toBe(true);
    first.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' }));
    await waitForLeaveTransition();
    expect(document.querySelector('#active-content')).toBeNull();
    second.click();
    await nextTick();
    expect(document.querySelector('#retained-content')).toBe(retainedContent);
    expect(retainedContent.closest('.b-popover-panel')?.hasAttribute('hidden')).toBe(false);
  });

  it('触发器随抽屉动画移动时持续校正位置，后续新动画也会重新开始跟踪', async () => {
    const host = mountPopover('moving');
    const trigger = host.querySelector<HTMLElement>('.b-popover-trigger')!;
    let left = 120;
    vi.spyOn(trigger, 'getBoundingClientRect').mockImplementation(
      () =>
        ({
          left,
          right: left + 1,
          top: 80,
          bottom: 100,
          width: 1,
          height: 20,
        }) as DOMRect,
    );

    (host.querySelector('#moving-trigger') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 40));
    left = 240;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((document.querySelector('#moving-content')?.parentElement as HTMLElement).style.left).toBe('240px');

    // 初始稳定跟踪结束后，新的祖先 transition 仍会唤醒定位。
    await new Promise((resolve) => setTimeout(resolve, 180));
    left = 360;
    host.dispatchEvent(new Event('transitionstart', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect((document.querySelector('#moving-content')?.parentElement as HTMLElement).style.left).toBe('360px');

    // 手动锚点（例如 textarea 内 @）会直接改触发器 style；没有 transition 也必须重新定位。
    await new Promise((resolve) => setTimeout(resolve, 180));
    left = 420;
    trigger.style.left = '12px';
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect((document.querySelector('#moving-content')?.parentElement as HTMLElement).style.left).toBe('420px');
  });
  it.each(['leave', 'click'])(
    'blocks only the revealed trigger until %s, without delaying other hover menus',
    async (resume) => {
      const host = document.createElement('div');
      const overlay = document.createElement('div');
      document.body.append(host, overlay);
      const app = createApp({
        render: () =>
          h(
            'div',
            ['profile', 'other'].map((id) =>
              h(
                BPopover,
                { trigger: 'hover', 'data-hover-id': id },
                {
                  default: () => h('button', id),
                  content: () => h('div', { id: `hover-${id}` }, id),
                },
              ),
            ),
          ),
      });
      app.mount(host);
      mounted.push({ app, host });
      await nextTick();
      const trigger = host.querySelector<HTMLElement>('[data-hover-id="profile"]')!;
      const other = host.querySelector<HTMLElement>('[data-hover-id="other"]')!;
      const hit = vi.fn().mockReturnValue(overlay);
      const original = document.elementFromPoint;
      document.elementFromPoint = hit;
      const move = new MouseEvent('pointermove', { clientX: 20, clientY: 20, bubbles: true });
      Object.defineProperty(move, 'pointerType', { value: 'mouse' });
      overlay.dispatchEvent(move);
      const restore = prepareRevealedHover(overlay);
      overlay.remove();
      hit.mockReturnValue(trigger);
      restore?.();
      try {
        trigger.dispatchEvent(new MouseEvent('mouseenter'));
        await nextTick();
        expect(document.querySelector('#hover-profile')).toBeNull();
        // No clock changes: unrelated entries remain immediately usable.
        other.dispatchEvent(new MouseEvent('mouseenter'));
        await nextTick();
        expect(document.querySelector('#hover-other')).not.toBeNull();
        trigger.dispatchEvent(new MouseEvent('mouseenter'));
        await nextTick();
        expect(document.querySelector('#hover-profile')).toBeNull();
        if (resume === 'click') trigger.querySelector('button')!.click();
        else {
          trigger.dispatchEvent(new MouseEvent('mouseleave'));
          trigger.dispatchEvent(new MouseEvent('mouseenter'));
        }
        await nextTick();
        expect(document.querySelector('#hover-profile')).not.toBeNull();
      } finally {
        document.elementFromPoint = original;
        overlay.remove();
      }
    },
  );
});
