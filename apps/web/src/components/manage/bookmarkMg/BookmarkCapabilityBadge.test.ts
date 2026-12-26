import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h } from 'vue';

vi.mock('@/http/request', () => ({ apiBasePost: vi.fn() }));
vi.mock('@/store', () => ({ useUserStore: vi.fn() }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, te: () => true }) }));
vi.mock('@/components/base/BasicComponents/BTooltip.vue', () => ({
  default: { template: '<span><slot /></span>' },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { template: '<span />' },
}));

const { default: BookmarkCapabilityBadge } = await import('./BookmarkCapabilityBadge.vue');

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('BookmarkCapabilityBadge 交互契约', () => {
  it.each([
    [{ hasSnapshot: true }, 'bookmarkMg.readBody'],
    [{ hasSnapshot: true, hasSummary: true }, 'bookmarkMg.readBothHint'],
    [{ archiveStatus: 'failed' as const }, 'bookmarkMg.badgeArchiveFailed'],
    [{ archiveStatus: 'pending' as const }, 'bookmarkMg.archiveState_pending'],
  ] as const)('图标模式隐藏文案，同时为 %o 保留明确的无障碍名称', (state, label) => {
    const host = document.createElement('div');
    const app = createApp(() => h(BookmarkCapabilityBadge, {
      bookmark: { id: '1', name: '示例', url: 'https://example.com', ...state },
      compact: true,
    }));
    app.mount(host);
    cleanup = () => app.unmount();
    const trigger = host.querySelector('button');
    expect(trigger?.textContent).toBe('');
    expect(trigger?.getAttribute('aria-label')).toContain(label);
  });

  it.each([
    [{}, 'addArchive', 'addArchive'],
    [{ archiveStatus: 'pending' as const }, 'reading', 'archiveState_pending'],
    [{ hasSnapshot: true }, 'readBody', 'readBody'],
    [{ hasSnapshot: true, hasSummary: true }, 'readBoth', 'readBothHint'],
    [{ archiveStatus: 'failed' as const }, 'badgeArchiveFailed', 'badgeArchiveFailed'],
    [{ archiveStatus: 'failed' as const, hasSnapshot: true }, 'updateFailedShort', 'badgeUpdateFailed'],
  ] as const)('表格为 %o 提供对应的唯一存档入口', (state, label, hint) => {
    const host = document.createElement('div');
    const onClick = vi.fn();
    const app = createApp(() => h(BookmarkCapabilityBadge, {
      bookmark: { id: '1', name: '示例', url: 'https://example.com', ...state },
      table: true,
      onClick,
    }));
    app.mount(host);
    cleanup = () => app.unmount();
    const trigger = host.querySelector('button');
    expect(trigger?.textContent).toBe('bookmarkMg.' + label);
    expect(trigger?.getAttribute('aria-label')).toContain('bookmarkMg.' + hint);
    trigger?.click();
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('鼠标与键盘激活都向 click 监听器传递真实事件', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const onClick = vi.fn();
    const app = createApp({
      render: () =>
        h(BookmarkCapabilityBadge, {
          bookmark: { id: '1', name: '示例', url: 'https://example.com', hasSnapshot: true },
          onClick,
        }),
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    const trigger = host.querySelector('button');
    trigger?.click();
    trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(onClick).toHaveBeenCalledTimes(2);
    expect(onClick.mock.calls[0]?.[0]).toBeInstanceOf(MouseEvent);
    expect(onClick.mock.calls[1]?.[0]).toBeInstanceOf(KeyboardEvent);
  });
});
