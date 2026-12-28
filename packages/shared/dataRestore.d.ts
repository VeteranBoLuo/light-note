export const DATA_RESTORE_LIMITS: Readonly<{
  notes: number;
  bookmarks: number;
  structure: number;
  contents: number;
  images: number;
  imageFiles: number;
  noteIds: number;
  noteBatchChars: number;
  imageBatchBytes: number;
}>;
export type DataRestoreResultStatus = 'added' | 'replaced' | 'unchanged' | 'failed';
export const DATA_RESTORE_RESULTS: readonly DataRestoreResultStatus[];
export interface DataRestoreResult {
  /** 备份里的编号。 */
  id: string;
  status: DataRestoreResultStatus;
  /** 恢复后在账号里的编号。 */
  targetId?: string;
  code?: string;
}
export interface DataRestoreTreeNode {
  id: string;
  name: string;
  parentId: string | null;
}
export interface DataRestoreNote extends Omit<DataRestoreTreeNode, 'name'> {
  title: string;
  type: string;
  top: boolean;
  revision: number;
  updateTime: string;
  sort: number;
  length: number;
  hash: string;
  tags: string[];
}
export interface DataRestoreBookmark {
  id: string;
  title: string;
  url: string;
  description: string;
  top: boolean;
  archived: boolean;
  tags: string[];
}
export interface DataRestoreFile {
  id: string;
  name: string;
  size: number;
  folderId: string | null;
  top: boolean;
  version: string;
  trashed: boolean;
  tags: string[];
}
/** 账号当前的资料，只含对比需要的字段。 */
export interface DataRestoreInventory {
  sameAccount: boolean;
  /** 备份里的笔记编号在这个账号里要换成的编号；没列出的保持不变。 */
  noteIds: Record<string, string>;
  notes: DataRestoreNote[];
  bookmarks: DataRestoreBookmark[];
  files: DataRestoreFile[];
  tags: DataRestoreTreeNode[];
  folders: DataRestoreTreeNode[];
  /** 正在公开分享、会带上子页面的目录。 */
  sharedNoteIds: string[];
  space: { quotaBytes: number; usedBytes: number };
}
/** 正文里的一张本站图片恢复后用哪个地址，以及是否还要上传。 */
export interface DataRestoreImage {
  name: string;
  url: string | null;
  ready: boolean;
}
