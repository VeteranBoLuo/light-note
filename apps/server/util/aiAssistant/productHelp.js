import { z } from 'zod';
import { PUBLIC_HELP_ARTICLE_CONDITION } from '../helpKnowledge.js';
import { helpVersion, retrieve, splitKnowledgeContent } from '../knowledgeService.js';

// 和普通回答互斥。模型只提出检索词，不能给出文章 ID、正文、链接或自己的产品结论。
export const helpChoice = z.strictObject({
  kind: z.literal('help'),
  terms: z.array(z.string().trim().min(1).max(32)).min(2).max(4),
});
export const helpDelivery = z.strictObject({
  kind: z.literal('help'),
  id: z.string().min(1).max(64),
  version: z.string().regex(/^[a-f0-9]{64}$/u),
  part: z.int().nonnegative(),
});

async function articles(db, ids, lock = false) {
  const [rows] = await db.query(
    `SELECT id,title,type,content,${helpVersion} AS version FROM knowledge_base
     WHERE ${PUBLIC_HELP_ARTICLE_CONDITION} AND id IN (?)${lock ? ' LOCK IN SHARE MODE' : ''}`,
    [ids],
  );
  return new Map(rows.map((row) => [String(row.id), row]));
}

export async function findProductHelp(db, terms) {
  const keywords = [...new Set(terms.map((term) => term.toLowerCase()))];
  if (keywords.length < 2) return null;
  // 缓存只定位候选。要求同一节能定位对象和操作，不能把两篇不同的文章拼成规则。
  const hits = await retrieve(null, keywords.join(' '), 5, true, { helpOnly: true });
  if (!hits.length) return null;
  const current = await articles(
    db,
    hits.map((hit) => hit.id),
  );
  for (const { id } of hits) {
    const row = current.get(id);
    if (!row) continue;
    const part = splitKnowledgeContent(row.content, row.type).findIndex(({ heading, content }) => {
      const section = (heading + '\n' + content).toLowerCase();
      return keywords.every((term) => section.includes(term));
    });
    if (part >= 0) return { kind: 'help', id, version: row.version, part };
  }
  return null;
}

// 对外仍为纯文本回答。版本变化或撤回时不复用旧摘录，恢复也不再请求模型。
export async function restoreProductHelp(db, { id, version, part }) {
  const row = (await articles(db, [id], true)).get(id);
  if (!row || row.version !== version) return null;
  const chunk = splitKnowledgeContent(row.content, row.type)[part];
  if (!chunk) return null;
  const title = chunk.heading && chunk.heading !== row.title ? row.title + ' · ' + chunk.heading : row.title;
  return { kind: 'answer', text: '公开帮助《' + title + '》\n' + chunk.content };
}
