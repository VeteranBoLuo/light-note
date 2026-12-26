export const NOTE_IMPORT_LIMITS = Object.freeze({
  documents: 1000,
  uploadBytes: 100 * 1024 * 1024,
  expandedBytes: 300 * 1024 * 1024,
  entries: 5000,
  contentLength: 1000000,
});
export const NOTE_IMPORT_EXTENSIONS = Object.freeze([
  ".md",
  ".markdown",
  ".html",
  ".htm",
  ".docx",
  ".txt",
  ".zip",
]);

/** 写进导出压缩包的注释，导入时据此认出轻笺自己的导出包；包内每篇再用条目注释记下原来的笔记编号。 */
export const NOTE_EXPORT_ARCHIVE_COMMENT = "lightnote-notes";
/** 浏览器把零散文件打成一个压缩包上传时用的占位名，不展示给用户。 */
export const NOTE_IMPORT_SELECTION_NAME = "lightnote-selection";
