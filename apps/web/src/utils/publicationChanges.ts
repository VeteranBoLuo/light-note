import type { PublicationRevision } from '@/api/publicResources';
import { buildNoteLineDiff, type NoteDiffLine } from './noteVersionDiff';

type Material = Pick<PublicationRevision, 'title' | 'body' | 'url' | 'description'>;
export type PublicationChange = NoteDiffLine | { type: 'fold'; count: number };

/** Line-by-line comparison grows with both sizes; beyond this the changed span is shown whole instead. */
const COMPARE_LIMIT = 4_000_000;
const paragraphs = (value: Material) =>
  [value.url, ...`${value.description || ''}\n${value.body || ''}`.split('\n')]
    .map((line) => (line || '').trim())
    .filter(Boolean);

/** What changed between two submissions, in reading order. Nothing is ever dropped, only folded and counted. */
export function publicationChanges(previous: Material, next: Material): PublicationChange[] {
  const before = paragraphs(previous),
    after = paragraphs(next);
  let head = 0,
    tail = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  const removed = before.slice(head, before.length - tail),
    added = after.slice(head, after.length - tail);
  const line = (type: NoteDiffLine['type']) => (text: string) => ({ type, text });
  const middle: NoteDiffLine[] =
    removed.length && added.length && removed.length * added.length <= COMPARE_LIMIT
      ? buildNoteLineDiff(added.join('\n'), removed.join('\n'), Infinity)
      : [...removed.map(line('removed')), ...added.map(line('added'))];
  const lines: NoteDiffLine[] = [
    ...(previous.title === next.title ? [] : [line('removed')(previous.title), line('added')(next.title)]),
    ...after.slice(0, head).map(line('same')),
    ...middle,
    ...after.slice(after.length - tail).map(line('same')),
  ];
  return fold(lines);
}

/** Keep one unchanged paragraph on each side of a change as context. */
function fold(lines: NoteDiffLine[]): PublicationChange[] {
  const result: PublicationChange[] = [];
  for (let start = 0; start < lines.length;) {
    let end = start;
    while (end < lines.length && lines[end].type === 'same') end++;
    const lead = start > 0 ? 1 : 0,
      trail = end < lines.length ? 1 : 0,
      hidden = end - start - lead - trail;
    // Folding a single paragraph would replace it with a line of the same length.
    if (hidden > 1)
      result.push(
        ...lines.slice(start, start + lead),
        { type: 'fold', count: hidden },
        ...lines.slice(end - trail, end),
      );
    else result.push(...lines.slice(start, end));
    if (end < lines.length) result.push(lines[end]);
    start = end + 1;
  }
  return result;
}
