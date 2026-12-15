import { z } from 'zod';
import { NOTE_IMPORT_LIMITS } from '@lightnote/shared/note-transfer';
import { define, variantInput, variantOutput } from './toolDefinition.js';
import * as transfer from './transferResources.js';

const text = z.string();
const id = text.trim().min(1).max(128);
const taskId = z.uuid();
const count = z.number().int().nonnegative();
const offset = count.max(1_000_000).optional();
const revision = count.min(1);
const requestId = text.regex(/^[A-Za-z0-9_-]{8,64}$/u);
const exampleId = '00000000-0000-4000-8000-000000000010';
const exampleUrl = 'https://example.invalid/lightnote';
const bookmarkSource = {
  html: text.min(1).max(300_000).optional().describe('浏览器导出的 Netscape 书签 HTML 内容。三种来源只填一种。'),
  xlsxBase64: z
    .base64()
    .max(350_000)
    .optional()
    .describe('Excel .xlsx 文件的 base64 内容。读取首张工作表，最多 200 行数据。'),
  items: z
    .array(
      z.strictObject({
        name: text.max(255),
        url: text.min(1).max(2048),
        description: text.max(255).optional(),
        tagNames: z.array(text.trim().min(1).max(255)).max(4).optional(),
      }),
    )
    .min(1)
    .max(200)
    .optional()
    .describe('结构化书签行，可用于按批导入较大的表格。'),
  overwriteDescriptions: z.boolean().optional().describe('默认只添加缺失数据。明确开启时才覆盖同网址书签的描述。'),
};
const sampleBookmarks = { items: [{ name: '团队手册', url: exampleUrl }] };
const task = z.object({
  id: taskId,
  status: text,
  uploadBytes: count,
  errorCode: text.nullable(),
  items: z.array(
    z.object({
      id,
      title: text,
      status: text,
      type: text,
      warnings: z.array(text),
      imageCount: count,
      errorCode: text.nullable(),
      noteId: id.nullable(),
      url: text.nullable(),
    }),
  ),
});
const taskExample = { id: exampleId, status: 'parsing', uploadBytes: 64, errorCode: null, items: [] };
const importErrors = [
  'NOTE_IMPORT_NOT_FOUND',
  'NOTE_IMPORT_STATE',
  'NOTE_IMPORT_TASK_LIMIT',
  'NOTE_IMPORT_ALREADY_RUNNING',
  'NOTE_IMPORT_SELECTION',
  'NOTE_IMPORT_TARGET_FROZEN',
  'NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED',
];

export const transferAgentTools = [
  define(
    'bookmark',
    'read',
    'preview_bookmark_import',
    '预览书签导入',
    '检查浏览器 HTML、Excel 或结构化书签行的数量、可用网址和描述覆盖设置。',
    '先检查我这份浏览器书签文件能导入多少条。',
    bookmarkSource,
    z.object({ total: count, valid: count, overwriteDescriptions: z.boolean() }),
    sampleBookmarks,
    { total: 1, valid: 1, overwriteDescriptions: false },
    transfer.previewBookmarkImport,
  ),
  define(
    'bookmark',
    'create',
    'import_bookmarks',
    '批量导入书签',
    '导入本人书签，按站内规则去重并补充标签。每批最多 200 条。先预览并与用户确认来源和覆盖范围。',
    '把这批浏览器书签导入轻笺，并保留已有说明。',
    { ...bookmarkSource, confirmed: z.literal(true) },
    z.object({
      parsedTotal: count,
      createdTags: count,
      createdBookmarks: count,
      updatedBookmarks: count,
      boundRelations: count,
      skippedInvalidUrls: count,
    }),
    { ...sampleBookmarks, confirmed: true },
    {
      parsedTotal: 1,
      createdTags: 0,
      createdBookmarks: 1,
      updatedBookmarks: 0,
      boundRelations: 0,
      skippedInvalidUrls: 0,
    },
    transfer.importBookmarks,
  ),
  define(
    'bookmark',
    'read',
    'export_bookmarks',
    '导出书签',
    '将选定书签或当前账号书签的一页导出为浏览器 HTML、Excel 或 JSON。每页最多 50 条。Excel 内容须按 base64 解码后写入文件。JSON 和 Excel 包含描述与标签。',
    '把这几个轻笺书签导出成可以导入浏览器的 HTML。',
    {
      ids: z.array(id).min(1).max(50).optional(),
      afterId: id.optional(),
      format: z.enum(['html', 'xlsx', 'json']).optional(),
    },
    z.object({
      fileName: text,
      encoding: z.enum(['utf8', 'base64']),
      content: text,
      count,
      nextAfterId: id.nullable(),
    }),
    { ids: [exampleId], format: 'json' },
    { fileName: 'bookmarks.json', encoding: 'utf8', content: '[]', count: 0, nextAfterId: null },
    transfer.exportBookmarks,
    ['RESOURCE_NOT_FOUND'],
  ),
  define(
    'note', 'read', 'export_note', '导出笔记或查看导出范围',
    'scope 列出 rootNoteId 指定的笔记，includeDescendants=true 包含子页面，每页最多 50 篇。content 按 id 返回原格式文件名和正文，图片保留原引用。两种操作都用 nextOffset 续读。正文续读必须带同一 revision，版本冲突时从头重读该篇。',
    '把「项目记录」连同子页面按各自的原格式导出。',
    variantInput(
      { action: z.literal('scope'), rootNoteId: id, includeDescendants: z.boolean().optional(), offset },
      { action: z.literal('content'), id, offset: z.literal(0).optional() },
      { action: z.literal('content'), id, revision, offset },
    ),
    variantOutput(
      z.object({
        count,
        nextOffset: count.nullable(),
        items: z.array(z.object({ id, title: text, type: text, revision, url: text })),
      }),
      z.object({ id, revision, fileName: text, content: text, nextOffset: count.nullable() }),
    ),
    { action: 'scope', rootNoteId: exampleId, includeDescendants: true },
    {
      count: 1,
      nextOffset: null,
      items: [{ id: exampleId, title: '项目', type: 'markdown', revision: 1, url: exampleUrl }],
    },
    (input, grant) => input.action === 'scope' ? transfer.noteExportScope(input, grant) : transfer.exportNote(input, grant),
    ['RESOURCE_NOT_FOUND', 'NOTE_VERSION_CONFLICT'],
  ),
  define(
    'note',
    'create',
    'prepare_note_import',
    '创建笔记导入任务',
    '返回属于当前账号的任务和上传地址。向 uploadUrl 发 multipart POST，文件字段名为 files，使用同一个 LightNote Bearer。上传成功后调用 parse_note_import。重试复用 requestId。',
    '把我上传的 Word 文档导入轻笺笔记。',
    { requestId },
    z.object({
      id: taskId,
      status: text,
      uploadUrl: text,
      uploadBytes: count,
      maxFiles: count,
      extensions: z.array(text),
    }),
    { requestId: 'note-import-example' },
    {
      id: exampleId,
      status: 'uploading',
      uploadUrl: exampleUrl,
      uploadBytes: NOTE_IMPORT_LIMITS.uploadBytes,
      maxFiles: NOTE_IMPORT_LIMITS.documents,
      extensions: ['.md', '.docx'],
    },
    transfer.prepareNoteImport,
    importErrors,
  ),
  define(
    'note',
    'update',
    'parse_note_import',
    '解析待导入笔记',
    '将已上传的文件提交给站内导入解析任务。通过 get_note_import 查看解析状态和可导入条目。',
    '解析刚上传的笔记文件，让我看看待导入的标题。',
    { id: taskId },
    task,
    { id: exampleId },
    taskExample,
    transfer.parseNoteImport,
    importErrors,
  ),
  define(
    'note',
    'read',
    'get_note_import',
    '查看笔记导入任务',
    '查看解析、排队与导入结果，包括待导入条目、警告和已创建笔记的入口。',
    '轻笺收到我的文件了吗？现在导入到哪一步了？',
    { id: taskId },
    task,
    { id: exampleId },
    taskExample,
    transfer.readNoteImport,
    importErrors,
  ),
  define(
    'note',
    'create',
    'confirm_note_import',
    '确认导入选中的笔记',
    '用户确认后，将解析预览中明确选中的条目写入指定目录。目标在公开分享范围内时需回轻笺确认。',
    '导入这三篇解析完成的笔记到「项目资料」。',
    {
      id: taskId,
      parentId: id.nullable().optional(),
      items: z
        .array(z.strictObject({ id, title: text.trim().min(1).max(255) }))
        .min(1)
        .max(NOTE_IMPORT_LIMITS.documents),
      confirmed: z.literal(true),
    },
    task,
    { id: exampleId, items: [{ id: exampleId, title: '示例笔记' }], confirmed: true },
    taskExample,
    transfer.applyNoteImport,
    importErrors,
  ),
];
