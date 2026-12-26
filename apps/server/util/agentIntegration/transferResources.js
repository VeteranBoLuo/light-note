import ExcelJS from 'exceljs';
import { NOTE_IMPORT_EXTENSIONS, NOTE_IMPORT_LIMITS } from '@lightnote/shared/note-transfer';
import pool from '../../db/index.js';
import { inspectBookmarkUrl } from '../bookmarkUrl.js';
import { invalidatePersonalKnowledgeCache } from '../personalKnowledgeSearch.js';
import { normalizeCanonicalNoteRecord } from '../noteReadModel.js';
import {
  runBookmarkImportTransaction,
  importBookmarksWithTags,
} from '../services/bookmarkImportService.js';
import { parseBrowserBookmarkTree } from '../services/browserBookmarkTree.js';
import { readNoteExportScope } from '../services/noteExportService.js';
import { readZip } from '../noteImport/parser.js';
import { createImportTask, getImportTask, requestNoteImportParse, startImport } from '../noteImport/service.js';
import { AgentAccessError } from './grants.js';
import { lightNoteUrl, noteUrl, unavailable } from './resources.js';

const bookmarkImportLimit = 200;
const exportPageSize = 50;

async function readBookmarkWorkbook(xlsxBase64) {
  const buffer = Buffer.from(xlsxBase64, 'base64');
  const invalid = () => new AgentAccessError('INVALID_ARGUMENTS', 400, 'Excel 文件须包含书签名、网址和描述列。');
  try {
    const files = await readZip(buffer, { bytes: 0, entries: 0 }, { entries: 60, expandedBytes: 2_000_000 });
    if (!files.has('xl/workbook.xml')) throw invalid();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet || sheet.rowCount > bookmarkImportLimit + 1 || sheet.columnCount > 64) throw invalid();
    const headers = new Map();
    sheet.getRow(1).eachCell((cell, column) => headers.set(cell.text.trim(), column));
    const title = headers.get('书签名') ?? headers.get('名称') ?? headers.get('标题');
    const url = headers.get('网址');
    const description = headers.get('描述');
    const tags = headers.get('标签');
    if (!title || !url || !description) throw invalid();
    const items = [];
    sheet.eachRow((row, number) => {
      if (number === 1) return;
      items.push({
        name: row.getCell(title).text.trim(),
        url: row.getCell(url).text.trim(),
        description: row.getCell(description).text.trim(),
        tagNames: tags
          ? row
              .getCell(tags)
              .text.split(headers.has('书签名') ? /\|/u : /[|,，]/u)
              .map((value) => value.trim())
              .filter(Boolean)
          : [],
      });
    });
    return items;
  } catch {
    throw invalid();
  }
}

async function importEntries({ html, items, xlsxBase64 }) {
  if ([html, items, xlsxBase64].filter((source) => source != null).length !== 1) {
    throw new AgentAccessError('INVALID_ARGUMENTS', 400, '请提供 HTML、Excel 或结构化书签行中的一种。');
  }
  let plan;
  try {
    if (html != null) plan = parseBrowserBookmarkTree(html);
  } catch {
    throw new AgentAccessError('INVALID_ARGUMENTS', 400, '无法读取浏览器书签文件。');
  }
  const entries = items ?? (xlsxBase64 ? await readBookmarkWorkbook(xlsxBase64) : plan.items);
  if (!entries.length || entries.length > bookmarkImportLimit || plan?.folderCount > bookmarkImportLimit) {
    throw new AgentAccessError('INVALID_ARGUMENTS', 400, '每次导入 1 至 200 条书签。');
  }
  return { items: entries, folders: plan?.folders ?? null };
}

export async function previewBookmarkImport(input) {
  const { items: entries } = await importEntries(input);
  return {
    total: entries.length,
    valid: entries.filter(({ url }) => {
      const canonical = inspectBookmarkUrl(url, { allowTextExtraction: false }).canonicalUrl;
      return canonical && canonical.length <= 255;
    }).length,
    overwriteDescriptions: input.overwriteDescriptions === true,
  };
}

export async function importBookmarks(input, { userId }) {
  const { items, folders } = await importEntries(input);
  const stats = await runBookmarkImportTransaction(pool, {
    userId,
    items,
    folders,
    overwriteDescriptions: input.overwriteDescriptions === true,
    importFn: async (connection, options) => {
      if (!folders) await connection.query('SELECT id FROM user WHERE id=? FOR UPDATE', [userId]);
      return importBookmarksWithTags(connection, options);
    },
  });
  if (stats.createdBookmarks || stats.updatedBookmarks || stats.boundRelations) {
    await invalidatePersonalKnowledgeCache(userId).catch(() => {});
  }
  const { parsedTotal, createdTags, createdBookmarks, updatedBookmarks, boundRelations, skippedInvalidUrls } = stats;
  return { parsedTotal, createdTags, createdBookmarks, updatedBookmarks, boundRelations, skippedInvalidUrls };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(
      /[&<>"']/gu,
      (char) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[char],
    )
    .replace(/[\r\n]/gu, ' ');
}

function bookmarkHtml(items) {
  const groups = new Map();
  for (const item of items) {
    for (const tag of item.tagNames.length ? item.tagNames : [null]) {
      if (!groups.has(tag)) groups.set(tag, []);
      groups.get(tag).push(item);
    }
  }
  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
  ];
  for (const [tag, entries] of groups) {
    if (tag !== null) lines.push(`    <DT><H3>${escapeHtml(tag)}</H3>`, '    <DL><p>');
    for (const { name, url } of entries) {
      if (inspectBookmarkUrl(url, { allowTextExtraction: false }).canonicalUrl) {
        lines.push(`        <DT><A HREF="${escapeHtml(url)}">${escapeHtml(name)}</A>`);
      }
    }
    if (tag !== null) lines.push('    </DL><p>');
  }
  return [...lines, '</DL><p>', ''].join('\r\n');
}

export async function exportBookmarks({ ids, afterId, format = 'html' }, { userId }) {
  if (ids && afterId) throw new AgentAccessError('INVALID_ARGUMENTS', 400, '选定 ID 时无需分页。');
  const select = ids ? ` AND id IN (${ids.map(() => '?').join(',')})` : afterId ? ' AND id > ?' : '';
  const [rows] = await pool.query(
    `SELECT id,name,url,description FROM bookmark WHERE user_id=? AND del_flag=0${select} ORDER BY id LIMIT ?`,
    [userId, ...(ids ?? (afterId ? [afterId] : [])), exportPageSize + 1],
  );
  if (ids && rows.length !== new Set(ids).size) throw unavailable();
  const selected = rows.slice(0, exportPageSize);
  const tagMap = new Map();
  if (selected.length) {
    const [tags] = await pool.query(
      `SELECT r.resource_id AS id,t.name FROM resource_tag_relations r JOIN tag t ON t.id=r.tag_id
        WHERE r.resource_type='bookmark' AND r.resource_id IN (?) AND t.user_id=? AND t.del_flag=0
        ORDER BY t.sort,t.id`,
      [selected.map(({ id }) => id), userId],
    );
    for (const { id, name } of tags) {
      const key = String(id);
      if (!tagMap.has(key)) tagMap.set(key, []);
      tagMap.get(key).push(name);
    }
  }
  const items = selected.map(({ id, name, url, description }) => ({
    id: String(id),
    name: name || '',
    url: url || '',
    description: description || '',
    tagNames: tagMap.get(String(id)) || [],
  }));
  const nextAfterId = rows.length > exportPageSize ? items.at(-1).id : null;
  let content;
  let encoding = 'utf8';
  if (format === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('书签');
    sheet.addRow(['书签名', '网址', '描述', '标签']);
    for (const entry of items) sheet.addRow([entry.name, entry.url, entry.description, entry.tagNames.join('|')]);
    content = Buffer.from(await workbook.xlsx.writeBuffer()).toString('base64');
    encoding = 'base64';
  } else {
    content = format === 'html' ? bookmarkHtml(items) : JSON.stringify(items, null, 2);
  }
  return { fileName: `bookmarks.${format}`, encoding, content, count: items.length, nextAfterId };
}

export async function noteExportScope({ rootNoteId, includeDescendants = false, offset = 0 }, { userId }) {
  const scope = await readNoteExportScope(userId, { rootNoteId, includeDescendants });
  const items = scope.nodes.slice(offset, offset + exportPageSize).map(({ id, title, type, revision }) => ({
    id,
    title: title || '',
    type,
    revision: Number(revision || 1),
    url: noteUrl(id),
  }));
  return {
    count: scope.count,
    items,
    nextOffset: scope.count > offset + exportPageSize ? offset + exportPageSize : null,
  };
}

export async function exportNote({ id, revision, offset = 0 }, { userId }) {
  const [[row]] = await pool.query(
    'SELECT id,title,type,content,revision FROM note WHERE create_by=? AND id=? AND del_flag=0',
    [userId, id],
  );
  if (!row) throw unavailable();
  const currentRevision = Number(row.revision || 1);
  if (revision != null && revision !== currentRevision) {
    throw new AgentAccessError('NOTE_VERSION_CONFLICT', 409, '笔记已更新，请重新开始导出。');
  }
  if (offset && revision == null) throw new AgentAccessError('INVALID_ARGUMENTS', 400, '续页须传入版本号。');
  const note = normalizeCanonicalNoteRecord(row);
  const ext = note.type === 'markdown' ? 'md' : note.type === 'drawing' ? 'json' : 'html';
  const name = String(note.title || 'note')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/gu, '_')
    .slice(0, 100);
  const source = note.content || '';
  let end = offset + 40_000;
  if (end < source.length && /[\uDC00-\uDFFF]/u.test(source[end])) end--;
  return {
    id: String(id),
    revision: currentRevision,
    fileName: `${name}.${ext}`,
    content: source.slice(offset, end),
    nextOffset: end < source.length ? end : null,
  };
}

export async function prepareNoteImport({ requestId }, { userId }) {
  const { id } = await createImportTask(userId, { requestId });
  const task = await getImportTask(userId, id);
  return {
    id,
    status: task.status,
    uploadUrl: lightNoteUrl('/api/agent/v1/note-imports/' + id + '/upload'),
    uploadBytes: NOTE_IMPORT_LIMITS.uploadBytes,
    maxFiles: NOTE_IMPORT_LIMITS.documents,
    extensions: [...NOTE_IMPORT_EXTENSIONS],
  };
}

export async function readNoteImport({ id }, { userId }) {
  const task = await getImportTask(userId, id);
  return {
    id: task.id,
    status: task.status,
    uploadBytes: task.uploadBytes,
    errorCode: task.errorCode ?? null,
    items: task.items.filter((item) => item.type !== 'folder').map(({ id, title, status, type, noteId, warnings, imageCount, errorCode }) => ({
      id,
      title,
      status,
      type,
      warnings,
      imageCount,
      errorCode: errorCode ?? null,
      noteId,
      url: noteId ? noteUrl(noteId) : null,
    })),
  };
}

export async function parseNoteImport({ id }, grant) {
  await requestNoteImportParse(grant.userId, id);
  return readNoteImport({ id }, grant);
}

export async function applyNoteImport({ id, parentId, items }, grant) {
  const prior = await getImportTask(grant.userId, id);
  if (!['queued', 'running', 'completed'].includes(prior.status)) {
    await startImport(grant.userId, id, { parentId, items });
  }
  return readNoteImport({ id }, grant);
}
