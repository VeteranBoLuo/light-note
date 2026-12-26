import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import mammoth from 'mammoth';
import { load } from 'cheerio';
import { marked } from 'marked';
import { NOTE_IMPORT_LIMITS as LIMIT } from '@lightnote/shared/note-transfer';
import { parseResourceHref } from '@lightnote/shared';
import { sanitizeNoteHtml } from '../noteHtmlSanitizer.js';
import { safeImageSize } from '../safeImageSize.js';
import { NOTE_IMAGE_MAX_BYTES, NOTE_IMAGE_MAX_PIXELS } from '../noteImageUpload.js';
import { importError, writeJson } from './storage.js';
import { decodeText, readZip, safeArchivePath } from './archive.js';
import { openLibrary } from './library.js';
import { convertNotion, convertObsidian, formatProperties, readTags, splitFrontMatter } from './dialects.js';

export { readZip, safeArchivePath };

const PLACEHOLDER = 'https://note-import.invalid/';
const NOTE_PLACEHOLDER = `${PLACEHOLDER}note/`;
const KEPT_LINK = /^(https?:|mailto:|tel:|#)/i;
const EXCERPT_LENGTH = 160;
const comparable = (value) => value.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const escapeHtml = (value) => value.replace(/[&<>]/g, (mark) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[mark]);

/** 文件名会去掉特殊字符、截断或加上序号，正文里的一级标题才是完整的原标题。 */
function matchesFileName(heading, fileName, truncated) {
  const title = comparable(heading);
  const names = [comparable(fileName), comparable(fileName.replace(/ \(\d+\)$/, ''))];
  return Boolean(title) && (names.includes(title) || (truncated && names[0].length >= 20 && title.startsWith(names[0])));
}

/** 纯文本按空行分段，段内保留换行和缩进。 */
const textToHtml = (source) =>
  source
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
    .filter((block) => block.trim())
    .map(
      (block) =>
        `<p>${escapeHtml(block)
          .replace(/^\n+|\n+$/g, '')
          .replace(/\t/g, '    ')
          .replace(/ {2,}/g, (run) => '&nbsp;'.repeat(run.length))
          .replace(/\n/g, '<br>')}</p>`,
    )
    .join('\n');

/** 摘要只取看得见的文字，不读代码、图片和网页标签。 */
function markdownExcerpt(tokens) {
  let text = '';
  const visit = (list) => {
    for (const token of list || []) {
      if (text.length > EXCERPT_LENGTH) return;
      if (['code', 'html', 'image', 'def', 'hr'].includes(token.type)) continue;
      const children = token.tokens || token.items || (token.header && [...token.header, ...(token.rows || []).flat()]);
      if (children) visit(children);
      else if (token.type !== 'space') text += token.text || '';
      if (!['strong', 'em', 'del', 'link', 'codespan', 'text', 'escape'].includes(token.type)) text += ' ';
    }
  };
  visit(tokens);
  return text;
}
/** Only a basename is exposed, never data URLs, credentials or absolute paths. */
function baseName(source) {
  let name = /^(?!file:)[a-z][a-z\d+.-]+:/i.test(source) ? '' : String(source || '').replaceAll('\\', '/').split(/[?#]/)[0];
  try {
    name = decodeURIComponent(name);
  } catch {
    // 文件名里本来就有百分号。
  }
  return path.posix.basename(name).slice(0, 120);
}
/** 找不到的图片在原位置留下说明或文件名，方便用户之后补上。 */
const missingImageText = (label, source) => `[${label || baseName(source) || '图片'}]`;
const toExcerpt = (text) => load(text, {}, false).text().replace(/\s+/g, ' ').trim().slice(0, EXCERPT_LENGTH);

class ItemParser {
  constructor(entry, directory, budget, onProgress) {
    this.entry = entry;
    this.group = entry.group;
    this.directory = directory;
    this.budget = budget;
    this.onProgress = onProgress;
    this.imagesDone = 0;
    this.imagesTotal = null;
    this.links = new Set();
    this.item = {
      id: entry.id,
      parentId: entry.parent?.id || null,
      title: entry.title,
      sourceName: entry.source.slice(0, 1024),
      type: entry.type === 'folder' ? 'folder' : /\.(md|markdown)$/i.test(entry.path) ? 'markdown' : 'html',
      warnings: [],
      warningDetails: [],
      images: [],
      tags: [],
      excerpt: '',
      position: 0,
    };
  }
  warn(code, source = '') {
    const { warnings, warningDetails } = this.item;
    if (!warnings.includes(code)) warnings.push(code);
    let detail = warningDetails.find((entry) => entry.code === code);
    if (!detail) warningDetails.push((detail = { code, count: 0, sources: [] }));
    detail.count++;
    const name = baseName(source);
    if (name && !detail.sources.includes(name) && detail.sources.length < 5) detail.sources.push(name);
  }
  report(stage) {
    return this.onProgress({
      stage,
      currentFile: path.posix.basename(this.item.sourceName),
      currentItemId: this.item.id,
      imagesDone: this.imagesDone,
      imagesTotal: this.imagesTotal,
    });
  }
  async storeImage(buffer) {
    try {
      if (buffer.length > NOTE_IMAGE_MAX_BYTES) throw new Error();
      const dimensions = safeImageSize(buffer);
      const extension = { jpg: 'jpg', png: 'png', gif: 'gif', webp: 'webp' }[dimensions.type];
      if (
        !extension ||
        !dimensions.width ||
        !dimensions.height ||
        dimensions.width * dimensions.height > NOTE_IMAGE_MAX_PIXELS
      )
        throw new Error();
      const key = `${createHash('sha256').update(buffer).digest('hex')}.${extension}`;
      await fs.mkdir(path.join(this.directory, 'assets'), { recursive: true, mode: 0o700 });
      await fs.writeFile(path.join(this.directory, 'assets', key), buffer, { mode: 0o600 });
      if (!this.item.images.includes(key)) this.item.images.push(key);
      return `${PLACEHOLDER}${key}`;
    } catch {
      this.warn('unsupported_image');
      return '';
    }
  }
  async resolveImage(src) {
    if (!src.trim()) {
      this.warn('image_source_missing');
      return '';
    }
    if (src.startsWith(PLACEHOLDER) && this.item.images.includes(src.slice(PLACEHOLDER.length))) return src;
    if (/^https?:\/\//i.test(src)) {
      this.warn('external_image');
      return src;
    }
    if (/^data:image\/(png|jpeg|gif|webp);base64,/i.test(src))
      return this.storeImage(Buffer.from(src.split(',')[1], 'base64'));
    if (/^data:/i.test(src)) {
      this.warn('unsupported_image');
      return '';
    }
    const hit = this.findFile(src);
    if (hit?.type !== 'image') {
      this.warn('missing_image', src);
      return '';
    }
    return this.storeImage(this.group.files.get(hit.path));
  }
  findFile(href) {
    try {
      return this.group.resolver.find(decodeURIComponent(href.split(/[?#]/)[0]), this.entry.path);
    } catch {
      return this.group.resolver.find(href, this.entry.path);
    }
  }
  /** 返回新地址；`null` 表示保持原样，空字符串表示目标不在这次导入里、只留文字。 */
  resolveLink(href) {
    const { resolver } = this.group;
    const notion = href.match(/^https?:\/\/(?:www\.)?notion\.(?:so|site)\/(?:[^?#]*[/-])?([0-9a-f]{32})(?:[?#]|$)/i);
    const internal = parseResourceHref(href);
    let id = notion ? resolver.notionPage(notion[1])?.id : null;
    if (internal?.type === 'note') id = resolver.lightnotePage(internal.id)?.id;
    if (!id && (internal || KEPT_LINK.test(href) || !href.trim())) return null;
    id ||= (() => {
      const hit = this.findFile(href);
      return hit?.type === 'note' ? hit.id : null;
    })();
    if (!id) {
      this.warn('local_link', href);
      return '';
    }
    if (id === this.item.id) return '#';
    this.links.add(id);
    return `${NOTE_PLACEHOLDER}${id}`;
  }
  adoptHeading(text) {
    const heading = text.replace(/\s+/g, ' ').trim();
    if (!heading || heading.length > 255) return false;
    if (this.titleLocked) return comparable(this.item.title) === comparable(heading);
    if (!matchesFileName(heading, this.entry.title, Boolean(this.entry.notionId))) return false;
    this.item.title = heading;
    return true;
  }
  async parse() {
    if (this.entry.type === 'folder') return { content: '' };
    const buffer = this.group.files.get(this.entry.path);
    if (/\.docx$/i.test(this.entry.path)) return this.parseHtml(await this.readWord(buffer));
    const source = decodeText(buffer, this.entry.path);
    if (source.length > LIMIT.contentLength * 6) throw importError('NOTE_IMPORT_CONTENT_LIMIT');
    if (/\.txt$/i.test(this.entry.path)) return this.parseHtml(textToHtml(source));
    return this.item.type === 'html' ? this.parseHtml(source) : this.parseMarkdown(source);
  }
  async readWord(buffer) {
    // Validate the DOCX container before Mammoth reads it. Every document has its own entry budget.
    const inner = { entries: 0, bytes: this.budget.bytes };
    try {
      await readZip(buffer, inner);
    } catch (error) {
      throw error.code === 'NOTE_IMPORT_BAD_ARCHIVE' ? importError('NOTE_IMPORT_BAD_DOCUMENT') : error;
    }
    this.budget.bytes = inner.bytes;
    const converted = await mammoth.convertToHtml(
      { buffer },
      {
        externalFileAccess: false,
        includeEmbeddedStyleMap: false,
        convertImage: mammoth.images.imgElement(async (img) => {
          const src = await this.storeImage(await img.read());
          this.imagesDone++;
          await this.report('extracting_images');
          return { src };
        }),
      },
    );
    this.warn('format_simplified');
    return converted.value;
  }
  async parseHtml(source) {
    this.imagesDone = 0;
    const $ = load(source);
    // Never preview active original HTML or styles from a full exported document.
    const active = 'script,style,iframe,object,embed,base,link,meta';
    if ($(active).length) this.warn('format_simplified');
    $(active).remove();
    // Closed lightbox scaffolding is not document content. Preserve dialogs with text or sourced media.
    $('dialog:not([open])').each((_, element) => {
      const dialog = $(element);
      const copy = dialog.clone();
      copy.find('button,img').remove();
      const images = dialog.find('img').toArray();
      if (
        images.length &&
        !copy.text().trim() &&
        !images.some((img) => ['src', 'srcset', 'data-src'].some((attr) => $(img).attr(attr)?.trim())) &&
        !dialog
          .find('*')
          .toArray()
          .some((node) => !['button', 'img', 'div', 'span'].includes(node.tagName))
      )
        dialog.remove();
    });
    const heading = $('h1').first();
    const before = heading.length ? $('body').text().split(heading.text())[0] : '';
    if (heading.length && !before.trim() && !heading.find('img').length && this.adoptHeading(heading.text()))
      heading.remove();
    this.imagesTotal = $('img').length;
    await this.report('extracting_images');
    for (const element of $('img').toArray()) {
      const src = await this.resolveImage($(element).attr('src') || '');
      if (src) $(element).attr('src', src);
      else $(element).replaceWith($('<span>').text(missingImageText($(element).attr('alt'), $(element).attr('src'))));
      this.imagesDone++;
      await this.report('extracting_images');
    }
    for (const element of $('a[href]').toArray()) {
      const href = this.resolveLink($(element).attr('href') || '');
      if (href) $(element).attr('href', href);
      else if (href === '') $(element).replaceWith($(element).contents());
    }
    await this.report('sanitizing');
    const result = sanitizeNoteHtml($('body').html() || '');
    if (result.report.changed) this.warn('format_simplified');
    $('script,style,pre').remove();
    $('p,div,li,h1,h2,h3,h4,h5,h6,td,th,br').append(' ');
    this.item.excerpt = $('body').text().replace(/\s+/g, ' ').trim().slice(0, EXCERPT_LENGTH);
    return { content: result.html };
  }
  async parseMarkdown(source) {
    const { body, properties } = splitFrontMatter(source.replace(/^\uFEFF/, ''));
    const property = (...keys) =>
      properties.filter(({ key }) => keys.includes(key.toLowerCase())).flatMap(({ values }) => values);
    const title = property('title').join(' ').trim();
    if (title && title.length <= 255) {
      this.item.title = title;
      this.titleLocked = true;
    }
    const tags = readTags(property('tag', 'tags'));
    let content = body;
    if (this.group.kind === 'obsidian')
      content = convertObsidian(
        content,
        (target) => this.group.resolver.find(target, this.entry.path, { wiki: true }),
        (target) => this.warn('local_link', target),
      );
    if (this.entry.notionId) {
      const notion = convertNotion(content);
      content = notion.body;
      tags.push(...notion.tags);
    }
    this.item.tags = [...new Set(tags)].slice(0, 20);
    let tokens = marked.lexer(content);
    const first = tokens.find((token) => token.type !== 'space');
    if (first?.type === 'heading' && first.depth === 1 && !/!\[/.test(first.raw)) {
      const text = load(marked.parseInline(first.text), {}, false).text();
      if (this.adoptHeading(text)) {
        content = content.slice(content.indexOf(first.raw) + first.raw.length).replace(/^\s*\n/, '');
        tokens = tokens.slice(tokens.indexOf(first) + 1);
      }
    }
    this.item.excerpt = toExcerpt(markdownExcerpt(tokens));
    content = await this.rewriteMarkdown(content, tokens);
    const details = formatProperties(properties);
    if (details) content = `${details}\n\n${content.replace(/^\s*\n/, '')}`;
    await this.report('sanitizing');
    return { content };
  }
  /** Use Markdown token offsets via raw substrings, never replace code fence contents. */
  async rewriteMarkdown(content, tokens) {
    const replacements = [];
    let cursor = 0;
    const visit = async (list) => {
      for (const token of list) {
        const children = [
          ...(token.tokens || []),
          ...(token.items || []),
          // 单元格自己也有 header 字段（布尔值），只有表格本身才展开表头和各行。
          ...(token.type === 'table' ? [...token.header, ...token.rows.flat()] : []),
        ];
        const index = token.raw ? content.indexOf(token.raw, cursor) : -1;
        // 引用块里的多行内容每行都带前缀，整段对不上时逐个找里面的图片和链接。
        const end = index < 0 ? cursor : index + token.raw.length;
        if (index >= 0) cursor = index;
        if (token.type === 'image') {
          if (index < 0) continue;
          const src = await this.resolveImage(token.href);
          this.imagesDone++;
          await this.report('extracting_images');
          const label = String(token.text || '').replaceAll(']', '\\]');
          replacements.push({
            start: index,
            end,
            value: src ? `![${label}](${src})` : missingImageText(token.text, token.href),
          });
        } else if (token.type === 'html') {
          if (index < 0) continue;
          await this.rewriteInlineHtml(token.raw, index, replacements);
        } else {
          if (token.type === 'link' && index >= 0) this.rewriteLink(token, index, end, replacements);
          await visit(children);
          if (index < 0 && token.raw && !children.length)
            for (const line of token.raw.split('\n')) {
              const at = line.trim() ? content.indexOf(line, cursor) : -1;
              if (at >= 0) cursor = at + line.length;
            }
        }
        cursor = Math.max(cursor, end);
      }
    };
    await visit(tokens);
    let result = content;
    for (const { start, end, value } of replacements.sort((a, b) => b.start - a.start))
      result = result.slice(0, start) + value + result.slice(end);
    return result;
  }
  rewriteLink(token, start, end, replacements) {
    if (!token.raw.startsWith('[')) return;
    const href = this.resolveLink(token.href);
    if (href === null) return;
    const inline = token.raw.lastIndexOf('](');
    const reference = token.raw.search(/\]\s*\[[^[\]]*\]$/);
    const tail = start + (inline > 0 ? inline : reference > 0 ? reference : token.raw.length - 1);
    if (!href) replacements.push({ start, end: start + 1, value: '' });
    replacements.push({ start: tail, end, value: href ? `](${href})` : '' });
  }
  async rewriteInlineHtml(raw, start, replacements) {
    // Raw HTML images and links are handled without parsing or rewriting surrounding Markdown.
    if (/<img\b/i.test(raw)) {
      const $ = load(raw, {}, false);
      for (const element of $('img').toArray()) {
        const src = await this.resolveImage($(element).attr('src') || '');
        this.imagesDone++;
        await this.report('extracting_images');
        if (src) $(element).attr('src', src);
        else $(element).replaceWith($('<span>').text(missingImageText($(element).attr('alt'), $(element).attr('src'))));
      }
      replacements.push({ start, end: start + raw.length, value: $.html() });
      return;
    }
    const link = raw.match(/<a\b[^>]*?\shref=(["'])(.*?)\1/i);
    if (!link) return;
    const href = this.resolveLink(link[2]);
    if (href === null) return;
    const at = start + link.index + link[0].length - 1 - link[2].length;
    replacements.push({ start: at, end: at + link[2].length, value: href || '#' });
  }
}

export async function parseImportFiles(directory, onProgress = () => {}) {
  await onProgress({ stage: 'reading', filesDone: 0, filesTotal: null, imagesDone: 0, imagesTotal: null });
  const uploads = [];
  for (const name of (await fs.readdir(path.join(directory, 'uploads'))).filter((n) => n.endsWith('.json')).sort()) {
    const info = JSON.parse(await fs.readFile(path.join(directory, 'uploads', name), 'utf8'));
    uploads.push({ info, buffer: await fs.readFile(path.join(directory, 'uploads', info.key)) });
  }
  const { entries, budget, source } = await openLibrary(uploads, path.basename(directory));
  const items = [];
  const payloads = new Map();
  let filesDone = 0;
  for (const [position, entry] of entries.entries()) {
    const parser = new ItemParser(entry, directory, budget, (progress) =>
      onProgress({ ...progress, filesDone, filesTotal: source.files }),
    );
    const { item } = parser;
    item.position = position;
    if (entry.type !== 'folder') await parser.report('reading');
    try {
      const { content } = await parser.parse();
      if (content.length > LIMIT.contentLength) throw importError('NOTE_IMPORT_CONTENT_LIMIT');
      if (entry.type !== 'folder' && !content.trim()) parser.warn('empty_document');
      const cover = item.images.find((key) => content.includes(key)) || null;
      item.cover = cover;
      payloads.set(item.id, { content, images: item.images, links: [...parser.links] });
    } catch (error) {
      item.errorCode = /^NOTE_IMPORT_/.test(error.code) ? error.code.slice(0, 80) : 'NOTE_IMPORT_PARSE_FAILED';
    }
    items.push(item);
    if (entry.type !== 'folder') filesDone++;
    await onProgress({
      stage: 'parsed',
      filesDone,
      filesTotal: source.files,
      imagesDone: parser.imagesDone,
      imagesTotal: parser.imagesTotal,
    });
  }
  // 先创建的笔记可能链接到后创建的笔记，记下来以便目标建好后补上引用关系。
  const linkedFrom = new Map();
  for (const item of items)
    for (const id of payloads.get(item.id)?.links || []) linkedFrom.set(id, [...(linkedFrom.get(id) || []), item.id]);
  for (const [id, payload] of payloads)
    await writeJson(path.join(directory, `${id}.json`), { ...payload, linkedFrom: linkedFrom.get(id) || [] });
  await writeJson(path.join(directory, 'parsed.json'), { source, items });
  return items;
}
