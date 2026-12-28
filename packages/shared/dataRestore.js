/** 每次请求最多带多少项；浏览器按这里分批，服务器按同一上限校验。 */
export const DATA_RESTORE_LIMITS = Object.freeze({
  notes: 20,
  bookmarks: 20,
  structure: 100,
  contents: 20,
  images: 200,
  imageFiles: 10,
  noteIds: 20000,
  /** 一批笔记的正文字符数，单篇更长时独占一批。 */
  noteBatchChars: 1_000_000,
  imageBatchBytes: 20 * 1024 * 1024,
});
/** 逐项结果：新加回来、换成备份里的、账号里已经有了、没恢复成功。 */
export const DATA_RESTORE_RESULTS = Object.freeze(['added', 'replaced', 'unchanged', 'failed']);
