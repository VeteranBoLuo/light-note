import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  NOTE_IMPORT_LIMITS as LIMIT,
  NOTE_EXPORT_ARCHIVE_COMMENT,
  NOTE_IMPORT_SELECTION_NAME,
} from '@lightnote/shared/note-transfer';
import { DATA_RESTORE_DIRECTORY } from '@lightnote/shared/data-export';
import { readArchive, safeArchivePath } from './archive.js';
import { importError } from './storage.js';

const DOCUMENT = /\.(md|markdown|html?|docx|txt)$/i;
const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|avif|heic|tiff?)$/i;
const NOTION_ID = /[ _]([0-9a-f]{32})$/i;
const naturalOrder = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

const segmentsOf = (name) => name.split('/');
const stemOf = (name) => name.replace(/\.[^./]+$/, '');
const cleanName = (name) => name.replace(NOTION_ID, '').trim();
/** 系统文件、软件自己的配置和轻笺备份里的恢复数据，不算“没导入的内容”，也不提示。 */
const isRestoreData = (name) =>
  /\.jsonl?$/i.test(name) && path.posix.basename(path.posix.dirname(name)) === DATA_RESTORE_DIRECTORY;
const isSystemFile = (name) =>
  segmentsOf(name).some((part) => part.startsWith('.') || part === '__MACOSX') ||
  isRestoreData(name) ||
  /(^|\/)(thumbs\.db|desktop\.ini|icon\r)$/i.test(name);
const isWanted = (name) => !isSystemFile(name) && (DOCUMENT.test(name) || IMAGE.test(name) || /\.zip$/i.test(name));

/** Notion 会把导出内容分成几个压缩包，再套一层；里面的路径都从同一个根目录算起。 */
const isNotionPart = (name) => /^(ExportBlock|Export)-[0-9a-f-]+(-Part-\d+)?\.zip$/i.test(path.posix.basename(name));

async function readUpload(info, buffer, budget) {
  const name = safeArchivePath(info.name);
  if (!/\.zip$/i.test(name)) {
    budget.bytes += buffer.length;
    budget.entries++;
    return { archive: null, files: new Map([[name, buffer]]), names: [name], comments: new Map() };
  }
  const outer = await readArchive(buffer, budget, LIMIT, isWanted);
  const files = new Map();
  const names = [...outer.skipped];
  for (const [entry, content] of outer.files) {
    if (!/\.zip$/i.test(entry)) {
      files.set(entry, content);
      names.push(entry);
      continue;
    }
    // 只展开一层，压缩包里再套压缩包的压缩包不处理。
    const inner = await readArchive(content, budget, LIMIT, isWanted);
    const folder = isNotionPart(entry) ? path.posix.dirname(entry) : stemOf(entry);
    const place = (item) => path.posix.join(folder, item);
    for (const item of inner.skipped) names.push(place(item));
    for (const [item, body] of inner.files) {
      const target = place(item);
      if (files.has(target)) continue;
      names.push(target);
      if (!/\.zip$/i.test(item)) files.set(target, body);
    }
  }
  return {
    archive: stemOf(name),
    files,
    names,
    comments: outer.comments,
    lightnote: outer.comment === NOTE_EXPORT_ARCHIVE_COMMENT,
  };
}

/** 整个文件夹打包时，最外层只是它自己的名字，不该再变成一层上级页面。 */
function outerFolder(group) {
  const visible = group.names.filter((name) => !isSystemFile(name));
  const top = new Set(visible.map((name) => segmentsOf(name)[0]));
  if (top.size !== 1 || !visible.length || visible.some((name) => !name.includes('/'))) return null;
  const [root] = top;
  const isVault = group.names.some((name) => name.startsWith(`${root}/.obsidian/`));
  const sameName = group.archive?.replace(/ ?\(\d+\)$/, '') === root;
  return isVault || sameName || /^(Private & Shared|Export-[0-9a-f-]+)$/i.test(root) ? root : null;
}

function stripOuterFolders(group) {
  group.root = null;
  for (let depth = 0; depth < 3; depth++) {
    const root = outerFolder(group);
    if (!root) return;
    if (!/^(Private & Shared|Export-)/i.test(root)) group.root = root;
    const strip = (name) => (name.startsWith(`${root}/`) ? name.slice(root.length + 1) : name);
    group.names = group.names.map(strip);
    group.files = new Map([...group.files].map(([name, body]) => [strip(name), body]));
    group.comments = new Map([...group.comments].map(([name, value]) => [strip(name), value]));
  }
}

const WIKI_TARGET = /!?\[\[([^[\]\n|#]+)/g;
const WIKI_IMAGE = /!\[\[[^[\]\n|]+\.(?:png|jpe?g|gif|webp|svg|bmp|avif)(?:\|[^\]\n]*)?\]\]/i;
/** 没带 `.obsidian` 的部分笔记也能认出来：嵌入图片，或双链真的指向这批文件时才算，避免误判普通文本。 */
function usesWikiLinks(group) {
  const known = new Set(
    [...group.files.keys()].flatMap((name) => {
      const base = path.posix.basename(name).toLowerCase();
      return [base, stemOf(base)];
    }),
  );
  for (const [name, body] of group.files) {
    if (!/\.(md|markdown)$/i.test(name) || !body.includes('[[')) continue;
    const text = body.toString('utf8');
    if (WIKI_IMAGE.test(text)) return true;
    for (const [, target] of text.matchAll(WIKI_TARGET))
      if (known.has(path.posix.basename(target.trim()).toLowerCase())) return true;
  }
  return false;
}

function detectKind(group, documents) {
  if (group.lightnote) return 'lightnote';
  if (group.names.some((name) => /(^|\/)\.obsidian\//.test(name))) return 'obsidian';
  if (group.names.some((name) => segmentsOf(name).some((part) => NOTION_ID.test(stemOf(part))))) return 'notion';
  if (usesWikiLinks(group)) return 'obsidian';
  return documents.length && documents.every((name) => /\.docx$/i.test(name)) ? 'word' : 'files';
}

function displayName(group) {
  if (group.root) return group.root;
  const name = group.archive;
  if (!name || name === NOTE_IMPORT_SELECTION_NAME) return null;
  // Notion 的压缩包名是一长串编号，不能拿来当名字。
  return group.kind === 'notion' && /[0-9a-f]{8}-?[0-9a-f]{4}/i.test(name) ? 'Notion' : name;
}

/** 只统计用户自己的内容；同一张 Notion 表格会导出两份，只算一次。 */
function listSkipped(group) {
  const skipped = group.names.filter(
    (name) => !isSystemFile(name) && !DOCUMENT.test(name) && !IMAGE.test(name) && !name.endsWith('/'),
  );
  return [...new Set(skipped.map((name) => name.replace(/_all(\.csv)$/i, '$1')))].map((name) => ({
    extension: path.posix.extname(name).slice(1).toLowerCase(),
    name: cleanName(path.posix.basename(stemOf(name))) + path.posix.extname(name),
  }));
}

/**
 * 把文件路径变成“先上级、后下级”的页面顺序。
 * 文件夹有同名笔记时两者合成一页，没有时单独成为一个上级页面。
 */
function planGroup(group, prefix) {
  const documents = [...group.files.keys()].filter((name) => DOCUMENT.test(name));
  const nodes = new Map();
  const order = new Map(documents.map((name, index) => [name, index]));
  const byFolder = new Map();
  const node = (key, type, title, source) => ({
    key,
    type,
    title: title.slice(0, 255) || 'Untitled',
    source,
    children: [],
    order: Infinity,
    paired: false,
  });
  const cleanPath = (name) =>
    segmentsOf(name)
      .map((part) => (DOCUMENT.test(part) ? cleanName(stemOf(part)) + path.posix.extname(part) : cleanName(part)))
      .join('/');
  for (const name of documents) {
    const stem = stemOf(path.posix.basename(name));
    const entry = Object.assign(node(`doc:${name}`, 'doc', cleanName(stem), cleanPath(name)), {
      path: name,
      stem,
      notionId: stem.match(NOTION_ID)?.[1].toLowerCase() || null,
    });
    nodes.set(entry.key, entry);
    const folder = path.posix.dirname(name);
    byFolder.set(folder, [...(byFolder.get(folder) || []), entry]);
  }
  const folders = new Map();
  const ensureFolder = (folder) => {
    if (folder === '.') return null;
    if (folders.has(folder)) return folders.get(folder);
    const name = path.posix.basename(folder);
    const parentPath = path.posix.dirname(folder);
    const candidates = (byFolder.get(parentPath) || []).filter((entry) => !entry.paired);
    let entry =
      candidates.find((item) => item.stem === name) ||
      candidates.find((item) => cleanName(item.stem) === cleanName(name));
    if (entry) entry.paired = true;
    else {
      entry = node(`folder:${folder}`, 'folder', cleanName(name), segmentsOf(folder).map(cleanName).join('/'));
      nodes.set(entry.key, entry);
    }
    folders.set(folder, entry);
    attach(entry, parentPath);
    return entry;
  };
  const roots = [];
  const attach = (entry, folder) => {
    if (entry.attached) return;
    entry.attached = true;
    const parent = ensureFolder(folder);
    entry.parent = parent;
    (parent ? parent.children : roots).push(entry);
  };
  for (const entry of [...nodes.values()]) attach(entry, path.posix.dirname(entry.path));

  const settle = (entry) => {
    entry.order = entry.path ? order.get(entry.path) : Infinity;
    for (const child of entry.children) entry.order = Math.min(entry.order, settle(child));
    return entry.order;
  };
  roots.forEach(settle);
  const compare = group.kind === 'lightnote'
    ? (a, b) => a.order - b.order
    : (a, b) =>
        Number(!a.children.length) - Number(!b.children.length) ||
        naturalOrder.compare(a.title, b.title) ||
        a.order - b.order;
  const flat = [];
  const walk = (list) => {
    for (const entry of list.sort(compare)) {
      const id = createHash('sha256').update(`${prefix}:${entry.key}`).digest('hex').slice(0, 32);
      entry.id = [id.slice(0, 8), id.slice(8, 12), id.slice(12, 16), id.slice(16, 20), id.slice(20)].join('-');
      flat.push(entry);
      walk(entry.children);
    }
  };
  walk(roots);
  return flat;
}

/** 按“先原样、再不分大小写”的顺序找文件；Obsidian 和不少博客的图片只写文件名或站点根路径。 */
function createResolver(group, entries) {
  const byPath = new Map();
  const byName = new Map();
  const remember = (name, value) => {
    byPath.set(name.toLowerCase(), value);
    const base = path.posix.basename(name).toLowerCase();
    byName.set(base, [...(byName.get(base) || []), value]);
  };
  for (const name of group.files.keys()) if (IMAGE.test(name)) remember(name, { type: 'image', path: name });
  for (const entry of entries) if (entry.path) remember(entry.path, { type: 'note', id: entry.id, path: entry.path });
  const byNotionId = new Map(entries.filter((entry) => entry.notionId).map((entry) => [entry.notionId, entry]));
  const bySourceId = new Map(
    entries.filter((entry) => group.comments.has(entry.path)).map((entry) => [group.comments.get(entry.path), entry]),
  );
  const nearest = (matches, from) => {
    if (!matches?.length) return null;
    const folder = path.posix.dirname(from);
    return (
      matches.find((item) => path.posix.dirname(item.path) === folder) ||
      [...matches].sort((a, b) => segmentsOf(a.path).length - segmentsOf(b.path).length)[0]
    );
  };
  return {
    notionPage: (id) => byNotionId.get(id.toLowerCase()) || null,
    lightnotePage: (id) => bySourceId.get(id) || null,
    /** 普通相对路径；`wiki` 为双链目标，可以省略扩展名和所在文件夹。 */
    find(target, from, { wiki = false } = {}) {
      const value = target.replaceAll('\\', '/').normalize('NFC').trim();
      if (!value || /^[a-z][a-z\d+.-]*:/i.test(value)) return null;
      const relative = path.posix.normalize(path.posix.join(path.posix.dirname(from), value));
      const absolute = path.posix.normalize(value.replace(/^\/+/, ''));
      const names = [relative, absolute].filter((name) => !name.startsWith('../'));
      if (value.startsWith('/')) names.shift();
      const extensions = wiki ? ['', '.md', '.markdown', '.html', '.txt'] : ['', '.md'];
      for (const name of names)
        for (const extension of extensions) {
          const hit = byPath.get(`${name}${extension}`.toLowerCase());
          if (hit) return hit;
        }
      const base = path.posix.basename(value).toLowerCase();
      for (const extension of wiki ? extensions : ['']) {
        const matches = byName.get(`${base}${extension}`);
        if (matches && (wiki || matches.length === 1)) return nearest(matches, from);
      }
      return null;
    },
  };
}

/** 打开本次选择的全部文件，返回来源信息和排好顺序的页面。 */
export async function openLibrary(uploads, taskKey) {
  const budget = { bytes: 0, entries: 0 };
  const groups = [];
  let loose = null;
  for (const { info, buffer } of uploads) {
    const group = await readUpload(info, buffer, budget);
    if (budget.bytes > LIMIT.expandedBytes) throw importError('NOTE_IMPORT_EXPANDED_LIMIT');
    const [only] = group.names;
    // 分开选的几个文件原本在同一个文件夹里，合在一起才能认出它们之间的链接。
    if (group.archive === null && loose && !loose.files.has(only)) {
      loose.files.set(only, group.files.get(only));
      loose.names.push(only);
    } else {
      groups.push(group);
      if (group.archive === null) loose ||= group;
    }
  }
  const entries = [];
  const skipped = [];
  let files = 0;
  for (const [index, group] of groups.entries()) {
    stripOuterFolders(group);
    const documents = [...group.files.keys()].filter((name) => DOCUMENT.test(name));
    group.kind = detectKind(group, documents);
    files += documents.length;
    if (files > LIMIT.documents) throw importError('NOTE_IMPORT_DOCUMENT_LIMIT');
    const planned = planGroup(group, `${taskKey}:${index}`);
    group.resolver = createResolver(group, planned);
    entries.push(...planned.map((entry) => Object.assign(entry, { group })));
    skipped.push(...listSkipped(group));
  }
  // 只列着“不能导入”文件名的那一组，不参与判断来源和名称。
  const sources = groups.filter((group) => [...group.files.keys()].some((name) => DOCUMENT.test(name)));
  if (!files) throw importError('NOTE_IMPORT_NO_DOCUMENTS');
  if (entries.length > LIMIT.entries) throw importError('NOTE_IMPORT_ENTRY_LIMIT');
  const kinds = new Set(sources.map((group) => group.kind));
  const names = sources.map(displayName);
  return {
    entries,
    budget,
    source: {
      kind: kinds.size === 1 ? [...kinds][0] : 'files',
      name: names.length === 1 ? names[0] : null,
      files,
      skippedCount: skipped.length,
      skipped: skipped.slice(0, 50),
    },
  };
}
