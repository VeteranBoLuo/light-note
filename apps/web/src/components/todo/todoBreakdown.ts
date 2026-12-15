import type { TodoChecklistItem } from '@/api/todoApi';
import { generateUUID } from '@/utils/common';

export function newTodoSteps(current: readonly TodoChecklistItem[], suggestions: readonly unknown[]): string[] {
  const seen = new Set(current.map((item) => item.text.trim().toLowerCase()));
  const steps: string[] = [];
  for (const value of suggestions) {
    const raw = typeof value === 'string' ? value : (value as { text?: unknown } | null)?.text;
    const text = typeof raw === 'string' ? raw.trim().slice(0, 200) : '';
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    steps.push(text);
  }
  return steps;
}

// 新建表单自带的单个空输入框不算步骤。其它行（包括编辑中的空行）全部原样保留。
export function existingTodoRows(current: readonly TodoChecklistItem[]) {
  return current.length === 1 && !current[0].text.trim() && !current[0].done ? [] : current;
}

export function mergeTodoBreakdownChecklist(current: readonly TodoChecklistItem[], selected: readonly unknown[]) {
  const base = existingTodoRows(current);
  const additional = newTodoSteps(current, selected);
  if (!additional.length || base.length + additional.length > 50) return [...current];
  return [...base, ...additional.map((text) => ({ id: generateUUID(), text, done: false }))];
}

export interface TodoRewriteSuggestion {
  id: string;
  original: string;
  text: string;
  done: boolean;
}

export function todoRewriteSuggestions(
  snapshot: readonly TodoChecklistItem[],
  current: readonly TodoChecklistItem[],
  edits: unknown,
): TodoRewriteSuggestion[] {
  if (!Array.isArray(edits)) return [];
  const replacements = new Map<string, TodoRewriteSuggestion>();
  for (const edit of edits) {
    if (!Number.isInteger(edit?.index) || typeof edit.text !== 'string') continue;
    const source = snapshot[edit.index];
    const text = edit.text.trim();
    if (source && text && text.length <= 200 && text !== source.text.trim())
      replacements.set(source.id, { id: source.id, original: source.text, text, done: source.done });
  }
  return current.flatMap((row) => {
    const match = replacements.get(row.id);
    return match && match.original === row.text && match.done === row.done ? [match] : [];
  });
}

export function applyTodoRewrites(current: readonly TodoChecklistItem[], selected: readonly TodoRewriteSuggestion[]) {
  const edits = new Map(selected.map((row) => [row.id, row]));
  return current.map((row) => {
    const edit = edits.get(row.id);
    return edit && edit.original === row.text && edit.done === row.done ? { ...row, text: edit.text } : row;
  });
}
