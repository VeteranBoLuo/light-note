import { cleanMarkdownTitleLine } from '@/utils/inboxCapture';
import { htmlToSummaryLines } from '@/utils/noteSummary';

// 与服务端「未命名笔记」筛选同一份名单。换过界面语言的旧笔记也要认得出来。
const UNTITLED_TITLES = new Set(['', '未命名文档', '未命名笔记', 'untitled', 'untitled document', 'untitled note']);
const MAX_LENGTH = 60;
const READABLE = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
const URL_ONLY = /^https?:\/\/\S+$/i;
/** 超长段落里的第一句。太短的感叹或应答不足以当标题。 */
const FIRST_SENTENCE = /^.{6,59}?(?:[。！？；]|[!?;](?=\s))/u;

export function isUntitledNoteTitle(title: unknown): boolean {
  return UNTITLED_TITLES.has(
    String(title ?? '')
      .trim()
      .toLowerCase(),
  );
}

function shorten(line: string): string {
  const chars = [...line];
  if (chars.length <= MAX_LENGTH) return line;
  const sentence = line.match(FIRST_SENTENCE)?.[0];
  if (sentence) return sentence;
  // 英文不从单词中间断开；中文没有空格，不受影响。
  return `${chars.slice(0, MAX_LENGTH).join('').replace(/\s+[\w'-]*$/u, '')}…`;
}

/**
 * 没写标题的笔记，用正文第一条有文字的行当标题。
 * 跳过图片、分隔线、图表源码和只有网址的行；取不到时返回空字符串。手绘笔记不取。
 */
export function deriveNoteTitle(content: string, type?: string): string {
  if (!content || type === 'drawing') return '';
  const lines =
    type === 'markdown'
      ? content
          .replace(/^\s*(`{3,}|~{3,})mermaid\b[\s\S]*?(?:^\s*\1|$(?![\s\S]))/gim, '')
          .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
          .split(/\r?\n/)
          .map(cleanMarkdownTitleLine)
      : htmlToSummaryLines(content);
  const line = lines
    .map((item) => item.replace(/[\u200b\ufeff]/g, '').trim())
    .find((item) => READABLE.test(item) && !URL_ONLY.test(item));
  // 只去掉句末的停顿标点，问号、感叹号等保留。
  return line ? shorten(line).replace(/[\s，。、；：,;:]+$/u, '') : '';
}
