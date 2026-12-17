import { z } from 'zod';
import { PUBLIC_HELP_ARTICLE_CONDITION } from '../helpKnowledge.js';
import { extractTokens, helpVersion, retrieve, splitKnowledgeContent } from '../knowledgeService.js';

// 和普通回答互斥。模型只提出检索词，不能给出文章 ID、正文、链接或自己的产品结论。
export const helpChoice = z.strictObject({
  kind: z.literal('help'),
  // 兼容把多个检索词用空格放在同一项的写法。仍按分词后的数量、长度和逐组命中校验。
  terms: z
    .array(z.string().trim().min(1).max(32))
    .min(1)
    .max(4)
    .transform((terms) => (terms.length === 1 ? terms[0].split(/\s+/u) : terms))
    .pipe(z.array(z.string()).min(2).max(4)),
});
export const helpDelivery = z.strictObject({
  kind: z.literal('help'),
  id: z.string().min(1).max(64),
  version: z.string().regex(/^[a-f0-9]{64}$/u),
  part: z.int().nonnegative(),
});

async function article(db, id, lock = false) {
  const [[row]] = await db.query(
    `SELECT title,type,content,${helpVersion} AS version FROM knowledge_base
     WHERE ${PUBLIC_HELP_ARTICLE_CONDITION} AND id=?${lock ? ' LOCK IN SHARE MODE' : ''}`,
    [id],
  );
  return row;
}

// 二字切词有重叠，短句中同一处文字不能重复计数。
function hasTwoMatches(phrase, words) {
  let firstEnd = Infinity;
  let lastStart = -1;
  for (const word of words) {
    const at = phrase.indexOf(word);
    if (at < 0) continue;
    firstEnd = Math.min(firstEnd, at + word.length);
    lastStart = Math.max(lastStart, at);
    if (lastStart >= firstEnd) return true;
  }
  return false;
}

export async function findProductHelp(db, terms, question) {
  const keywords = [...new Set(terms.map((term) => term.toLowerCase()))];
  if (keywords.length < 2) return null;
  // 原问题负责定位文章，模型的检索词只核对章节。不能让泛化后的词替换用户问的对象。
  const query = question?.trim().slice(-512) || keywords.join(' ');
  const original = extractTokens(query).filter((word) => word.length >= 2);
  if (original.length < 2) return null;
  const [hit] = await retrieve(null, query, 1, true, { helpOnly: true });
  if (!hit) return null;
  const row = await article(db, hit.id);
  if (!row) return null;
  const groups = keywords.map((word) => extractTokens(word).filter((token) => token.length >= 2));
  const chapters = splitKnowledgeContent(row.content, row.type).map(({ heading, content }) => ({
    heading: heading.toLowerCase(),
    content: content.toLowerCase(),
  }));
  // 在小标题和对应正文都出现的原问词能区分相邻章节。不能用模型检索词覆盖这些条件。
  const required = original.filter((word) =>
    chapters.some(({ heading, content }) => heading.includes(word) && content.includes(word)),
  );
  // 先用原问选出唯一章节。检索词只能核对，不允许把并列或不符合条件的首选换成其他章节。
  let best;
  chapters.forEach(({ heading, content }, part) => {
    const topic = (row.title + '\n' + heading).toLowerCase();
    if (original.filter((word) => topic.includes(word)).length < 2) return;
    const section = heading + '\n' + content;
    if (required.some((word) => !section.includes(word))) return;
    const evidence = original.filter((word) => section.includes(word));
    const [subject, consequence] = heading.split(/(?:后|前|时)[，,]/u, 2);
    if (![subject, ...content.split(/[，,。！？!?；;\n]/u)].some((phrase) => hasTwoMatches(phrase, evidence))) return;
    const score = evidence.length;
    if (!best || score > best.score) best = { part, score, section, heading, subject, consequence };
    else if (score === best.score) best.part = null;
  });
  if (best?.part == null) return null;
  const { part, section, heading, subject, consequence } = best;
  const matches = groups.map((group) => group.filter((token) => section.includes(token)));
  if (new Set(matches.flat()).size < 2) return null;
  // 条件式标题要核对前提。允许操作的改写，但不能只靠模型补出整个前提。
  if (consequence) {
    const anchors = original.filter((word) => subject.includes(word));
    if (!anchors.length || new Set([...anchors, ...matches.flat().filter((word) => subject.includes(word))]).size < 2)
      return null;
  }
  if (matches.some((group) => !group.length)) {
    // 原问条件不可丢。只在主题完整命中标题且原问另有佐证时，允许舍弃模型追加的概括词。
    if (!question || groups.some((group, i) => !matches[i].length && group.some((t) => original.includes(t))))
      return null;
    const anchors = original.filter((word) => heading.includes(word));
    if (
      !keywords.some(
        (key) =>
          key.length >= 4 &&
          heading.includes(key) &&
          anchors.some((t) => key.includes(t)) &&
          anchors.some((t) => !key.includes(t)),
      )
    )
      return null;
  }
  return { kind: 'help', id: hit.id, version: row.version, part };
}

// 对外仍为纯文本回答。版本变化或撤回时不复用旧摘录，恢复也不再请求模型。
export async function restoreProductHelp(db, { id, version, part }) {
  const row = await article(db, id, true);
  if (!row || row.version !== version) return null;
  const chunk = splitKnowledgeContent(row.content, row.type)[part];
  if (!chunk) return null;
  const title = chunk.heading && chunk.heading !== row.title ? row.title + ' · ' + chunk.heading : row.title;
  return { kind: 'answer', text: '公开帮助《' + title + '》\n' + chunk.content };
}
