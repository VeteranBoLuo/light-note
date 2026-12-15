import type { AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';

type ReadingItem = { label: string; keys: string[]; number?: number };

function ordinalValue(value: string) {
  if (/^\d+$/u.test(value)) return Number(value);
  const english = ['first', 'second', 'third'].indexOf(value.toLowerCase());
  if (english >= 0) return english + 1;
  const digits = '零一二三四五六七八九';
  const [tens, units] = value.replace('两', '二').split('十');
  return units === undefined
    ? digits.indexOf(tens)
    : (tens ? digits.indexOf(tens) : 1) * 10 + (units ? digits.indexOf(units) : 0);
}

/** Interpret displayed list positions; source indexes belong to citation blocks, not list positions. */
export function previousTagFocus(response: AiSkillResponse | null, question: string) {
  if (!response || response.result?.kind !== 'grounded_markdown') return undefined;
  const positions = [
    ...question.matchAll(
      /第\s*(\d+|[一二两三四五六七八九十]+)(?=\s*[条项点个份篇道步章节部、和与])|\b(?:item|point|step)\s+(\d+)\b|\b(first|second|third)\b/giu,
    ),
  ].map((match) => ordinalValue(match[1] || match[2] || match[3]));
  if (!positions.length && !/(?:这|那|上)一?[条项点个份篇道]|它|\b(?:it|that one)\b/iu.test(question)) return undefined;
  const items: ReadingItem[] = [];
  const blocks: ReadingItem[] = [];
  let lines: string[] = [];
  let fence = '';
  for (const line of String(response.result.content || '').split('\n')) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/u);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1].startsWith(fence) && !marker[2].trim()) fence = '';
      continue;
    }
    if (fence) continue;
    if (!/^\s*(?:\[\d+\]\s*)+$/u.test(line)) {
      lines.push(line);
      continue;
    }
    const keys = [...line.matchAll(/\[(\d+)\]/gu)].flatMap((match) => {
      const source = response.sources[Number(match[1]) - 1];
      return source?.resourceType && source.resourceId ? [`${source.resourceType}:${source.resourceId}`] : [];
    });
    const label = lines.join('\n').trim();
    if (keys.length && label) {
      blocks.push({ keys, label });
      for (const row of lines) {
        const item = row.match(/^\s*(?:#{1,6}\s+)?(?:\*\*)?(?:(\d+)[.、)]\s*|[-*+]\s+)(.+)$/u);
        if (item) items.push({ keys, label: item[2], number: item[1] ? Number(item[1]) : undefined });
      }
    }
    lines = [];
  }
  const targets: ReadingItem[] = [];
  for (const position of positions) {
    const numbered = items.filter((item) => item.number === position);
    const target =
      numbered.length === 1
        ? numbered[0]
        : items.every((item) => item.number === undefined)
          ? items[position - 1]
          : null;
    if (!target) return undefined;
    targets.push(target);
  }
  if (!positions.length && items.length <= 1 && new Set(blocks.flatMap((block) => block.keys)).size === 1) {
    targets.push(items[0] || blocks[blocks.length - 1]);
  }
  return targets.length
    ? {
        keys: [...new Set(targets.flatMap((item) => item.keys))],
        label: targets
          .map((item) => item.label)
          .join(' / ')
          .slice(0, 400),
      }
    : undefined;
}
