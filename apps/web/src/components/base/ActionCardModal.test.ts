import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h } from 'vue';

vi.mock('@/components/base/BasicComponents/BModal/BModalSheet.vue', () => ({
  default: { props: ['visible', 'title'], template: '<section v-if="visible" :aria-label="title"><slot /></section>' },
}));

const { default: ActionCardModal } = await import('./ActionCardModal.vue');

describe('ActionCardModal', () => {
  let cleanup: (() => void) | null = null;

  afterEach(() => {
    cleanup?.();
    cleanup = null;
    document.body.innerHTML = '';
  });

  it('卡片是可聚焦的按钮，点击只执行对应操作', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const exportHtml = vi.fn();
    const importHtml = vi.fn();
    const app = createApp({
      render: () =>
        h(ActionCardModal, {
          visible: true,
          title: '导入导出',
          note: '互相迁移请选择 HTML',
          sections: [
            { key: 'export', title: '导出', actions: [{ key: 'a', label: '导出 HTML', description: '通用格式', onClick: exportHtml }] },
            { key: 'import', title: '导入', actions: [{ key: 'b', label: '导入 HTML', description: '从浏览器导入', onClick: importHtml }] },
          ],
        }),
    });
    app.mount(host);
    cleanup = () => app.unmount();

    const cards = [...host.querySelectorAll<HTMLButtonElement>('button')];
    expect(cards.map((card) => card.querySelector('strong')?.textContent)).toEqual(['导出 HTML', '导入 HTML']);
    cards[1].click();
    expect(importHtml).toHaveBeenCalledOnce();
    expect(exportHtml).not.toHaveBeenCalled();
    expect(host.textContent).toContain('互相迁移请选择 HTML');
  });
});
