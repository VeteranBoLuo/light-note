import type { UpdateLogItem } from '@/api/updateLogApi';

/** 「更早的更新」在网址里的取值。 */
export const UPDATE_LOG_ARCHIVE_KEY = 'earlier';

export interface UpdateLogGroups {
  drafts: UpdateLogItem[];
  /** 目录里逐条列出的版本，从新到旧。 */
  entries: UpdateLogItem[];
  /** 从第一条既没有正文也没有版本号的旧记录开始，后面全部合并成一页。 */
  archive: UpdateLogItem[];
}

export function groupUpdateLogs(items: UpdateLogItem[]): UpdateLogGroups {
  const published = items.filter((item) => item.status !== 'draft');
  // 最新一条始终单独可读；以后给某条旧记录补了正文，也不会把它前后的旧记录带回目录。
  const boundary = published.findIndex(
    (item, index) => index > 0 && !item.contentMarkdown.trim() && !item.productVersion,
  );
  const count = boundary < 0 ? published.length : boundary;
  return {
    drafts: items.filter((item) => item.status === 'draft'),
    entries: published.slice(0, count),
    archive: published.slice(count),
  };
}

/** 每一版自己的网址参数：优先版本号，其次发布日期；同一天有多条时用 id 区分。 */
export function updateLogKey(item: UpdateLogItem, published: UpdateLogItem[]): string {
  const unique = (field: 'productVersion' | 'publishDate') =>
    Boolean(item[field]) && published.filter((other) => other[field] === item[field]).length === 1;
  if (unique('productVersion')) return item.productVersion!;
  return unique('publishDate') ? item.publishDate : item.id;
}

export function findUpdateLog(key: string, published: UpdateLogItem[]): UpdateLogItem | undefined {
  if (!key) return undefined;
  return (
    published.find((item) => item.id === key) ||
    published.find((item) => item.productVersion === key) ||
    published.find((item) => item.publishDate === key)
  );
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 旧标题常带表情和「&&」；新标题常重复写一遍版本号。展示时去掉，不改原始数据。 */
export function updateLogTitle(item: Pick<UpdateLogItem, 'title' | 'productVersion'>): string {
  let title = item.title.replace(/^[^\p{L}\p{N}「『《【（(“"]+/u, '').replace(/\s*&&\s*[^\p{L}\p{N}]*/gu, '，');
  if (item.productVersion) {
    title = title.replace(
      new RegExp(`^(?:轻笺|LightNote)?\\s*v?${escapeRegExp(item.productVersion)}\\s*[·:：—-]\\s*`, 'iu'),
      '',
    );
  }
  return title.trim() || item.title.trim();
}

/** 「Android 应用」这类中英混排不在空格处断行，避免目录里单独剩一个英文词。 */
export function keepMixedWords(text: string): string {
  return text.replace(/([A-Za-z0-9]) (?=\p{Script=Han})/gu, '$1\u00a0');
}

/** 旧摘要由多句拼接而成，中文标点后常多一个空格。 */
export function tidyPunctuation(text: string): string {
  return text.replace(/([，。！？；：、])\s+/g, '$1');
}

function plainMarkdown(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/^[ \t]*(?:```.*|#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+|\d+[.)][ \t]+)/gm, '')
    .replace(/\*\*|__|~~|`/g, '');
}

function searchableText(item: UpdateLogItem): string {
  const body = item.contentMarkdown.trim() ? [plainMarkdown(item.contentMarkdown)] : item.highlights;
  return tidyPunctuation([item.summary, ...body].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim());
}

const SNIPPET_BEFORE = 14;
const SNIPPET_LENGTH = 78;

export interface UpdateLogSearchResult {
  item: UpdateLogItem;
  /** 命中处前后的原文；只命中标题或版本号时为空。 */
  snippet: string;
}

// 仅在整段查询是版本号时兼容 v 前缀，目录和正文使用同一个命中词。
function searchTerm(keyword: string): string {
  return keyword.trim().toLowerCase().replace(/^v(?=\d+\.\d+\.\d+$)/, '');
}

export function searchUpdateLogs(published: UpdateLogItem[], keyword: string): UpdateLogSearchResult[] {
  const needle = searchTerm(keyword);
  if (!needle) return [];
  return published.flatMap((item) => {
    const text = searchableText(item);
    const at = text.toLowerCase().indexOf(needle);
    if (at < 0 && !`${item.productVersion || ''}\n${updateLogTitle(item)}`.toLowerCase().includes(needle)) return [];
    const start = Math.max(0, at - SNIPPET_BEFORE);
    return [{ item, snippet: at < 0 ? '' : `${start ? '…' : ''}${text.slice(start, start + SNIPPET_LENGTH)}` }];
  });
}

export interface TextPart {
  text: string;
  hit: boolean;
}

/** 按关键词切成命中与未命中的片段，供模板逐段渲染。 */
export function splitHits(text: string, keyword: string): TextPart[] {
  const needle = searchTerm(keyword);
  if (!needle) return [{ text, hit: false }];
  const source = text.toLowerCase();
  const parts: TextPart[] = [];
  let from = 0;
  for (let at = source.indexOf(needle); at >= 0; at = source.indexOf(needle, from)) {
    if (at > from) parts.push({ text: text.slice(from, at), hit: false });
    from = at + needle.length;
    parts.push({ text: text.slice(at, from), hit: true });
  }
  if (from < text.length || !parts.length) parts.push({ text: text.slice(from), hit: false });
  return parts;
}

// 公式与图表由各自的渲染器接管，改写其中文字会破坏结果。
const UNMARKED_SELECTOR = '.katex, .language-mermaid, .mermaid, script, style';

export interface PreparedUpdateLogHtml {
  html: string;
  /** 小节标题，顺序与正文中带 data-section 的标题一致。 */
  sections: string[];
}

/**
 * 给已消毒的正文补上小节定位标记和搜索命中标记。
 * 直接产出新的 HTML 字符串，不在 v-html 渲染后改 DOM，清空搜索时才能完整恢复原文。
 */
export function prepareUpdateLogHtml(html: string, keyword = ''): PreparedUpdateLogHtml {
  if (!html) return { html: '', sections: [] };
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  // 旧日志有的用二级标题分节，有的只用三级标题；取最上面一级，不把子标题混进来。
  const level = body.querySelector('h2') ? 'h2' : 'h3';
  const headings = Array.from(body.querySelectorAll(level)).filter((heading) => heading.textContent?.trim());
  headings.forEach((heading, index) => heading.setAttribute('data-section', String(index)));
  const sections = headings.map((heading) => heading.textContent!.trim());

  if (keyword.trim()) {
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      const parts = splitHits(node.data, keyword);
      if (!parts.some((part) => part.hit) || node.parentElement?.closest(UNMARKED_SELECTOR)) continue;
      node.replaceWith(
        ...parts.map((part) => {
          if (!part.hit) return document.createTextNode(part.text);
          const mark = document.createElement('mark');
          mark.textContent = part.text;
          return mark;
        }),
      );
    }
  }
  return { html: body.innerHTML, sections };
}

/** 发布日期是不带时区的日历日，按年月日拆开格式化，不经过本地时区换算。 */
export function formatUpdateLogDate(date: string, locale: string, withYear = true): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return date;
  const [year, month, day] = match.slice(1).map(Number);
  if (locale.startsWith('zh')) return `${withYear ? `${year} 年 ` : ''}${month} 月 ${day} 日`;
  return new Intl.DateTimeFormat(locale, {
    ...(withYear ? { year: 'numeric' as const } : {}),
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(Date.UTC(year, month - 1, day));
}

export function formatUpdateLogMonth(date: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(date);
  if (!match) return date;
  const [year, month] = match.slice(1).map(Number);
  if (locale.startsWith('zh')) return `${year} 年 ${month} 月`;
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    Date.UTC(year, month - 1, 1),
  );
}

export interface UpdateLogVersionCheck {
  /** 标题里写着另一个版本号。 */
  titleVersion?: string;
  /** 标题重复写了同一个版本号。 */
  repeated: boolean;
  /** 已经使用这个版本号的另一篇日志。 */
  duplicate?: UpdateLogItem;
}

export function checkUpdateLogVersion(
  title: string,
  version: string,
  others: UpdateLogItem[],
): UpdateLogVersionCheck {
  const target = version.trim().replace(/^v/i, '');
  const inTitle = title.match(/(?:^|[^\d.])(\d+\.\d+\.\d+)(?![\d.])/)?.[1];
  return {
    titleVersion: inTitle && inTitle !== target ? inTitle : undefined,
    repeated: Boolean(inTitle && inTitle === target),
    duplicate: target ? others.find((item) => item.productVersion === target) : undefined,
  };
}
