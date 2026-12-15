import { pendingCloudImageIds, isCloudDocumentImage } from '../aiDocument/service.js';
import pool from '../../db/index.js';
import { aiSkillError } from './errors.js';

// 集合问题优先于题名、指代与搜索命中。无法确定主题时保留完整标签。
const collectionQuestion =
  /全[部局体面]|所有|整个|哪些|哪几|多少[个项份篇种]|其[他余它]|还有|别的|另外|逐[个一项]|分别有哪些|每[个份项篇]|列[出举]|有无|找出|有[没沒]有|[最更][高低多少快慢好差]|汇总|汇集|汇整|盘点|统计|梳理|总结|共性|矛盾|缺口|缺少|遗漏|标签[下里内]|\b(?:all|any|every|each|other|else|which|across|list|overall|highest|lowest|missing|how many)\b/iu;
const referringQuestion =
  /第\s*[\d一二三四五六七八九十百零两]+\s*[条项点个份篇道步章节部]|(?:这|那|上)[一]?[条项点个份篇道]|这两|这几|(?<!其)它|\b(?:it|that one|first|second|third|(?:item|point|step)\s+\d+)\b/iu;
const comparison = /相比|对比|比较|区别|差别|差多少|差异|\b(?:versus|vs\.?|compare|difference)\b/iu;

function normalize(value) {
  return String(value || '')
    .normalize('NFKC')
    .trim()
    .toLowerCase();
}

export function validateTagQuestion(value, validateBase) {
  const { previousFocus, ...rest } = value;
  const input = validateBase(rest);
  if (previousFocus == null) return input;
  if (
    !Array.isArray(previousFocus.keys) ||
    previousFocus.keys.length > 500 ||
    !previousFocus.keys.every((key) => typeof key === 'string' && /^(note|file|bookmark):.{1,255}$/u.test(key)) ||
    typeof previousFocus.label !== 'string' ||
    previousFocus.label.length > 400
  ) {
    throw aiSkillError('AI_SKILL_INPUT_INVALID', '追问来源格式无效');
  }
  return { ...input, previousFocus };
}

function namedSubject(question) {
  const quoted = [...question.matchAll(/[《「“"]([^》」”"]{2,100})[》」”"]/gu)].map((match) => match[1]);
  if (quoted.length === 1) return quoted[0];
  // 只提取明确主题；不把整句问句的相似度最高项当作答案范围。
  const subject =
    question.match(
      /^(?:请问|说说|关于|请解释)?(.{2,50}?)(?:的(?:[^的]{1,30})|怎么.{1,30}|如何.{1,30}|是什么)[？?。]?$/u,
    )?.[1] || question.match(/^(?:what is|explain|tell me about) (.{2,80}?)[?.]?$/iu)?.[1];
  return subject?.trim();
}

// 仅在已校验的当前标签 ID 内查找主题，数据库只返回匹配 ID，不装载账号的全文索引。
async function findSubjectRefs({ userId, subject, refs, database = pool }) {
  const queries = {
    note: `SELECT id FROM note WHERE create_by=? AND del_flag=0 AND id IN (?)
           AND (LOCATE(?,title)>0 OR (COALESCE(type,'') <> 'drawing' AND LOCATE(?,content)>0))`,
    bookmark: `SELECT b.id FROM bookmark b LEFT JOIN bookmark_snapshot s ON s.bookmark_id=b.id AND s.user_id=b.user_id
               WHERE b.user_id=? AND b.del_flag=0 AND b.id IN (?)
               AND (LOCATE(?,b.name)>0 OR LOCATE(?,CONCAT_WS(' ',b.description,s.title,s.summary,s.content))>0)`,
    file: `SELECT f.id FROM files f WHERE f.create_by=? AND f.del_flag=0 AND f.id IN (?)
           AND (LOCATE(?,f.file_name)>0 OR EXISTS (SELECT 1 FROM ai_document_sources s
               JOIN ai_document_chunks c ON c.source_id=s.id WHERE s.user_id=f.create_by AND s.file_id=f.id
               AND s.source_type='cloud' AND s.object_key=f.obs_key AND s.file_size=f.file_size
               AND s.status='ready' AND LOCATE(?,c.content)>0))`,
  };
  const matches = new Set();
  await Promise.all(
    Object.entries(queries).map(async ([type, sql]) => {
      const ids = refs.filter((ref) => ref.type === type).map((ref) => ref.id);
      if (!ids.length) return;
      const [rows] = await database.query(sql, [userId, ids, subject, subject]);
      for (const row of rows) matches.add(`${type}:${row.id}`);
    }),
  );
  return refs.filter((ref) => matches.has(`${ref.type}:${ref.id}`));
}

async function selectQuestionRefs({ refs, input, userId, database, english }) {
  const question = normalize(input.question);
  const exhaustive = collectionQuestion.test(question);
  const named = refs.filter((ref) => {
    const title = normalize(ref.title).replace(/\.(?:pdf|png|jpe?g|webp|docx?|txt|md|csv)$/iu, '');
    return title.length >= 2 && question.includes(title);
  });
  if (referringQuestion.test(question)) {
    const hint = input.previousFocus;
    const wanted = new Set(hint?.keys);
    const selected = refs.filter((ref) => wanted.has(`${ref.type}:${ref.id}`));
    if (selected.length && selected.length === wanted.size) {
      return { refs: exhaustive ? refs : [...new Set([...selected, ...named])], focusLabel: hint.label };
    }
    if (!named.length || hint) {
      return {
        refs: [],
        clarification: english
          ? 'Which item do you mean? Please give its name or title.'
          : '你指的是哪一项？请告诉我资料名称或上条回答里的关键词。',
      };
    }
  }
  if (exhaustive) {
    const specified = question.match(/(?:仅|只)(?:看|用|根据|依据|分析|总结)\s*[《「“"]([^》」”"]+)[》」”"]/u)?.[1];
    if (specified) {
      const exact = named.filter((ref) => normalize(ref.title) === specified);
      if (exact.length) return { refs: exact };
    }
    return { refs };
  }
  if (named.length && (!comparison.test(question) || new Set(named.map((ref) => ref.title)).size >= 2)) {
    return { refs: named };
  }
  if (comparison.test(question)) return { refs };
  const subject = namedSubject(question);
  if (!subject || subject.length < 2) return { refs };
  const selected = await findSubjectRefs({ userId, refs, subject, database });
  return { refs: selected.length ? selected : refs };
}

export async function planTagContext({ context, input, request, asking = false, dependencies = {}, database }) {
  const userId = context.identity.subjectUserId;
  const { refs, focusLabel, clarification } = asking
    ? await selectQuestionRefs({
        refs: context.resourceRefs,
        input,
        userId,
        database,
        english: request?.client?.locale?.startsWith('en'),
      })
    : { refs: context.resourceRefs };
  const ids = refs.filter((ref) => ref.type === 'file' && isCloudDocumentImage(ref.title)).map((ref) => ref.id);
  const pending =
    ids.length && context.identity.adminContextMode !== 'readonly'
      ? await (dependencies.pendingCloudImageIds || pendingCloudImageIds)({ userId, ids, database })
      : [];
  return {
    ...context,
    resourceRefs: refs,
    tagResourceCount: context.resourceRefs.length,
    focused: refs.length < context.resourceRefs.length || Boolean(focusLabel),
    asking,
    focusLabel,
    clarification,
    pendingImageIds: new Set(pending),
    pendingImageCount: pending.length,
  };
}
