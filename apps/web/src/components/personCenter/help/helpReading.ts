export interface HelpTextPart {
  text: string;
  hit: boolean;
}

/** 按多个检索词拆出命中部分；相邻或重叠的词合成一段。 */
export function splitHelpHits(text: string, terms: readonly string[]): HelpTextPart[] {
  const source = text.toLowerCase();
  // 个别字符转小写后长度会变，位置对不上时不标亮。
  if (source.length !== text.length) return [{ text, hit: false }];
  const marked = new Array<boolean>(text.length).fill(false);
  for (const term of terms) {
    if (!term) continue;
    for (let at = source.indexOf(term); at >= 0; at = source.indexOf(term, at + 1))
      marked.fill(true, at, at + term.length);
  }
  const parts: HelpTextPart[] = [];
  for (let from = 0, at = 1; at <= text.length; at += 1) {
    if (at < text.length && marked[at] === marked[from]) continue;
    parts.push({ text: text.slice(from, at), hit: marked[from] });
    from = at;
  }
  return parts;
}

export interface PreparedHelpHtml {
  html: string;
  /** 小节标题，顺序与正文中带 data-section 的标题一致；不超过两节时为空。 */
  sections: string[];
}

/** 页面统一显示目录标题，正文开头自带的标题去掉，其余一级标题降为小节。 */
export function prepareHelpHtml(html: string): PreparedHelpHtml {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  if (body.firstElementChild?.tagName === 'H1') body.firstElementChild.remove();
  for (const title of Array.from(body.querySelectorAll('h1'))) {
    const section = document.createElement('h2');
    section.innerHTML = title.innerHTML;
    title.replaceWith(section);
  }
  const headings = Array.from(body.querySelectorAll('h2')).filter((heading) => heading.textContent?.trim());
  if (headings.length <= 2) return { html: body.innerHTML, sections: [] };
  headings.forEach((heading, index) => heading.setAttribute('data-section', String(index)));
  return { html: body.innerHTML, sections: headings.map((heading) => heading.textContent!.trim()) };
}

/** 普通点击在页内切换；按住 ⌘/Ctrl 等组合键时交给浏览器，保留新标签打开。 */
export function followHelpLink(event: MouseEvent, action: () => void) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
  event.preventDefault();
  action();
}
