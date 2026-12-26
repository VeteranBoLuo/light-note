import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive, ref } from 'vue';

const requestMocks = vi.hoisted(() => ({ apiBasePost: vi.fn(), getOrganizeArchiveDraft: vi.fn() }));
const messageMocks = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), warning: vi.fn() }));
const openOriginal = vi.hoisted(() => vi.fn());
const userState = reactive<{ id: string; role: string; adminContext: { subjectUserId: string; mode: string } | null }>({
  id: 'user-1',
  role: 'user',
  adminContext: null,
});
vi.mock('@/utils/openBookmark', () => ({ openBookmarkUrl: openOriginal }));

vi.mock('@/http/request.ts', () => requestMocks);
vi.mock('@/api/organizeSuggestionApi', () => ({ getOrganizeArchiveDraft: requestMocks.getOrganizeArchiveDraft }));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, te: (key: string) => !key.endsWith('.UNKNOWN') }),
}));
vi.mock('@/store', () => ({
  useUserStore: () => userState,
}));
vi.mock('@/api/commonApi.ts', () => ({ recordOperation: vi.fn() }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage.ts', () => ({
  default: messageMocks,
}));
// 划词菜单另有测试；这里只确认交给它的正文范围和来源。
const selectionMenu = vi.hoisted(() => ({ props: null as Record<string, any> | null }));
vi.mock('@/components/ContentSelectionMenu.vue', () => ({
  __esModule: true,
  default: {
    props: ['workspace', 'viewport', 'content', 'source'],
    setup: (props: Record<string, any>) => {
      selectionMenu.props = props;
      return () => null;
    },
  },
}));
const confirm = vi.hoisted(() => vi.fn((options: { onOk: () => void }) => options.onOk()));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: confirm } }));
vi.mock('@/components/base/BasicComponents/BDrawer.vue', () => ({
  default: {
    props: { open: Boolean },
    template: '<div v-if="open"><slot name="header-actions"/><slot /></div>',
  },
}));
vi.mock('@/components/base/BasicComponents/BActionMenu.vue', () => ({
  default: {
    props: ['items'],
    template: `<div><button v-for="a in items" :key="a.key" :disabled="a.disabled" @click="$emit('select', a.key)">{{ a.label }}</button></div>`,
  },
}));
vi.mock('@/components/base/BasicComponents/BButton.vue', () => ({
  default: {
    props: { disabled: Boolean, loading: Boolean },
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
}));
vi.mock('@/components/base/BasicComponents/BSpace.vue', () => ({
  default: { template: '<div><slot /></div>' },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { template: '<span />' },
}));

const { default: BookmarkSnapshotModal } = await import('./BookmarkSnapshotModal.vue');

let cleanup: (() => void) | undefined;
const button = (host: HTMLElement, key: string) => {
  const found = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(key));
  expect(found, key).toBeDefined();
  return found!;
};

let controls: {
  visible: ReturnType<typeof ref<boolean>>;
  bookmarkId: ReturnType<typeof ref<string>>;
  draftContext: ReturnType<typeof ref<any>>;
};

function mountModal(
  bookmarkId = 'bookmark-1',
  draftContext?: { runId: string; suggestionId: string },
  options: { readOnly?: boolean; originalUrl?: string; onRead?: (id: string) => void } = {},
) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup() {
      controls = { visible: ref(true), bookmarkId: ref(bookmarkId), draftContext: ref(draftContext) };
      return () =>
        h(BookmarkSnapshotModal, {
          ...options,
          visible: controls.visible.value,
          bookmarkId: controls.bookmarkId.value,
          draftContext: controls.draftContext.value,
          'onUpdate:visible': (value: boolean) => (controls.visible.value = value),
        });
    },
  });
  app.config.globalProperties.$t = (key: string) => key;
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}

beforeEach(() => {
  selectionMenu.props = null;
  Object.assign(userState, { id: 'user-1', role: 'user', adminContext: null });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup?.();
  cleanup = undefined;
  requestMocks.apiBasePost.mockReset();
  requestMocks.getOrganizeArchiveDraft.mockReset();
  openOriginal.mockReset();
  Object.values(messageMocks).forEach((mock) => mock.mockReset());
});

describe('BookmarkSnapshotModal 网页存档生命周期', () => {
  it.each(['succeeded', 'retry_wait', 'failed'])(
    '%s 显示对应状态，不向用户展示后台尝试次数',
    async (status) => {
      requestMocks.apiBasePost.mockResolvedValue({
        status: 200,
        data: { content: status === 'succeeded' ? '正文' : null, archiveTask: { status, attempts: 3 } },
      });
      const host = mountModal();
      await vi.waitFor(() => expect(host.querySelector('[role="status"]')).not.toBeNull());
      const statusElement = host.querySelector('[role="status"]')!;
      expect(statusElement.querySelector('strong')?.textContent).toBe(`bookmarkMg.archiveState_${status}`);
      expect(statusElement.textContent).not.toContain('bookmarkMg.archiveAttempts');
      expect(statusElement.textContent).not.toContain('bookmarkMg.archiveFailedAttempts');
    },
  );

  it('只读入口显示已有正文和摘要，不提供生成或保存操作，并只报告一次成功阅读', async () => {
    const onRead = vi.fn();
    requestMocks.apiBasePost.mockResolvedValue({
      status: 200,
      data: { content: '已保存正文', summary: '已保存摘要', bookmarkUrl: 'https://example.com/article' },
    });
    const host = mountModal('bookmark-1', undefined, { readOnly: true, onRead });
    await vi.waitFor(() => expect(host.textContent).toContain('已保存正文'));
    expect(host.textContent).toContain('已保存摘要');
    expect(host.textContent).not.toContain('bookmarkMg.snapshotArchive');
    expect(host.textContent).not.toContain('bookmarkMg.aiSummaryGenerate');
    expect(onRead).toHaveBeenCalledExactlyOnceWith('bookmark-1');
    button(host, 'bookmarkMg.archiveOpenOriginal').click();
    expect(openOriginal).toHaveBeenCalledWith('https://example.com/article', { resourceId: 'bookmark-1' });
    expect(requestMocks.apiBasePost.mock.calls.map(([path]) => path)).toEqual(['/api/bookmark/snapshot']);
  });

  it('存档正文可以划词，范围只含正文，按书签存档计入', async () => {
    requestMocks.apiBasePost.mockResolvedValue({
      status: 200,
      data: { title: '网页标题', content: '已保存正文', summary: '已保存摘要' },
    });
    mountModal('bookmark-1', undefined, { readOnly: true });
    await vi.waitFor(() => expect(selectionMenu.props?.content?.textContent).toBe('已保存正文'));
    const { workspace, viewport, content, source } = selectionMenu.props!;
    expect(source).toEqual({ type: 'bookmark', id: 'bookmark-1' });
    expect(viewport.contains(content)).toBe(true);
    // 按钮条要停在原处，定位容器不能是正文滚动区本身。
    expect(workspace).not.toBe(viewport);
    expect(workspace.contains(viewport)).toBe(true);
  });

  it('没有存档正文时不加载划词菜单', async () => {
    requestMocks.apiBasePost.mockResolvedValue({ status: 200, data: null });
    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.snapshotEmpty'));
    expect(selectionMenu.props).toBeNull();
  });

  it('只读入口的空存档保留原网页操作，不自动创建存档或消耗 AI', async () => {
    requestMocks.apiBasePost.mockResolvedValue({ status: 200, data: null });
    const onRead = vi.fn();
    const host = mountModal('bookmark-1', undefined, {
      readOnly: true,
      originalUrl: 'https://example.com/empty',
      onRead,
    });
    await vi.waitFor(() => expect(host.textContent).toContain('resourceCenter.archiveEmpty'));
    expect(host.textContent).not.toContain('bookmarkMg.snapshotEmpty');
    expect(onRead).not.toHaveBeenCalled();
    button(host, 'bookmarkMg.archiveOpenOriginal').click();
    expect(openOriginal).toHaveBeenCalledWith('https://example.com/empty', { resourceId: 'bookmark-1' });
    expect(requestMocks.apiBasePost).toHaveBeenCalledOnce();
  });

  it('网址已变化时只读入口不展示旧网址的正文和摘要', async () => {
    requestMocks.apiBasePost.mockResolvedValue({
      status: 200,
      data: {
        url: 'https://example.com/old',
        bookmarkUrl: 'https://example.com/new',
        content: '旧正文',
        summary: '旧摘要',
      },
    });
    const onRead = vi.fn();
    const host = mountModal('bookmark-1', undefined, { readOnly: true, onRead });
    await vi.waitFor(() => expect(host.textContent).toContain('resourceCenter.archiveEmpty'));
    expect(host.textContent).not.toContain('旧正文');
    expect(host.textContent).not.toContain('旧摘要');
    expect(onRead).not.toHaveBeenCalled();
  });

  it('只读失败可原地重试，关闭前的迟到响应不展示正文或报告阅读', async () => {
    let resolveRead: (value: unknown) => void = () => {};
    requestMocks.apiBasePost.mockRejectedValueOnce(new Error('offline')).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRead = resolve;
        }),
    );
    const onRead = vi.fn();
    const host = mountModal('bookmark-1', undefined, { readOnly: true, originalUrl: 'https://example.com/a', onRead });
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveLoadError'));
    button(host, 'common.retry').click();
    await vi.waitFor(() => expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(2));
    controls.visible.value = false;
    await nextTick();
    resolveRead({ status: 200, data: { content: '迟到正文' } });
    await nextTick();
    expect(host.textContent).not.toContain('迟到正文');
    expect(onRead).not.toHaveBeenCalled();
  });

  it('打开缺少存档的弹窗不会自动调用 AI，用户可显式保存网页正文', async () => {
    let snapshotReads = 0;
    requestMocks.apiBasePost.mockImplementation(async (path: string) => {
      if (path === '/api/bookmark/snapshot') {
        snapshotReads += 1;
        return snapshotReads === 1
          ? { status: 200, data: null }
          : {
              status: 200,
              data: { title: '示例网页', content: '完整正文', summary: null, update_time: '2026-08-24' },
            };
      }
      if (path === '/api/bookmark/archive') return { status: 200, data: { ok: true } };
      throw new Error(`unexpected path: ${path}`);
    });

    const host = mountModal();

    await vi.waitFor(() => expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(1));
    expect(requestMocks.apiBasePost).toHaveBeenCalledWith('/api/bookmark/snapshot', { id: 'bookmark-1' });
    expect(requestMocks.apiBasePost).not.toHaveBeenCalledWith('/api/bookmark/summarize', expect.anything());

    const archiveButton = [...host.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('bookmarkMg.snapshotCreateArchive'),
    );
    archiveButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => expect(host.textContent).toContain('完整正文'));
    expect(requestMocks.apiBasePost.mock.calls.map((call) => call[0])).toEqual([
      '/api/bookmark/snapshot',
      '/api/bookmark/archive',
      '/api/bookmark/snapshot',
    ]);
  });

  it('已有同版正文和摘要时只读取，不重复消耗 AI 额度', async () => {
    requestMocks.apiBasePost.mockResolvedValue({
      status: 200,
      data: { title: '示例网页', content: '完整正文', summary: '正文摘要', update_time: '2026-08-24' },
    });

    const host = mountModal();

    await vi.waitFor(() => expect(host.textContent).toContain('正文摘要'));
    expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(1);
    expect(requestMocks.apiBasePost).toHaveBeenCalledWith('/api/bookmark/snapshot', { id: 'bookmark-1' });
  });

  it('长摘要可折叠，标明摘要覆盖范围，重新归档确认前保留原文与摘要', async () => {
    requestMocks.apiBasePost.mockResolvedValue({ status: 200, data: {
      content: '正文'.repeat(3300), summaryInputLimit: 6000, summary: '结论\n- ' + '要点'.repeat(160),
    } });
    const host = mountModal();
    await vi.waitFor(() => expect(host.querySelector('.bsnap-abstract')?.textContent).toBe('结论'));
    expect(host.textContent).toContain('bookmarkMg.summaryScope');
    const header = button(host, 'bookmarkMg.aiSummaryTitle');
    header.click();
    await nextTick();
    expect(header.getAttribute('aria-expanded')).toBe('true');
    confirm.mockImplementationOnce(() => {});
    button(host, 'bookmarkMg.snapshotArchive').click();
    expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({ content: 'bookmarkMg.archiveRefreshWarning' }));
    expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.bsnap-text')?.textContent).toHaveLength(6600);
  });

  it('重新生成时保留原摘要和正文，避免重复提交，失败后恢复操作', async () => {
    const pending = deferred();
    requestMocks.apiBasePost.mockResolvedValueOnce({
      status: 200,
      data: { content: '网页全文', summary: '旧摘要\n\n- 第一项\n- <b>第二项</b>' },
    }).mockReturnValueOnce(pending.promise);
    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('旧摘要'));
    const refresh = button(host, 'bookmarkMg.aiSummaryRefresh');
    refresh.click();
    refresh.click();
    await nextTick();

    expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain('bookmarkMg.aiSummaryGenerating');
    expect(button(host, 'bookmarkMg.aiSummaryRefresh').disabled).toBe(true);
    expect(button(host, 'bookmarkMg.snapshotArchive').disabled).toBe(true);
    expect(host.textContent).toContain('网页全文');
    expect(host.textContent).toContain('旧摘要');
    expect(Array.from(host.querySelectorAll('li'), item => item.textContent)).toEqual(['第一项', '<b>第二项</b>']);

    pending.reject(new Error('暂时不可用'));
    await vi.waitFor(() => expect(button(host, 'bookmarkMg.aiSummaryRefresh').disabled).toBe(false));
    expect(host.textContent).toContain('旧摘要');
    expect(button(host, 'bookmarkMg.snapshotArchive').disabled).toBe(false);
  });

  it('AI 摘要必须由用户显式触发，并明确调用计量接口', async () => {
    let snapshotReads = 0;
    requestMocks.apiBasePost.mockImplementation(async (path: string, body: any) => {
      if (path === '/api/bookmark/snapshot') {
        snapshotReads += 1;
        return {
          status: 200,
          data: {
            title: '示例网页',
            content: '完整正文',
            summary: snapshotReads > 1 ? '正文摘要' : null,
            update_time: '2026-08-24',
          },
        };
      }
      if (path === '/api/bookmark/summarize') {
        expect(body).toEqual({ id: 'bookmark-1', force: true });
        return { status: 200, data: { ok: true, summary: '正文摘要' } };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('完整正文'));
    expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(1);

    const summaryButton = [...host.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('bookmarkMg.aiSummaryGenerate'),
    );
    summaryButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    await vi.waitFor(() => expect(host.textContent).toContain('正文摘要'));
    expect(requestMocks.apiBasePost.mock.calls.map((call) => call[0])).toEqual([
      '/api/bookmark/snapshot',
      '/api/bookmark/summarize',
      '/api/bookmark/snapshot',
    ]);
    expect(requestMocks.apiBasePost).toHaveBeenCalledWith(
      '/api/bookmark/summarize',
      { id: 'bookmark-1', force: true },
      { silent: true },
    );
  });

  it('AI 摘要单次预算不足时复用统一提示，并静默处理传输层 429', async () => {
    requestMocks.apiBasePost.mockImplementation(async (path: string) => {
      if (path === '/api/bookmark/snapshot') {
        return {
          status: 200,
          data: { title: '示例网页', content: '完整正文', summary: null, update_time: '2026-08-24' },
        };
      }
      if (path === '/api/bookmark/summarize') {
        return {
          status: 429,
          data: {
            ok: false,
            code: 'AI_QUOTA_INSUFFICIENT_FOR_REQUEST',
            requiredTokens: 12_345,
            availableTokens: 8_765,
          },
        };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('完整正文'));

    const summaryButton = [...host.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('bookmarkMg.aiSummaryGenerate'),
    );
    summaryButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    await vi.waitFor(() => expect(messageMocks.warning).toHaveBeenCalledWith('aiQuotaErrors.insufficientWithAmounts'));
    expect(requestMocks.apiBasePost).toHaveBeenCalledWith(
      '/api/bookmark/summarize',
      { id: 'bookmark-1', force: true },
      { silent: true },
    );
  });
  it('后台任务完成后刷新正文，轮询不重复触发存档或 AI', async () => {
    vi.useFakeTimers();
    let reads = 0;
    requestMocks.apiBasePost.mockImplementation(async () => ({
      status: 200,
      data:
        ++reads === 1
          ? { archiveTask: { status: 'running', attempts: 1 } }
          : { content: '后台读取正文', source: 'rendered_dom', archiveTask: { status: 'succeeded', attempts: 1 } },
    }));
    const host = mountModal();
    await vi.advanceTimersByTimeAsync(0);
    expect(host.textContent).toContain('bookmarkMg.archiveState_running');
    expect(host.textContent).toContain('organizeWorkspace.archiveWaitingPreview');
    expect(host.textContent).not.toContain('bookmarkMg.snapshotEmpty');
    expect(host.querySelector('button:not(:disabled)')).toBeNull();
    await vi.advanceTimersByTimeAsync(2500);
    expect(host.textContent).toContain('后台读取正文');
    expect(host.textContent).toContain('bookmarkMg.archiveSourceRendered');
    await vi.advanceTimersByTimeAsync(5000);
    expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(2);
  });

  it('识别服务端的驼峰失败码并展示本地化原因', async () => {
    requestMocks.apiBasePost.mockResolvedValue({
      status: 200,
      data: { archiveTask: { status: 'failed', reasonCode: 'EMPTY_CONTENT', msg: 'fallback' } },
    });
    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveFailure.EMPTY_CONTENT'));
    expect(host.textContent).not.toContain('fallback');
  });

  it('读取失败时显示原因并保留已有正文', async () => {
    requestMocks.apiBasePost.mockResolvedValue({
      status: 200,
      data: {
        content: '旧正文',
        archiveTask: { status: 'failed', attempts: 1, msg: '网站拒绝自动读取' },
        failedCount: 2,
      },
    });
    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('网站拒绝自动读取'));
    expect(host.textContent).toContain('旧正文');
    expect(host.textContent).toContain('bookmarkMg.archiveReread');
    expect(host.textContent).toContain('bookmarkMg.archivePreserved');
    expect(host.textContent).toContain('bookmarkMg.archiveUpdateFailed');
    expect(host.textContent).toContain('bookmarkMg.aiSummaryGenerate');
    expect(host.textContent).not.toContain('bookmarkMg.archiveFailedCount');
    expect(host.textContent).not.toContain('bookmarkMg.archiveRetryFailed');
    const retry = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('bookmarkMg.archiveReread'));
    requestMocks.apiBasePost.mockResolvedValue({ status: 200, data: { ok: true } });
    retry?.click();
    await vi.waitFor(() =>
      expect(requestMocks.apiBasePost).toHaveBeenCalledWith(
        '/api/bookmark/archive',
        { id: 'bookmark-1' },
        { silent: true },
      ),
    );
    expect(requestMocks.apiBasePost).not.toHaveBeenCalledWith('/api/bookmark/archive/retry-failed', {});
  });

  it('已成功存档不展示其他书签的失败数量或批量重试入口', async () => {
    requestMocks.apiBasePost.mockResolvedValue({
      status: 200,
      data: { content: '已存档正文', failedCount: 3, archiveTask: { status: 'succeeded' } },
    });
    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('已存档正文'));
    expect(host.textContent).not.toContain('bookmarkMg.archiveFailedCount');
    expect(host.textContent).not.toContain('bookmarkMg.archiveRetryFailed');
    expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(1);
  });

  it('卸载时停止轮询，不显示迟到的结果', async () => {
    vi.useFakeTimers();
    requestMocks.apiBasePost.mockResolvedValue({ status: 200, data: { archiveTask: { status: 'pending' } } });
    mountModal();
    await vi.advanceTimersByTimeAsync(0);
    cleanup?.();
    cleanup = undefined;
    await vi.advanceTimersByTimeAsync(10000);
    expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(1);
  });

  const failedSnapshot = (reason = 'TIMEOUT', overrides = {}) => ({
    status: 200,
    data: {
      bookmarkUrl: 'https://example.com/current',
      archiveTask: { status: 'failed', reason_code: reason, retryable: reason === 'TIMEOUT', attempts: 3 },
      ...overrides,
    },
  });
  const deferred = () => {
    let resolve!: (value: any) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<any>((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    return { promise, resolve, reject };
  };

  it.each(['AUTH_REQUIRED', 'ACCESS_CHALLENGE', 'ACCESS_DENIED', 'NOT_HTML', 'EMPTY_CONTENT'])(
    '%s 没有存档也可打开当前原网页，不触发保存、重试或 AI',
    async (reason) => {
      requestMocks.apiBasePost.mockResolvedValue(failedSnapshot(reason));
      const host = mountModal();
      await vi.waitFor(() => expect(host.textContent).toContain(`bookmarkMg.archiveFailure.${reason}`));
      expect(host.textContent).toContain('bookmarkMg.archiveBookmarkSafe');
      expect(host.textContent).toContain('example.com');
      expect(host.textContent).not.toContain('/current');
      expect(host.textContent).not.toContain('bookmarkMg.aiSummaryGenerate');
      expect(host.textContent).toContain('bookmarkMg.archiveReread');
      button(host, 'bookmarkMg.archiveOpenOriginal').click();
      expect(openOriginal).toHaveBeenCalledWith('https://example.com/current', { resourceId: 'bookmark-1' });
      expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(1);
    },
  );

  it.each([null, 'javascript:alert(1)'])(
    '缺少或无效的当前网址 %s 不使用旧快照网址作为继续入口',
    async (bookmarkUrl) => {
      requestMocks.apiBasePost.mockResolvedValue(
        failedSnapshot('INVALID_URL', { bookmarkUrl, url: 'https://example.com/old', content: '旧正文' }),
      );
      const host = mountModal();
      await vi.waitFor(() => expect(host.textContent).toContain('旧正文'));
      expect(host.textContent).not.toContain('bookmarkMg.archiveOpenOriginal');
      expect(openOriginal).not.toHaveBeenCalled();
    },
  );

  it('暂时故障支持重试，快速重复点击只提交一次并保留旧正文', async () => {
    const pending = deferred();
    const refresh = deferred();
    requestMocks.apiBasePost.mockResolvedValue(failedSnapshot('TIMEOUT', { content: '旧正文' }));
    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveRetryRead'));
    requestMocks.apiBasePost.mockImplementation(async (path) =>
      path.endsWith('/archive') ? pending.promise : refresh.promise,
    );
    const retry = button(host, 'bookmarkMg.archiveRetryRead');
    retry.click();
    retry.click();
    await nextTick();
    expect(requestMocks.apiBasePost.mock.calls.filter(([path]) => path.endsWith('/archive'))).toHaveLength(1);
    expect(retry.disabled).toBe(true);
    expect(host.textContent).toContain('旧正文');
    pending.resolve({ status: 200, data: { ok: true } });
    await vi.waitFor(() => expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(3));
    expect(host.querySelector('.bsnap-text')?.textContent).toBe('旧正文');
    refresh.resolve({ status: 200, data: { content: '旧正文', archiveTask: { status: 'pending' } } });
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveState_pending'));
    expect(host.textContent).toContain('旧正文');
  });

  it('提交断网后保留原内容和可重试入口，并持续显示提交状态不确定的提示', async () => {
    requestMocks.apiBasePost.mockResolvedValue(failedSnapshot());
    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveRetryRead'));
    requestMocks.apiBasePost.mockRejectedValueOnce(new Error('offline'));
    button(host, 'bookmarkMg.archiveRetryRead').click();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveSubmitFailed'));
    expect(button(host, 'bookmarkMg.archiveRetryRead').disabled).toBe(false);
    expect(button(host, 'bookmarkMg.archiveOpenOriginal').disabled).toBe(false);
    expect(messageMocks.info).not.toHaveBeenCalled();
    requestMocks.apiBasePost.mockResolvedValueOnce({ status: 200, data: { ok: false, reason: 'QUEUE_FULL' } });
    button(host, 'bookmarkMg.archiveRetryRead').click();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveFailure.QUEUE_FULL'));
  });

  it('已入队但状态读取失败时先重读状态，不误报提交失败或重复入队', async () => {
    requestMocks.apiBasePost.mockResolvedValue(failedSnapshot());
    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveRetryRead'));
    requestMocks.apiBasePost
      .mockResolvedValueOnce({ status: 200, data: { ok: true } })
      .mockRejectedValueOnce(new Error('offline'));
    button(host, 'bookmarkMg.archiveRetryRead').click();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveLoadError'));
    expect(host.textContent).not.toContain('bookmarkMg.archiveSubmitFailed');
    expect(button(host, 'bookmarkMg.archiveRetryRead').disabled).toBe(true);
    requestMocks.apiBasePost.mockResolvedValueOnce({ status: 200, data: { archiveTask: { status: 'pending' } } });
    button(host, 'common.retry').click();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveState_pending'));
    expect(requestMocks.apiBasePost.mock.calls.filter(([path]) => path.endsWith('/archive'))).toHaveLength(1);
  });

  it('入队后首次查询断网，自动恢复时读取新正文且不重复提交', async () => {
    vi.useFakeTimers();
    requestMocks.apiBasePost
      .mockResolvedValueOnce(failedSnapshot())
      .mockResolvedValueOnce({ status: 200, data: { ok: true } })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ status: 200, data: { content: '新正文', archiveTask: { status: 'succeeded' } } });
    const host = mountModal();
    await vi.advanceTimersByTimeAsync(0);
    button(host, 'bookmarkMg.archiveRetryRead').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(host.textContent).toContain('bookmarkMg.archiveLoadError');
    await vi.advanceTimersByTimeAsync(15000);
    expect(host.textContent).toContain('新正文');
    expect(requestMocks.apiBasePost.mock.calls.filter(([path]) => path.endsWith('/archive'))).toHaveLength(1);
  });

  it('首次状态读取失败只能刷新状态，不触发存档或 AI', async () => {
    requestMocks.apiBasePost.mockRejectedValueOnce(new Error('offline'));
    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveLoadError'));
    expect(button(host, 'bookmarkMg.snapshotCreateArchive').disabled).toBe(true);
    requestMocks.apiBasePost.mockResolvedValueOnce(failedSnapshot());
    button(host, 'common.retry').click();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveRetryRead'));
    expect(requestMocks.apiBasePost.mock.calls.every(([path]) => path === '/api/bookmark/snapshot')).toBe(true);
  });

  it.each(['bookmark', 'account', 'admin', 'close'])(
    '切换 %s 后丢弃迟到的读取响应，不恢复旧正文或原网页入口',
    async (change) => {
      const pending = deferred();
      requestMocks.apiBasePost
        .mockReturnValueOnce(pending.promise)
        .mockResolvedValue({ status: 200, data: { content: '新上下文正文' } });
      const host = mountModal();
      if (change === 'bookmark') controls.bookmarkId.value = 'bookmark-2';
      if (change === 'account') userState.id = 'user-2';
      if (change === 'admin') userState.adminContext = { subjectUserId: 'user-2', mode: 'readonly' };
      if (change === 'close') controls.visible.value = false;
      await nextTick();
      pending.resolve(failedSnapshot('TIMEOUT', { content: '不可恢复的旧正文' }));
      await nextTick();
      await nextTick();
      expect(host.textContent).not.toContain('不可恢复的旧正文');
      expect(host.textContent).not.toContain('bookmarkMg.archiveOpenOriginal');
    },
  );

  it('重试期间切换账号后迟到的提交失败不污染新账号状态', async () => {
    const pending = deferred();
    requestMocks.apiBasePost.mockResolvedValue(failedSnapshot());
    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveRetryRead'));
    requestMocks.apiBasePost
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue({ status: 200, data: { content: '新账号正文' } });
    button(host, 'bookmarkMg.archiveRetryRead').click();
    userState.id = 'user-2';
    await vi.waitFor(() => expect(host.textContent).toContain('新账号正文'));
    pending.reject(new Error('offline'));
    await nextTick();
    await nextTick();
    expect(host.textContent).not.toContain('bookmarkMg.archiveSubmitFailed');
    expect(messageMocks.info).not.toHaveBeenCalled();
  });

  it.each(['visitor', 'readonly'])('%s 可继续阅读但不能重试写入', async (role) => {
    if (role === 'visitor') userState.role = 'visitor';
    else userState.adminContext = { subjectUserId: 'user-2', mode: 'readonly' };
    requestMocks.apiBasePost.mockResolvedValue(failedSnapshot());
    const host = mountModal();
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveOpenOriginal'));
    expect(host.textContent).not.toContain('bookmarkMg.archiveRetryRead');
    expect(host.textContent).not.toContain('bookmarkMg.archiveReread');
    expect(requestMocks.apiBasePost).toHaveBeenCalledTimes(1);
  });

  it('整理草稿继续保持只读，不提供正文重试或原书签入口', async () => {
    requestMocks.getOrganizeArchiveDraft.mockResolvedValue(failedSnapshot());
    const host = mountModal('bookmark-1', { runId: 'run-1', suggestionId: 'suggestion-1' });
    await vi.waitFor(() => expect(host.textContent).toContain('bookmarkMg.archiveState_failed'));
    expect(host.querySelectorAll('button')).toHaveLength(0);
    expect(requestMocks.apiBasePost).not.toHaveBeenCalled();
  });
});
