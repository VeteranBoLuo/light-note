import type { FeedPage } from '@/api/communityFeedApi';

type Post = { publicId: string; publishedAt: string; pinned?: boolean };
type Memory = { anchor?: string; anchorPublishedAt?: string; trailingCount?: number };

// Always retain the newest page. A reading anchor is a scroll target, not a query boundary.
export async function restoreCommunityFeed<T extends Post>(
  fetchPage: (before?: string) => Promise<FeedPage<T>>,
  memory: Memory | null,
  isCurrent: () => boolean,
) {
  let page = await fetchPage();
  const latest = page.latest;
  let tail = page.items.at(-1);
  const seen = new Set<string>();
  const targetTime = Date.parse(memory?.anchorPublishedAt || '');
  const trailingCount = Math.max(0, Math.floor(Number(memory?.trailingCount) || 0));
  let restoreFailed = false;
  while (isCurrent() && memory?.anchor && Number.isFinite(targetTime) && page.nextCursor) {
    const anchorIndex = page.items.findIndex((post) => post.publicId === memory.anchor);
    const hasAnchor = anchorIndex >= 0;
    // 保留上次已加载的尾部空间，否则靠近页尾的锚点会被浏览器最大滚动位置截断。
    if (hasAnchor && page.items.length - anchorIndex >= trailingCount) break;
    const oldestTime = Date.parse(tail?.publishedAt || '');
    const inPinnedGroup = latest && tail?.pinned;
    const reachedOlderPosts = !inPinnedGroup && (!Number.isFinite(oldestTime) || oldestTime < targetTime);
    if ((!hasAnchor && reachedOlderPosts) || seen.has(page.nextCursor)) break;
    seen.add(page.nextCursor);
    try {
      const next = await fetchPage(page.nextCursor);
      tail = next.items.at(-1);
      const ids = new Set(page.items.map((post) => post.publicId));
      page = { ...next, items: [...page.items, ...next.items.filter((post) => !ids.has(post.publicId))] };
    } catch {
      restoreFailed = true;
      break;
    }
  }
  return isCurrent() ? { ...page, ...(latest ? { latest } : {}), restoreFailed } : null;
}
