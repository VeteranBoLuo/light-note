export function pinyinQuery(keyword: unknown): string;
export function searchNameFields(value: unknown): { search_pinyin: string; search_initials: string };
export function withSearchName<T extends object>(record: T, field: string): T;
export function matchPinyin(value: unknown, keyword: unknown): { start: number; end: number; full: boolean } | null;
