export const WEEKLY_REPORT_DRAFT_NOTES: number;
export const WEEKLY_REPORT_DRAFT_TODOS: number;
export interface WeeklyReportDraftPart {
  text: string;
  sources: number[];
}
export function splitWeeklyReportDraft(content: string): WeeklyReportDraftPart[];
