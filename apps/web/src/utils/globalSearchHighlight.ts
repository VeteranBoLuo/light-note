import type { SearchResultItem } from '@/api/search';
import { searchPinyin } from '@/utils/searchPinyin';
const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(input: unknown): string {
  return String(input ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

export function searchSegments(
  input: unknown,
  keyword: string,
  phonetic: boolean | SearchResultItem['titleMatch'] = true,
) {
  const source = String(input ?? '');
  const query = String(keyword || '').trim();
  if (query) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pieces = source.split(new RegExp(`(${escaped})`, 'igu'));
    if (pieces.length > 1) return pieces.map((text, i) => ({ text, highlight: i % 2 === 1 }));
    const match =
      typeof phonetic === 'object'
        ? phonetic.query === query.toLowerCase() &&
          phonetic.start >= 0 &&
          phonetic.end <= source.length &&
          phonetic.end > phonetic.start &&
          phonetic
        : phonetic && searchPinyin(query)?.matchPinyin(source, query);
    if (match)
      return [
        { text: source.slice(0, match.start), highlight: false },
        { text: source.slice(match.start, match.end), highlight: true },
        { text: source.slice(match.end), highlight: false },
      ];
  }
  return [{ text: source, highlight: false }];
}

export function highlightKeyword(
  input: unknown,
  keyword: string,
  phonetic: boolean | SearchResultItem['titleMatch'] = true,
): string {
  return searchSegments(input, keyword, phonetic)
    .map(({ text, highlight }) => {
      const safe = escapeHtml(text);
      return highlight ? `<mark class="gs-highlight">${safe}</mark>` : safe;
    })
    .join('');
}
