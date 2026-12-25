import type { ShareExpiryInput } from '@/utils/shareExpiry';

/** 笔记和文件共用的分享链接结构；scope 只有笔记有，下载次数只有文件有。 */
export interface ShareLinkItem {
  id: string;
  description: string;
  scope?: 'single' | 'subtree';
  requiresCode: boolean;
  expiresAt: string;
  revokedAt: string | null;
  createTime: string;
  accessCount: number;
  maxAccessCount: number | null;
  downloadCount?: number;
  maxDownloadCount?: number | null;
  state: string;
  /** 还能取回原链接；否则只能换新链接。 */
  copyable: boolean;
}

export interface ShareLinkCreateInput {
  scope: 'single' | 'subtree';
  expiry: ShareExpiryInput;
  accessCode: string;
  description: string;
  maxAccessCount: number | null;
  maxDownloadCount: number | null;
}

export type ShareLinkCursor = { time: string; id: string } | null;

export interface ShareLinksSource {
  list: (cursor: ShareLinkCursor) => Promise<{ items: ShareLinkItem[]; nextCursor: ShareLinkCursor }>;
  create: (input: ShareLinkCreateInput) => Promise<{ id: string; url: string }>;
  resolveUrl: (item: ShareLinkItem) => Promise<string>;
  setExpiry: (id: string, expiry: ShareExpiryInput) => Promise<void>;
  rotate: (id: string) => Promise<{ id: string; url: string }>;
  stop: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  clearInactive: () => Promise<void>;
}
