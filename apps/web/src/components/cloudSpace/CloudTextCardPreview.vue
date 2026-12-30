<template>
  <div
    ref="rootRef"
    class="cloud-text-card-preview"
    :class="'cloud-text-card-preview--' + state.kind"
    style="pointer-events: none"
    aria-hidden="true"
    inert
  >
    <div v-if="!state.loading && (state.error || (!state.html && !state.text))" class="cloud-text-card-preview__status">
      <SvgIcon :src="getFileIcon(fileInfo)" size="42" aria-hidden="true" />
      {{ t(state.error ? 'cloudSpace.previewPanel.loadFailed' : 'cloudSpace.textPreviewEmpty') }}
    </div>
    <div v-else class="cloud-text-card-preview__paper">
      <div v-if="state.loading || (frameDocument && !frameReady)" class="cloud-text-card-preview__skeleton">
        <i></i><i></i><i></i><i></i>
      </div>
      <template v-if="state.kind === 'html'">
        <div class="cloud-text-card-preview__chrome"><i></i><i></i><i></i></div>
        <iframe
          v-if="frameDocument"
          ref="frameRef"
          :key="frameRevision"
          class="cloud-text-card-preview__frame"
          style="pointer-events: none"
          :srcdoc="frameDocument"
          @load="onFrameLoad"
          @error="onFrameError"
          sandbox=""
          tabindex="-1"
          referrerpolicy="no-referrer"
          title=""
        />
      </template>
      <div
        v-else-if="state.kind === 'markdown'"
        class="cloud-text-card-preview__document"
        v-html="state.html"
        v-mermaid
      ></div>
      <pre v-else class="cloud-text-card-preview__plain">{{ state.text }}</pre>
    </div>
  </div>
</template>

<script setup lang="ts">
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { getFileIcon } from '@/utils/fileIcon';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { withForegroundActivity } from '@/http/requestActivity';
  import { readTextPreviewSource } from '@/utils/textPreviewSource';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { isHtmlFile, isMarkdownFile } from '@/constants/cloudFileCategory';
  import { configureMarkdownRenderer } from '@/utils/markdownRenderer';

  type CloudTextFile = {
    id?: string | number;
    fileName?: string;
    fileType?: string;
    fileUrl?: string;
    obsKey?: string;
    ext?: string;
    uploadTime?: string;
    fileSize?: number;
  };

  type PreviewKind = 'html' | 'markdown' | 'text';
  type PreviewResult = {
    kind: PreviewKind;
    html: string;
    text: string;
  };

  const props = defineProps<{ fileInfo: CloudTextFile; scope?: string; night?: boolean }>();
  const { t } = useI18n();
  const rootRef = ref<HTMLElement | null>(null);
  const { dimension } = useUiDensity();
  const state = reactive({
    loading: true,
    error: false,
    kind: 'text' as PreviewKind,
    html: '',
    text: '',
  });

  // srcdoc 写入后浏览器仍要加载隔离文档。保留纸张占位，直到当前文档完成首帧绘制。
  const frameRef = ref<HTMLIFrameElement | null>(null);
  const frameDocument = computed(() => state.kind === 'html' && state.html ? createHtmlPreviewDocument(state.html) : '');
  const frameReady = ref(false);
  const frameRevision = ref(0);
  let paint = 0;
  watch(frameDocument, (document, _, onCleanup) => {
    frameRevision.value++;
    frameReady.value = false;
    if (!document) return;
    const timer = window.setTimeout(() => {
      if (!frameReady.value) state.error = true;
    }, 10000);
    onCleanup(() => {
      window.clearTimeout(timer);
      if (paint) cancelAnimationFrame(paint);
    });
  });

  function onFrameLoad(event: Event) {
    const frame = event.target;
    if (frame !== frameRef.value) return;
    paint = requestAnimationFrame(() => {
      paint = requestAnimationFrame(() => {
        if (frame === frameRef.value) frameReady.value = true;
      });
    });
  }

  function onFrameError(event: Event) {
    if (event.target === frameRef.value) state.error = true;
  }

  const SOURCE_READ_LIMIT = 64 * 1024;
  const MAX_CACHE_ENTRIES = 80;
  const MAX_PARALLEL_LOADS = 4;
  const previewCache = getPreviewCache();
  let observer: IntersectionObserver | null = null;
  let loadVersion = 0;
  let hasEnteredViewport = false;

  const SAFE_TAGS = [
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'p',
    'div',
    'span',
    'strong',
    'b',
    'em',
    'i',
    'del',
    's',
    'small',
    'ul',
    'ol',
    'li',
    'blockquote',
    'pre',
    'code',
    'table',
    'thead',
    'tbody',
    'tfoot',
    'tr',
    'th',
    'td',
    'hr',
    'br',
    'a',
    'input',
  ];
  const SAFE_ATTRS = ['type', 'checked', 'disabled', 'colspan', 'rowspan'];

  function getPreviewCache() {
    const scope = globalThis as typeof globalThis & {
      __LIGHT_NOTE_CLOUD_TEXT_PREVIEW_CACHE__?: Map<string, Promise<PreviewResult>>;
    };
    if (!scope.__LIGHT_NOTE_CLOUD_TEXT_PREVIEW_CACHE__) {
      scope.__LIGHT_NOTE_CLOUD_TEXT_PREVIEW_CACHE__ = new Map();
    }
    return scope.__LIGHT_NOTE_CLOUD_TEXT_PREVIEW_CACHE__;
  }

  function getLoadScheduler() {
    const scope = globalThis as typeof globalThis & {
      __LIGHT_NOTE_CLOUD_TEXT_PREVIEW_SCHEDULER__?: {
        active: number;
        queue: Array<() => void>;
      };
    };
    if (!scope.__LIGHT_NOTE_CLOUD_TEXT_PREVIEW_SCHEDULER__) {
      scope.__LIGHT_NOTE_CLOUD_TEXT_PREVIEW_SCHEDULER__ = { active: 0, queue: [] };
    }
    return scope.__LIGHT_NOTE_CLOUD_TEXT_PREVIEW_SCHEDULER__;
  }

  function scheduleLoad<T>(task: () => Promise<T>): Promise<T> {
    const scheduler = getLoadScheduler();
    return new Promise<T>((resolve, reject) => {
      const run = () => {
        scheduler.active += 1;
        task()
          .then(resolve, reject)
          .finally(() => {
            scheduler.active -= 1;
            scheduler.queue.shift()?.();
          });
      };
      if (scheduler.active < MAX_PARALLEL_LOADS) run();
      else scheduler.queue.push(run);
    });
  }

  function previewKind(file: CloudTextFile): PreviewKind {
    if (isMarkdownFile(file)) return 'markdown';
    if (isHtmlFile(file)) return 'html';
    return 'text';
  }

  function previewCacheKey(file: CloudTextFile): string {
    // 同一对象每次查询会换签。用对象路径和文件版本识别内容，实际读取仍使用最新签名地址。
    return JSON.stringify([
      props.scope, file.id, file.obsKey || file.fileUrl, file.fileName, file.fileType, file.ext, file.uploadTime, file.fileSize,
    ]);
  }

  function rememberPreview(key: string, task: Promise<PreviewResult>) {
    previewCache.set(key, task);
    while (previewCache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = previewCache.keys().next().value;
      if (!oldestKey) break;
      previewCache.delete(oldestKey);
    }
  }

  async function readPreviewSource(url: string): Promise<string> {
    return withForegroundActivity(async () => {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP_${response.status}`);
        const { content } = await readTextPreviewSource(response, SOURCE_READ_LIMIT);
        return content;
      } finally {
        window.clearTimeout(timer);
      }
    });
  }

  async function sanitizeDocumentFragment(source: string, kind: PreviewKind): Promise<string> {
    const dompurifyModule = await import('dompurify');
    const DOMPurify = dompurifyModule.default;
    let html = source;
    if (kind === 'markdown') {
      const { marked } = await import('marked');
      html = configureMarkdownRenderer(marked).parse(source, { gfm: true, breaks: true }) as string;
    } else if (kind === 'html') {
      const parsed = new DOMParser().parseFromString(source, 'text/html');
      html = parsed.body?.innerHTML || source;
    }

    const sanitized = DOMPurify.sanitize(html, {
      ALLOWED_TAGS: SAFE_TAGS,
      ALLOWED_ATTR: SAFE_ATTRS,
    }) as string;
    const template = document.createElement('template');
    template.innerHTML = sanitized;
    template.content.querySelectorAll('a').forEach((element) => {
      element.removeAttribute('href');
      element.removeAttribute('target');
    });
    template.content.querySelectorAll('input').forEach((element) => {
      if (element.type !== 'checkbox') {
        element.remove();
        return;
      }
      element.closest('li')?.classList.add('preview-task');
      element.setAttribute('disabled', '');
      element.setAttribute('tabindex', '-1');
    });
    return template.content.textContent?.trim() || template.content.querySelector('input') ? template.innerHTML : '';
  }

  // 沙箱不继承宿主的主题和密度变量，仅传递受控的排版值。
  function createHtmlPreviewDocument(body: string): string {
    const space = (size: number) => dimension(size) + 'px';
    const font = (size: number) => dimension(size, 'font') + 'px';
    return `<!doctype html>
<html lang="zh-CN" class="${props.night ? 'night' : 'day'}">
  <head>
    <meta charset="utf-8" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; script-src 'none'; connect-src 'none'; img-src data: blob:; media-src 'none'; font-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; style-src 'unsafe-inline'"
    />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      * { box-sizing: border-box; }
      html { background: transparent; color-scheme: light; }
      html.night { color-scheme: dark; }
      html, body { margin: 0; overflow: hidden; overflow-wrap: anywhere; }
      body { padding: ${space(9)} ${space(16)}; font: ${font(13)}/1.58 system-ui, sans-serif; color: #48546e; }
      h1, h2, h3, h4, h5, h6 { margin: 0 0 ${space(5)}; line-height: 1.35; font-size: ${font(14)}; color: #315ebd; }
      h1 { font-size: ${font(16)}; color: #1b3f81; }
      p, ul, ol, blockquote, pre, table { margin: 0 0 ${space(7)}; }
      ul, ol { padding-left: ${space(18)}; }
      blockquote { padding-left: ${space(9)}; border-left: ${space(3)} solid #a6c1ec; }
      pre, code { font-family: ui-monospace, Menlo, monospace; white-space: pre-wrap; }
      table { width: 100%; border-collapse: collapse; }
      th, td { padding: ${space(2)} ${space(7)}; border: 1px solid #a6b2c647; text-align: left; }
      th { background: #8eaff219; }
      @media(max-width: 190px) { body { font-size: ${font(11)}; padding: ${space(5)} ${space(10)}; } h1 { font-size: ${font(13)}; } :is(h2,h3,h4,h5,h6) { font-size: ${font(12)}; } }
      .night body { color: #c8cbd7; }
      .night h1 { color: #e1edff; }
      .night :is(h2,h3,h4,h5,h6) { color: #b3d1ff; }
    </style>
  </head>
  <body>${body}</body>
</html>`;
  }

  function normalizePlainText(source: string): string {
    const text = source
      .replace(/\r\n?/g, '\n')
      .replace(/^(?:[ \t]*\n)+/, '')
      .trimEnd();
    return text.length > 360 ? `${text.slice(0, 360)}…` : text;
  }

  async function buildPreview(file: CloudTextFile): Promise<PreviewResult> {
    const source = await readPreviewSource(String(file.fileUrl || ''));
    const kind = previewKind(file);
    if (kind === 'text') {
      return { kind, html: '', text: normalizePlainText(source) };
    }
    const safeHtml = await sanitizeDocumentFragment(source, kind);
    return {
      kind,
      html: safeHtml,
      text: '',
    };
  }

  function resetState() {
    state.loading = true;
    state.error = false;
    state.kind = previewKind(props.fileInfo);
    state.html = '';
    state.text = '';
  }

  async function loadPreview() {
    if (!hasEnteredViewport) return;
    const file = props.fileInfo;
    const url = String(file?.fileUrl || '');
    if (!url) {
      state.loading = false;
      state.error = true;
      return;
    }

    const version = ++loadVersion;
    resetState();
    const key = previewCacheKey(file);
    let task = previewCache.get(key);
    if (!task) {
      task = scheduleLoad(() => buildPreview(file));
      rememberPreview(key, task);
      task.catch(() => {
        if (previewCache.get(key) === task) previewCache.delete(key);
      });
    }

    try {
      const result = await task;
      if (version !== loadVersion) return;
      state.kind = result.kind;
      state.html = result.html;
      state.text = result.text;
      state.loading = false;
    } catch {
      if (version !== loadVersion) return;
      if (url !== props.fileInfo.fileUrl) return void loadPreview();
      state.loading = false;
      state.error = true;
    }
  }

  function observeVisibility() {
    if (typeof IntersectionObserver === 'undefined' || !rootRef.value) {
      hasEnteredViewport = true;
      void loadPreview();
      return;
    }
    observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        hasEnteredViewport = true;
        observer?.disconnect();
        observer = null;
        void loadPreview();
      },
      { rootMargin: '160px' },
    );
    observer.observe(rootRef.value);
  }

  watch(
    () => previewCacheKey(props.fileInfo),
    () => {
      loadVersion += 1;
      if (hasEnteredViewport) void loadPreview();
      else resetState();
    },
  );

  watch(() => props.fileInfo.fileUrl, () => {
    if (state.error && hasEnteredViewport) void loadPreview();
  });

  resetState();
  onMounted(observeVisibility);
  onBeforeUnmount(() => {
    loadVersion += 1;
    observer?.disconnect();
    observer = null;
  });
</script>

<style scoped lang="less">
  .cloud-text-card-preview {
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    overflow: hidden;
    background: var(--workspace-canvas);
    color: var(--workspace-text);
    user-select: none;
    font-size: var(--ui-font-13, 13px);
    padding: var(--ui-space-14, 14px) 6% 0;
    --paper: var(--workspace-content);
  }

  // 纸张上叠透明色，移动端和桌面均沿用同一主题底色。
  .cloud-text-card-preview--html {
    background: linear-gradient(120deg, rgba(113, 155, 236, 0.1), rgba(113, 155, 236, 0.26)), var(--paper);
  }
  .cloud-text-card-preview--markdown {
    background: linear-gradient(115deg, rgba(97, 92, 237, 0.1), rgba(97, 92, 237, 0.19)), var(--paper);
  }
  .cloud-text-card-preview--text {
    background: linear-gradient(125deg, rgba(202, 172, 112, 0.13), rgba(202, 172, 112, 0.26)), var(--paper);
    .cloud-text-card-preview__paper {
      border-top-right-radius: 0;
      clip-path: polygon(
        0 0,
        calc(100% - var(--ui-space-18, 18px)) 0,
        100% var(--ui-space-18, 18px),
        100% 100%,
        0 100%
      );
      &::before {
        content: '';
        position: absolute;
        top: 0;
        right: 0;
        width: var(--ui-space-18, 18px);
        height: var(--ui-space-18, 18px);
        border-radius: 0 0 0 0.28em;
        background: rgba(202, 172, 112, 0.34);
      }
    }
  }

  .cloud-text-card-preview__status {
    height: calc(100% - var(--ui-space-13, 13px));
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-7, 7px);
    color: var(--desc-color);
    text-align: center;
    font-size: var(--ui-font-12, 12px);
  }
  .cloud-text-card-preview__paper {
    height: 100%;
    overflow: hidden;
    position: relative;
    border-radius: 0.62em 0.62em 0 0;
    box-shadow: var(--surface-card-shadow);
    background: var(--paper);
    &::after {
      content: '';
      position: absolute;
      inset: auto 0 0;
      height: var(--ui-space-16, 16px);
      background: linear-gradient(transparent, var(--paper));
    }
  }
  .cloud-text-card-preview__chrome {
    display: flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    height: var(--ui-space-20, 20px);
    padding-left: var(--ui-space-13, 13px);
    border-bottom: 1px solid var(--workspace-border);
    i {
      width: var(--ui-space-5, 5px);
      height: var(--ui-space-5, 5px);
      border-radius: 50%;
      background: #f28e7c;
      &:nth-child(2) {
        background: #f8c662;
      }
      &:last-child {
        background: #65ca98;
      }
    }
  }
  .cloud-text-card-preview__skeleton {
    position: absolute;
    inset: 0;
    z-index: 1;
    background: var(--paper);
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
    display: grid;
    align-content: start;
    gap: var(--ui-space-10, 10px);
    i {
      height: var(--ui-space-9, 9px);
      border-radius: var(--ui-space-4, 4px);
      background: var(--workspace-border);
      &:first-child { width: 62%; }
      &:last-child { width: 78%; }
    }
  }
  .cloud-text-card-preview--html .cloud-text-card-preview__skeleton {
    top: var(--ui-space-20, 20px);
  }
  .cloud-text-card-preview__frame {
    display: block;
    border: 0;
    width: 100%;
    height: 100%;
  }
  .cloud-text-card-preview__document {
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px) 0;
    color: var(--workspace-text);
    line-height: 1.62;
    overflow-wrap: anywhere;

    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4),
    :deep(h5),
    :deep(h6) {
      margin: 0 0 var(--ui-space-6, 6px);
      font-size: var(--ui-font-14, 14px);
      font-weight: 650;
      line-height: 1.36;
    }
    :deep(h1) {
      border-left: 0.21em solid var(--primary-color);
      padding-left: var(--ui-space-7, 7px);
      font-size: var(--ui-font-16, 16px);
    }
    :deep(p),
    :deep(ul),
    :deep(ol),
    :deep(blockquote),
    :deep(pre),
    :deep(table) {
      margin: 0 0 var(--ui-space-7, 7px);
    }
    :deep(ul),
    :deep(ol) {
      padding-left: var(--ui-space-17, 17px);
    }
    :deep(li) {
      line-height: 1.8;
    }
    :deep(li.preview-task) {
      margin-left: calc(-1 * var(--ui-space-17, 17px));
      list-style: none;
    }
    :deep(input[type='checkbox']) {
      accent-color: var(--primary-color);
      appearance: none;
      display: inline-grid;
      place-items: center;
      border-radius: 0.22em;
      border: 1px solid var(--desc-color);
      opacity: 1;
      &:checked {
        background: var(--primary-color);
        border-color: transparent;
        &::after {
          content: '';
          width: var(--ui-space-6, 6px);
          height: var(--ui-space-3, 3px);
          border-left: 1.5px solid white;
          border-bottom: 1.5px solid white;
          transform: translateY(-0.06em) rotate(-45deg);
        }
      }
      margin: 0 var(--ui-space-5, 5px) 0 0;
      vertical-align: middle;
      width: var(--ui-space-12, 12px);
      height: var(--ui-space-12, 12px);
      font-size: inherit;
    }
    :deep(blockquote),
    :deep(pre) {
      padding: var(--ui-space-3, 3px) var(--ui-space-10, 10px);
      background: var(--workspace-canvas);
      border-radius: 0.25em;
    }
    :deep(blockquote) {
      border-left: 0.22em solid var(--primary-color);
    }
    :deep(blockquote p) {
      margin: 0;
    }
    :deep(pre) {
      white-space: pre-wrap;
    }
    :deep(table) {
      width: 100%;
      border-collapse: collapse;
    }
    :deep(th),
    :deep(td) {
      padding: var(--ui-space-3, 3px) var(--ui-space-5, 5px);
      border: 1px solid var(--workspace-border);
      text-align: left;
    }
  }
  .cloud-text-card-preview__plain {
    padding: 0;
    border: 0;
    margin: var(--ui-space-11, 11px) var(--ui-space-16, 16px) 0;
    box-sizing: border-box;
    color: var(--workspace-text);
    font: inherit;
    font-family: ui-monospace, Menlo, Consolas, 'PingFang SC', monospace;
    line-height: 1.67;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    tab-size: 4;
    background: repeating-linear-gradient(
      transparent 0,
      transparent calc(1.67em - 1px),
      #bfb39436 calc(1.67em - 1px),
      #bfb39436 1.67em
    );
  }
  @media (max-width: 767px) {
    .cloud-text-card-preview__document :deep(h1) {
      font-size: var(--ui-font-13, 13px);
    }
    .cloud-text-card-preview__document :deep(:is(h2, h3, h4, h5, h6)) {
      font-size: var(--ui-font-12, 12px);
    }
    .cloud-text-card-preview {
      padding: var(--ui-space-8, 8px) 5% 0;
      font-size: var(--ui-font-11, 11px);
    }
    .cloud-text-card-preview__document {
      padding: var(--ui-space-8, 8px) var(--ui-space-11, 11px) 0;
    }
    .cloud-text-card-preview__plain {
      margin: var(--ui-space-7, 7px) var(--ui-space-11, 11px) 0;
    }
    .cloud-text-card-preview__chrome {
      height: var(--ui-space-16, 16px);
    }
  }
</style>
