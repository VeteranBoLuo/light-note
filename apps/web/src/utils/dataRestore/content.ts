import { DATA_RESTORE_LIMITS } from '@lightnote/shared/data-restore';

/** 正文里的本站图片取文件名；外站图片不归恢复管。 */
export function managedImageName(source: string) {
  const match = /^(?:https?:\/\/(?:boluo66\.top|localhost(?::\d+)?))?\/?uploads\/([^/?#]+)$/u.exec(source);
  return match ? match[1] : null;
}

export interface ContentTargets {
  /** 正文里的图片原地址 → 恢复后的地址；没有列出的保持不变。 */
  images: Map<string, string>;
  /** 备份里的编号 → 账号里的编号，只列变了的。 */
  notes: Map<string, string>;
  bookmarks: Map<string, string>;
  files: Map<string, string>;
  tags: Map<string, string>;
}

const LINKS: [RegExp, 'notes' | 'bookmarks' | 'files' | 'tags'][] = [
  [/(\/noteLibrary\/)([\w-]+)/gu, 'notes'],
  [/(\/manage\/editBookmark\/)([\w-]+)/gu, 'bookmarks'],
  [/(\/cloudSpace\?fileId=)(\d+)/gu, 'files'],
  [/(\/tag\/)([\w-]+)/gu, 'tags'],
];

/** 换了账号或重新创建后编号会变，正文里指向它们的链接和图片要一起换。 */
export function retargetContent(content: string, type: string, targets: ContentTargets) {
  if (type === 'drawing') return content;
  let result = content;
  // 长地址先换：不带域名的写法是完整地址的一部分，一次扫描避免重复替换。
  const sources = [...targets.images.keys()].filter((source) => result.includes(source));
  if (sources.length) {
    const pattern = sources
      .sort((a, b) => b.length - a.length)
      .map((source) => source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|');
    result = result.replace(new RegExp(pattern, 'gu'), (source) => targets.images.get(source)!);
  }
  for (const [pattern, kind] of LINKS)
    if (targets[kind].size)
      result = result.replace(pattern, (link, prefix, id) =>
        targets[kind].has(id) ? prefix + targets[kind].get(id) : link,
      );
  return result;
}

export async function contentHash(content: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** 按条数和正文长度分批；单篇很长时独占一批。 */
export function batchByLength<T>(items: T[], lengthOf: (item: T) => number, count = DATA_RESTORE_LIMITS.notes) {
  const batches: T[][] = [];
  let length = 0;
  for (const item of items) {
    const next = lengthOf(item);
    const last = batches.at(-1);
    if (last && last.length < count && length + next <= DATA_RESTORE_LIMITS.noteBatchChars) {
      last.push(item);
      length += next;
    } else {
      batches.push([item]);
      length = next;
    }
  }
  return batches;
}

const BLOCKS = 'p,div,li,h1,h2,h3,h4,h5,h6,blockquote,pre,tr,td,th,br';
export function readableText(content: string, type: string) {
  if (type === 'drawing') return '';
  let value = content;
  if (type !== 'markdown') {
    const body = new DOMParser().parseFromString(content, 'text/html').body;
    for (const block of body.querySelectorAll(BLOCKS)) block.append(' ');
    value = body.textContent || '';
  }
  return value.replace(/\s+/gu, ' ').trim();
}

export interface TextPart {
  text: string;
  changed: boolean;
}
const EXCERPT = 84;
// 中日文逐字比，其他文字按整词比。
const TOKEN = /(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}])+|./gsu;
const tokens = (value: string) => value.match(TOKEN) || [];

/** 找出两段文字第一处不同，各截一小段并标出改动。 */
export function compareExcerpts(left: string, right: string): [TextPart[], TextPart[]] {
  let start = 0;
  while (start < left.length && left[start] === right[start]) start++;
  start = start > 16 ? start - 10 : 0;
  const cut = (value: string) => value.slice(start, start + EXCERPT);
  const a = tokens(cut(left));
  const b = tokens(cut(right));
  const width = b.length + 1;
  const lengths = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lengths[i * width + j] =
        a[i] === b[j]
          ? lengths[(i + 1) * width + j + 1] + 1
          : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
  const result: [TextPart[], TextPart[]] = [[], []];
  const push = (side: 0 | 1, value: string, changed: boolean) => {
    const last = result[side].at(-1);
    if (last?.changed === changed) last.text += value;
    else result[side].push({ text: value, changed });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      push(0, a[i++], false);
      push(1, b[j++], false);
    } else if (j >= b.length || (i < a.length && lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]))
      push(0, a[i++], true);
    else push(1, b[j++], true);
  }
  for (const [side, value] of [left, right].entries()) {
    if (start) result[side].unshift({ text: '…', changed: false });
    if (value.length > start + EXCERPT) result[side].push({ text: '…', changed: false });
  }
  return result;
}
