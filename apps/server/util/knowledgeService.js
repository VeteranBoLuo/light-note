import { PUBLIC_HELP_ARTICLE_CONDITION } from './helpKnowledge.js';
import MiniSearch from 'minisearch';
import pool from '../db/index.js';
import {
  normalizeWhitespace,
  extractBlocks,
  tokenizeText,
  extractTokens,
  splitKnowledgeContent,
} from './knowledgeText.js';
export { extractTokens, splitKnowledgeContent } from './knowledgeText.js';

const CACHE_TTL = 5 * 60 * 1000;
const SEARCH_RESULT_MULTIPLIER = 8;
const MAX_SEARCH_CANDIDATES = 80;

const cache = new Map();
const cachePromises = new Map();
const cacheTimers = new Map();
const cacheGenerations = new Map();

const LOW_INFORMATION_TERMS = new Set([
  '一下',
  '为什',
  '什么',
  '你好',
  '可以',
  '告诉',
  '哪个',
  '哪些',
  '如何',
  '帮我',
  '我们',
  '我要',
  '是否',
  '有没',
  '有没有',
  '查看',
  '这个',
  '请问',
  '那个',
  '问题',
]);

const QUERY_ALIAS_RULES = [
  { pattern: /云盘/giu, append: ' 云空间' },
  { pattern: /(?:AI|智能)助手/giu, append: ' 轻笺智域' },
  { pattern: /(?:帮助文档|使用文档|使用说明)/giu, append: ' 帮助中心' },
  { pattern: /(?:收藏夹|收藏网址)/giu, append: ' 书签' },
  { pattern: /共创/giu, append: ' 共建轻笺' },
  { pattern: /夜间|暗黑|黑夜/giu, append: ' 深色 主题' },
  { pattern: /字体大小|字号|界面大小/giu, append: ' 界面密度' },
  { pattern: /充值|付费/giu, append: ' 购买额度' },
  { pattern: /去重/giu, append: ' 重复书签' },
  { pattern: /删除账[号户]|删号/giu, append: ' 注销账号' },
  { pattern: /误删|删错/giu, append: ' 数据恢复 回收站' },
  { pattern: /找回密码|密码找回|密码忘了|忘了密码|忘记了密码|密码忘记/iu, append: ' 忘记密码 重置密码' },
  { pattern: /(?:笔记|书签|文件|数据)(?:丢了|丢失|不见了|找不到了)/iu, append: ' 数据恢复 回收站' },
  { pattern: /浏览器插件|安装插件|插件安装|下载插件|安装扩展/iu, append: ' 浏览器扩展' },
  { pattern: /(?:多端|跨端|多设备|跨设备)同步/iu, append: ' 电脑 手机 同步' },
  { pattern: /批量打标签|批量加标签/iu, append: ' 批量修改标签 批量标签编辑' },
  { pattern: /会员多少钱|会员费用|会员怎么开|购买会员|会员开通|开会员/iu, append: ' 开通会员 会员价格' },
  { pattern: /\bvip\b|vip会员|永久vip|开通vip|买vip/iu, append: ' 永久会员 会员权益' },
  { pattern: /自动打标签|自动贴标签|自动加标签|自动分类书签/iu, append: ' 书签自动标签 自动整理' },
  { pattern: /年度总结|年终报告|年报/iu, append: ' 年度报告' },
  { pattern: /苹果/giu, append: ' iPhone 主屏幕' },
  { pattern: /换手机|换电脑/giu, append: ' 同步' },
  { pattern: /谷歌|火狐|\b(?:chrome|edge|firefox)\b/giu, append: ' 浏览器' },
  { pattern: /收集表|问卷/giu, append: ' 公开收集' },
  { pattern: /\bmd\b/giu, append: ' Markdown' },
  { pattern: /\b(?:claude|cursor|chatgpt)\b/giu, append: ' 智能体 Codex' },
];

// 搜索框里的口语问法不参与匹配：「怎么」在标题里太常见，会把不相干的文章顶到前面。
const QUESTION_PHRASES =
  /有什么用|是什么意思|是什么|怎么样|怎么办|怎么用|怎么|怎样|如何|为什么|什么|哪里|哪儿|在哪|能不能|能否|可以|是否|请问|吗|呢/gu;
const HELP_SEARCH_LIMIT = 12;
const HELP_EXCERPT_LENGTH = 90;

function processTerm(term) {
  const normalized = String(term || '').toLowerCase();
  if (!normalized || LOW_INFORMATION_TERMS.has(normalized)) return null;
  return normalized;
}

function getProcessedQueryTerms(query) {
  return extractTokens(query).map(processTerm).filter(Boolean);
}

function stripMarkup(content, type = '') {
  return normalizeWhitespace(
    extractBlocks(content, type)
      .map((block) => block.text)
      .join('\n'),
  );
}

function normalizePhrase(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/^(?:请问|请|麻烦|帮我|给我|我想|我要|告诉我|查一下|看一下|看看)+/gu, '')
    .replace(/[^a-z0-9\u4e00-\u9fff]+/gu, '');
}

function expandQuery(query) {
  let expanded = String(query || '');
  for (const rule of QUERY_ALIAS_RULES) {
    if (rule.pattern.test(expanded)) expanded += rule.append;
    rule.pattern.lastIndex = 0;
  }
  return expanded;
}

function buildSearchBundle(rows) {
  const documents = [];
  for (const row of rows) {
    const chunks = splitKnowledgeContent(row.content, row.type);
    const fallbackText = stripMarkup(row.content, row.type);
    const usableChunks = chunks.length ? chunks : fallbackText ? [{ heading: '', content: fallbackText }] : [];
    usableChunks.forEach((chunk, index) => {
      documents.push({
        id: `${row.id}::${index}`,
        knowledgeId: String(row.id || ''),
        title: String(row.title || ''),
        heading: String(chunk.heading || ''),
        content: String(chunk.content || ''),
        category: String(row.category || ''),
        status: String(row.status || 'internal'),
      });
    });
  }

  const index = new MiniSearch({
    fields: ['title', 'heading', 'content'],
    storeFields: ['knowledgeId', 'title', 'heading', 'content', 'category', 'status'],
    tokenize: (text) => tokenizeText(text),
    processTerm,
  });
  index.addAll(documents);
  return { index, rows, documentCount: documents.length };
}

function clearCacheKey(key) {
  cacheGenerations.set(key, (cacheGenerations.get(key) || 0) + 1);
  cache.delete(key);
  cachePromises.delete(key);
  const timer = cacheTimers.get(key);
  if (timer) clearTimeout(timer);
  cacheTimers.delete(key);
}

/** 写知识库成功后调用；不传参数时同时清理公开与 Root 索引。 */
export function invalidateKnowledgeCache(key) {
  if (key) {
    clearCacheKey(key);
    return;
  }
  for (const cacheKey of new Set([
    'public',
    'help',
    'all',
    ...cache.keys(),
    ...cachePromises.keys(),
    ...cacheTimers.keys(),
  ])) {
    clearCacheKey(cacheKey);
  }
}

async function loadSearchBundle(onlyPublic, helpOnly = false) {
  const key = helpOnly ? 'help' : onlyPublic ? 'public' : 'all';
  if (cache.has(key)) return cache.get(key);
  if (cachePromises.has(key)) return cachePromises.get(key);
  const generation = cacheGenerations.get(key) || 0;

  const loading = (async () => {
    const whereClause = helpOnly
      ? ` WHERE ${PUBLIC_HELP_ARTICLE_CONDITION}`
      : onlyPublic
        ? " WHERE status = 'public' AND COALESCE(admin_archived, 0) = 0"
        : ' WHERE COALESCE(admin_archived, 0) = 0';
    const [rows] = await pool.query(
      `SELECT id, title, content, type, category, status
         FROM knowledge_base${whereClause} ORDER BY sort ASC, created_at ASC`,
    );
    const bundle = buildSearchBundle(rows);
    if ((cacheGenerations.get(key) || 0) === generation) {
      cache.set(key, bundle);
      const timer = setTimeout(() => {
        if ((cacheGenerations.get(key) || 0) === generation && cache.get(key) === bundle) {
          clearCacheKey(key);
        }
      }, CACHE_TTL);
      timer.unref?.();
      cacheTimers.set(key, timer);
    }
    return bundle;
  })();

  cachePromises.set(key, loading);
  try {
    return await loading;
  } finally {
    if (cachePromises.get(key) === loading) cachePromises.delete(key);
  }
}

function exactPhraseBoost(result, originalQuery) {
  const query = normalizePhrase(originalQuery);
  if (query.length < 2) return 1;
  const title = normalizePhrase(result.title);
  const heading = normalizePhrase(result.heading);
  const content = normalizePhrase(result.content);
  if (title.includes(query)) return 2.4;
  if (heading.includes(query)) return 1.8;
  if (content.includes(query)) return 1.35;
  return 1;
}

function isWithinOneEdit(left, right) {
  const a = String(left || '');
  const b = String(right || '');
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }
  if (i < a.length || j < b.length) edits += 1;
  return edits <= 1;
}

function evaluateCandidate(result, originalQuery, searchQuery, phase) {
  const queryTerms = getProcessedQueryTerms(searchQuery);
  const matched = new Set((result.terms || []).map((term) => String(term).toLowerCase()));
  const matchEntries = Object.entries(result.match || {});
  const matchedFieldCount = (field) =>
    queryTerms.filter((queryTerm) =>
      matchEntries.some(
        ([derivedTerm, fields]) =>
          Array.isArray(fields) &&
          fields.includes(field) &&
          (queryTerm === derivedTerm ||
            (phase === 'fuzzy' && queryTerm.length >= 4 && isWithinOneEdit(queryTerm, derivedTerm))),
      ),
    ).length;
  const titleMatchedCount = matchedFieldCount('title');
  const headingMatchedCount = matchedFieldCount('heading');
  const distinctiveTitleOrHeadingMatched = queryTerms.some((queryTerm) => {
    const distinctive = /^[a-z0-9]{3,}$/iu.test(queryTerm) || queryTerm.length >= 4;
    if (!distinctive) return false;
    return matchEntries.some(
      ([derivedTerm, fields]) =>
        Array.isArray(fields) &&
        fields.some((field) => field === 'title' || field === 'heading') &&
        (queryTerm === derivedTerm ||
          (phase === 'fuzzy' && queryTerm.length >= 4 && isWithinOneEdit(queryTerm, derivedTerm))),
    );
  });
  const matchedCount = queryTerms.filter((term) => {
    if (matched.has(term)) return true;
    if (phase !== 'fuzzy' || term.length < 4) return false;
    return [...matched].some((candidate) => isWithinOneEdit(term, candidate));
  }).length;
  const coverage = queryTerms.length ? matchedCount / queryTerms.length : 0;
  const phraseBoost = exactPhraseBoost(result, originalQuery);
  const longTermMatched = queryTerms.some(
    (term) => term.length >= 4 && [...matched].some((candidate) => isWithinOneEdit(term, candidate)),
  );
  const phaseWeight = phase === 'exact' ? 1 : phase === 'alias' ? 0.85 : 0.62;
  const fieldBoost = 1 + Math.min(titleMatchedCount * 0.75, 3.75) + Math.min(headingMatchedCount * 0.25, 1);
  const score =
    Number(result.score || 0) * phraseBoost * phaseWeight * fieldBoost * (0.8 + Math.min(coverage, 1) * 0.4);
  const confident =
    phraseBoost > 1 ||
    distinctiveTitleOrHeadingMatched ||
    matchedCount >= 2 ||
    (queryTerms.length <= 1 && matchedCount === 1) ||
    (phase === 'fuzzy' && longTermMatched);
  return { ...result, score, confident, coverage, matchedCount };
}

function runSearch(index, originalQuery, searchQuery, phase, candidateLimit, helpOnly) {
  const fuzzy = phase === 'fuzzy';
  const raw = index.search(searchQuery, {
    boost: helpOnly ? { title: 7, heading: 3, content: 1 } : { title: 5, heading: 2.5, content: 1 },
    combineWith: 'OR',
    tokenize: (text) => tokenizeText(text, { dedupe: true }),
    prefix: (term) => /^[a-z0-9]+$/iu.test(term) && term.length >= 3,
    fuzzy: fuzzy ? (term) => (term.length >= 4 ? 0.2 : false) : false,
    maxFuzzy: 1,
    weights: { fuzzy: 0.2, prefix: 0.35 },
  });
  return raw
    .slice(0, candidateLimit)
    .map((result) => evaluateCandidate(result, originalQuery, searchQuery, phase))
    .filter((result) => result.confident)
    .sort((a, b) => b.score - a.score);
}

function dedupeKnowledgeResults(results, topK) {
  const seen = new Set();
  const deduped = [];
  for (const result of results) {
    const knowledgeId = String(result.knowledgeId || '');
    if (!knowledgeId || seen.has(knowledgeId)) continue;
    seen.add(knowledgeId);
    const heading = result.heading && result.heading !== result.title ? result.heading : '';
    deduped.push({
      id: knowledgeId,
      title: result.title || '',
      category: result.category || '',
      status: result.status || 'internal',
      heading,
      content: `${heading ? `${heading}\n` : ''}${result.content || ''}`.slice(0, 900),
      score: result.score,
    });
    if (deduped.length >= topK) break;
  }
  return deduped;
}

function calculateLegacyScore(queryTokens, title, content) {
  const titleText = String(title || '').toLowerCase();
  const contentText = String(content || '').toLowerCase();
  let score = 0;
  for (const token of queryTokens) {
    if (titleText.includes(token)) score += 10;
    if (contentText.includes(token)) score += 3;
  }
  return score / Math.sqrt(contentText.length || 1);
}

function retrieveLegacy(rows, query, topK) {
  const queryTokens = extractTokens(query);
  if (!queryTokens.length) return [];
  return rows
    .map((row) => {
      const content = stripMarkup(row.content, row.type).slice(0, 3000);
      return {
        id: String(row.id || ''),
        title: row.title || '',
        category: row.category || '',
        status: row.status || 'internal',
        content: content.slice(0, 800),
        score: calculateLegacyScore(queryTokens, row.title, content),
      };
    })
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/**
 * 检索知识库。默认使用本地 MiniSearch BM25+ 分块索引；设置
 * KNOWLEDGE_SEARCH_ENGINE=legacy 可在异常时快速回退旧匹配算法。
 */
export async function retrieve(_userId, query, topK = 3, onlyPublic = true, { helpOnly = false } = {}) {
  const normalizedQuery = String(query || '').trim();
  if (!normalizedQuery || topK <= 0) return [];
  const bundle = await loadSearchBundle(onlyPublic, helpOnly);
  if (!bundle.rows.length) return [];
  if (process.env.KNOWLEDGE_SEARCH_ENGINE === 'legacy') {
    return retrieveLegacy(bundle.rows, normalizedQuery, topK);
  }

  try {
    const candidateLimit = Math.min(MAX_SEARCH_CANDIDATES, Math.max(topK * SEARCH_RESULT_MULTIPLIER, topK));
    const search = (text, phase) => runSearch(bundle.index, normalizedQuery, text, phase, candidateLimit, helpOnly);
    let candidates = search(normalizedQuery, 'exact');
    if (!candidates.length) {
      const expanded = expandQuery(normalizedQuery);
      if (expanded !== normalizedQuery) {
        candidates = search(expanded, 'alias');
      }
    }
    if (!candidates.length) {
      candidates = search(expandQuery(normalizedQuery), 'fuzzy');
    }
    return dedupeKnowledgeResults(candidates, topK);
  } catch (error) {
    console.error('[knowledge-search] MiniSearch 检索失败，回退旧算法:', error?.message || error);
    return retrieveLegacy(bundle.rows, normalizedQuery, topK);
  }
}

function helpSnippet(hit, article, terms, titleTerms) {
  const title = hit.title.toLowerCase();
  // 标题已经说明命中原因时，用文章开头作摘要，比命中的零散片段更好读。
  const titled = titleTerms.length > 0 && titleTerms.every((term) => title.includes(term));
  const heading = titled ? '' : hit.heading || '';
  const source = titled
    ? extractBlocks(article.content, article.type)
        .filter((block) => !block.heading)
        .map((block) => block.text)
        .join(' ')
    : hit.content.slice(heading.length);
  const text = source
    .replace(/\s*\(https?:[^)]*\)/gu, '')
    .replace(/https?:\/\/[\w./?&=#%:+~-]+/giu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  const lower = text.toLowerCase();
  const positions = titled ? [] : terms.map((term) => lower.indexOf(term)).filter((index) => index >= 0);
  const first = positions.length ? Math.min(...positions) : 0;
  const from = first < 18 ? 0 : first - 12;
  const excerpt = text.slice(from, from + HELP_EXCERPT_LENGTH).replace(/^[\s。，、；：！？”」）]+/u, '');
  return { heading, excerpt: from ? `…${excerpt}` : excerpt };
}

/** 去掉“怎么、可以吗”这类问法并补上同义词，搜索框与帮助问答共用。 */
function helpQuery(text) {
  const plain = text.replace(QUESTION_PHRASES, ' ').trim() || text;
  return { plain, query: expandQuery(plain) };
}

/** 帮助中心搜索框：与帮助问答共用公开帮助索引，只返回定位与摘要，不调用模型。 */
export async function searchPublicHelp(keyword) {
  const raw = String(keyword || '')
    .trim()
    .slice(0, 100);
  if (!raw) return { terms: [], items: [] };
  const phrase = raw.toLowerCase();
  const { plain, query } = helpQuery(raw);
  const typedTerms = [...new Set([...getProcessedQueryTerms(plain), phrase])];
  const terms = [...new Set([...typedTerms, ...getProcessedQueryTerms(query)])];
  const matched = await retrieve(null, query, HELP_SEARCH_LIMIT, true, { helpOnly: true });
  const { rows } = await loadSearchBundle(true, true);
  const articles = new Map(rows.map((row) => [String(row.id), { ...row, title: String(row.title || '') }]));
  const titleIncludes = (term) => (article) => article.title.toLowerCase().includes(term);
  const titleTerms = typedTerms.filter((term) => [...articles.values()].some(titleIncludes(term)));
  // 单个字、英文词的前一两个字母还组不成检索词，按标题包含匹配，避免边输入边提示没有结果。
  const hits = matched.length
    ? matched
    : [...articles.values()].filter(titleIncludes(phrase)).slice(0, HELP_SEARCH_LIMIT);
  return {
    terms,
    items: hits
      .filter((hit) => articles.has(String(hit.id)))
      .map((hit) => ({
        id: String(hit.id),
        ...helpSnippet(hit, articles.get(String(hit.id)), terms, titleTerms),
      })),
  };
}

// 标题、格式或正文同秒变更也会改变版本。只取摘要，旧索引只提供候选 ID。
export const helpVersion = 'SHA2(JSON_ARRAY(title,type,content),256)';

export async function readPublicHelpVersions(database, ids) {
  const [rows] = await database.query(
    `SELECT id, ${helpVersion} AS version FROM knowledge_base
      WHERE ${PUBLIC_HELP_ARTICLE_CONDITION} ${ids ? 'AND id IN (?)' : ''} ORDER BY id`,
    ids ? [ids] : [],
  );
  return new Map(rows.map(({ id, version }) => [String(id), version]));
}

const HELP_EVIDENCE_LIMIT = 5;
// 追问时当前这句独占的篇数，其余按连同前文的查找结果补足。换了话题也能先找到新话题的文章。
const HELP_OWN_HITS = 2;

async function findHelpArticles(question, previousQuestions) {
  const find = (text) => retrieve(null, text, HELP_EVIDENCE_LIMIT, true, { helpOnly: true });
  const own = await find(helpQuery(question).query);
  const linked = previousQuestions.length
    ? await find(helpQuery([...previousQuestions, question].join('\n')).query)
    : [];
  // 去掉问法后词太少、什么都没找到时，仍按原话查找。
  if (!own.length && !linked.length) return find(question);
  const picked = new Map(own.slice(0, HELP_OWN_HITS).map((hit) => [hit.id, hit]));
  for (const hit of [...linked, ...own]) {
    if (picked.size >= HELP_EVIDENCE_LIMIT) break;
    if (!picked.has(hit.id)) picked.set(hit.id, hit);
  }
  return [...picked.values()];
}

/** 命中定位与阅读材料分开：普通帮助读全文，超长文章保留命中片段与按原顺序选取的章节。 */
export async function retrieveHelpEvidence(question, previousQuestions = []) {
  const hits = await findHelpArticles(question, previousQuestions);
  if (!hits.length) return [];
  const [rows] = await pool.query(
    `SELECT id, title, content, type, help_section, ${helpVersion} AS version FROM knowledge_base
     WHERE id IN (${hits.map(() => '?').join(',')}) AND ${PUBLIC_HELP_ARTICLE_CONDITION}`,
    hits.map((hit) => hit.id),
  );
  const current = new Map(rows.map((row) => [String(row.id), row]));
  let remaining = 18_000;
  return hits
    .filter((hit) => current.has(hit.id))
    .map((hit, index, available) => {
      const row = current.get(hit.id);
      const chapters = splitKnowledgeContent(row.content, row.type).map((chunk) =>
        [chunk.heading, chunk.content].filter(Boolean).join('\n'),
      );
      const fullText = chapters.join('\n\n');
      const budget = Math.min(6_000, Math.floor(remaining / (available.length - index)));
      let content = fullText;
      const truncated = fullText.length > budget;
      if (truncated) {
        // 不丢失检索命中；其余预算补充上下文，不能把截断误称为文章没有说明。
        const terms = extractTokens([...previousQuestions, question].join('\n'));
        const bestChapter =
          [...chapters].sort(
            (a, b) =>
              terms.filter((term) => b.toLowerCase().includes(term)).length -
              terms.filter((term) => a.toLowerCase().includes(term)).length,
          )[0] || '';
        content = (fullText.includes(hit.content) ? hit.content : bestChapter).slice(0, budget);
        for (const chapter of chapters) {
          if (chapter.includes(hit.content) || content.includes(chapter)) continue;
          if (content.length + chapter.length + 2 <= budget) content += `\n\n${chapter}`;
        }
      }
      remaining -= content.length;
      return { ...hit, title: row.title, section: row.help_section, content, truncated, version: row.version };
    });
}
