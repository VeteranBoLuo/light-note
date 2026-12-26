export const NOTE_IMPORT_LIMITS: Readonly<{
  documents: number;
  uploadBytes: number;
  expandedBytes: number;
  entries: number;
  contentLength: number;
}>;
export const NOTE_IMPORT_EXTENSIONS: readonly string[];
/** 写进导出压缩包的注释，导入时据此认出轻笺自己的导出包。 */
export const NOTE_EXPORT_ARCHIVE_COMMENT: string;
/** 零散文件打包上传时的占位名，不展示给用户。 */
export const NOTE_IMPORT_SELECTION_NAME: string;
export type NoteImportSourceKind = 'obsidian' | 'notion' | 'word' | 'lightnote' | 'files';
export interface NoteImportSource {
  kind: NoteImportSourceKind;
  name: string | null;
  files: number;
  skippedCount: number;
  /** 选中了但不能变成笔记的文件，最多列出一部分。 */
  skipped: { extension: string; name: string }[];
}
export interface NoteImportItem {
  id: string;
  parentItemId?: string | null;
  tags?: string[];
  excerpt?: string;
  cover?: string | null;
  /** 导入后的笔记是否还在，移到回收站后为 false。 */
  noteAvailable?: boolean;
  title: string;
  sourceName: string;
  type: string;
  status: string;
  warnings: string[];
  warningDetails?: NoteImportWarningDetail[] | null;
  errorCode: string | null;
  noteId: string | null;
  selected: boolean;
  imageCount: number;
}
export interface NoteImportCounts {
  total: number;
  completed: number;
  failed: number;
}
export interface NoteImportTaskState {
  id: string;
  status: string;
  parentTitle?: string | null;
  keepFolders?: boolean;
  source?: NoteImportSource | null;
  uploadBytes?: number;
  progress?: NoteImportProgress | null;
  finishedAt?: string | null;
  expiresAt?: string | null;
  parentId: string | null;
  errorCode: string | null;
  createTime: string;
}
export interface NoteImportTask extends NoteImportTaskState {
  items: NoteImportItem[];
}
/** 轮询用的轻量状态，不带每篇内容。 */
export interface NoteImportTaskProgress extends NoteImportTaskState {
  counts: NoteImportCounts;
}
/** 导入记录列表的一行。 */
export interface NoteImportRecord {
  id: string;
  status: string;
  source: NoteImportSource | null;
  parentId: string | null;
  parentTitle: string | null;
  errorCode: string | null;
  createTime: string;
  expiresAt: string | null;
  uploadBytes: number;
  title: string | null;
  itemCount: number;
  selectedCount: number;
  completedCount: number;
  failedCount: number;
}

export interface NoteImportProgress {
  stage: 'reading' | 'extracting_images' | 'sanitizing' | 'parsed' | 'publishing_images' | 'writing_note';
  currentFile?: string;
  currentItemId?: string;
  filesDone: number;
  filesTotal: number | null;
  imagesDone: number;
  imagesTotal: number | null;
  updatedAt: string;
}
export interface NoteImportWarningDetail { code: string; count: number; sources: string[]; }
