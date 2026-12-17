// 页内提取可以展示多人分工。助手的“只要我的”还要核对本人主语、当事人的原话及原句边界。
// 不依据模型的 owner 或仅有动作的片段认领任务，也不从引用语、假设、否定或转派中猜测归属。
const subject =
  /^(?:(?:由)?(?:我|本人)(?:来负责|负责|需要|要|会|来|将|得|的待办[：:])|I (?:will|need to|am responsible for) )/iu;
const inactive =
  /(?:无需|不|禁止|\b(?:not|won't|don't|cancelled|canceled|already)\b|取消|已(?:完成|经|暂停|撤销)|暂缓|作废|如果|假设|是否|改由|转交|改成|改为|另由|[?“”「」"？])/iu;
const delegated = /委托|指派|转给|让|请他|请她|交给|代替|帮我|替我/u;
const boundary = /[.。\n；;！!？?]/u;

// 核对本轮已授权的全部原文。多处提到同一动作时，一条引文不足以判断哪次分工仍有效。
// 不按笔记选择顺序推断先后，也不让模型自行挑掉相冲突的后文。
function singleAction(sources, action, personal) {
  let found = false;
  for (const text of Object.values(sources)) {
    for (const sentence of text.split(boundary)) {
      const at = sentence.indexOf(action);
      if (at < 0) continue;
      if (
        found ||
        inactive.test(sentence) ||
        (personal && delegated.test(sentence)) ||
        sentence.includes(action, at + action.length)
      )
        return false;
      found = true;
    }
  }
  return found;
}

export function personalEvidence(row, sources, required) {
  const quote = row.sourceQuote;
  const title = row.fields.title;
  const source = sources[row.sourceId];
  if (row.owner !== 'self' || !source || !quote.includes(title) || !subject.test(quote)) return false;
  const index = source.indexOf(quote);
  if (index < 0 || source.indexOf(quote, index + 1) !== -1) return false;
  const before = source.slice(0, index).split(boundary).at(-1).trim();
  if (before && !/^(?:[-*•]|\d+[、.)]|[今明后]天)[ \t]*$/u.test(before)) return false;
  const rest = source.slice(index);
  const sentence = rest.split(boundary, 1)[0];
  if (/[?？]/u.test(rest.charAt(sentence.length))) return false;
  // 只接受第一分句内的完整动作或并列项。后半句可能已换人，截取标题也可能反转原意。
  const action = sentence.replace(subject, '').split(/[，,]/u, 1)[0].trim();
  if (/负责|[他她]来/u.test(action) || !quote.includes(action)) return false;
  const parts = action === title ? [title] : action.split(/(?:以及|并且|、|和|并|\s+and\s+)/iu).map((t) => t.trim());
  if (!parts.includes(title) || !singleAction(sources, title, true)) return false;
  // 引文若被拆成多项，必须在同一来源找齐全部同组候选，不能用别处的同名项补齐。
  for (const part of parts) required?.add(JSON.stringify([row.sourceId, part]));
  return true;
}

// 只读分工由模型标出两段原文。两段必须互不重叠、在同一条完整引文中，且不能掐掉否定前缀或后续条件。
export function assignedAction(row, sources) {
  const {
    assignee,
    sourceQuote: quote,
    owner,
    fields: { title },
  } = row;
  const source = sources[row.sourceId];
  if (owner !== 'other' || !source || !assignee || !title || !quote) return false;
  const start = source.indexOf(quote);
  if (start < 0 || source.indexOf(quote, start + 1) !== -1) return false;
  const prefix = source
    .slice(0, start)
    .split(/[，,。！？；;\n]/u)
    .at(-1)
    .trim();
  if (prefix && !/^(?:[-*•]|\d+[、.)])$/u.test(prefix)) return false;
  const clause = quote.replace(/[。；;！!]$/u, '').trim();
  const after = source.slice(start + clause.length).replace(/^[ \t]+/u, '');
  if (after && !/^[，,。！!；;\n]/u.test(after)) return false;
  if (boundary.test(clause) || /我|本人|谁|没|未|可能|待定|另行|\bI\b/iu.test(clause)) return false;
  const actor = clause.indexOf(assignee);
  const action = clause.indexOf(title);
  if (actor < 0 || action < 0 || clause.indexOf(assignee, actor + 1) !== -1) return false;
  if (actor < action) {
    const end = actor + assignee.length;
    if (end > action || /^曾|[，,]/u.test(clause.slice(end, action))) return false;
  } else if (action !== 0 || action + title.length > actor) return false;
  return singleAction(sources, title, false) && title;
}
