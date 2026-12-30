import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import CloudTextCardPreview from './CloudTextCardPreview.vue';

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

type MountedPreview = {
  host: HTMLElement;
  replace: (file: Record<string, unknown>) => void;
  unmount: () => void;
};

const mounted: MountedPreview[] = [];

function mockTextResponse(source: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      body: null,
      arrayBuffer: async () => new TextEncoder().encode(source).buffer,
    })),
  );
}

async function flushPreview() {
  for (let index = 0; index < 12; index += 1) {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  }
}

async function mountPreview(fileInfo: Record<string, unknown>) {
  const host = document.createElement('div');
  document.body.append(host);
  const current = ref(fileInfo);
  const app = createApp({
    setup() {
      return () => h(CloudTextCardPreview, { fileInfo: current.value });
    },
  });
  app.directive('mermaid', {});
  app.mount(host);
  const result = {
    host,
    replace: (file: Record<string, unknown>) => { current.value = file; },
    unmount: () => {
      app.unmount();
      host.remove();
    },
  };
  mounted.push(result);
  await flushPreview();
  return result;
}

async function waitForSelector<T extends Element>(host: HTMLElement, selector: string): Promise<T | null> {
  for (let index = 0; index < 80; index += 1) {
    const match = host.querySelector<T>(selector);
    if (match) return match;
    await new Promise((resolve) => setTimeout(resolve, 5));
    await nextTick();
  }
  return null;
}

beforeEach(() => {
  delete (globalThis as any).__LIGHT_NOTE_CLOUD_TEXT_PREVIEW_CACHE__;
  delete (globalThis as any).__LIGHT_NOTE_CLOUD_TEXT_PREVIEW_SCHEDULER__;
});

afterEach(() => {
  mounted.splice(0).forEach((item) => item.unmount());
  vi.unstubAllGlobals();
});

describe('CloudTextCardPreview', () => {
  it('纯文本保留首行缩进和段落，标签样式的内容仍按原文显示', async () => {
    mockTextResponse('\r\n  第一行\r\n\r\n  <b>第二行</b>');
    const { host } = await mountPreview({
      id: 'plain', fileName: '会议记录.txt', fileType: 'text/plain', fileUrl: '/notes.txt',
    });
    expect(host.querySelector('pre')?.textContent).toBe('  第一行\n\n  <b>第二行</b>');
    expect(host.querySelector('b')).toBeNull();
  });

  it('HTML 在当前帧加载后才撤去占位，换签不重建，旧帧完成不能揭开新预览', async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const paint = () => {
      while (frames.length) frames.shift()!(0);
    };
    mockTextResponse('<h1>预览</h1>');
    const file = { id: 'a', fileName: 'page.html', fileType: 'text/html', obsKey: 'docs/a', fileUrl: '/a?sig=1' };
    const { host, replace } = await mountPreview(file);
    const frame = await waitForSelector<HTMLIFrameElement>(host, 'iframe');
    const placeholder = () => host.querySelector('.cloud-text-card-preview__skeleton');
    expect(placeholder()).not.toBeNull();
    frame!.dispatchEvent(new Event('load'));
    paint();
    await nextTick();
    expect(placeholder()).toBeNull();

    replace({ ...file, fileUrl: '/a?sig=2' });
    await flushPreview();
    expect(host.querySelector('iframe')).toBe(frame);
    expect(placeholder()).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);

    frame!.dispatchEvent(new Event('load'));
    frames.shift()!(0);
    const finishOldPaint = frames.shift()!;
    replace({ ...file, id: 'b', obsKey: 'docs/b', fileUrl: '/b' });
    await flushPreview();
    finishOldPaint(0);
    await nextTick();
    expect(host.querySelector('iframe')).not.toBe(frame);
    expect(placeholder()).not.toBeNull();
    host.querySelector('iframe')!.dispatchEvent(new Event('load'));
    paint();
    await nextTick();
    expect(placeholder()).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('HTML 仅有样式和脚本时展示空内容提示', async () => {
    mockTextResponse('<style>body{color:red}</style><script>alert(1)</script>');
    const { host } = await mountPreview({
      id: 'empty', fileName: '空白.html', fileType: 'text/html', fileUrl: '/empty.html',
    });
    await vi.waitFor(() => expect(host.textContent).toContain('cloudSpace.textPreviewEmpty'));
    expect(host.querySelector('iframe')).toBeNull();
  });

  it('卡片直接读取 GBK 歌词字节，保留中文与时间戳', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([
      ...new TextEncoder().encode('[00:01]'), 0xd6, 0xd0, 0xce, 0xc4,
    ]))));
    const { host } = await mountPreview({
      id: 'gbk-lyrics', fileName: '歌词.lrc', fileType: 'application/octet-stream',
      fileUrl: 'https://files.example/lyrics.lrc', category: 'text',
    });
    expect(host.querySelector('.cloud-text-card-preview__plain')?.textContent).toBe('[00:01]中文');
  });

  it('在隔离且不可交互的 iframe 中展示 HTML，不把脚本、链接和表单能力带入卡片', async () => {
    mockTextResponse(`
      <!doctype html>
      <html>
        <body>
          <h1 onclick="window.clicked = true">开发修复计划</h1>
          <a href="https://example.com">不能点击的链接</a>
          <input type="checkbox" checked />
          <script>window.started = true</script>
        </body>
      </html>
    `);

    const { host } = await mountPreview({
      id: 'html-card',
      fileName: '开发修复计划.html',
      fileType: 'text/html',
      fileUrl: 'https://files.example/plan.html',
      category: 'text',
    });

    const root = host.querySelector<HTMLElement>('.cloud-text-card-preview');
    const iframe = await waitForSelector<HTMLIFrameElement>(host, '.cloud-text-card-preview__frame');
    const srcdoc = iframe?.getAttribute('srcdoc') || '';

    expect(root?.hasAttribute('inert')).toBe(true);
    expect(root?.style.pointerEvents).toBe('none');
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute('sandbox')).toBe('');
    expect(iframe?.getAttribute('tabindex')).toBe('-1');
    expect(iframe?.style.pointerEvents).toBe('none');
    expect(srcdoc).toContain('开发修复计划');
    expect(srcdoc).toContain("script-src 'none'");
    expect(srcdoc).not.toContain('<script>');
    expect(srcdoc).not.toContain('onclick=');
    expect(srcdoc).not.toContain('href=');
    expect(srcdoc).toContain('disabled=""');
  });

  it('把 Markdown 渲染为经过消毒的标题和任务列表，不显示 Markdown 源码', async () => {
    mockTextResponse('# 开发修复计划\n\n- [x] 修复卡片预览\n- [ ] 完成回归\n\n[链接](https://example.com)');

    const { host } = await mountPreview({
      id: 'markdown-card',
      fileName: '开发修复计划.md',
      fileType: 'text/markdown',
      fileUrl: 'https://files.example/plan.md',
      category: 'text',
    });

    const documentPreview = await waitForSelector<HTMLElement>(host, '.cloud-text-card-preview__document');
    const checkbox = documentPreview?.querySelector<HTMLInputElement>('input[type="checkbox"]');

    expect(documentPreview).not.toBeNull();
    expect(documentPreview?.querySelector('h1')?.textContent).toBe('开发修复计划');
    expect(documentPreview?.textContent).not.toContain('# 开发修复计划');
    expect(documentPreview?.querySelector('a')?.hasAttribute('href')).toBe(false);
    expect(checkbox?.disabled).toBe(true);
    expect(checkbox?.getAttribute('tabindex')).toBe('-1');
  });

  it('普通文本仍按纯文本展示，不会把其中的标签当成 HTML 执行', async () => {
    mockTextResponse('普通日志 <script>window.started = true</script>');

    const { host } = await mountPreview({
      id: 'text-card',
      fileName: '运行日志.txt',
      fileType: 'text/plain',
      fileUrl: 'https://files.example/run.txt',
      category: 'text',
    });

    const plainPreview = host.querySelector<HTMLElement>('.cloud-text-card-preview__plain');
    expect(plainPreview?.textContent).toContain('<script>window.started = true</script>');
    expect(plainPreview?.querySelector('script')).toBeNull();
  });
});
