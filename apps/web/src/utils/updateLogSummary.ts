import { Lexer, Parser, TextRenderer } from 'marked';

// 只取正文顶层标题，避免把引用、列表和代码示例中的标题当成更新项。
export function updateLogHeadings(markdown: string) {
  if (!markdown) return [];
  const parser = new Parser();
  const renderer = new TextRenderer();
  const headings: string[] = [];
  for (const token of Lexer.lex(markdown)) {
    if (token.type !== 'heading') continue;
    const title = parser
      .parseInline(token.tokens, renderer)
      .replace(/<[^>]*>/g, '')
      .trim();
    if (title) headings.push(title);
  }
  return headings;
}

function stripMarkdownInline(value: string) {
  return value
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/^\[[ xX]\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function updateLogMarkdownSummaryItems(markdown: string, limit = 30) {
  const headings = updateLogHeadings(markdown);
  if (headings.length) return headings.slice(0, Math.max(0, limit)).map((title) => title.slice(0, 500));

  const listItems: string[] = [];
  const paragraphs: string[] = [];

  String(markdown || '')
    .split(/\r?\n/)
    .forEach((line) => {
      const text = line.trim();
      if (!text || /^#{1,6}\s/.test(text) || /^[-*_]{3,}$/.test(text) || /^!\[[^\]]*\]\([^)]+\)$/.test(text)) return;
      const listMatch = text.match(/^(?:[-+*]|\d+[.)])\s+(.+)$/);
      const normalized = stripMarkdownInline(listMatch?.[1] || text).slice(0, 500);
      if (!normalized) return;
      (listMatch ? listItems : paragraphs).push(normalized);
    });

  return (listItems.length ? listItems : paragraphs).slice(0, Math.max(0, limit));
}
