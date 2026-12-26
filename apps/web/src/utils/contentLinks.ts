/**
 * 阅读正文时，网址在新窗口打开，轻笺页面留在原处。锚点和轻笺资料引用由调用方先处理。
 * 只补链接属性、不拦截点击，按住 Ctrl/⌘ 或用键盘打开时仍是浏览器自己的行为。
 */
export function openContentLinkInNewWindow(event: Event) {
  const target = event.target;
  const link = target instanceof Element ? target.closest<HTMLAnchorElement>('a[href]') : null;
  if (!link || event.defaultPrevented || !/^https?:$/.test(link.protocol)) return;
  if ((link.getAttribute('href') || '').trim().startsWith('#')) return;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
}
