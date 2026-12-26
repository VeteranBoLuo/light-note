import { parseCommunityPostDocument } from '@lightnote/shared/community-feed';

/** 帖子可以没有标题；需要单行显示时用正文开头代替，去掉图片和格式符号。 */
export function communityPostHeading(post: { title?: string; body?: string }, length = 40): string {
  if (post.title?.trim()) return post.title.trim();
  const plain = parseCommunityPostDocument(post.body || '')
    .blocks.map((block) => (block.kind === 'text' ? block.source : ''))
    .join(' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const letters = Array.from(plain);
  return letters.length > length ? letters.slice(0, length).join('') + '…' : plain;
}
