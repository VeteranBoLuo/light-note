export type TreeRowDropPosition = 'before' | 'inside' | 'after';

export function resolveTreeRowDropPosition(pointerRatio: number): TreeRowDropPosition {
  if (!Number.isFinite(pointerRatio)) return 'inside';
  if (pointerRatio < 0.28) return 'before';
  if (pointerRatio > 0.72) return 'after';
  return 'inside';
}
