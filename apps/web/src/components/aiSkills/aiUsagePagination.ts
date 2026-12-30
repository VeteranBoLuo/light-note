export const DEFAULT_AI_USAGE_PAGE_SIZE = 20;

export function showAiUsagePagination(total: number, pageSize: number) {
  // 调大每页条数或筛选后即使只剩一页，也要能切回默认条数。
  return total > 0 && (total > pageSize || pageSize !== DEFAULT_AI_USAGE_PAGE_SIZE);
}
