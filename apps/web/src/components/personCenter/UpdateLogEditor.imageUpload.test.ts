import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN-core';
import { readUpdateLogStash } from './updateLogs/updateLogStash';

const mocks = vi.hoisted(() => ({
  cleanupImages: vi.fn(() => Promise.resolve({ status: 200 })),
  createDraft: vi.fn(),
  deleteLog: vi.fn(() => Promise.resolve({ status: 200 })),
  listLogs: vi.fn(),
  saveLog: vi.fn(),
  alert: vi.fn(),
  uploadImage: vi.fn(),
  message: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
  uploadFile: null as File | null,
  route: { name: 'updateLogEdit', params: {} as Record<string, string> },
  replace: vi.fn(),
  push: vi.fn(),
  leaveGuard: null as null | ((to: { fullPath: string }) => boolean | Promise<boolean>),
}));

// 首次保存会给网址补上 id，参数变化必须像真实路由一样是响应式的。
const route = reactive(mocks.route);
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({
    push: mocks.push,
    replace: (to: { params?: Record<string, string> }) => {
      if (to.params) route.params = to.params;
      return Promise.resolve(mocks.replace(to));
    },
    resolve: (to: { query?: Record<string, string> }) => ({ fullPath: `/updateLogs?v=${to.query?.v || ''}`, matched: [] }),
    options: { history: { state: {} } },
  }),
  onBeforeRouteLeave: (guard: typeof mocks.leaveGuard) => {
    mocks.leaveGuard = guard;
  },
}));
vi.mock('@/store', () => ({
  useUserStore: () => ({ id: 'root-1', role: 'root' }),
  bookmarkStore: () => ({ isMobile: false, isTablet: false, isDesktop: true }),
}));

vi.mock('@/api/updateLogApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/updateLogApi')>();
  return {
    ...original,
    cleanupUpdateLogImages: mocks.cleanupImages,
    createUpdateLogDraft: mocks.createDraft,
    deleteUpdateLog: mocks.deleteLog,
    listManagedUpdateLogs: mocks.listLogs,
    saveUpdateLog: mocks.saveLog,
    uploadUpdateLogImage: mocks.uploadImage,
  };
});

vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@/utils/common', () => ({ noteContentToHtml: vi.fn(() => Promise.resolve('')) }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: mocks.message }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: mocks.alert } }));

vi.mock('@/components/base/BasicComponents/BButton.vue', () => ({
  default: {
    name: 'BButtonStub',
    props: ['disabled', 'loading'],
    setup(
      props: { disabled?: boolean },
      { slots, attrs }: { slots: Record<string, () => unknown>; attrs: Record<string, unknown> },
    ) {
      return () => h('button', { ...attrs, disabled: props.disabled }, slots.default?.());
    },
  },
}));

vi.mock('@/components/base/BasicComponents/BLoading.vue', () => ({
  default: { name: 'BLoadingStub', render: () => h('span') },
}));

vi.mock('@/components/base/BasicComponents/BSelect.vue', () => ({
  default: { name: 'BSelectStub', render: () => h('div', { class: 'select-stub' }) },
}));

vi.mock('@/components/base/BasicComponents/BTabs.vue', () => ({
  default: { name: 'BTabsStub', render: () => h('div', { class: 'tabs-stub' }) },
}));

vi.mock('@/components/base/BasicComponents/BUpload.vue', () => ({
  default: {
    name: 'BUploadStub',
    emits: ['change'],
    setup(
      _props: unknown,
      { slots, emit }: { slots: Record<string, () => unknown>; emit: (event: string, files: File[]) => void },
    ) {
      return () =>
        h(
          'div',
          {
            class: 'upload-stub',
            onClick: () => {
              if (mocks.uploadFile) emit('change', [mocks.uploadFile]);
            },
          },
          slots.default?.(),
        );
    },
  },
}));

const { default: UpdateLogEditor } = await import('./UpdateLogEditor.vue');

let app: ReturnType<typeof createApp> | undefined;
let host: HTMLDivElement | undefined;

function updateLogItem(contentMarkdown = '第一段\n\n第二段', productVersion = '') {
  return {
    id: 'log-1',
    title: '版本更新',
    publishDate: '2026-08-21',
    productVersion,
    summary: '',
    highlights: [],
    tags: [],
    contentMarkdown,
    imageKeys: [],
    status: 'draft' as const,
  };
}

async function mountEditor(contentMarkdown?: string, productVersion = '', { id = 'log-1', status = 'draft' } = {}) {
  mocks.listLogs.mockResolvedValue({
    status: 200,
    data: { items: [{ ...updateLogItem(contentMarkdown, productVersion), status }] },
  });
  route.params = id ? { id } : {};
  host = document.createElement('div');
  document.body.append(host);
  app = createApp(UpdateLogEditor);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.directive('auto-scrollbar', {});
  app.directive('mermaid', {});
  app.mount(host);
  await vi.waitFor(() => expect(mocks.listLogs).toHaveBeenCalledTimes(1));
  await nextTick();
  await nextTick();
  const textarea = host.querySelector<HTMLTextAreaElement>('textarea');
  if (!textarea) throw new Error('markdown textarea not found');
  return textarea;
}

function imagePasteEvent(file?: File) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      items: file ? [{ kind: 'file', type: file.type, getAsFile: () => file }] : [],
      files: file ? [file] : [],
    },
  });
  return event;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.uploadFile = new File(['button-image'], 'button.png', { type: 'image/png' });
  mocks.uploadImage.mockResolvedValue({
    status: 200,
    data: {
      objectKey: 'update-logs/log-1/button.png',
      url: '/api/updateLog/image/log-1/button.png',
    },
  });
});

afterEach(() => {
  app?.unmount();
  host?.remove();
  app = undefined;
  host = undefined;
  mocks.uploadFile = null;
});

describe('UpdateLogEditor 图片插入', () => {
  it('按钮上传后把图片插入当前光标并把焦点留在插入位置', async () => {
    const textarea = await mountEditor();
    const cursor = textarea.value.indexOf('第二段');
    textarea.focus();
    textarea.setSelectionRange(cursor, cursor);

    host?.querySelector<HTMLButtonElement>('.upload-stub button')?.click();

    await vi.waitFor(() => expect(mocks.uploadImage).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(textarea.value).toContain('/api/updateLog/image/log-1/button.png'));
    expect(textarea.value).toBe(
      '第一段\n\n<img src="/api/updateLog/image/log-1/button.png" alt="button" data-ln-size="medium" />\n\n第二段',
    );
    expect(document.activeElement).toBe(textarea);
    expect(textarea.selectionStart).toBe(textarea.value.indexOf('第二段'));
    expect(mocks.message.success).toHaveBeenCalledWith('图片已插入光标位置');
  });

  it('图片粘贴复用上传插入链路，纯文字粘贴继续交给 textarea 原生处理', async () => {
    const textarea = await mountEditor();
    const pastedFile = new File(['clipboard-image'], 'clipboard.png', { type: 'image/png' });
    mocks.uploadImage.mockResolvedValueOnce({
      status: 200,
      data: {
        objectKey: 'update-logs/log-1/clipboard.png',
        url: '/api/updateLog/image/log-1/clipboard.png',
      },
    });
    const cursor = textarea.value.indexOf('第二段');
    textarea.focus();
    textarea.setSelectionRange(cursor, cursor);
    const paste = imagePasteEvent(pastedFile);

    textarea.dispatchEvent(paste);

    expect(paste.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(mocks.uploadImage).toHaveBeenCalledWith('log-1', pastedFile, expect.any(Function)));
    await vi.waitFor(() => expect(textarea.value).toContain('/api/updateLog/image/log-1/clipboard.png'));
    expect(textarea.value.indexOf('/api/updateLog/image/log-1/clipboard.png')).toBeLessThan(
      textarea.value.indexOf('第二段'),
    );

    mocks.uploadImage.mockClear();
    const textPaste = imagePasteEvent();
    textarea.dispatchEvent(textPaste);
    expect(textPaste.defaultPrevented).toBe(false);
    expect(mocks.uploadImage).not.toHaveBeenCalled();
  });

  it('上传期间正文变化时使用完成时的真实光标，不套用旧偏移', async () => {
    let resolveUpload: ((value: unknown) => void) | undefined;
    mocks.uploadImage.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveUpload = resolve;
      }),
    );
    const textarea = await mountEditor();
    textarea.focus();
    textarea.setSelectionRange(0, 0);
    host?.querySelector<HTMLButtonElement>('.upload-stub button')?.click();
    await vi.waitFor(() => expect(mocks.uploadImage).toHaveBeenCalledTimes(1));

    textarea.value = '用户继续编辑\n\n第二段';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    const currentCursor = textarea.value.indexOf('第二段');
    textarea.setSelectionRange(currentCursor, currentCursor);
    resolveUpload?.({
      status: 200,
      data: {
        objectKey: 'update-logs/log-1/late.png',
        url: '/api/updateLog/image/log-1/late.png',
      },
    });

    await vi.waitFor(() => expect(textarea.value).toContain('/api/updateLog/image/log-1/late.png'));
    expect(textarea.value).toBe(
      '用户继续编辑\n\n<img src="/api/updateLog/image/log-1/late.png" alt="button" data-ln-size="medium" />\n\n第二段',
    );
  });

  it('粘贴不支持或超限图片时阻止无效正文并且不发起上传', async () => {
    const textarea = await mountEditor();
    const svgPaste = imagePasteEvent(new File(['<svg />'], 'unsafe.svg', { type: 'image/svg+xml' }));
    textarea.dispatchEvent(svgPaste);
    expect(svgPaste.defaultPrevented).toBe(true);
    expect(mocks.message.warning).toHaveBeenCalledWith('仅支持 JPG、PNG、WebP、GIF 和 AVIF 图片');

    mocks.message.warning.mockClear();
    const oversizedPaste = imagePasteEvent(
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }),
    );
    textarea.dispatchEvent(oversizedPaste);
    expect(oversizedPaste.defaultPrevented).toBe(true);
    expect(mocks.message.warning).toHaveBeenCalledWith(zhCN.common.maxTotalSize.replace('{n}', '5'));
    expect(mocks.uploadImage).not.toHaveBeenCalled();
  });
});

const field = (label: string) =>
  [...host!.querySelectorAll('label')]
    .find((element) => element.querySelector('span')?.textContent === label)!
    .querySelector<HTMLInputElement>('input')!;
async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  await nextTick();
}
const button = (text: string) =>
  [...host!.querySelectorAll('button')].find((element) => element.textContent?.trim() === text)!;
const leave = () => mocks.leaveGuard!({ fullPath: '/home' });

describe('UpdateLogEditor 保存', () => {
  it.each(['1.1.0', ''])('回显版本并支持保存或显式清空：%s', async (value) => {
    await mountEditor(undefined, '1.0.0');
    expect(field('版本号').value).toBe('1.0.0');
    await type(field('版本号'), value);
    mocks.saveLog.mockResolvedValueOnce({ status: 200, data: { item: updateLogItem(undefined, value) } });
    button('存草稿').click();
    await vi.waitFor(() =>
      expect(mocks.saveLog).toHaveBeenCalledWith(expect.objectContaining({ productVersion: value, status: 'draft' })),
    );
  });

  it('无效版本保留输入并提示，不发起保存', async () => {
    await mountEditor();
    await type(field('版本号'), '1.1');
    button('存草稿').click();
    await vi.waitFor(() => expect(mocks.message.warning).toHaveBeenCalledWith(zhCN.changelog.invalidProductVersion));
    expect(mocks.saveLog).not.toHaveBeenCalled();
    expect(field('版本号').value).toBe('1.1');
  });

  it('打开新建不写库，首次保存才建记录；失败重试不会再建一条', async () => {
    const textarea = await mountEditor(undefined, '', { id: '' });
    expect(mocks.createDraft).not.toHaveBeenCalled();
    mocks.createDraft.mockResolvedValue({
      status: 200,
      data: { item: { ...updateLogItem(''), id: 'new-1', title: '未命名更新' } },
    });
    await type(field('标题'), '新版');
    await type(textarea, '正文');
    mocks.saveLog.mockResolvedValueOnce({ status: 503, msg: '失败' });
    button('存草稿').click();
    await vi.waitFor(() => expect(mocks.message.error).toHaveBeenCalledWith('失败'));
    expect(textarea.value).toBe('正文');
    // 记录已建、内容没存上：暂存要跟到新记录名下。
    expect(readUpdateLogStash('root-1', 'new-1')?.form).toMatchObject({ title: '新版', contentMarkdown: '正文' });
    expect(readUpdateLogStash('root-1', '')).toBeNull();
    await nextTick();
    mocks.saveLog.mockResolvedValueOnce({
      status: 200,
      data: { item: { ...updateLogItem('正文'), id: 'new-1', title: '新版' } },
    });
    button('存草稿').click();
    await vi.waitFor(() => expect(mocks.message.success).toHaveBeenCalledWith('草稿已保存'));
    expect(mocks.createDraft).toHaveBeenCalledTimes(1);
    expect(mocks.saveLog).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'new-1', title: '新版' }));
    expect(localStorage).toHaveLength(0);
  });

  it('发布前确认，确认后才提交为已发布', async () => {
    await mountEditor('正文', '1.0.0');
    button('发布').click();
    expect(mocks.alert).toHaveBeenCalledWith(expect.objectContaining({ title: '发布 1.0.0？' }));
    expect(mocks.saveLog).not.toHaveBeenCalled();
    mocks.saveLog.mockResolvedValueOnce({
      status: 200,
      data: { item: { ...updateLogItem('正文', '1.0.0'), status: 'published' } },
    });
    await mocks.alert.mock.lastCall![0].onOk();
    expect(mocks.saveLog).toHaveBeenCalledWith(expect.objectContaining({ status: 'published' }));
    expect(mocks.replace).toHaveBeenLastCalledWith('/updateLogs?v=1.0.0');
  });

  it.each([
    ['存草稿', 'draft'],
    ['发布', 'published'],
  ])('%s途中继续写的内容不会被覆盖，也不会离开编辑页', async (label, status) => {
    const textarea = await mountEditor('正文', '1.0.0');
    await type(textarea, '第一次改动');
    let finish: (value: unknown) => void = () => {};
    mocks.saveLog.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    button(label).click();
    const done = status === 'published' ? mocks.alert.mock.lastCall![0].onOk() : undefined;
    await vi.waitFor(() => expect(mocks.saveLog).toHaveBeenCalledTimes(1));
    await type(textarea, '第一次改动，又补了一句');
    finish({ status: 200, data: { item: { ...updateLogItem('第一次改动', '1.0.0'), status } } });
    await done;
    await vi.waitFor(() => expect(mocks.message.success).toHaveBeenCalled());
    await nextTick();
    expect(textarea.value).toBe('第一次改动，又补了一句');
    expect(readUpdateLogStash('root-1', 'log-1')?.form.contentMarkdown).toBe('第一次改动，又补了一句');
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('更新已发布内容不再弹确认，并提示已更新', async () => {
    const textarea = await mountEditor('正文', '1.0.0', { status: 'published' });
    await type(textarea, '改过的正文');
    mocks.saveLog.mockResolvedValueOnce({
      status: 200,
      data: { item: { ...updateLogItem('改过的正文', '1.0.0'), status: 'published' } },
    });
    button('更新已发布内容').click();
    await vi.waitFor(() => expect(mocks.message.success).toHaveBeenCalledWith('已发布内容已更新'));
    expect(mocks.alert).not.toHaveBeenCalled();
    expect(mocks.replace).toHaveBeenLastCalledWith('/updateLogs?v=1.0.0');
  });

  it('没有正文时不能发布', async () => {
    const textarea = await mountEditor('正文');
    await type(textarea, ' ');
    button('发布').click();
    expect(mocks.message.warning).toHaveBeenCalledWith('发布前请先写正文');
    expect(mocks.alert).not.toHaveBeenCalled();
  });

  it('保存途中离开页面，完成后不会再跳转', async () => {
    await mountEditor('正文', '1.0.0');
    button('发布').click();
    let finish: (value: unknown) => void = () => {};
    mocks.saveLog.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const done = mocks.alert.mock.lastCall![0].onOk();
    app!.unmount();
    app = undefined;
    finish({ status: 200, data: { item: { ...updateLogItem('正文', '1.0.0'), status: 'published' } } });
    await done;
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});

describe('UpdateLogEditor 防丢稿', () => {
  it('离开不拦，再次打开自动恢复，也可以改用已保存的内容', async () => {
    const textarea = await mountEditor('正文');
    await type(textarea, '改了一半');
    expect(leave()).toBe(true);
    expect(mocks.message.info).toHaveBeenCalledWith(zhCN.changelog.editor.stashed);
    app!.unmount();
    host!.remove();
    mocks.listLogs.mockClear();

    const reopened = await mountEditor('正文');
    expect(reopened.value).toBe('改了一半');
    expect(host!.textContent).toContain(zhCN.changelog.editor.restored);
    button('改用已保存的内容').click();
    await nextTick();
    await nextTick();
    expect(reopened.value).toBe('正文');
    expect(localStorage).toHaveLength(0);
  });

  it('暂存之后这篇又在别处保存过，要提醒', async () => {
    await type(await mountEditor('正文'), '改了一半');
    app!.unmount();
    host!.remove();
    mocks.listLogs.mockClear();
    const reopened = await mountEditor('别处更新过的正文');
    expect(reopened.value).toBe('改了一半');
    expect(host!.textContent).toContain('后来又保存过');
  });

  it('没能暂存时拦下离开，确认后才走', async () => {
    const textarea = await mountEditor('正文');
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    await type(textarea, '改了一半');
    const first = leave();
    expect(host!.textContent).toContain(zhCN.changelog.editor.state.notStashed);
    mocks.alert.mock.lastCall![0].onCancel();
    expect(await first).toBe(false);
    const retry = leave();
    mocks.alert.mock.lastCall![0].onOk();
    expect(await retry).toBe(true);
    expect(mocks.push).not.toHaveBeenCalledWith('/home');
    setItem.mockRestore();
  });

  it('新建后只传过图又清空，不留下空草稿', async () => {
    const textarea = await mountEditor(undefined, '', { id: '' });
    mocks.createDraft.mockResolvedValue({ status: 200, data: { item: { ...updateLogItem(''), id: 'new-1' } } });
    host!.querySelector<HTMLButtonElement>('.upload-stub button')!.click();
    await vi.waitFor(() => expect(textarea.value).toContain('<img'));
    await type(textarea, '');
    app!.unmount();
    app = undefined;
    expect(mocks.deleteLog).toHaveBeenCalledWith('new-1');
    expect(localStorage).toHaveLength(0);
  });
});
