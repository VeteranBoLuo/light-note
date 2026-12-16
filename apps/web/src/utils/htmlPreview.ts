import { requestUuid } from '@/utils/requestUuid';
/**
 * 上传的 HTML 属于不可信内容。只允许文件自身脚本与 3D 场景常用的指针锁定，
 * 不开放同源身份、表单、弹窗、下载或顶层导航，避免预览内容接触轻笺登录态。
 */
export const HTML_PREVIEW_SANDBOX = 'allow-scripts allow-pointer-lock';

export const HTML_PREVIEW_REFERRER_POLICY = 'no-referrer' as const;

const HTML_PREVIEW_ANCHOR_BRIDGE_MARKER = 'data-light-note-anchor-bridge';

const HTML_PREVIEW_ANCHOR_BRIDGE = `<script ${HTML_PREVIEW_ANCHOR_BRIDGE_MARKER}>
  (() => {
    // iframe 内的拖放不会冒泡到外层页面，单独阻止浏览器打开本地文件。
    const preventFileNavigation = (event) => {
      if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      if (event.type === 'dragover') event.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', preventFileNavigation);
    window.addEventListener('drop', preventFileNavigation);

    const resolveAnchorTarget = (rawHash) => {
      const candidates = [rawHash];
      try {
        const decodedHash = decodeURIComponent(rawHash);
        if (decodedHash !== rawHash) candidates.push(decodedHash);
      } catch {}

      for (const candidate of candidates) {
        const idTarget = document.getElementById(candidate);
        if (idTarget) return idTarget;
        const nameTarget = document.getElementsByName(candidate)[0];
        if (nameTarget) return nameTarget;
      }
      return null;
    };

    document.addEventListener(
      'click',
      (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        const source = event.target;
        const anchor = source && typeof source.closest === 'function' ? source.closest('a[href]') : null;
        const href = anchor?.getAttribute('href')?.trim() || '';
        if (!href.startsWith('#')) return;

        const rawHash = href.slice(1);
        if (!rawHash) {
          event.preventDefault();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }

        const target = resolveAnchorTarget(rawHash);
        if (!target) return;
        event.preventDefault();
        const anchorOffset = 10;
        const currentScrollTop = document.scrollingElement?.scrollTop || window.scrollY || 0;
        const targetTop = currentScrollTop + target.getBoundingClientRect().top;
        window.scrollTo({ top: Math.max(0, targetTop - anchorOffset), behavior: 'smooth' });
      },
      true,
    );
  })();
</script>`;

/**
 * HTML 预览运行在无同源权限的 iframe sandbox 中，浏览器无法稳定处理旧式
 * `href="#..."` → `<a name="...">` 片段导航。将桥接脚本放在 head 最前面，
 * 直接在隔离文档内部完成滚动，不需要开放 allow-same-origin 或访问主应用 DOM。
 */
export function injectHtmlPreviewAnchorBridge(source: string) {
  if (!source || source.includes(HTML_PREVIEW_ANCHOR_BRIDGE_MARKER)) return source;

  return prependHtmlMarkup(source, HTML_PREVIEW_ANCHOR_BRIDGE);
}

/** srcdoc 默认继承应用地址；无显式 base 的文件不能把相对资源请求发往应用路由。 */
export function buildHtmlPreviewDocument(source: string) {
  const document = new DOMParser().parseFromString(source, 'text/html');
  const baseHref = document.querySelector('base[href]')?.getAttribute('href') || '';
  let hasAbsoluteBase = false;
  try {
    new URL(baseHref);
    hasAbsoluteBase = true;
  } catch {}
  const isolatedSource = hasAbsoluteBase ? source : prependHtmlMarkup(source, '<base href="about:blank">');
  return injectHtmlPreviewAnchorBridge(isolatedSource);
}

function prependHtmlMarkup(source: string, markup: string) {
  const headMatch = /<head(?:\s[^>]*)?>/i.exec(source);
  if (headMatch?.index !== undefined) {
    const insertAt = headMatch.index + headMatch[0].length;
    return `${source.slice(0, insertAt)}${markup}${source.slice(insertAt)}`;
  }

  const htmlMatch = /<html(?:\s[^>]*)?>/i.exec(source);
  if (htmlMatch?.index !== undefined) {
    const insertAt = htmlMatch.index + htmlMatch[0].length;
    return `${source.slice(0, insertAt)}${markup}${source.slice(insertAt)}`;
  }

  const doctypeMatch = /^\s*<!doctype[^>]*>/i.exec(source);
  if (doctypeMatch) {
    const insertAt = doctypeMatch[0].length;
    return `${source.slice(0, insertAt)}${markup}${source.slice(insertAt)}`;
  }

  return `${markup}${source}`;
}

/** 广场的原文在无同源身份的 srcdoc 中打开。仅允许本次文档内的脚本和内嵌资源。 */
export function buildCommunityHtmlDocument(source: string) {
  const nonce = requestUuid().replaceAll('-', '');
  const policy = [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "img-src data:",
    "media-src data:",
    "font-src data:",
    "style-src 'unsafe-inline'",
    "script-src 'nonce-" + nonce + "'",
  ].join('; ');
  const doc = new DOMParser().parseFromString(source, 'text/html');
  doc.querySelectorAll('base,meta[http-equiv],link,iframe,object,embed,script[src]').forEach((el) => el.remove());
  for (const link of doc.querySelectorAll('[href]')) {
    if (!link.getAttribute('href')?.startsWith('#')) link.removeAttribute('href');
  }
  const meta = doc.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = policy;
  const bridge = doc.createElement('template');
  bridge.innerHTML = HTML_PREVIEW_ANCHOR_BRIDGE;
  doc.head.prepend(meta, bridge.content);
  for (const script of doc.querySelectorAll('script')) script.setAttribute('nonce', nonce);
  return '<!doctype html>' + doc.documentElement.outerHTML;
}
