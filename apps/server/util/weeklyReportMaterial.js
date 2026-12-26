/**
 * 周报起草的取材规则（纯函数）：把笔记拆成小节，找出这一周新增的句子，再按总字数挑出最有信息量的部分。
 * 长笔记的开头往往是目录或说明，因此不取开头，而是让每个有内容的小节都有机会入选。
 */
import { extractBlocks } from './knowledgeText.js';

export const NOTE_MATERIAL_CHARS = 6000;
/** 单个小节少于这个字数时，结果和它的适用范围很难同时留下。 */
const SECTION_CHARS = 300;
const SENTENCE_CHARS = 280;
/** 存入的旧资料只需要说明是什么，不和这周写的内容抢篇幅。 */
const EARLIER_NOTE_CHARS = 800;

const NUMBER_PAIR = /\d[\d,.]*%?\s*(?:[/→]|升到|降到|降至|提升到|回落到|减到|改成|to)\s*\d/giu;
const RESULT_WORDS =
  /通过|失败|完成|上线|发布|决定|结论|定下|改为|改成|换成|提升|提高|下降|降到|降至|回落|发现|原因|定位到|瓶颈|短板|问题|泄露|未[^来必免]|还没|尚未|没有|不能|无法|待确认|待办|未决|还剩|下一步|打算|计划|\b(?:pass(?:ed)?|fail(?:ed|ure)?|done|shipped|launched|decid(?:e|ed)|fixed|improv(?:e|ed)|dropp?ed|increas(?:e|ed)|because|found|blocked|pending|unresolved|not yet|next step|plan)\b/iu;

function sentencesOf(text) {
  return text
    .split(/\n|(?<=[。；！？])|(?<=[.!?;])\s+/u)
    .map((sentence) => sentence.trim().slice(0, SENTENCE_CHARS))
    .filter(Boolean);
}

const sentenceKey = (sentence) => sentence.replace(/[\s*_`#|]+/gu, '');

/** 按主要标题层级拆节，子标题留在所属小节里，保住小节开头写明的环境和范围。代码与内嵌图片不作为素材。 */
export function splitNoteSections(content, type) {
  const raw = String(content || '')
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[^\n]*$|(?![\s\S]))/gmu, '\n')
    .replace(/<pre\b[\s\S]*?<\/pre>/giu, '\n')
    .replace(/data:[\w.+-]+\/[\w.+-]+;base64,[\w+/=]+/gu, '');
  const headings = [...raw.matchAll(/^(#{1,6})\s+\S|<h([1-6])\b/gimu)].map((match) => ({
    index: match.index,
    level: match[1]?.length || Number(match[2]),
  }));
  const levels = [...new Set(headings.map(({ level }) => level))].sort((a, b) => a - b);
  const main = levels.find((level) => headings.filter((item) => item.level === level).length > 1) ?? levels[0];
  const cuts = headings.filter(({ level }) => level <= main).map(({ index }) => index);
  return [0, ...cuts.filter((index) => index > 0)]
    .map((start, index, starts) => {
      const blocks = extractBlocks(raw.slice(start, starts[index + 1]), type);
      const heading = blocks[0]?.heading ? blocks.shift().text : '';
      return { heading, sentences: sentencesOf(blocks.map(({ text }) => text).join('\n')) };
    })
    .filter(({ sentences }) => sentences.length);
}

/** 只留下相对旧版本新增或改写的句子；移动位置、调整排版不算这周的新内容。 */
export function addedNoteSections(sections, previousContent, type) {
  const before = new Set(
    splitNoteSections(previousContent, type).flatMap(({ sentences }) => sentences.map(sentenceKey)),
  );
  return sections
    .map((section) => ({
      ...section,
      sentences: section.sentences.filter((sentence) => {
        const key = sentenceKey(sentence);
        return key.length > 1 && !before.has(key);
      }),
    }))
    .filter(({ sentences }) => sentences.length);
}

function sentenceScore(sentence) {
  // 表格行里的数字离开表头就看不出含义，不比正文里的结论更值得保留。
  const pairWeight = sentence.includes('|') ? 0.5 : 3;
  return (
    Math.min(2, sentence.match(NUMBER_PAIR)?.length || 0) * pairWeight + (RESULT_WORDS.test(sentence) ? 1 : 0)
  );
}

const lengthOf = (sentences) => sentences.reduce((sum, sentence) => sum + sentence.length, 0);

/** 平均分配字数，用不完的部分让给更长的内容。 */
function shareBudget(lengths, total) {
  const shares = lengths.map(() => 0);
  let rest = total;
  let open = lengths.map((_, index) => index);
  while (open.length && rest > 0) {
    const each = Math.floor(rest / open.length);
    const fits = open.filter((index) => lengths[index] <= each);
    if (!fits.length) {
      for (const index of open) shares[index] = each;
      break;
    }
    for (const index of fits) {
      shares[index] = lengths[index];
      rest -= lengths[index];
    }
    open = open.filter((index) => !fits.includes(index));
  }
  return shares;
}

function pickSentences(sentences, budget) {
  if (lengthOf(sentences) <= budget) return sentences.join(' ');
  // 第一句通常写明范围和环境，固定保留；其余先取有结果的句子，太少时再按原文顺序补足。
  const picked = new Set([0]);
  let used = Math.min(sentences[0].length, budget);
  const ranked = sentences
    .map((sentence, index) => ({ index, length: sentence.length, score: sentenceScore(sentence) }))
    .slice(1)
    .sort((left, right) => right.score - left.score || left.index - right.index);
  for (const { index, length, score } of ranked) {
    if (!score && used > budget * 0.4) break;
    if (used + length > budget) continue;
    picked.add(index);
    used += length;
  }
  return [...picked]
    .sort((left, right) => left - right)
    .map((index) => sentences[index])
    .join(' ')
    .slice(0, budget);
}

/** 正文里写明的日期（YYYY-MM-DD）；只写月日时按离本周最近的年份理解。 */
function datesIn(text, weekStart) {
  const year = Number(weekStart.slice(0, 4));
  return [
    ...text.matchAll(/(?:(20\d{2})\s*[-/.年]\s*)?(1[0-2]|0?[1-9])\s*(月|[-/.])\s*(3[01]|[12]\d|0?[1-9])(?!\d)/gu),
  ].flatMap(([, explicitYear, month, separator, day]) => {
    if (!explicitYear && separator !== '月') return [];
    const dateIn = (value) => `${value}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    if (explicitYear) return [dateIn(explicitYear)];
    const distance = (value) => Math.abs(Date.parse(dateIn(value)) - Date.parse(weekStart));
    return [[year - 1, year, year + 1].sort((left, right) => distance(left) - distance(right)).map(dateIn)[0]];
  });
}

/**
 * 整篇导入或新建的长笔记没有历史版本，看不出哪些是这周写的。
 * 写明日期的以日期为准；没写的按持续维护的习惯，越靠后越可能是新内容。
 */
const sectionDates = ({ heading, sentences }, week) => datesIn(`${heading}\n${sentences.join('\n')}`, week.start);

function freshness(section, position, week) {
  const dates = sectionDates(section, week);
  if (dates.length && dates.every((date) => date < week.start)) return -100;
  return position * 12 + (dates.some((date) => date >= week.start && date <= week.end) ? 4 : 0);
}

/** 成篇的笔记里写明的日期全都早于本周，多半是这周才存进来的旧资料。短笔记可能只是回顾，不作此判断。 */
function isEarlierNote({ updated, sections }, week) {
  if (updated || sections.length < 3) return false;
  const dates = sections.flatMap((section) => sectionDates(section, week));
  return dates.length > 0 && dates.every((date) => date < week.start);
}

/** notes[].sections 为拆好的小节；week 为账号时区的起止日。返回同样的笔记，每节只剩挑选后的 text。 */
export function pickNoteMaterial(candidates, week, total = NOTE_MATERIAL_CHARS) {
  const notes = candidates
    .map((note) => ({ ...note, earlier: isEarlierNote(note, week) }))
    .sort((left, right) => left.earlier - right.earlier);
  const budgets = shareBudget(
    notes.map(({ sections, earlier }) =>
      Math.min(
        earlier ? EARLIER_NOTE_CHARS : Infinity,
        sections.reduce((sum, section) => sum + lengthOf(section.sentences), 0),
      ),
    ),
    total,
  );
  return notes.map((note, noteIndex) => {
    const keep = Math.max(1, Math.floor(budgets[noteIndex] / SECTION_CHARS));
    const sections =
      note.sections.reduce((sum, section) => sum + lengthOf(section.sentences), 0) <= budgets[noteIndex]
        ? note.sections
        : note.sections
            .map((section, index) => ({
              section,
              index,
              score: section.sentences
                .map(sentenceScore)
                .sort((a, b) => b - a)
                .slice(0, 4)
                .reduce(
                  (sum, score) => sum + score,
                  note.updated ? 0 : freshness(section, index / note.sections.length, week),
                ),
            }))
            .sort((left, right) => right.score - left.score || right.index - left.index)
            .slice(0, keep)
            .sort((left, right) => left.index - right.index)
            .map(({ section }) => section);
    const shares = shareBudget(
      sections.map(({ sentences }) => lengthOf(sentences)),
      budgets[noteIndex],
    );
    return {
      ...note,
      sections: sections.map(({ heading, sentences }, index) => ({
        heading: heading.slice(0, 140),
        text: pickSentences(sentences, shares[index]),
      })),
    };
  });
}
