import fs from 'node:fs/promises';
import path from 'node:path';
import { load } from 'cheerio';
import { Marked } from 'marked';
import { noteMathMarkedExtension, noteMathTurndownRule, readNoteMath } from '@lightnote/shared/note-math';
import { renderNoteMathSource } from '@lightnote/shared/note-math-renderer';
import { noteMathExportStyles } from '@lightnote/shared/note-math-export-node';
const marked = new Marked(noteMathMarkedExtension());
import TurndownService from 'turndown';
import gfm from 'turndown-plugin-gfm';
import ExcelJS from 'exceljs';
import { parseResourceHref } from '@lightnote/shared';
import { sanitizeNoteHtml } from '../noteHtmlSanitizer.js';
import { buildNoteExportHtml } from '@lightnote/shared/note-export-document';
import { splitExportText, resolveDataExportNoteFormat } from '@lightnote/shared/data-export';
import { hash, exportError, ensureSpace } from './storage.js';
import { imageBytes, imageExtension } from './downloads.js';
import {
  readMarkdownReferences,
  replaceMarkdownDestinations,
  replaceMarkdownImagesWithText,
} from './markdownSource.js';
const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
turndown.use(gfm.gfm);
turndown.addRule('lightNoteMath', noteMathTurndownRule);
const SITE = 'https://boluo66.top';
const isSite = (url) => url.hostname === 'boluo66.top';
const relative = (from, to) =>
  path.posix
    .relative(path.posix.dirname(from), to)
    .split('/')
    // 括号在 Markdown 链接里有含义，一起编码。
    .map((part) => encodeURIComponent(part).replace(/[()]/g, (mark) => `%${mark.charCodeAt(0).toString(16)}`))
    .join('/');

/** 下载一张正文图片，返回它在备份包里的路径；同一张图只下载一次。 */
async function saveImage(source, ctx) {
  const cacheKey = hash(source);
  let asset = ctx.images.get(cacheKey);
  if (asset) return asset;
  if ((ctx.imageAttempts = (ctx.imageAttempts || 0) + 1) > 2000) throw exportError('DATA_EXPORT_IMAGE_LIMIT');
  const bytes = await ctx.readImage(
    source,
    ctx.owner,
    ctx.db,
    AbortSignal.any([ctx.signal, AbortSignal.timeout(30000)]),
  );
  ctx.imageBytes += bytes.length;
  if (ctx.imageBytes > 512 * 1024 * 1024) throw exportError('DATA_EXPORT_IMAGE_LIMIT');
  asset = '笔记/图片/' + hash(bytes) + imageExtension(bytes);
  await ensureSpace(bytes.length * 2);
  await fs.mkdir(path.join(ctx.directory, '笔记/图片'), { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(ctx.directory, asset), bytes, { mode: 0o600 });
  ctx.images.set(cacheKey, asset);
  return asset;
}

/** 收集一篇笔记的图片结果；`images` 记录正文里的原地址对应备份包里的哪个文件。 */
function createImageCollector(item, ctx) {
  const images = {},
    warnings = [],
    failures = [];
  let index = 0;
  const fail = (alt) => {
    warnings.push('DATA_EXPORT_IMAGE_FAILED');
    failures.push(`图片 ${index}${alt ? '（' + alt + '）' : ''}`);
  };
  return {
    images,
    warnings,
    failures,
    fail,
    /** 返回正文该换成的地址；不需要替换时返回 null。 */
    async collect(raw, alt) {
      index++;
      // 早期富文本把站内图片存成不带开头斜杠的 uploads/…，按站内路径处理。
      const source = /^uploads\//.test(raw) ? `/${raw}` : raw;
      try {
        const asset = await saveImage(source, ctx);
        if (!raw.startsWith('data:')) images[raw] = asset;
        return relative(item.path, asset);
      } catch (e) {
        if (ctx.signal.aborted) throw e;
        fail(alt);
        return source.startsWith('/') ? new URL(source, SITE).href : null;
      }
    },
  };
}

/** 同批笔记之间改成相对链接，其余站内链接补全网址；不需要替换时返回 null。 */
function portableLink(href, item, ctx) {
  if (!href || href.startsWith('#')) return null;
  let url;
  try {
    url = new URL(href, SITE);
  } catch {
    return null;
  }
  if (!isSite(url)) return null;
  const ref = parseResourceHref(url.pathname + url.search);
  const dest = ref?.type === 'note' && ctx.paths.get(ref.id);
  return dest ? relative(item.path, dest) + url.hash : url.href;
}

/** Markdown 笔记导出成 Markdown 时直接用原文，只换图片和站内链接的地址。 */
async function renderMarkdownSource(row, item, ctx) {
  let content = String(row.content || '');
  const pictures = createImageCollector(item, ctx);
  const { images, links, embeds, imageTexts } = readMarkdownReferences(marked, content);
  const destinations = new Map();
  for (const href of [...links, ...embeds]) {
    const next = portableLink(href, item, ctx);
    if (next === null) continue;
    if (next !== href) destinations.set(href, next);
    // 轻笺里的媒体文件没有随这篇笔记一起存下来，不能算完整成功。
    if (embeds.has(href)) pictures.warnings.push('DATA_EXPORT_EMBED_OMITTED');
  }
  if (ctx.options.includeImages)
    for (const [source, alt] of images) {
      const next = await pictures.collect(source, alt);
      if (next !== null) destinations.set(source, next);
    }
  else content = replaceMarkdownImagesWithText(content, imageTexts);
  const result = replaceMarkdownDestinations(content, destinations);
  if (ctx.options.includeImages)
    for (const [source, alt] of images)
      if (pictures.images[source] && !result.replaced.has(source)) pictures.fail(alt);
  // 与单篇导出一致：开头没有一级标题时补上笔记名称；以属性区开头的保持原样。
  const titled = /^\s*#\s/.test(result.content) || /^\uFEFF?---[ \t]*\r?\n/.test(result.content);
  return {
    content: titled
      ? result.content
      : `# ${String(row.title || 'Untitled').replace(/\n/g, ' ')}\n\n${result.content}`,
    warnings: pictures.warnings,
    imageFailures: pictures.failures,
    images: pictures.images,
  };
}

/** 视频、音频等嵌入内容离线打不开，可读文件里换成原链接；没有可用链接，或媒体存在轻笺里的，计入结果说明。 */
function replaceEmbeds($, warnings) {
  $('iframe,video,audio,object,embed,canvas,svg').each((_, el) => {
    const node = $(el);
    const source = node.attr('src') || node.attr('data') || node.find('source[src]').first().attr('src') || '';
    let url = null;
    try {
      url = source ? new URL(source, SITE) : null;
    } catch {
      /* 地址无效时按没有链接处理 */
    }
    if (url && /^https?:$/.test(url.protocol)) {
      node.replaceWith($('<a>').attr('href', url.href).text(url.href));
      if (!isSite(url)) return;
    } else node.replaceWith($('<span>').text('（此处内容无法导出）'));
    warnings.push('DATA_EXPORT_EMBED_OMITTED');
  });
}

/** 返回可读文件的内容，以及正文图片与备份包内文件的对应关系。 */
export async function renderNote(row, item, ctx) {
  if (row.type === 'drawing') {
    JSON.parse(row.content);
    return { content: row.content, warnings: [], images: {} };
  }
  const isMarkdown = ['markdown', 'md'].includes(row.type);
  if (!isMarkdown && row.type !== 'html') throw exportError('DATA_EXPORT_CONVERSION_FAILED');
  const format = resolveDataExportNoteFormat(row.type, ctx.options.noteFormat);
  if (isMarkdown && format === 'markdown') return renderMarkdownSource(row, item, ctx);
  const html = isMarkdown ? marked.parse(row.content || '') : String(row.content || '');
  const $ = load(html, null, false);
  const pictures = createImageCollector(item, ctx);
  const { warnings, failures: imageFailures, images } = pictures;
  replaceEmbeds($, warnings);
  for (const el of $('img').toArray()) {
    const img = $(el);
    img.removeAttr('srcset');
    if (!ctx.options.includeImages) {
      img.replaceWith($('<span>').text(img.attr('alt') || ''));
      continue;
    }
    const next = await pictures.collect(img.attr('src') || '', img.attr('alt'));
    if (next !== null) img.attr('src', next);
  }
  $('a[href]').each((_, el) => {
    const next = portableLink($(el).attr('href'), item, ctx);
    if (next !== null) $(el).attr('href', next);
  });
  const first = $.root().children().first();
  const sameHeading = first.is('h1') && first.text().trim() === String(row.title || '').trim();
  let body = sanitizeNoteHtml($.html()).html;
  const exportHtml = format === 'html';
  if (exportHtml && body.includes('data-ln-math')) {
    const mathDoc = load(body, null, false);
    mathDoc('[data-ln-math]').each((_, element) => {
      const node = mathDoc(element);
      const math = readNoteMath(node.attr('data-ln-math'), node.attr('data-ln-latex'));
      if (math) node.html(renderNoteMathSource(math.source, math.mode).html);
    });
    body = `<style data-ln-math-export>${await noteMathExportStyles()}</style>${mathDoc.html()}`;
  }
  if (exportHtml)
    return {
      content: buildNoteExportHtml(
        row.title || 'Untitled',
        sameHeading
          ? body
          : `<h1>${$('<span>')
              .text(row.title || 'Untitled')
              .html()}</h1>\n${body}`,
      ),
      warnings,
      imageFailures,
      images,
    };
  const markdown = turndown.turndown(body);
  return {
    content: sameHeading ? markdown : `# ${String(row.title || 'Untitled').replace(/\n/g, ' ')}\n\n${markdown}`,
    warnings,
    imageFailures,
    images,
  };
}
export const plainText = (html) => {
  const $ = load(String(html || ''), null, false);
  $('br').replaceWith('\n');
  $('p,div,li,h1,h2,h3,h4,pre,blockquote').append('\n');
  return $.root()
    .text()
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};
export function createBookmarkWorkbook(filename) {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ filename, useStyles: true, useSharedStrings: false });
  const sheet = workbook.addWorksheet('书签', { views: [{ state: 'frozen', ySplit: 1 }] });
  // 表头和标签分隔（「 | 」）与书签页的 Excel 导出一致，备份里的书签表可以直接在书签页导入；网页正文与收藏时间导入时忽略。
  sheet.columns = [
    ['书签名', 28],
    ['网址', 45],
    ['描述', 45],
    ['网页正文', 70],
    ['标签', 24],
    ['收藏时间', 22],
  ].map(([header, width]) => ({ header, width }));
  sheet.autoFilter = 'A1:F1';
  sheet.getRow(1).font = { bold: true };
  let longSheet,
    index = 0,
    longRow = 1;
  return {
    append(row) {
      index++;
      const values = [
        row.title || '',
        row.url || '',
        row.description || '',
        row.content ? plainText(row.content) : '未保存正文',
        row.tags || '',
        row.create_time instanceof Date ? row.create_time.toISOString() : String(row.create_time || ''),
      ];
      // All textual fields obey Excel's limit, not only archived bodies.
      const cells = values.map((value, col) => {
        const chunks = splitExportText(value);
        if (chunks.length === 1) return value;
        if (!longSheet) {
          longSheet = workbook.addWorksheet('长正文', { views: [{ state: 'frozen', ySplit: 1 }] });
          longSheet.columns = [
            { header: '书签编号', width: 14 },
            { header: '字段', width: 16 },
            { header: '段序', width: 10 },
            { header: '内容', width: 100 },
          ];
          longSheet.getRow(1).commit();
        }
        const start = longRow + 1;
        chunks.forEach((chunk, i) => {
          longSheet.addRow([index, sheet.columns[col].header, i + 1, chunk]).commit();
          longRow++;
        });
        return { text: String(value).slice(0, 200) + '…（完整内容见长正文）', hyperlink: `#'长正文'!A${start}` };
      });
      if (typeof cells[1] === 'string' && /^https?:\/\//i.test(row.url || ''))
        cells[1] = { text: cells[1], hyperlink: row.url };
      const r = sheet.addRow(cells);
      r.alignment = { vertical: 'top', wrapText: true };
      r.height = 60;
      r.commit();
    },
    async commit() {
      sheet.commit();
      longSheet?.commit();
      await workbook.commit();
    },
  };
}
export const defaultReadImage = imageBytes;
