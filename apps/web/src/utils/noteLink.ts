/** 笔记富文本里链接的读取、校验和改写；界面见 NoteLinkBar.vue。 */

// 含这些内容的链接或选区不能当成一段纯文字替换，否则会弄丢图片、公式或分段。
const NON_TEXT_CONTENT =
  'img,svg,video,audio,iframe,input,table,pre,br:not([data-mce-bogus]),p,div,section,figure,blockquote,ul,ol,li,h1,h2,h3,h4,h5,h6,[contenteditable="false"]';

export interface NoteLinkInfo {
  /** 正文里保存的原始地址。 */
  href: string;
  /** 可以直接打开、复制的地址；邮箱不带 mailto:。 */
  address: string;
  text: string;
  kind: 'web' | 'mail' | 'other';
  label: string;
  /** 显示文字就是网址本身。 */
  bare: boolean;
}

export function isPlainTextContent(node: ParentNode) {
  return !node.querySelector(NON_TEXT_CONTENT);
}

/** 光标在链接边缘时，编辑器会放一个看不见的占位字符。 */
export function noteLinkText(node: Node) {
  return (node.textContent || '').replace(/\uFEFF/gu, '').trim();
}

function comparableUrl(value: string) {
  const short = value.replace(/^https?:\/\//iu, '').replace(/\/$/u, '');
  try {
    return decodeURI(short);
  } catch {
    return short;
  }
}

export function describeNoteLink(anchor: HTMLAnchorElement): NoteLinkInfo {
  const href = anchor.getAttribute('href') || '';
  const text = noteLinkText(anchor);
  if (/^https?:$/u.test(anchor.protocol)) {
    const bare = Boolean(text) && comparableUrl(text) === comparableUrl(href);
    return { href, address: anchor.href, text, kind: 'web', label: anchor.host, bare };
  }
  const mail = anchor.protocol === 'mailto:';
  const address = mail ? href.replace(/^mailto:/iu, '').split('?')[0] : href;
  return { href, address, text, kind: mail ? 'mail' : 'other', label: noteLinkDisplayText(address), bare: false };
}

/** 不填显示文字时，直接显示的网址、邮箱或电话。 */
export function noteLinkDisplayText(href: string) {
  return href.replace(/^(?:mailto|tel):/iu, '');
}

/** 整理手填的地址；不能用时返回空字符串。保留用户的写法，只补省略的 https:// 或 mailto:。 */
export function normalizeNoteLinkInput(input: string) {
  const value = input.trim();
  if (!value || /\s/u.test(value)) return '';
  if (/^#./u.test(value) || /^(?:mailto|tel):./iu.test(value)) return value;
  if (/^[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/u.test(value)) return `mailto:${value}`;
  const explicit = /^https?:\/\//iu.test(value);
  // example.com:8080 是端口，其余「名字:」是不支持的协议。
  if (!explicit && /^[a-z][a-z\d+.-]*:(?!\d)/iu.test(value)) return '';
  const url = explicit ? value : `https://${value}`;
  try {
    // 写了协议的内网地址可以没有点，例如 http://nas/。
    const { hostname } = new URL(url);
    return explicit || hostname.includes('.') ? url : '';
  } catch {
    return '';
  }
}

/** 写到最里层的格式标签里，加粗、颜色等样式不丢。 */
export function replaceNoteLinkText(anchor: HTMLAnchorElement, text: string) {
  let host: Element = anchor;
  while (host.childNodes.length === 1 && host.firstElementChild) host = host.firstElementChild;
  host.textContent = text;
}

export interface NoteLinkTarget {
  /** 为空表示在 bookmark 处新插入。 */
  anchor: HTMLAnchorElement | null;
  bookmark?: unknown;
}

/** 保存链接并作为一步撤销；text 为 null 时保留原来的文字和样式。返回正文里的链接。 */
export function saveNoteLink(editor: any, target: NoteLinkTarget, href: string, text: string | null) {
  let saved = target.anchor;
  editor.undoManager.transact(() => {
    if (saved) {
      editor.dom.setAttrib(saved, 'href', href);
      if (text !== null) replaceNoteLinkText(saved, text);
      return;
    }
    const body = editor.getBody() as HTMLElement;
    const existing = new Set(body.querySelectorAll('a[href]'));
    editor.selection.moveToBookmark(target.bookmark);
    if (text === null) editor.execCommand('mceInsertLink', false, { href });
    else editor.insertContent(editor.dom.createHTML('a', { href }, editor.dom.encode(text)));
    saved = [...body.querySelectorAll<HTMLAnchorElement>('a[href]')].find((link) => !existing.has(link)) || null;
    editor.selection.collapse(false);
  });
  return saved;
}
