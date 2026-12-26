import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { rememberPdfPage } from '@/utils/pdfExcerptHandoff';
import { personalDeskOwner, readDesk, recordDeskVisit } from '@/utils/deskHistory';
import FilePreview from './FilePreview.vue';
import { requestActivitySnapshot } from '@/http/requestActivity';
import { HTML_PREVIEW_REFERRER_POLICY, HTML_PREVIEW_SANDBOX } from '@/utils/htmlPreview';
import { MOBILE_OVERLAY_HISTORY_STATE_KEY, resetMobileOverlayHistoryForTests } from '@/utils/mobileOverlayHistory';

const filePreviewApiMocks = vi.hoisted(() => ({
  resolveOwnedFilePreview: vi.fn(),
  prepareOwnedFilePreview: vi.fn(),
  renderOwnedTemporaryImagePreview: vi.fn(),
  prepareSharedFilePreview: vi.fn(),
  resolveSharedFilePreview: vi.fn(),
  resolveCommunityChatFilePreview: vi.fn(),
  prepareCommunityChatFilePreview: vi.fn(),
}));
const pdfLifecycle = vi.hoisted(() => ({ mounted: vi.fn(), unmounted: vi.fn() }));
const commonHttpMocks = vi.hoisted(() => ({ getFileShareDownload: vi.fn(), requestAndroidDownload: vi.fn() }));
const communityChatApiMocks = vi.hoisted(() => ({ getCommunityChatFileDownload: vi.fn() }));

const previewUser = { id: 'preview-user', role: 'user' };
vi.mock('@/store', () => ({ useUserStore: () => previewUser }));
vi.mock('@/api/filePreviewApi.ts', () => filePreviewApiMocks);
vi.mock('@/http/common.ts', () => commonHttpMocks);
vi.mock('@/api/communityChatApi', () => communityChatApiMocks);
vi.mock('@/composables/useAndroidDownloadProgress', () => ({ announceNativeDownloadStart: vi.fn() }));

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

// 全局消息容器会导入应用级 i18n 实例；这里只验证预览外壳，用桩替代消息提示。
vi.mock('@/components/base/BasicComponents/BMessage/BMessage.ts', () => ({
  default: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn(), loading: vi.fn() },
}));

vi.mock('@/components/base/VideoPreview.vue', () => ({
  default: { template: '<div />' },
}));

vi.mock('@/components/base/BasicComponents/BTooltip.vue', () => ({
  default: { template: '<span><slot /></span>' },
}));

vi.mock('@/components/base/BasicComponents/BButton.vue', () => ({
  default: { template: '<button><slot /></button>' },
}));

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { template: '<span />' },
}));

vi.mock('@/components/noteLibrary/detail/ResourceBacklinks.vue', () => ({
  default: {
    props: {
      compact: Boolean,
      placement: String,
    },
    template: '<div class="resource-backlinks-stub" :data-compact="String(compact)" :data-placement="placement" />',
  },
}));

vi.mock('@/components/ContentSelectionMenu.vue', () => ({
  default: {
    props: ['content', 'source', 'excerpt', 'workspace', 'viewport'],
    template: '<div class="selection-menu-stub" :data-file-id="source?.id" :data-content="content?.className" />',
  },
}));

vi.mock('@/components/cloudSpace/PdfPreview.vue', () => ({
  default: {
    props: ['src', 'fileName', 'initialPage', 'excerpt'],
    emits: ['error', 'excerpt-docked', 'rendered'],
    mounted() {
      pdfLifecycle.mounted();
    },
    unmounted() {
      pdfLifecycle.unmounted();
    },
    template: `<div class="pdf-preview-stub" :data-src="src" :data-file-name="fileName" :data-initial-page="initialPage" :data-excerpt-mode="excerpt?.mode || 'copy'"><button class="pdf-fail" @click="$emit('error', new Error('invalid PDF'))" /><button class="pdf-dock" @click="$emit('excerpt-docked', true)" /><button class="pdf-rendered" @click="$emit('rendered')" /></div>`,
  },
}));

vi.mock('@/components/cloudSpace/ArchivePreview.vue', () => ({
  default: {
    props: ['fileId', 'previewTicket', 'communityChatPublicId'],
    emits: ['error'],
    template: `
      <div
        class="archive-preview-stub"
        :data-file-id="fileId"
        :data-ticket="previewTicket"
        :data-community-chat-public-id="communityChatPublicId"
      >
        <button
          class="archive-preview-expire"
          @click="$emit('error', { status: 410, message: 'expired' })"
        />
      </div>
    `,
  },
}));

vi.mock('@vue-office/docx/lib/v3/vue-office-docx.mjs', () => ({
  __esModule: true,
  default: {
    template: `
      <div class="vue-office-docx">
        <button class="docx-fail" @click="$emit('error', new Error('invalid DOCX'))" />
        <a class="docx-toc-link" href="#_TocTarget"><span>估价结果</span></a>
        <span id="_TocTarget">估价结果正文</span>
      </div>
    `,
  },
}));

vi.mock('@vue-office/excel/lib/v3/vue-office-excel.mjs', () => ({
  __esModule: true,
  default: {
    props: ['src'],
    emits: ['rendered', 'error'],
    methods: { resize() {} },
    template: `<div class="office-retry-fixture" :data-src="src">
      <button class="office-rendered" @click="$emit('rendered')" />
      <button class="office-fail" @click="$emit('error', new Error('invalid office file'))" />
    </div>`,
  },
}));
vi.mock('@vue-office/pptx/lib/v3/vue-office-pptx.mjs', () => ({
  __esModule: true,
  default: {
    emits: ['error'],
    template: `<div class="office-retry-fixture"><button class="office-fail" @click="$emit('error', new Error('invalid office file'))" /></div>`,
  },
}));
vi.mock('@/api/commonApi.ts', () => ({
  recordOperation: vi.fn(),
}));

vi.mock('@/utils/topLayerEscape', () => ({
  acquireTopLayerEscapeLock: () => () => undefined,
}));

let cleanup: (() => void) | undefined;
let originalCreateObjectUrl: PropertyDescriptor | undefined;
let originalRevokeObjectUrl: PropertyDescriptor | undefined;
let originalFullscreenElement: PropertyDescriptor | undefined;
let originalExitFullscreen: PropertyDescriptor | undefined;
const createObjectUrl = vi.fn(() => 'blob:https://boluo66.top/html-preview');
const revokeObjectUrl = vi.fn();

beforeEach(() => {
  localStorage.clear();
  Object.values(filePreviewApiMocks).forEach((mock) => mock.mockReset());
  filePreviewApiMocks.resolveOwnedFilePreview.mockResolvedValue({ previewType: 'image', status: 'ready' });
  Object.values(commonHttpMocks).forEach((mock) => mock.mockReset());
  communityChatApiMocks.getCommunityChatFileDownload.mockReset();
  pdfLifecycle.mounted.mockClear();
  pdfLifecycle.unmounted.mockClear();
  resetMobileOverlayHistoryForTests();
  window.history.replaceState({}, '', '/');
  vi.spyOn(window.history, 'back').mockImplementation(() => {});
  originalCreateObjectUrl = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  originalRevokeObjectUrl = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  originalFullscreenElement = Object.getOwnPropertyDescriptor(document, 'fullscreenElement');
  originalExitFullscreen = Object.getOwnPropertyDescriptor(document, 'exitFullscreen');
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectUrl });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectUrl });
  createObjectUrl.mockClear();
  revokeObjectUrl.mockClear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(['<script>window.started = true</script>'], { type: 'application/octet-stream' }),
    })),
  );
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  if (originalCreateObjectUrl) Object.defineProperty(URL, 'createObjectURL', originalCreateObjectUrl);
  else delete (URL as Partial<typeof URL>).createObjectURL;
  if (originalRevokeObjectUrl) Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectUrl);
  else delete (URL as Partial<typeof URL>).revokeObjectURL;
  if (originalFullscreenElement) Object.defineProperty(document, 'fullscreenElement', originalFullscreenElement);
  else delete (document as Partial<Document>).fullscreenElement;
  if (originalExitFullscreen) Object.defineProperty(document, 'exitFullscreen', originalExitFullscreen);
  else delete (document as Partial<Document>).exitFullscreen;
  vi.unstubAllGlobals();
  resetMobileOverlayHistoryForTests();
  vi.restoreAllMocks();
});

async function mountHtmlPreview() {
  const host = document.createElement('div');
  document.body.append(host);
  const fileUrl = 'https://files.example/interactive.html?signature=test';
  const app = createApp({
    setup() {
      return () =>
        h(FilePreview, {
          visible: true,
          showNext: true,
          fileInfo: {
            id: 'html-1',
            fileName: 'interactive.html',
            fileType: 'text/html',
            fileUrl,
            category: 'text',
          },
        });
    },
  });
  app.mount(host);
  await nextTick();
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();

  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { fileUrl };
}

async function mountPdfPreview(extraProps: Record<string, unknown> = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const fileUrl = 'https://files.example/preview.pdf?signature=test';
  const app = createApp({
    setup() {
      return () =>
        h(FilePreview, {
          ...extraProps,
          visible: true,
          showNext: true,
          fileInfo: {
            id: 'pdf-1',
            fileName: 'preview.pdf',
            fileType: 'application/pdf',
            fileUrl,
            category: 'pdf',
          },
        });
    },
  });
  app.mount(host);
  await nextTick();
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();

  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { fileUrl };
}

async function mountWordPreview() {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup() {
      return () =>
        h(FilePreview, {
          visible: true,
          fileInfo: {
            id: 'word-1',
            fileName: 'preview.docx',
            fileType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            fileUrl: 'https://files.example/preview.docx?signature=test',
            category: 'word',
          },
        });
    },
  });
  app.mount(host);

  await vi.waitFor(() => expect(document.body.querySelector('.docx-toc-link')).not.toBeNull());

  cleanup = () => {
    app.unmount();
    host.remove();
  };
}

async function mountImagePreview() {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup() {
      return () =>
        h(FilePreview, {
          visible: true,
          fileInfo: {
            id: 'image-1',
            fileName: 'preview.png',
            fileType: 'image/png',
            fileUrl: 'https://files.example/preview.png?signature=test',
            category: 'image',
          },
        });
    },
  });
  app.mount(host);
  await nextTick();

  await vi.waitFor(() => expect(document.body.querySelector('.preview-image')).not.toBeNull());
  const image = document.body.querySelector<HTMLImageElement>('.preview-image')!;
  await prepareImageLayout(image);

  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return image;
}

async function prepareImageLayout(image: HTMLImageElement, naturalWidth = 720, naturalHeight = 6000) {
  const viewport = image.closest<HTMLElement>('.preview-image-container');
  if (!viewport) throw new Error('Image viewport did not render');
  Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 360 });
  Object.defineProperty(viewport, 'clientHeight', { configurable: true, value: 640 });
  Object.defineProperty(viewport, 'scrollWidth', {
    configurable: true,
    get: () => Number.parseFloat(viewport.querySelector<HTMLElement>('.preview-image-stage')?.style.width || '360'),
  });
  Object.defineProperty(viewport, 'scrollHeight', {
    configurable: true,
    get: () => Number.parseFloat(viewport.querySelector<HTMLElement>('.preview-image-stage')?.style.height || '640'),
  });
  Object.defineProperty(image, 'naturalWidth', { configurable: true, value: naturalWidth });
  Object.defineProperty(image, 'naturalHeight', { configurable: true, value: naturalHeight });
  image.dispatchEvent(new Event('load'));
  await nextTick();
}

async function mountUnsupportedPreview() {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup() {
      return () =>
        h(FilePreview, {
          visible: true,
          showNext: true,
          fileInfo: {
            id: 'binary-1',
            fileName: 'program.bin',
            fileType: 'application/octet-stream',
            fileUrl: 'https://files.example/program.bin?signature=test',
            category: 'other',
          },
        });
    },
  });
  app.mount(host);
  await nextTick();

  cleanup = () => {
    app.unmount();
    host.remove();
  };
}

function dispatchTouch(
  image: HTMLImageElement,
  type: 'touchstart' | 'touchmove' | 'touchend',
  touches: Array<{ clientX: number; clientY: number }>,
) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  // jsdom 没有原生 TouchList；组件通过下标访问 TouchList，这里补齐同样的形状，
  // 避免测试夹具和真实移动端事件的行为不一致。
  const touchList = Object.assign(
    {
      0: touches[0],
      1: touches[1],
      length: touches.length,
    },
    {
      item(index: number) {
        return touches[index] ?? null;
      },
    },
  ) as unknown as TouchList;
  Object.defineProperty(event, 'touches', { configurable: true, value: touchList });
  Object.defineProperty(event, 'changedTouches', { configurable: true, value: touchList });
  image.dispatchEvent(event);
  return event;
}

describe('FilePreview HTML sandbox', () => {
  it('loads HTML directly in an isolated iframe instead of injecting it into the app DOM', async () => {
    const { fileUrl } = await mountHtmlPreview();
    const iframe = document.body.querySelector<HTMLIFrameElement>('iframe.html-preview-iframe');

    expect(iframe).not.toBeNull();
    expect(fetch).toHaveBeenCalledWith(fileUrl, { mode: 'cors', signal: expect.any(AbortSignal) });
    expect(createObjectUrl).not.toHaveBeenCalled();
    const htmlSource = iframe?.getAttribute('srcdoc') || '';
    expect(htmlSource).toContain('data-light-note-anchor-bridge');
    expect(htmlSource).toContain('<script>window.started = true</script>');
    expect(iframe?.hasAttribute('src')).toBe(false);
    expect(htmlSource).toContain('<base href="about:blank">');
    expect(iframe?.getAttribute('sandbox')).toBe(HTML_PREVIEW_SANDBOX);
    expect(iframe?.getAttribute('referrerpolicy')).toBe(HTML_PREVIEW_REFERRER_POLICY);
    expect(iframe?.getAttribute('allow')).toBe('fullscreen');
    expect(document.body.querySelector('.html-container')).toBeNull();

    cleanup?.();
    cleanup = undefined;
    expect(document.querySelector('.html-preview-iframe')).toBeNull();
  });

  it('shows a recoverable error when HTML loading times out', async () => {
    let expire: (() => void) | undefined;
    const originalSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      callback: () => void,
      delay?: number,
      ...args: unknown[]
    ) => {
      if (delay === 30_000) expire = callback;
      return originalSetTimeout(callback, delay, ...args);
    }) as typeof setTimeout);
    await mountHtmlPreview();
    expect(expire).toBeTypeOf('function');
    expire?.();
    await nextTick();
    expect(document.querySelector('.html-preview-iframe')).toBeNull();
    expect(document.querySelector('.retry-btn')).not.toBeNull();
    document.querySelector<HTMLButtonElement>('.retry-btn')!.click();
    await vi.waitFor(() => expect(document.querySelector('.html-preview-iframe')).not.toBeNull());
    document.querySelector('.html-preview-iframe')!.dispatchEvent(new Event('load'));
    await nextTick();
    expect(document.querySelector('.retry-btn')).toBeNull();
  });

  it('keeps the normal controls until fullscreen, then exits with the top-right action', async () => {
    await mountHtmlPreview();
    const iframe = document.body.querySelector<HTMLIFrameElement>('iframe.html-preview-iframe');
    iframe?.dispatchEvent(new Event('load'));
    await nextTick();

    const previewRoot = document.body.querySelector<HTMLElement>('.fullscreen-preview');
    expect(previewRoot).not.toBeNull();
    expect(document.body.querySelector('.preview-controls')).not.toBeNull();

    let fullscreenElement: Element | null = null;
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => fullscreenElement,
    });
    const requestFullscreen = vi.fn(async () => {
      fullscreenElement = previewRoot;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    const exitFullscreen = vi.fn(async () => {
      fullscreenElement = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    Object.defineProperty(previewRoot, 'requestFullscreen', { configurable: true, value: requestFullscreen });
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });

    document.body.querySelector<HTMLButtonElement>('.header-fullscreen-btn')?.click();
    await nextTick();

    expect(requestFullscreen).toHaveBeenCalledOnce();
    expect(previewRoot?.classList.contains('html-fullscreen-mode')).toBe(true);
    expect(document.body.querySelector('.preview-controls')).toBeNull();
    expect(document.body.querySelector('.fullscreen-exit-bar')).not.toBeNull();
    expect(document.body.querySelector('.exit-fullscreen-btn')).not.toBeNull();

    document.body.querySelector<HTMLButtonElement>('.exit-fullscreen-btn')?.click();
    await nextTick();

    expect(exitFullscreen).toHaveBeenCalledOnce();
    expect(previewRoot?.classList.contains('html-fullscreen-mode')).toBe(false);
    expect(document.body.querySelector('.preview-controls')).not.toBeNull();
  });

  it('uses Escape to exit HTML fullscreen before closing the preview', async () => {
    await mountHtmlPreview();
    const iframe = document.body.querySelector<HTMLIFrameElement>('iframe.html-preview-iframe');
    iframe?.dispatchEvent(new Event('load'));
    await nextTick();

    const previewRoot = document.body.querySelector<HTMLElement>('.fullscreen-preview');
    let fullscreenElement: Element | null = null;
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => fullscreenElement,
    });
    Object.defineProperty(previewRoot, 'requestFullscreen', {
      configurable: true,
      value: vi.fn(async () => {
        fullscreenElement = previewRoot;
        document.dispatchEvent(new Event('fullscreenchange'));
      }),
    });
    const exitFullscreen = vi.fn(async () => {
      fullscreenElement = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });

    document.body.querySelector<HTMLButtonElement>('.header-fullscreen-btn')?.click();
    await nextTick();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await nextTick();

    expect(exitFullscreen).toHaveBeenCalledOnce();
    expect(previewRoot?.classList.contains('html-fullscreen-mode')).toBe(false);
    expect(previewRoot?.isConnected).toBe(true);
  });
});

describe('FilePreview PDF preview', () => {
  it('本人文件渲染成功后才记访问，同次预览重复渲染不会挤掉更新的访问', async () => {
    const keys = () => readDesk(personalDeskOwner(previewUser)).opened.map((entry) => entry.key);
    await mountPdfPreview();
    expect(keys()).toEqual([]);
    const rendered = document.body.querySelector<HTMLButtonElement>('.pdf-rendered')!;
    rendered.click();
    await nextTick();
    expect(keys()).toEqual(['file-pdf-1']);
    recordDeskVisit(previewUser, 'note', 'n1');
    rendered.click();
    await nextTick();
    expect(keys()).toEqual(['note-n1', 'file-pdf-1']);
  });

  it('加载失败的文件不记访问', async () => {
    await mountPdfPreview();
    document.body.querySelector<HTMLButtonElement>('.pdf-fail')!.click();
    await nextTick();
    expect(readDesk(personalDeskOwner(previewUser)).opened).toEqual([]);
  });

  it('passes the signed URL to the local PDF renderer instead of relying on an iframe plugin', async () => {
    const { fileUrl } = await mountPdfPreview();
    const preview = document.body.querySelector<HTMLElement>('.pdf-preview-stub');

    expect(preview?.dataset.src).toBe(fileUrl);
    expect(preview?.dataset.fileName).toBe('preview.pdf');
    expect(document.body.querySelector('iframe.preview-iframe')).toBeNull();
  });

  it('从摘录记下的页码开始，并把摘录能力交给 PDF 预览；手机底部摘录条出现时让开悬浮控制栏', async () => {
    rememberPdfPage('pdf-1', 7);
    await mountPdfPreview({ pdfExcerpt: { mode: 'pick', file: { fileId: 'pdf-1', fileName: 'preview.pdf' } } });
    const preview = document.body.querySelector<HTMLElement>('.pdf-preview-stub');
    expect(preview?.dataset.initialPage).toBe('7');
    expect(preview?.dataset.excerptMode).toBe('pick');
    document.body.querySelector<HTMLButtonElement>('.pdf-rendered')?.click();
    await nextTick();
    expect(document.body.querySelector('.preview-controls')).not.toBeNull();
    document.body.querySelector<HTMLButtonElement>('.pdf-dock')?.click();
    await nextTick();
    expect(document.body.querySelector('.preview-controls')).toBeNull();
  });

  it('别人分享的文件只能复制，不交出摘录能力', async () => {
    await mountPdfPreview({
      previewAccess: { kind: 'share', token: 'token-1' },
      pdfExcerpt: { mode: 'pick', file: { fileId: 'pdf-1', fileName: 'preview.pdf' } },
    });
    expect(document.body.querySelector<HTMLElement>('.pdf-preview-stub')?.dataset.excerptMode).toBe('copy');
  });
});

describe('FilePreview embedded mode', () => {
  it('嵌入参考栏时不全屏、不锁页面滚动、不占用 Esc，也不显示自带标题栏', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    document.body.style.overflow = 'auto';
    const close = vi.fn();
    const app = createApp({
      setup() {
        return () =>
          h(FilePreview, {
            visible: true,
            embedded: true,
            fileInfo: {
              id: 'pdf-embedded',
              fileName: 'reference.pdf',
              fileType: 'application/pdf',
              fileUrl: 'https://files.example/reference.pdf?signature=test',
              category: 'pdf',
            },
            onClose: close,
            'onUpdate:visible': close,
          });
      },
    });
    app.mount(host);
    await nextTick();
    await Promise.resolve();
    await nextTick();
    cleanup = () => {
      app.unmount();
      host.remove();
    };
    const root = host.querySelector<HTMLElement>('.fullscreen-preview');
    expect(root?.classList.contains('is-embedded')).toBe(true);
    expect(root?.querySelector('.preview-header')).toBeNull();
    expect(document.body.style.overflow).toBe('auto');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await nextTick();
    expect(close).not.toHaveBeenCalled();
    app.unmount();
    cleanup = () => host.remove();
    expect(document.body.style.overflow).toBe('auto');
  });
});

describe('FilePreview Word anchors', () => {
  it('scrolls to a Word TOC bookmark without changing the preview URL history', async () => {
    window.history.replaceState({}, '', '/cloudSpace?fileId=1448');
    await mountWordPreview();

    const target = document.body.querySelector<HTMLElement>('#_TocTarget');
    const link = document.body.querySelector<HTMLAnchorElement>('.docx-toc-link');
    const linkText = link?.querySelector('span');
    if (!target || !linkText) throw new Error('Word TOC fixture did not render');

    const scrollIntoView = vi.fn();
    Object.defineProperty(target, 'scrollIntoView', { configurable: true, value: scrollIntoView });

    const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
    linkText.dispatchEvent(clickEvent);
    await nextTick();

    expect(clickEvent.defaultPrevented).toBe(true);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe(
      '/cloudSpace?fileId=1448',
    );
    expect(document.body.querySelector('.office-preview-container')).not.toBeNull();
  });
});

describe('FilePreview derived previews', () => {
  it('聊天文件通过专用鉴权来源复用派生预览，不回落到个人云空间接口', async () => {
    filePreviewApiMocks.resolveCommunityChatFilePreview.mockResolvedValue({
      fileId: '42',
      strategy: 'converted_pdf',
      previewType: 'converted-pdf',
      formatId: 'legacy-word',
      status: 'ready',
      errorCode: '',
      pollAfterMs: 0,
      previewUrl: 'https://files.example/chat-derived.pdf?signature=test',
    });
    communityChatApiMocks.getCommunityChatFileDownload.mockResolvedValue({
      status: 200,
      data: { downloadUrl: 'https://files.example/chat-source.doc?signature=test' },
    });
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(FilePreview, {
            visible: true,
            previewAccess: { kind: 'community_chat_file', publicId: 'file-public-1' },
            fileInfo: {
              id: 'file-public-1',
              fileName: 'legacy.doc',
              fileType: 'application/msword',
              category: 'word',
            },
          });
      },
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await vi.waitFor(() =>
      expect(document.body.querySelector<HTMLElement>('.pdf-preview-stub')?.dataset.src).toBe(
        'https://files.example/chat-derived.pdf?signature=test',
      ),
    );
    expect(filePreviewApiMocks.resolveCommunityChatFilePreview).toHaveBeenCalledWith('file-public-1', undefined);
    expect(filePreviewApiMocks.resolveOwnedFilePreview).not.toHaveBeenCalled();
    expect(filePreviewApiMocks.prepareOwnedFilePreview).not.toHaveBeenCalled();
    expect(document.body.querySelector('.file-preview-backlinks')).toBeNull();
  });

  it('聊天压缩包浏览过程中到期时通知聊天层关闭预览', async () => {
    filePreviewApiMocks.resolveCommunityChatFilePreview.mockResolvedValue({
      fileId: '43',
      strategy: 'archive_manifest',
      previewType: 'archive',
      formatId: 'archive',
      status: 'ready',
      errorCode: '',
      pollAfterMs: 0,
    });
    communityChatApiMocks.getCommunityChatFileDownload.mockResolvedValue({
      status: 200,
      data: { downloadUrl: 'https://files.example/chat-archive.zip?signature=test' },
    });
    const sourceExpired = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(FilePreview, {
            visible: true,
            previewAccess: { kind: 'community_chat_file', publicId: 'archive-public-1' },
            fileInfo: {
              id: 'archive-public-1',
              fileName: 'archive.zip',
              fileType: 'application/zip',
              category: 'compress',
            },
            onSourceExpired: sourceExpired,
          });
      },
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await vi.waitFor(() => expect(document.body.querySelector('.archive-preview-expire')).not.toBeNull());
    expect(document.body.querySelector<HTMLElement>('.archive-preview-stub')?.dataset.communityChatPublicId).toBe(
      'archive-public-1',
    );
    document.body.querySelector<HTMLButtonElement>('.archive-preview-expire')?.click();
    await vi.waitFor(() => expect(sourceExpired).toHaveBeenCalledTimes(1));
    expect(document.body.querySelector('.preview-error')).toBeNull();
  });

  it.each([
    {
      fileName: 'legacy.doc',
      fileType: 'application/msword',
      strategy: 'converted_pdf',
      previewType: 'converted-pdf',
      formatId: 'legacy-word',
      selector: '.pdf-preview-stub',
      artifact: 'derived.pdf',
    },
    {
      fileName: 'legacy.xls',
      fileType: 'application/vnd.ms-excel',
      strategy: 'converted_xlsx',
      previewType: 'converted-xlsx',
      formatId: 'legacy-excel',
      selector: '.office-retry-fixture',
      artifact: 'derived.xlsx',
    },
  ])('opens $fileName in the viewer for its derived format', async (fixture) => {
    const state = {
      fileId: 'legacy-1',
      strategy: fixture.strategy,
      previewType: fixture.previewType,
      formatId: fixture.formatId,
      errorCode: '',
      pollAfterMs: 0,
    };
    const previewUrl = `https://files.example/${fixture.artifact}?signature=test`;
    filePreviewApiMocks.resolveOwnedFilePreview.mockResolvedValue({ ...state, status: 'missing' });
    filePreviewApiMocks.prepareOwnedFilePreview.mockResolvedValue({
      ...state,
      status: 'ready',
      previewUrl,
    });
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(FilePreview, {
            visible: true,
            fileInfo: {
              id: 'legacy-1',
              fileName: fixture.fileName,
              fileType: fixture.fileType,
              fileUrl: `https://files.example/${fixture.fileName}?signature=test`,
            },
          });
      },
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await vi.waitFor(() =>
      expect(document.body.querySelector<HTMLElement>(fixture.selector)?.dataset.src).toBe(previewUrl),
    );
    expect(filePreviewApiMocks.prepareOwnedFilePreview).toHaveBeenCalledWith('legacy-1', false);
  });

  it('opens an archive directory viewer instead of extracting the archive', async () => {
    filePreviewApiMocks.resolveOwnedFilePreview.mockResolvedValue({
      fileId: 'archive-1',
      strategy: 'archive_manifest',
      previewType: 'archive',
      formatId: 'archive',
      status: 'ready',
      errorCode: '',
      pollAfterMs: 0,
    });
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(FilePreview, {
            visible: true,
            fileInfo: {
              id: 'archive-1',
              fileName: 'archive.zip',
              fileType: 'application/zip',
              fileUrl: 'https://files.example/archive.zip?signature=test',
              category: 'compress',
            },
          });
      },
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await vi.waitFor(() => expect(document.body.querySelector('.archive-preview-stub')).not.toBeNull());
    expect(document.body.querySelector('.unsupported-preview')).toBeNull();
  });

  it('waits for a shared image URL before mounting the image, then completes loading', async () => {
    let resolveDownload!: (value: unknown) => void;
    filePreviewApiMocks.prepareSharedFilePreview.mockReturnValue(new Promise((resolve) => { resolveDownload = resolve; }));
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup: () => () => h(FilePreview, {
        visible: true,
        previewAccess: { kind: 'share', token: 'share-fixture', accessCode: 'A123' },
        fileInfo: { id: 'shared-image', fileName: 'shared.png', fileType: 'image/png', fileUrl: '', category: 'image' },
      }),
    });
    app.mount(host);
    cleanup = () => { app.unmount(); host.remove(); };
    await vi.waitFor(() => expect(filePreviewApiMocks.prepareSharedFilePreview).toHaveBeenCalledWith('share-fixture', 'A123', false));
    expect(document.body.querySelector('.preview-image')).toBeNull();
    expect(document.body.querySelector('.preview-loading')).not.toBeNull();
    resolveDownload({ previewType: 'image', status: 'ready', sourceDownloadUrl: 'https://files.example/shared.png' });
    await vi.waitFor(() => expect(document.body.querySelector('.preview-image')?.getAttribute('src')).toBe('https://files.example/shared.png'));
    document.body.querySelector('.preview-image')!.dispatchEvent(new Event('load'));
    await nextTick();
    expect(document.body.querySelector('.preview-error')).toBeNull();
    expect(document.body.querySelector('.preview-loading')).toBeNull();
    expect(commonHttpMocks.getFileShareDownload).not.toHaveBeenCalled();
  });

  it('authorizes a shared archive once and passes its short-lived ticket to the directory viewer', async () => {
    filePreviewApiMocks.prepareSharedFilePreview.mockResolvedValue({
      fileId: 'archive-shared',
      strategy: 'archive_manifest',
      previewType: 'archive',
      formatId: 'archive',
      status: 'ready',
      errorCode: '',
      pollAfterMs: 0,
      previewTicket: 'preview-ticket-value',
      sourceDownloadUrl: 'https://files.example/shared.7z?signature=test',
    });
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(FilePreview, {
            visible: true,
            previewAccess: { kind: 'share', token: 'share-token-value', accessCode: 'A123' },
            fileInfo: {
              id: 'archive-shared',
              fileName: 'shared.7z',
              fileType: 'application/x-7z-compressed',
              category: 'compress',
            },
          });
      },
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await vi.waitFor(() =>
      expect(document.body.querySelector<HTMLElement>('.archive-preview-stub')?.dataset.ticket).toBe(
        'preview-ticket-value',
      ),
    );
    expect(filePreviewApiMocks.prepareSharedFilePreview).toHaveBeenCalledWith('share-token-value', 'A123', false);
    expect(filePreviewApiMocks.resolveOwnedFilePreview).not.toHaveBeenCalled();
    expect(document.body.querySelector('.preview-controls')).not.toBeNull();
    expect(document.body.querySelector('.file-preview-backlinks')).toBeNull();
  });
});

describe('FilePreview community chat downloads', () => {
  it('从预览内下载时重新获取短期签名，避免复用已过期 URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, body: null, arrayBuffer: async () => new TextEncoder().encode('chat attachment').buffer })),
    );
    communityChatApiMocks.getCommunityChatFileDownload
      .mockResolvedValueOnce({ status: 200, data: { downloadUrl: 'https://files.example/source-old.txt' } })
      .mockResolvedValueOnce({ status: 200, data: { downloadUrl: 'https://files.example/source-fresh.txt' } });
    commonHttpMocks.requestAndroidDownload.mockReturnValue(true);
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(FilePreview, {
            visible: true,
            previewAccess: { kind: 'community_chat_file', publicId: 'file-public-1' },
            fileInfo: {
              id: 'file-public-1',
              fileName: 'notes.txt',
              fileType: 'text/plain',
              category: 'text',
            },
          });
      },
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await vi.waitFor(() => expect(document.body.querySelector('.preview-controls button')).not.toBeNull());
    document.body.querySelector<HTMLButtonElement>('.preview-controls button')?.click();

    await vi.waitFor(() =>
      expect(commonHttpMocks.requestAndroidDownload).toHaveBeenCalledWith(
        'https://files.example/source-fresh.txt',
        'notes.txt',
      ),
    );
    expect(communityChatApiMocks.getCommunityChatFileDownload).toHaveBeenCalledTimes(2);
  });

  it('服务端返回 410 时通知聊天层立即收起预览并更新过期卡片', async () => {
    communityChatApiMocks.getCommunityChatFileDownload.mockRejectedValue(
      Object.assign(new Error('expired'), { status: 410 }),
    );
    const sourceExpired = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(FilePreview, {
            visible: true,
            previewAccess: { kind: 'community_chat_file', publicId: 'file-public-1' },
            fileInfo: {
              id: 'file-public-1',
              fileName: 'notes.txt',
              fileType: 'text/plain',
              category: 'text',
            },
            onSourceExpired: sourceExpired,
          });
      },
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await vi.waitFor(() => expect(sourceExpired).toHaveBeenCalledTimes(1));
    expect(document.body.querySelector('.preview-error')).toBeNull();
  });
});

describe('FilePreview unified bottom controls', () => {
  it('keeps navigation and download in the bottom bar for unsupported files', async () => {
    await mountUnsupportedPreview();

    const controls = document.body.querySelector('.preview-controls');
    expect(controls).not.toBeNull();
    expect(controls?.querySelectorAll('button')).toHaveLength(3);
    expect(document.body.querySelector('.unsupported-preview button')).toBeNull();
  });
});

describe('FilePreview text request lifecycle', () => {
  it('does not let an older slow response overwrite the newly selected file', async () => {
    let resolveFirstResponse: ((value: unknown) => void) | undefined;
    const firstResponse = new Promise((resolve) => {
      resolveFirstResponse = resolve;
    });
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(firstResponse)
      .mockResolvedValueOnce({ ok: true, body: null, arrayBuffer: async () => new TextEncoder().encode('new file content').buffer });
    vi.stubGlobal('fetch', fetchMock);

    const host = document.createElement('div');
    document.body.append(host);
    const fileInfo = ref({
      id: 'text-1',
      fileName: 'first.txt',
      fileType: 'text/plain',
      fileUrl: 'https://files.example/first.txt?signature=test',
      category: 'text',
    });
    const app = createApp({
      setup() {
        return () => h(FilePreview, { visible: true, fileInfo: fileInfo.value });
      },
    });
    app.mount(host);
    await nextTick();
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    fileInfo.value = {
      ...fileInfo.value,
      id: 'text-2',
      fileName: 'second.txt',
      fileUrl: 'https://files.example/second.txt?signature=test',
    };
    await vi.waitFor(() =>
      expect(document.body.querySelector('.preview-text')?.textContent).toContain('new file content'),
    );

    resolveFirstResponse?.({ ok: true, body: null, arrayBuffer: async () => new TextEncoder().encode('old file content').buffer });
    await Promise.resolve();
    await nextTick();

    expect(document.body.querySelector('.preview-text')?.textContent).toContain('new file content');
    const menu = document.body.querySelector<HTMLElement>('.selection-menu-stub');
    expect(menu?.dataset.content).toContain('preview-text');
    expect(document.body.querySelector('.preview-text')?.textContent).not.toContain('old file content');
  });
});

describe('FilePreview resource backlinks', () => {
  it('places the compact backlink trigger in the file header instead of covering preview content', async () => {
    await mountImagePreview();

    const backlinks = document.body.querySelector<HTMLElement>('.file-preview-backlinks');
    expect(backlinks?.dataset.compact).toBe('true');
    expect(backlinks?.dataset.placement).toBe('header');
    expect(backlinks?.closest('.preview-title')).not.toBeNull();
    expect(document.body.querySelector('.preview-content .file-preview-backlinks')).toBeNull();
  });
});

describe('FilePreview mobile image gestures', () => {
  it('uses the shared mobile overlay history marker so Android back closes the preview first', async () => {
    await mountImagePreview();

    expect(window.history.state[MOBILE_OVERLAY_HISTORY_STATE_KEY]).toMatch(/^overlay-/);
  });

  it('turns an enlarged long image into a native scroll surface while retaining pinch zoom', async () => {
    const image = await mountImagePreview();

    const pinchStart = dispatchTouch(image, 'touchstart', [
      { clientX: 100, clientY: 100 },
      { clientX: 200, clientY: 100 },
    ]);
    const pinchMove = dispatchTouch(image, 'touchmove', [
      { clientX: 80, clientY: 100 },
      { clientX: 220, clientY: 100 },
    ]);
    await nextTick();

    expect(pinchStart.defaultPrevented).toBe(true);
    expect(pinchMove.defaultPrevented).toBe(true);
    expect(document.body.querySelector('.zoom-value-btn')?.textContent).toContain('140%');
    const stage = document.body.querySelector<HTMLElement>('.preview-image-stage');
    expect(Number.parseFloat(stage?.style.height || '0')).toBeGreaterThan(640);

    dispatchTouch(image, 'touchend', []);
    const singleTouchStart = dispatchTouch(image, 'touchstart', [{ clientX: 150, clientY: 150 }]);
    const singleTouchMove = dispatchTouch(image, 'touchmove', [{ clientX: 150, clientY: 110 }]);

    expect(singleTouchStart.defaultPrevented).toBe(false);
    expect(singleTouchMove.defaultPrevented).toBe(false);
    expect(image.closest('.preview-image-container')?.classList.contains('is-scrollable')).toBe(true);
  });

  it('lets desktop users drag the scroll surface after zooming a long image', async () => {
    const image = await mountImagePreview();
    const viewport = image.closest<HTMLElement>('.preview-image-container')!;
    document.body.querySelectorAll<HTMLButtonElement>('.image-control-group button')[2]?.click();
    await nextTick();
    viewport.scrollTop = 240;

    viewport.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientY: 120 }));
    viewport.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, cancelable: true, clientY: 70 }));
    viewport.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientY: 70 }));

    expect(viewport.scrollTop).toBe(290);
  });

  it('resets image transform when switching to another file', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const fileInfo = ref({
      id: 'image-1',
      fileName: 'first.png',
      fileType: 'image/png',
      fileUrl: 'https://files.example/first.png?signature=test',
      category: 'image',
    });
    const app = createApp({
      setup() {
        return () => h(FilePreview, { visible: true, fileInfo: fileInfo.value });
      },
    });
    app.mount(host);
    await nextTick();
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    const firstImage = document.body.querySelector<HTMLImageElement>('.preview-image')!;
    await prepareImageLayout(firstImage);
    dispatchTouch(firstImage, 'touchstart', [
      { clientX: 100, clientY: 100 },
      { clientX: 200, clientY: 100 },
    ]);
    dispatchTouch(firstImage, 'touchmove', [
      { clientX: 80, clientY: 100 },
      { clientX: 220, clientY: 100 },
    ]);
    await nextTick();
    expect(document.body.querySelector('.zoom-value-btn')?.textContent).toContain('140%');

    fileInfo.value = {
      ...fileInfo.value,
      id: 'image-2',
      fileName: 'second.png',
      fileUrl: 'https://files.example/second.png?signature=test',
    };
    await nextTick();
    await vi.waitFor(() => expect(document.body.querySelector('.preview-image')).not.toBeNull());

    const secondImage = document.body.querySelector<HTMLImageElement>('.preview-image')!;
    await prepareImageLayout(secondImage);
    expect(document.body.querySelector('.zoom-value-btn')?.textContent).toContain('100%');
    expect(secondImage.getAttribute('style')).toContain('rotate(0deg)');
  });
});

describe('FilePreview HTML request lifecycle', () => {
  it('aborts a closed preview and ignores its response after reopening the same file', async () => {
    let finishOld: ((response: unknown) => void) | undefined;
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishOld = resolve;
          }),
      )
      .mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['new preview']) });
    vi.stubGlobal('fetch', fetchMock);
    const visible = ref(true);
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup: () => () =>
        h(FilePreview, {
          visible: visible.value,
          fileInfo: {
            id: 'same-html',
            fileName: 'page.html',
            category: 'text',
            fileType: 'text/html',
            fileUrl: 'https://files.example/page.html',
          },
        }),
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const oldSignal = fetchMock.mock.calls[0]?.[1]?.signal as AbortSignal | undefined;
    visible.value = false;
    await nextTick();

    expect(oldSignal?.aborted).toBe(true);
    visible.value = true;
    await vi.waitFor(() => expect(document.querySelector('iframe')?.getAttribute('srcdoc')).toContain('new preview'));
    finishOld?.({ ok: true, blob: async () => new Blob(['old preview']) });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
    expect(document.querySelector('iframe')?.getAttribute('srcdoc')).toContain('new preview');
    expect(document.querySelector('iframe')?.getAttribute('srcdoc')).not.toContain('old preview');
    cleanup();
    cleanup = undefined;
    expect(document.querySelector('.html-preview-iframe')).toBeNull();
  });
});

describe('FilePreview PDF recovery', () => {
  it('retries the same URL with a fresh PDF renderer and disposes the failed renderer', async () => {
    await mountPdfPreview();
    expect(pdfLifecycle.mounted).toHaveBeenCalledTimes(1);
    document.querySelector<HTMLButtonElement>('.pdf-fail')!.click();
    await nextTick();
    expect(document.querySelector('.preview-error')).not.toBeNull();
    document.querySelector<HTMLButtonElement>('.retry-btn')!.click();
    await nextTick();
    expect(pdfLifecycle.unmounted).toHaveBeenCalledTimes(1);
    expect(pdfLifecycle.mounted).toHaveBeenCalledTimes(2);
  });
});

describe('FilePreview Word recovery', () => {
  it('replaces the failed Word renderer when retrying the same file', async () => {
    await mountWordPreview();
    const failedRenderer = document.querySelector('.vue-office-docx');
    document.querySelector<HTMLButtonElement>('.docx-fail')!.click();
    await nextTick();
    expect(document.querySelector('.preview-error')).not.toBeNull();
    document.querySelector<HTMLButtonElement>('.retry-btn')!.click();
    await vi.waitFor(() => {
      expect(document.querySelector('.vue-office-docx')).not.toBeNull();
      expect(document.querySelector('.vue-office-docx')).not.toBe(failedRenderer);
    });
    expect(failedRenderer?.isConnected).toBe(false);
  });
});

describe('FilePreview spreadsheet and presentation recovery', () => {
  it.each([
    ['xlsx', 'excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    ['pptx', 'ppt', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ])('restarts a failed %s renderer at the same URL', async (extension, category, fileType) => {
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup: () => () =>
        h(FilePreview, {
          visible: true,
          fileInfo: {
            id: 'office-file',
            fileName: 'sample.' + extension,
            fileType,
            category,
            fileUrl: 'https://files.example/sample.' + extension,
          },
        }),
    });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };
    await vi.waitFor(() => expect(document.querySelector('.office-retry-fixture')).not.toBeNull());
    const failed = document.querySelector('.office-retry-fixture');
    document.querySelector<HTMLButtonElement>('.office-fail')!.click();
    await nextTick();
    document.querySelector<HTMLButtonElement>('.retry-btn')!.click();
    await vi.waitFor(() => {
      expect(document.querySelector('.office-retry-fixture')).not.toBeNull();
      expect(document.querySelector('.office-retry-fixture')).not.toBe(failed);
    });
    expect(failed?.isConnected).toBe(false);
  });
});

describe('FilePreview 同时打开与切换文件', () => {
  it('一次打开只请求一次，关闭重开和切换文件仍重新加载', async () => {
    const visible = ref(false);
    const fileInfo = ref({ id: '', fileName: 'sample.html', fileType: 'text/html', fileUrl: 'https://files.example/sample.html', category: 'text' });
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({ render: () => h(FilePreview, { visible: visible.value, fileInfo: fileInfo.value }) });
    app.mount(host);
    cleanup = () => { app.unmount(); host.remove(); };
    fileInfo.value = { ...fileInfo.value, id: 'first' };
    visible.value = true;
    await nextTick(); await Promise.resolve(); await nextTick();
    expect(fetch).toHaveBeenCalledTimes(1);
    visible.value = false; await nextTick();
    visible.value = true; await nextTick(); await Promise.resolve(); await nextTick();
    expect(fetch).toHaveBeenCalledTimes(2);
    fileInfo.value = { ...fileInfo.value, id: 'second' };
    await nextTick(); await Promise.resolve(); await nextTick();
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

describe('FilePreview 文本请求归属', () => {
  it('全屏预览将 GBK 歌词解码为中文', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([
      ...new TextEncoder().encode('[00:01]'), 0xd6, 0xd0, 0xce, 0xc4,
    ]))));
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({ render: () => h(FilePreview, {
      visible: true,
      fileInfo: { id: 'gbk-lyrics', fileName: '歌词.lrc', fileType: 'application/octet-stream', fileUrl: 'https://files.example/lyrics.lrc' },
    }) });
    app.mount(host);
    cleanup = () => { app.unmount(); host.remove(); };
    await vi.waitFor(() => expect(document.querySelector('.preview-text')?.textContent).toContain('[00:01]中文'));
  });

  it.each(['abort', 'resolve'])('同一文件重开后忽略旧请求的 %s，不结束新加载', async (completion) => {
    let oldResolve!: (value: any) => void;
    let oldReject!: (error: any) => void;
    let newResolve!: (value: any) => void;
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => new Promise((resolve, reject) => { oldResolve = resolve; oldReject = reject; }))
      .mockImplementationOnce(() => new Promise((resolve) => { newResolve = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    const visible = ref(true);
    const host = document.createElement('div');document.body.append(host);
    const fileInfo = { id: 'same-text', fileName: 'sample.txt', fileType: 'text/plain', category: 'text', fileUrl: 'https://files.example/sample.txt' };
    const app = createApp({ render: () => h(FilePreview, { visible: visible.value, fileInfo }) });
    app.mount(host);cleanup = () => { app.unmount(); host.remove(); };
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    visible.value = false;await nextTick();visible.value = true;await nextTick();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    if(completion === 'abort') oldReject(new DOMException('Cancelled','AbortError'));
    else oldResolve({ ok:true, arrayBuffer: async () => new TextEncoder().encode('OLD_CONTENT').buffer });
    await new Promise(resolve=>setTimeout(resolve,0));await nextTick();
    expect(document.querySelector('.preview-loading')).not.toBeNull();
    expect(document.querySelector('.fullscreen-preview')?.textContent).not.toContain('OLD_CONTENT');
    newResolve({ ok:true, arrayBuffer: async () => new TextEncoder().encode('NEW_CONTENT').buffer });
    await vi.waitFor(() => expect(document.querySelector('.fullscreen-preview')?.textContent).toContain('NEW_CONTENT'));
    expect(document.querySelector('.preview-loading')).toBeNull();
  });
});

describe('FilePreview 表格原生坐标', () => {
  it('已消费的 Escape、输入法与长按不关闭预览，下一次独立 Escape 才退出', async () => {
    const host = document.createElement('div'); document.body.append(host);
    const visible = ref(true);
    const app = createApp({ render: () => h(FilePreview, {
      visible: visible.value,
      'onUpdate:visible': (value: boolean) => { visible.value = value; },
      fileInfo: { id: 'escape-fixture', fileName: 'preview.pdf', fileType: 'application/pdf', fileUrl: 'https://files.example/preview.pdf' },
    }) });
    app.mount(host);
    cleanup = () => { app.unmount(); host.remove(); };
    await nextTick();
    const consumed = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    consumed.preventDefault(); document.dispatchEvent(consumed);
    for (const init of [{ repeat: true }, { isComposing: true }, { keyCode: 229 }]) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init }));
    }
    expect(visible.value).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    window.history.replaceState({}, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(visible.value).toBe(false);
  });
  it('点击、拖选与移出事件保留浏览器原生坐标', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({ render: () => h(FilePreview, {
      visible: true,
      fileInfo: { id: 'zoom-fixture', fileName: 'zoom.xlsx', fileType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', category: 'excel', fileUrl: 'https://files.example/zoom.xlsx' },
    }) });
    app.mount(host);
    cleanup = () => { app.unmount(); host.remove(); document.documentElement.style.zoom = ''; };
    await vi.waitFor(() => expect(document.querySelector('.office-retry-fixture')).not.toBeNull());
    const target = document.querySelector<HTMLElement>('.office-retry-fixture')!;
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ left: 18, top: 36 } as DOMRect);
    for (const type of ['mousedown', 'mousemove', 'mouseout']) {
      const receive = vi.fn((event: MouseEvent) => [event.offsetX, event.offsetY]);
      target.addEventListener(type, receive);
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 648, clientY: 261 }));
      expect(receive).toHaveBeenCalledOnce();
      const event = receive.mock.calls[0][0];
      expect(Object.hasOwn(event, 'offsetX')).toBe(false);
      expect(Object.hasOwn(event, 'offsetY')).toBe(false);
    }
  });
});

describe('FilePreview 表格查找快捷键', () => {
  it.each([
    {
      extension: 'xlsx',
      fileType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      modifier: { ctrlKey: true },
    },
    { extension: 'xls', fileType: 'application/vnd.ms-excel', modifier: { metaKey: true } },
  ])('在 $extension 预览内开关查找，退出后将快捷键交还给页面', async ({ extension, fileType, modifier }) => {
    const visible = ref(true);
    const previewUrl = 'https://files.example/workbook.xlsx';
    filePreviewApiMocks.resolveOwnedFilePreview.mockResolvedValue({
      status: 'ready',
      previewType: 'converted-xlsx',
      previewUrl,
    });
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      render: () => h(FilePreview, {
        visible: visible.value,
        fileInfo: { id: 'workbook', fileName: `workbook.${extension}`, fileType, fileUrl: previewUrl },
      }),
    });
    const pageShortcut = vi.fn();
    document.addEventListener('keydown', pageShortcut);
    app.mount(host);
    cleanup = () => {
      document.removeEventListener('keydown', pageShortcut);
      app.unmount();
      host.remove();
    };
    const pressFind = (target: EventTarget, repeat = false) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true, cancelable: true, repeat, ...modifier }));
    };
    const findInput = () => document.querySelector<HTMLInputElement>('.fullscreen-preview [role="search"] input');

    await vi.waitFor(() => expect(document.querySelector('.office-rendered')).not.toBeNull());
    document.querySelector<HTMLButtonElement>('.office-rendered')!.click();
    await nextTick();

    pressFind(document.body);
    await vi.waitFor(() => expect(findInput()).not.toBeNull());
    const input = findInput()!;
    expect(document.activeElement === input).toBe(true);
    pressFind(input, true);
    await nextTick();
    expect(findInput()).toBe(input);

    pressFind(input);
    await nextTick();
    expect(findInput()).toBeNull();
    expect(pageShortcut).not.toHaveBeenCalled();
    expect(document.querySelector('.fullscreen-preview')).not.toBeNull();

    visible.value = false;
    await nextTick();
    pressFind(document.body);
    expect(pageShortcut).toHaveBeenCalledOnce();
  });
});

describe('FilePreview 文本查找', () => {
  async function mountText(fileName: string, content: string, props: Record<string, unknown> = {}) {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(content)));
    const file = ref({ id: 'text-1', fileName, fileType: 'text/plain', fileUrl: 'https://files.example/a' });
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({ render: () => h(FilePreview, { visible: true, fileInfo: file.value, ...props }) });
    const pageShortcut = vi.fn();
    document.addEventListener('keydown', pageShortcut);
    app.mount(host);
    cleanup = () => {
      document.removeEventListener('keydown', pageShortcut);
      app.unmount();
      host.remove();
    };
    await vi.waitFor(() => expect(document.querySelector('.fullscreen-preview')?.textContent).toContain('预算'));
    const press = (target: EventTarget, key: string, init: KeyboardEventInit = {}) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    const bar = () => document.querySelector('.fullscreen-preview [role="search"]');
    const type = async (value: string) => {
      const input = bar()!.querySelector('input')!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await nextTick();
      press(input, 'Enter');
      await nextTick();
      return input;
    };
    return { file, pageShortcut, press, bar, type };
  }

  it.each(['a.txt', 'a.md', 'a.json'])('%s 用快捷键打开查找，可循环切换，Escape 只关闭查找', async (fileName) => {
    const { pageShortcut, press, bar, type } = await mountText(fileName, '预算 A，预算 B');
    press(document.body, 'f', { metaKey: true });
    await vi.waitFor(() => expect(bar()).not.toBeNull());
    const input = await type('预算');
    const count = () => bar()!.querySelector('[role="status"]')!.textContent!.trim();
    expect(count()).toBe('1 / 2');
    press(input, 'Enter');
    await nextTick();
    expect(count()).toBe('2 / 2');
    press(input, 'Enter');
    await nextTick();
    expect(count()).toBe('1 / 2');
    press(input, 'Escape');
    await nextTick();
    expect(bar()).toBeNull();
    expect(document.querySelector('.fullscreen-preview')).not.toBeNull();
    expect(pageShortcut).not.toHaveBeenCalled();
  });

  it('切换到另一个文件后关闭查找，不沿用上一个文件的关键词', async () => {
    const { file, press, bar, type } = await mountText('a.txt', '预算');
    press(document.body, 'f', { ctrlKey: true });
    await vi.waitFor(() => expect(bar()).not.toBeNull());
    await type('预算');
    file.value = { ...file.value, id: 'text-2', fileName: 'b.txt' };
    await vi.waitFor(() => expect(bar()).toBeNull());
    await vi.waitFor(() => expect(document.querySelector('.preview-text')?.textContent).toBe('预算'));
    press(document.body, 'f', { ctrlKey: true });
    await vi.waitFor(() => expect(bar()?.querySelector('input')?.value).toBe(''));
  });

  it('正文在查找后被替换（如流程图渲染）时，切换会按现在的内容重新查找', async () => {
    const { press, bar, type } = await mountText('a.md', '预算 A\n\n预算 B\n\n预算 C');
    press(document.body, 'f', { metaKey: true });
    await vi.waitFor(() => expect(bar()).not.toBeNull());
    const input = await type('预算');
    const count = () => bar()!.querySelector('[role="status"]')!.textContent!.trim();
    expect(count()).toBe('1 / 3');
    document.querySelectorAll('.markdown-container p')[1]!.innerHTML = '<svg></svg>';
    press(input, 'Enter');
    await vi.waitFor(() => expect(count()).toBe('1 / 2'));
  });

  it('嵌入页面时，焦点在预览外不抢快捷键，点进正文后才在文件里查找', async () => {
    const { pageShortcut, press, bar } = await mountText('a.txt', '预算', { embedded: true });
    press(document.body, 'f', { ctrlKey: true });
    await nextTick();
    expect(bar()).toBeNull();
    expect(pageShortcut).toHaveBeenCalledOnce();
    document.querySelector<HTMLElement>('.preview-text')!.focus();
    press(document.activeElement!, 'f', { ctrlKey: true });
    await vi.waitFor(() => expect(bar()).not.toBeNull());
    expect(pageShortcut).toHaveBeenCalledOnce();
  });
});


describe('FilePreview verified image content', () => {
  function mountVerified(
    fileInfo: ReturnType<typeof ref>,
    previewAccess?: { kind: 'community_chat_file'; publicId: string } | { kind: 'share'; token: string; accessCode?: string },
  ) {
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({ render: () => h(FilePreview, { visible: true, fileInfo: fileInfo.value, previewAccess }) });
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };
  }
  const file = (id = 'verified-image') => ({
    id,
    fileName: 'photo.heic',
    fileType: 'image/heic',
    fileUrl: '/unverified-original',
    category: 'image',
  });

  it('prepares a genuine HEIF derivative and never mounts the original HEIC as an image', async () => {
    const base = { previewType: 'image', strategy: 'image_display', formatId: 'heif', sourceDownloadUrl: '/original.heic', pollAfterMs: 500 };
    filePreviewApiMocks.resolveOwnedFilePreview.mockResolvedValue({ ...base, status: 'missing' });
    let finish!: (state: unknown) => void;
    filePreviewApiMocks.prepareOwnedFilePreview.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    mountVerified(ref(file()));
    await vi.waitFor(() => expect(filePreviewApiMocks.prepareOwnedFilePreview).toHaveBeenCalledWith('verified-image', false));
    expect(document.querySelector('.preview-image')).toBeNull();
    expect(document.querySelector('.preview-loading')).not.toBeNull();
    finish({ ...base, status: 'ready', previewUrl: '/display.webp' });
    await vi.waitFor(() => expect(document.querySelector('.preview-image')?.getAttribute('src')).toBe('/display.webp'));
    document.querySelector('.preview-image')!.dispatchEvent(new Event('load'));
    await nextTick();
    expect(document.querySelector('.preview-loading')).toBeNull();
    expect(document.querySelector('.preview-controls')).not.toBeNull();
    expect(document.querySelector('img[src="/original.heic"]')).toBeNull();
  });

  it('renders a readonly HEIF using temporary WebP and releases it when switching files', async () => {
    filePreviewApiMocks.resolveOwnedFilePreview
      .mockResolvedValueOnce({
        previewType: 'image',
        strategy: 'image_display',
        formatId: 'heif',
        status: 'missing',
        temporaryImagePreview: true,
        sourceDownloadUrl: '/readonly-original.heic',
      })
      .mockResolvedValue({ previewType: 'image', status: 'ready', sourceDownloadUrl: '/current.jpeg' });
    const image = new Blob(['webp'], { type: 'image/webp' });
    const url = 'blob:readonly-preview';
    createObjectUrl.mockReturnValueOnce(url);
    filePreviewApiMocks.renderOwnedTemporaryImagePreview.mockResolvedValue(image);
    const info = ref(file());
    mountVerified(info);

    await vi.waitFor(() => expect(document.querySelector('.preview-image')?.getAttribute('src')).toBe(url));
    expect(filePreviewApiMocks.renderOwnedTemporaryImagePreview).toHaveBeenCalledWith('verified-image', expect.any(AbortSignal));
    expect(filePreviewApiMocks.prepareOwnedFilePreview).not.toHaveBeenCalled();
    expect(createObjectUrl).toHaveBeenCalledWith(image);

    info.value = file('current');
    await vi.waitFor(() => expect(document.querySelector('.preview-image')?.getAttribute('src')).toBe('/current.jpeg'));
    expect(revokeObjectUrl).toHaveBeenCalledWith(url);
  });

  it('polls a genuine shared HEIF through its preview ticket, keeping its original download URL', async () => {
    const base = { previewType: 'image', strategy: 'image_display', formatId: 'heif', sourceDownloadUrl: '/shared-original.heic', pollAfterMs: 500 };
    filePreviewApiMocks.prepareSharedFilePreview.mockResolvedValue({ ...base, status: 'queued', previewTicket: 'heif-ticket' });
    filePreviewApiMocks.resolveSharedFilePreview.mockResolvedValue({ ...base, status: 'ready', previewUrl: '/shared-display.webp' });
    mountVerified(ref(file()), { kind: 'share', token: 'share-token', accessCode: 'A123' });
    await vi.waitFor(() => expect(document.querySelector('.preview-image')?.getAttribute('src')).toBe('/shared-display.webp'));
    expect(filePreviewApiMocks.prepareSharedFilePreview).toHaveBeenCalledExactlyOnceWith('share-token', 'A123', false);
    expect(filePreviewApiMocks.resolveSharedFilePreview).toHaveBeenCalledWith('heif-ticket');
    expect(filePreviewApiMocks.resolveOwnedFilePreview).not.toHaveBeenCalled();
    expect(commonHttpMocks.getFileShareDownload).not.toHaveBeenCalled();
  });

  it('shows a permanent HEIF decoding failure without a futile retry button', async () => {
    filePreviewApiMocks.resolveOwnedFilePreview.mockResolvedValue({ previewType: 'image', strategy: 'image_display', formatId: 'heif', status: 'failed', errorCode: 'IMAGE_SOURCE_INVALID' });
    mountVerified(ref(file()));
    await vi.waitFor(() => expect(document.querySelector('.preview-error')?.textContent).toContain('imagePreview.decode'));
    expect(document.querySelector('.preview-image')).toBeNull();
    expect(document.querySelector('.retry-btn')).toBeNull();
  });

  it('ignores an old HEIF conversion completion after switching to another image', async () => {
    const base = { previewType: 'image', strategy: 'image_display', formatId: 'heif', status: 'missing', sourceDownloadUrl: '/old.heic' };
    filePreviewApiMocks.resolveOwnedFilePreview.mockResolvedValueOnce(base).mockResolvedValue({ previewType: 'image', status: 'ready', sourceDownloadUrl: '/current.jpeg' });
    let finish!: (state: unknown) => void;
    filePreviewApiMocks.prepareOwnedFilePreview.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const info = ref(file('old')); mountVerified(info);
    await vi.waitFor(() => expect(filePreviewApiMocks.prepareOwnedFilePreview).toHaveBeenCalled());
    info.value = file('current');
    await vi.waitFor(() => expect(document.querySelector('.preview-image')?.getAttribute('src')).toBe('/current.jpeg'));
    finish({ ...base, status: 'ready', previewUrl: '/old.webp' });
    await nextTick(); await nextTick();
    expect(document.querySelector('.preview-image')?.getAttribute('src')).toBe('/current.jpeg');
  });

  it('opens HEIC-named JPEG bytes using the verified original URL', async () => {
    filePreviewApiMocks.resolveOwnedFilePreview.mockResolvedValue({
      previewType: 'image',
      status: 'ready',
      sourceMimeType: 'image/jpeg',
      sourceDownloadUrl: '/verified-jpeg',
    });
    mountVerified(ref(file()));
    await vi.waitFor(() =>
      expect(document.querySelector('.preview-image')?.getAttribute('src')).toBe('/verified-jpeg'),
    );
    expect(filePreviewApiMocks.resolveOwnedFilePreview).toHaveBeenCalledWith('verified-image');
    expect(document.querySelector('.unsupported-preview')).toBeNull();
  });

  it('explains an actually unsupported format without mounting an image or offering a generation retry', async () => {
    filePreviewApiMocks.resolveOwnedFilePreview.mockResolvedValue({
      previewType: 'unsupported',
      status: 'failed',
      formatId: 'heif',
      errorCode: 'IMAGE_SOURCE_UNSUPPORTED',
    });
    mountVerified(ref(file()));
    await vi.waitFor(() =>
      expect(document.querySelector('.unsupported-preview')?.textContent).toContain('imagePreview.originalUnsupported'),
    );
    expect(document.querySelector('.preview-image')).toBeNull();
    expect(document.querySelector('.retry-btn')).toBeNull();
  });

  it('uses the direct conversation scope to inspect an image without falling back to personal cloud storage', async () => {
    filePreviewApiMocks.resolveCommunityChatFilePreview.mockResolvedValue({
      previewType: 'image',
      status: 'ready',
      sourceDownloadUrl: '/verified-chat-jpeg',
    });
    mountVerified(ref(file()), { kind: 'community_chat_file', publicId: 'chat-public', peerId: 'chat-peer' });
    await vi.waitFor(() =>
      expect(document.querySelector('.preview-image')?.getAttribute('src')).toBe('/verified-chat-jpeg'),
    );
    expect(filePreviewApiMocks.resolveCommunityChatFilePreview).toHaveBeenCalledWith('chat-public', 'chat-peer');
    expect(filePreviewApiMocks.resolveOwnedFilePreview).not.toHaveBeenCalled();
  });

  it.each(['success', 'failure'])('ignores a late %s from the previous image inspection', async (outcome) => {
    let finish!: (value: unknown) => void;
    let fail!: (reason: unknown) => void;
    filePreviewApiMocks.resolveOwnedFilePreview
      .mockReturnValueOnce(
        new Promise((resolve, reject) => {
          finish = resolve;
          fail = reject;
        }),
      )
      .mockResolvedValueOnce({ previewType: 'image', status: 'ready', sourceDownloadUrl: '/current-jpeg' });
    const info = ref(file('old-image'));
    mountVerified(info);
    await vi.waitFor(() => expect(filePreviewApiMocks.resolveOwnedFilePreview).toHaveBeenCalledWith('old-image'));
    info.value = file('current-image');
    await vi.waitFor(() => expect(document.querySelector('.preview-image')?.getAttribute('src')).toBe('/current-jpeg'));
    if (outcome === 'success') finish({ previewType: 'image', status: 'ready', sourceDownloadUrl: '/old-jpeg' });
    else fail(new Error('old network error'));
    await nextTick();
    await nextTick();
    expect(document.querySelector('.preview-image')?.getAttribute('src')).toBe('/current-jpeg');
    expect(document.querySelector('.preview-error')).toBeNull();
  });
});

it('file preview protects loading until rendering/error, and releases on close', async () => {
  await mountPdfPreview();
  expect(requestActivitySnapshot().foreground).toBeGreaterThan(0);
  document.querySelector<HTMLButtonElement>('.pdf-fail')!.click();
  await nextTick();
  expect(requestActivitySnapshot().foreground).toBe(0);
  cleanup?.(); cleanup = undefined;
  await mountPdfPreview();
  expect(requestActivitySnapshot().foreground).toBeGreaterThan(0);
  cleanup?.(); cleanup = undefined;
  expect(requestActivitySnapshot().foreground).toBe(0);
});
