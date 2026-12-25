import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import zhCN from '@/i18n/locales/zh-CN';

const mocks = vi.hoisted(() => ({
  apiBasePost: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock('@/http/request', () => ({ apiBasePost: mocks.apiBasePost }));
vi.mock('@/store', () => ({ bookmarkStore: () => ({ isMobile: false }) }));
vi.mock('@/api/noteTreeTelemetry', () => ({ recordNoteTreeProductEvent: vi.fn() }));
vi.mock('@/utils/noteShareExposure', () => ({ requestNoteShareExposureConfirmation: () => false }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: mocks.success, error: mocks.error },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { name: 'SvgIconStub', template: '<i aria-hidden="true" />' },
}));
vi.mock('@/components/base/BasicComponents/BModal/BModalSheet.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'BModalSheetStub',
      props: { visible: Boolean, title: String },
      setup(props, { slots }) {
        return () =>
          props.visible
            ? h('section', { class: 'modal-stub' }, [h('h2', props.title), slots.default?.(), slots.footer?.()])
            : null;
      },
    }),
  };
});

import NoteMoveModal from './NoteMoveModal.vue';


const row = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll<HTMLElement>('.tree-picker__row')].find((item) => item.textContent?.includes(text))!;
const target = (host: HTMLElement, text: string) => row(host, text).querySelector<HTMLElement>('.tree-picker__target')!;
const primary = (host: HTMLElement) => host.querySelector<HTMLButtonElement>('.b-modal-actions .primary_btn')!;

async function flushUi() {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
}

describe('NoteMoveModal', () => {
  let cleanup: (() => void) | null = null;

  beforeEach(() => {
    mocks.apiBasePost.mockReset();
    mocks.success.mockReset();
    mocks.error.mockReset();
  });

  afterEach(() => {
    cleanup?.();
    cleanup = null;
    document.body.innerHTML = '';
  });

  async function mountModal() {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const visible = ref(true);
    const moved = vi.fn();
    const app = createApp(
      defineComponent({
        setup() {
          return () =>
            h(NoteMoveModal, {
              visible: visible.value,
              'onUpdate:visible': (value: boolean) => (visible.value = value),
              note: { id: 'moving', parentId: 'source-parent', title: '待移动页面' },
              onMoved: moved,
            });
        },
      }),
    );
    app.use(createPinia());
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
    app.directive('auto-scrollbar', {});
    app.mount(host);
    cleanup = () => app.unmount();
    await flushUi();
    return { host, visible, moved };
  }

  it('可把单篇页面放到目标页面前面，并发送同级父目录与 nextId 锚点', async () => {
    mocks.apiBasePost.mockImplementation(async (url: string, body: any) => {
      if (url === '/api/note/queryNoteTree') {
        return {
          status: 200,
          data: {
            maxDepth: 8,
            items: [
              {
                id: 'source-parent',
                parentId: null,
                title: '原目录',
                childCount: 1,
                hasChildren: true,
                isTop: false,
                sort: 0,
                children: [
                  {
                    id: 'moving',
                    parentId: 'source-parent',
                    title: '待移动页面',
                    childCount: 0,
                    hasChildren: false,
                    isTop: false,
                    sort: 0,
                  },
                ],
              },
              {
                id: 'target',
                parentId: null,
                title: '目标页面',
                childCount: 0,
                hasChildren: false,
                isTop: false,
                sort: 1,
              },
            ],
          },
        };
      }
      expect(url).toBe('/api/note/moveNoteNode');
      expect(body).toEqual({
        id: 'moving',
        parentId: null,
        previousId: null,
        nextId: 'target',
      });
      return { status: 200, data: { id: 'moving', parentId: null } };
    });

    const { host, visible, moved } = await mountModal();
    // 打开时没有默认目标；展开到当前位置，自己和当前父级都不能重复选。
    expect(host.querySelector('h2')?.textContent).toBe('移动「待移动页面」');
    expect(primary(host).disabled).toBe(true);
    expect(row(host, '原目录').textContent).toContain('当前位置');
    expect(row(host, '待移动页面').textContent).toContain('正在移动');

    target(host, '目标页面').click();
    await nextTick();
    expect(host.querySelector('.tree-destination')?.textContent).toContain('笔记库 / 目标页面');
    [...host.querySelectorAll<HTMLElement>('.tree-destination [role="radio"]')]
      .find((button) => button.textContent?.includes('放在前面'))!
      .click();
    await nextTick();
    expect(host.querySelector('.tree-destination')?.textContent).toContain('排在「目标页面」前面');
    primary(host).click();
    await flushUi();

    expect(moved).toHaveBeenCalledWith({ id: 'moving', parentId: null });
    expect(mocks.success).toHaveBeenCalledWith('已插到“目标页面”前面');
    expect(visible.value).toBe(false);
  });

  it('当前父级只能放在前后，笔记库顶层可以直接移入', async () => {
    mocks.apiBasePost.mockResolvedValueOnce({
      status: 200,
      data: {
        maxDepth: 8,
        items: [
          { id: 'source-parent', parentId: null, title: '原目录', childCount: 1, isTop: false, sort: 0, children: [
            { id: 'moving', parentId: 'source-parent', title: '待移动页面', childCount: 0, isTop: false, sort: 0 },
          ] },
        ],
      },
    });
    const { host } = await mountModal();
    target(host, '原目录').click();
    await nextTick();
    const radios = [...host.querySelectorAll<HTMLButtonElement>('.tree-destination [role="radio"]')];
    expect(radios.map((item) => item.disabled || item.getAttribute('aria-disabled') === 'true')).toEqual([true, false, false]);

    target(host, '笔记库').click();
    await nextTick();
    expect(host.querySelector('.tree-destination [role="radio"]')).toBeNull();
    mocks.apiBasePost.mockResolvedValueOnce({ status: 200, data: {} });
    primary(host).click();
    await flushUi();
    expect(mocks.apiBasePost).toHaveBeenLastCalledWith(
      '/api/note/moveNoteNode',
      { id: 'moving', parentId: null, previousId: null, nextId: null },
      { silent: true },
    );
  });

  it('目录加载失败时说明原因并可重试', async () => {
    mocks.apiBasePost.mockResolvedValueOnce({ status: 500, msg: '网络异常' });
    const { host } = await mountModal();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('网络异常');
    expect(primary(host).disabled).toBe(true);
    mocks.apiBasePost.mockResolvedValueOnce({ status: 200, data: { maxDepth: 8, items: [] } });
    host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    await flushUi();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(row(host, '笔记库')).toBeTruthy();
  });
});
