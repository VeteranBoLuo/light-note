/** AI 起草周报时读取的笔记与已完成待办上限。 */
export const WEEKLY_REPORT_DRAFT_NOTES = 10;
export const WEEKLY_REPORT_DRAFT_TODOS = 10;

/**
 * AI 草稿每段末尾带一行服务端生成的材料编号（如“[1] [3]”）。
 * 服务端按编号核对数字，前端去掉编号后作为正文，并据此列出这段用到的素材。
 */
export function splitWeeklyReportDraft(content) {
  const parts = [];
  let text = [];
  for (const block of String(content || '').split(/\n{2,}/u)) {
    if (/^\[\d+\](?: \[\d+\])*$/u.test(block.trim())) {
      parts.push({ text: text.join('\n\n'), sources: block.match(/\d+/gu).map(Number) });
      text = [];
    } else if (block.trim()) text.push(block.trim());
  }
  if (text.length) parts.push({ text: text.join('\n\n'), sources: [] });
  return parts;
}
