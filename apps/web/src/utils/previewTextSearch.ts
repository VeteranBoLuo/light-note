/** 在已经渲染好的正文里查找文字。只读取内容，不改动 DOM，标亮交给浏览器的高亮接口。 */

// 行内标签前后的文字算连着的，其余标签都当作换行，避免把两段话拼在一起命中。
const INLINE_TAGS = new Set(
  'a abbr b bdi bdo cite code del em font i ins kbd label mark q s samp small span strong sub sup time tt u var wbr'.split(
    ' ',
  ),
);
// 样式、脚本和图形里的文字不是正文；Word 渲染器会把样式表放进内容区。
const SKIPPED_TAGS = new Set(['style', 'script', 'noscript', 'template', 'svg', 'button']);

/** 忽略大小写，并把不换行空格当普通空格。长度必须不变，否则找到的位置会错开。 */
function fold(value: string) {
  const text = value.replace(/\u00a0/g, ' ');
  const lower = text.toLowerCase();
  if (lower.length === text.length) return lower;
  // 个别字母（如 İ）转小写后会变长，只有这时才逐字处理。
  return Array.from(text, (char) => {
    const next = char.toLowerCase();
    return next.length === char.length ? next : char;
  }).join('');
}

function collectText(root: Node) {
  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = '';
  const visit = (parent: Node) => {
    for (let child = parent.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === Node.TEXT_NODE) {
        const { data } = child as Text;
        if (!data) continue;
        nodes.push(child as Text);
        starts.push(text.length);
        text += data;
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = (child as Element).localName;
        if (SKIPPED_TAGS.has(tag)) continue;
        const inline = INLINE_TAGS.has(tag);
        if (!inline) text += '\n';
        visit(child);
        if (!inline) text += '\n';
      }
    }
  };
  visit(root);
  return { nodes, starts, text };
}

export function findTextRanges(root: Node, query: string): StaticRange[] {
  if (!query.trim()) return [];
  const needle = fold(query);
  const { nodes, starts, text } = collectText(root);
  const content = fold(text);
  const ranges: StaticRange[] = [];
  let first = 0;
  for (let at = content.indexOf(needle); at !== -1; at = content.indexOf(needle, at + needle.length)) {
    const end = at + needle.length;
    while (starts[first + 1] <= at) first++;
    let last = first;
    while (starts[last + 1] < end) last++;
    ranges.push(
      new StaticRange({
        startContainer: nodes[first],
        startOffset: at - starts[first],
        endContainer: nodes[last],
        endOffset: end - starts[last],
      }),
    );
  }
  return ranges;
}

/** 把结果滚到看得清的位置；已经在可视区中部时不动，连续切换不会来回跳。只滚动 root 及其内部。 */
export function revealTextRange(root: HTMLElement, target: StaticRange) {
  if (!root.contains(target.startContainer)) return;
  const range = document.createRange();
  range.setStart(target.startContainer, target.startOffset);
  range.setEnd(target.endContainer, target.endOffset);
  for (let element = target.startContainer.parentElement; element; element = element.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(element);
    if (/auto|scroll/.test(overflowX + overflowY)) {
      const view = element.getBoundingClientRect();
      const { clientHeight, clientWidth } = element;
      const rect = () => range.getClientRects()[0] ?? range.getBoundingClientRect();
      const top = rect().top - view.top;
      // 底部留给悬浮操作栏。
      if (top < clientHeight * 0.1 || top > clientHeight * 0.75) element.scrollTop += top - clientHeight / 3;
      const { left, right } = rect();
      if (left < view.left || right > view.left + clientWidth) element.scrollLeft += left - view.left - clientWidth / 3;
    }
    if (element === root) break;
  }
}

const MATCH = 'preview-find-match';
const CURRENT = 'preview-find-current';

/** 页面上可能同时开着两个预览（如笔记参考栏），各自只清除自己标的高亮。 */
export function createTextHighlighter() {
  const own = new Map<string, Highlight>();
  let painted: readonly StaticRange[] = [];

  function set(name: string, ranges: readonly StaticRange[], priority: number) {
    const registry = globalThis.CSS?.highlights;
    // 旧浏览器没有高亮接口时仍能计数和跳转。
    if (!registry || typeof Highlight === 'undefined') return;
    const previous = own.get(name);
    if (previous && registry.get(name) === previous) registry.delete(name);
    own.delete(name);
    if (!ranges.length) return;
    const highlight = new Highlight();
    highlight.priority = priority;
    for (const range of ranges) highlight.add(range);
    registry.set(name, highlight);
    own.set(name, highlight);
  }

  return (matches: readonly StaticRange[], index = 0) => {
    // 上下切换时结果没变，只重画当前这一处。
    if (matches !== painted) set(MATCH, matches, 0);
    painted = matches;
    set(CURRENT, matches[index] ? [matches[index]] : [], 1);
  };
}
