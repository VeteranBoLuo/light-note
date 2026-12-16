import pool from '../../db/index.js';
import { helpVersion, retrieveHelpEvidence } from '../knowledgeService.js';
import { PUBLIC_HELP_ARTICLE_CONDITION } from '../helpKnowledge.js';

const day = (time) => new Date(time + 8 * 3600000).toISOString().slice(0, 10);
const examples = {
  tag: '怎么给一篇笔记加标签？',
  bookmark: '如何导入浏览器书签？',
  reminder: '待办提醒和截止时间有什么区别？',
  trash: '如何恢复回收站里的资料？',
  search: '如何用快捷搜索查找资料？',
};

// finish 代表服务端完成发送，不代表用户已阅读。close 先到只记检索，不记已交付引用。
export function trackHelpDelivery(res, database = pool) {
  let hits;
  let cited = new Set();
  let completed = false;
  const record = async (sent) => {
    res.off('finish', finish);
    res.off('close', close);
    if (!hits) return;
    const articles = new Map();
    for (const { id, version, index } of hits) {
      const used = sent && completed && cited.has(index);
      if (used || !articles.has(id)) articles.set(id, { version, used });
    }
    const today = day(Date.now());
    const rows = [[today, '', '', 1, Number(articles.size > 0), 0]];
    for (const [id, { version, used }] of articles) rows.push([today, id, version, 0, 1, Number(used)]);
    try {
      await database.query(
        `INSERT INTO ai_help_daily (stat_day,article_id,version_hash,questions,hits,citations)
        VALUES ? ON DUPLICATE KEY UPDATE questions=questions+VALUES(questions),
        hits=hits+VALUES(hits),citations=citations+VALUES(citations)`,
        [rows],
      );
    } catch {
      console.warn('[help-effects] DAILY_AGGREGATE_FAILED');
    }
  };
  const finish = () => record((res.statusCode ?? 200) < 400);
  const close = () => record(false);
  res.once('finish', finish);
  res.once('close', close);
  return {
    retrieved(items) {
      hits = items.flatMap(({ id, version, runtimeGenerated }, i) =>
        runtimeGenerated || !id || !version ? [] : [{ id, version, index: i + 1 }],
      );
    },
    cited(indexes) {
      cited = new Set(indexes);
    },
    completed() {
      completed = true;
    },
  };
}

export async function readHelpEffects(days, database = pool, now = Date.now()) {
  const [rows] = await database.query(
    `SELECT d.*, k.title, k.help_section,
      IF(${PUBLIC_HELP_ARTICLE_CONDITION} AND ${helpVersion}=d.version_hash,1,0) AS is_current
    FROM (SELECT article_id,version_hash,SUM(questions) AS questions,SUM(hits) AS hits,SUM(citations) AS citations
      FROM ai_help_daily WHERE stat_day BETWEEN ? AND ? GROUP BY article_id,version_hash) d
    LEFT JOIN knowledge_base k ON k.id=d.article_id
    ORDER BY d.hits DESC,d.citations DESC,d.article_id,d.version_hash`,
    [day(now - (days - 1) * 86400000), day(now)],
  );
  const totals = rows.find((r) => !r.article_id);
  const questions = Number(totals?.questions || 0);
  const matched = Number(totals?.hits || 0);
  return {
    questions,
    matched,
    missed: questions - matched,
    items: rows
      .filter((r) => r.article_id)
      .map((r) => ({
        id: r.article_id,
        title: r.title,
        section: r.help_section,
        version: r.version_hash,
        current: !!Number(r.is_current),
        hits: Number(r.hits),
        citations: Number(r.citations),
      })),
  };
}

export async function probePublicHelp(example) {
  if (!Object.hasOwn(examples, example)) throw new Error('INVALID_EXAMPLE');
  const items = await retrieveHelpEvidence(null, examples[example]);
  return {
    items: items.map(({ id, title, section, version, content }) => ({
      id,
      title,
      section,
      version,
      excerpt: content.slice(0, 140),
    })),
  };
}

export const helpExamples = Object.keys(examples);
