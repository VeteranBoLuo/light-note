import { describe, expect, it } from 'vitest';
import { showAiUsagePagination } from './aiUsagePagination';

describe('AI 用量分页', () => {
  it('默认每页 20 条，只有跨页时才显示分页栏', () => {
    expect(showAiUsagePagination(20, 20)).toBe(false);
    expect(showAiUsagePagination(21, 20)).toBe(true);
  });

  it('调大条数或筛选到单页后仍可恢复默认条数，空列表隐藏分页栏', () => {
    expect(showAiUsagePagination(43, 50)).toBe(true);
    expect(showAiUsagePagination(10, 10)).toBe(true);
    expect(showAiUsagePagination(1, 100)).toBe(true);
    expect(showAiUsagePagination(0, 100)).toBe(false);
  });
});
