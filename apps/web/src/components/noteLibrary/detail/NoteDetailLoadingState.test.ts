import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));
vi.mock('@/components/base/BasicComponents/BButton.vue', () => ({
  default: { template: '<button><slot /></button>' },
}));

const { default: NoteDetailLoadingState } = await import('./NoteDetailLoadingState.vue');

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('NoteDetailLoadingState', () => {
  it('访客访问失败时提供登录动作，登录后仍无权限时显示原提示', async () => {
    const host = document.createElement('div');
    const loginRequired = ref(true);
    const login = vi.fn();
    const app = createApp({
      render: () => h(NoteDetailLoadingState, {
        error: true,
        unavailable: true,
        loginRequired: loginRequired.value,
        onLogin: login,
      }),
    });
    app.mount(host);
    cleanup = () => app.unmount();
    expect(host.querySelector('h2')?.textContent).toBe('auth.resourceLogin.title');
    host.querySelector('button')?.click();
    expect(login).toHaveBeenCalledOnce();

    loginRequired.value = false;
    await nextTick();
    expect(host.querySelector('h2')?.textContent).toBe('noteDetail.unavailableTitle');
    expect(host.querySelector('button')?.textContent).toBe('noteDetail.returnToLibrary');
  });

  it('不存在时返回列表，切换为网络失败后恢复重试动作', async () => {
    const host = document.createElement('div');
    const unavailable = ref(true);
    const back = vi.fn();
    const retry = vi.fn();
    const app = createApp({
      render: () => h(NoteDetailLoadingState, {
        error: true,
        unavailable: unavailable.value,
        onBack: back,
        onRetry: retry,
      }),
    });
    app.mount(host);
    cleanup = () => app.unmount();
    expect(host.textContent).toContain('noteDetail.unavailableDescription');
    expect(host.textContent).not.toContain('noteDetail.loadFailedDescription');
    host.querySelector('button')!.click();
    expect(back).toHaveBeenCalledOnce();
    expect(retry).not.toHaveBeenCalled();
    unavailable.value = false;
    await nextTick();
    expect(host.textContent).toContain('noteDetail.loadFailedDescription');
    expect(host.textContent).not.toContain('noteDetail.unavailableDescription');
    host.querySelector('button')!.click();
    expect(retry).toHaveBeenCalledOnce();
  });

  it('把调用方的覆盖层 class 与属性透传到唯一根节点', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      render: () =>
        h(NoteDetailLoadingState, {
          class: 'note-editor-runtime-skeleton',
          'data-testid': 'editor-loading-state',
        }),
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    const root = host.querySelector<HTMLElement>('[data-testid="editor-loading-state"]');
    expect(root?.classList.contains('note-detail-loading-state')).toBe(true);
    expect(root?.classList.contains('note-editor-runtime-skeleton')).toBe(true);
  });

  it('整页冷启动骨架按真实详情页层级预留面包屑、标题和工具栏', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      render: () => h(NoteDetailLoadingState, { variant: 'page' }),
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    expect(host.querySelector('.note-detail-loading-state__breadcrumb')).not.toBeNull();
    expect(host.querySelector('.note-detail-loading-state__title-row')).not.toBeNull();
    expect(host.querySelector('.note-detail-loading-state__toolbar')).not.toBeNull();
    expect(host.querySelectorAll('.skeleton--tool')).toHaveLength(6);
  });
});
