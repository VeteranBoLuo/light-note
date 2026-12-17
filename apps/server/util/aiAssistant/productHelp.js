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

export async function findProductHelp(db, terms, question) {
  const keywords = [...new Set(terms.map((term) => term.toLowerCase()))];
  if (keywords.length < 2) return null;
  // 原问题负责定位文章，模型的检索词只核对章节。不能让泛化后的词替换用户问的对象。
  const query = question?.trim().slice(-512) || keywords.join(' ');
  const [hit] = await retrieve(null, query, 1, true, { helpOnly: true });
  if (!hit) return null;
  const row = await article(db, hit.id);
  if (!row) return null;
  const groups = keywords.map((word) => extractTokens(word).filter((token) => token.length >= 2));
  const tokens = extractTokens([query, ...keywords].join(' '));
  const original = question ? extractTokens(query.toLowerCase()).filter((word) => word.length >= 2) : [];
  let best;
  splitKnowledgeContent(row.content, row.type).forEach(({ heading, content }, part) => {
    // 避免只在无关段落里碰巧提到几个通用词。
    const topic = (row.title + '\n' + heading).toLowerCase();
    if (tokens.filter((token) => topic.includes(token)).length < 2) return;
    const section = (heading + '\n' + content).toLowerCase();
    const matches = groups.map((group) => group.filter((token) => section.includes(token)));
    if (new Set(matches.flat()).size < 2) return;
    if (matches.some((group) => !group.length)) {
      // 模型可能把抽象概括当成硬检索词。用户亲自给出的条件不可丢失。
      // 只有完整主题命中小标题，且原问在该标题同时命中主题内、外两处依据，才允许舍弃额外概括。
      if (!original.length || groups.some((group, i) => !matches[i].length && group.some((t) => original.includes(t))))
        return;
      const anchors = original.filter((word) => heading.toLowerCase().includes(word));
      if (
        !keywords.some(
          (key) =>
            key.length >= 4 &&
            heading.toLowerCase().includes(key) &&
            anchors.some((t) => key.includes(t)) &&
            anchors.some((t) => !key.includes(t)),
        )
      )
        return;
    }
    const score = tokens.filter((token) => section.includes(token)).length;
    if (!best || score > best.score) best = { part, score };
  });
  return best ? { kind: 'help', id: hit.id, version: row.version, part: best.part } : null;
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
