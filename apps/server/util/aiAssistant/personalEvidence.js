// 页内提取可以展示多人分工。助手的“只要我的”还要核对本人主语、当事人的原话及原句边界。
// 不依据模型的 owner 或仅有动作的片段认领任务，也不从引用语、假设、否定或转派中猜测归属。
const subject =
  /^(?:(?:由)?(?:我|本人)(?:来负责|负责|需要|要|会|来|将|得|的待办[：:])|I (?:will|need to|am responsible for) )/iu;
const excluded =
  /(?:无需|不|禁止|委托|指派|转给|让|请他|请她|\b(?:not|won't|don't|cancelled|canceled|already)\b|取消|已(?:完成|经|暂停|撤销)|暂缓|作废|如果|假设|是否|改由|转交|改成|改为|另由|交给|代替|帮我|替我|[?“”「」"？])/iu;
const boundary = /[.。\n；;！!？?]/u;

// 核对本轮已授权的全部原文。多处提到同一动作时，一条引文不足以判断哪次分工仍有效。
// 不按笔记选择顺序推断先后，也不让模型自行挑掉相冲突的后文。
function singleAction(sources, action) {
  let found = false;
  for (const text of Object.values(sources)) {
    for (const sentence of text.split(boundary)) {
      const at = sentence.indexOf(action);
      if (at < 0) continue;
      if (found || excluded.test(sentence) || sentence.includes(action, at + action.length)) return false;
      found = true;
    }
  }
  return found;
}

export function personalEvidence(row, sources) {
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
  if (action !== title && !action.split(/(?:以及|并且|、|和|并|\s+and\s+)/iu).some((t) => t.trim() === title))
    return false;
  return singleAction(sources, title);
}

// 第三方只读建议须能在同一分句内核实具名主语和完整动作。不能用“没安排甲负责…”的后半句。
export function assignedAction(row, sources) {
  const quote = row.sourceQuote;
  const title = row.fields.title;
  const source = sources[row.sourceId];
  if (row.owner !== 'other' || !source) return false;
  const start = source.indexOf(quote);
  if (start < 0 || source.indexOf(quote, start + 1) !== -1) return false;
  const before = source
    .slice(0, start)
    .split(/[，,。！？；;\n]/u)
    .at(-1)
    .trim();
  if (before && !/^(?:[-*•]|\d+[、.)])$/u.test(before)) return false;
  const clause = source
    .slice(start)
    .split(/[，,。！？；;\n]/u, 1)[0]
    .trim();
  // 先定位完整动作，再核对另一侧的责任人。两种语序都只接受整分句，不能从中间截取。
  const active = /^(?:由)?([\p{L}\d·]{1,20}?)(?:负责|跟进|来负责|承担)\s*(.+)$/u.exec(clause);
  const passive = /^(.+?)由([\p{L}\d·]{1,20}?)(?:来做|负责|跟进|承担)$/u.exec(clause);
  const actor = passive ? passive[2] : active?.[1];
  const action = passive ? passive[1] : active?.[2];
  if (
    !actor ||
    /谁|曾经?$/u.test(actor) ||
    !title.includes(action) ||
    !quote.includes(clause) ||
    /我|本人|如果|是否|假设|取消|没|未|可能|待定|另行/u.test(clause)
  )
    return false;
  if (/[?？]/u.test(source.charAt(start + clause.length)) || !singleAction(sources, action)) return false;
  // 分工只显示原句中的完整事项，不能把模型加上的动词、日期或其他细节带入建议。
  return action;
}
