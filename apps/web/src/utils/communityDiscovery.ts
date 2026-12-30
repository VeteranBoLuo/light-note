import type { FeedEntry, FeedPost, FeedPublication } from '@/api/communityFeedApi';
import { parseServerTime } from './publicResourceTime';

export function isPublication(item: FeedEntry): item is FeedPublication {
  return 'origin' in item && item.origin === 'public';
}

export const isPost = (item: FeedEntry): item is FeedPost => !isPublication(item);

// Rebuild from the loaded pages so a burst crossing a cursor is still one row.
// Keep references to the actual entries: saves should also update a collapsed batch.
export function groupPublications(items: FeedEntry[]): FeedEntry[] {
  const rows: FeedEntry[] = [];
  for (const item of items) {
    const first = rows.at(-1);
    if (
      first &&
      isPublication(first) &&
      isPublication(item) &&
      first.kind === item.kind &&
      first.author.publicId === item.author.publicId &&
      Math.abs(parseServerTime(first.publishedAt).getTime() - parseServerTime(item.publishedAt).getTime()) <= 600000
    ) {
      if (first.group) first.group.push(item);
      else rows[rows.length - 1] = { ...first, group: [first, item] };
    } else rows.push(item);
  }
  return rows;
}

export function publicationHost(url: string) {
  try {
    const parsed = new URL(url);
    if (['http:', 'https:'].includes(parsed.protocol)) return parsed.host;
  } catch {
    /* An invalid address is never rendered as a link. */
  }
  return '';
}
