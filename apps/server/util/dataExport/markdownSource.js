import { load } from 'cheerio';
import { outsideCode } from '../noteImport/dialects.js';

const DESTINATION = String.raw`<[^<>\n]*>|(?:\\.|[^\s()\\<]|\((?:\\.|[^\s()\\])*\))+`;
const INLINE = new RegExp(String.raw`(\]\([ \t]*\n?[ \t]*)(${DESTINATION})`, 'g');
const DEFINITION = /^((?:[ \t>]*)\[[^\]\n]+\]:[ \t]*)(<[^<>\n]*>|\S+)/gm;
const HTML_ATTRIBUTE = /(\s(?:src|href)\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/gi;
const IMAGE_TAG = /<img\b[^>]*>/gi;
const decodeAmpersand = (value) => value.replaceAll('&amp;', '&');
const imageAlt = (tag) => load(tag, null, false)('img').attr('alt') || '';

/** 找出 Markdown 原文真正用到的图片、链接和嵌入媒体；代码示例里的写法不算。 */
export function readMarkdownReferences(marked, source) {
  const images = new Map();
  const links = new Set();
  const embeds = new Set();
  const imageTexts = new Map();
  marked.walkTokens(marked.lexer(source), (token) => {
    if (token.type === 'image') {
      images.set(decodeAmpersand(token.href), token.text || '');
      imageTexts.set(token.raw, token.text || '');
    } else if (token.type === 'link') links.add(decodeAmpersand(token.href));
    else if (token.type === 'html' && /<(?:img|a|iframe|video|audio|source|embed)\b/i.test(token.raw)) {
      const $ = load(token.raw, null, false);
      $('img[src]').each((_, el) => images.set($(el).attr('src'), $(el).attr('alt') || ''));
      $('a[href]').each((_, el) => links.add($(el).attr('href')));
      $('iframe,video,audio,source,embed').each((_, el) => $(el).attr('src') && embeds.add($(el).attr('src')));
      for (const [tag] of token.raw.matchAll(IMAGE_TAG)) imageTexts.set(tag, imageAlt(tag));
    }
    // walkTokens 会把每次的返回值拼成一个数组，返回空数组才不会让长文的耗时成倍增加。
    return [];
  });
  return { images, links, embeds, imageTexts };
}

/** 只替换图片和链接的地址，其余内容逐字保留。返回实际替换到的地址，供调用方核对有没有漏掉。 */
export function replaceMarkdownDestinations(source, destinations) {
  const replaced = new Set();
  if (!destinations.size) return { content: source, replaced };
  const find = (value) => {
    for (const key of [value, decodeAmpersand(value), decodeAmpersand(value.replace(/\\([!-/:-@[-`{-~])/g, '$1'))])
      if (destinations.has(key)) {
        replaced.add(key);
        return destinations.get(key);
      }
    return null;
  };
  const markdown = (raw, lead, value) => {
    const wrapped = value.startsWith('<');
    const next = find(wrapped ? value.slice(1, -1) : value);
    return next === null ? raw : lead + (wrapped ? `<${next}>` : next);
  };
  const attribute = (raw, lead, value) => {
    const quote = /^["']/.test(value) ? value[0] : '';
    const next = find(quote ? value.slice(1, -1) : value);
    return next === null ? raw : `${lead}${quote || '"'}${next.replaceAll('&', '&amp;')}${quote || '"'}`;
  };
  const content = outsideCode(source, (text) =>
    text.replace(INLINE, markdown).replace(DEFINITION, markdown).replace(HTML_ATTRIBUTE, attribute),
  );
  return { content, replaced };
}

/** 不带图片时，图片换成它的说明文字。 */
export function replaceMarkdownImagesWithText(source, imageTexts) {
  if (!imageTexts.size) return source;
  // 长的先换，避免短写法恰好是长写法的一部分。
  const entries = [...imageTexts].sort((a, b) => b[0].length - a[0].length);
  return outsideCode(source, (text) => entries.reduce((value, [raw, alt]) => value.replaceAll(raw, () => alt), text));
}
