import type { InjectionKey } from 'vue';
import { SITE_ORIGIN } from '@/utils/seoMeta';
import { PERSON_CENTER_ENTRIES } from '@/config/personCenterEntries';
import { splitChatMessageLinks } from '@lightnote/shared/community-chat-links';

export type ChatPostLink = { title: string; isHtml?: boolean } | 'failed' | null;
export { splitChatMessageLinks, type ChatMessageTextPart } from '@lightnote/shared/community-chat-links';
/** Links inside a history-backed overlay close it before navigating; elsewhere the router pushes directly. */
export const chatMessageLinkNavigatorKey: InjectionKey<(path: string) => void> = Symbol('chatMessageLinkNavigator');

const SITE_HOST = new URL(SITE_ORIGIN).host;

/** In-app path for a Light Note link, or null when the link belongs to another site. */
export function chatMessageLinkAppPath(href: string, origin = window.location.origin): string | null {
  const url = new URL(href);
  if (url.origin !== origin && url.host !== SITE_HOST) return null;
  return url.pathname + url.search + url.hash;
}

function chatMessageSiteUrl(href: string, origin: string): URL | undefined {
  const url = new URL(href);
  if ((url.origin !== origin && url.origin !== SITE_ORIGIN) || url.username || url.password) return;
  return url;
}

export function chatMessageMatchesPage(href: string, path: string, origin = window.location.origin): boolean {
  const pathname = chatMessageSiteUrl(href, origin)?.pathname;
  return pathname === path || pathname === path + '/';
}

export function chatMessagePostId(href: string, origin = window.location.origin): string | undefined {
  const url = chatMessageSiteUrl(href, origin);
  if (!url) return;
  const match = /^\/community\/posts\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/?$/i.exec(
    url.pathname,
  );
  return match?.[1].toLowerCase();
}

// 是否单独占一张卡片只取决于原消息，标题异步返回时不能再切换气泡布局。
export function isStandaloneChatLink(content?: string): boolean {
  const text = content?.trim();
  if (!text || !/^https?:\/\//i.test(text) || /\s/.test(text)) return false;
  const [link] = splitChatMessageLinks(text);
  if (link?.type !== 'link' || link.value !== text) return false;
  return Boolean(chatMessagePostId(text)) || chatMessageMatchesPage(text, PERSON_CENTER_ENTRIES.feedback.path);
}
