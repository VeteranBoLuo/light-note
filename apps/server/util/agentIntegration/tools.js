import { noteReadFields } from '../services/resourceReadContract.js';
import { z } from 'zod';
import { NOTE_CONTENT_MAX_LENGTH } from '../contentLimits.js';
import { editOwnedBookmark } from '../services/bookmarkEditService.js';
import * as resources from './resources.js';
import { createFromTemplate } from './workflowResources.js';
import { bookmarkByUrl } from './additionalResources.js';
import * as cloud from './cloud.js';
import { define, variantInput, variantOutput } from './toolDefinition.js';
import { additionalAgentTools, defineTodoQuery } from './additionalTools.js';
import { transferAgentTools } from './transferTools.js';
import { workflowAgentTools, todoChecklist } from './workflowTools.js';
import { moreAgentTools } from './moreTools.js';

const id = z.string().min(1).max(128).describe('轻笺资料 ID，从查询结果获取。');
const cloudId = z.string().regex(resources.CLOUD_ID_PATTERN);
const cloudFileId = cloudId.describe('云空间文件 ID，从 query_cloud_files 获取。');
const cloudFolderId = cloudId.describe('云空间文件夹 ID，从 list_cloud_folders 获取。');
const requestId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,64}$/u)
  .describe('本次创建的唯一标识。网络重试时复用原值。');
const url = z.url().describe('用于打开资源的完整 URL。');
const isoDate = z.iso.datetime({ offset: true }).describe('包含时区的 ISO 8601 时间。');
const title = z.string().trim().min(1).max(255).describe('资料标题。');
const todoTitle = title.max(200);
const taskDescription = z.string().max(2000).describe('待办说明。空字符串清空。');
const priority = z.union([z.literal(0), z.literal(1), z.literal(2)]).describe('优先级，0 为低，1 为普通，2 为高。');
const todoStatus = z.enum(['pending', 'completed']).describe('pending 为未完成，completed 为已完成。');
const content = z.string().max(NOTE_CONTENT_MAX_LENGTH).describe('笔记正文。Markdown 或 HTML 取决于笔记原类型。');
const revision = z.number().int().min(1).describe('从读取笔记取得的版本号。');
const bookmarkUrl = z
  .url({ protocol: /^https?$/u })
  .max(255)
  .describe('HTTP 或 HTTPS 网址。');
const bookmarkDescription = z.string().max(255).describe('书签说明。空字符串清空。');
const tagIds = z.array(id).max(4).describe('属于当前账号的标签 ID，最多 4 个。空数组清空关联。');
const folderId = cloudFolderId.nullable().describe('文件夹 ID，从 list_cloud_folders 获取。null 表示未分类或根目录。');
const fileName = title.describe('完整文件名，包含扩展名。');
const fileType = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/iu)
  .describe('文件 MIME 类型。');
const fileSize = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).describe('文件字节数，受账号配额限制。');
const paging = {
  keyword: z.string().trim().max(200).optional().describe('搜索关键词，省略时列出资料。'),
  pageSize: z.number().int().min(1).max(30).optional().describe('每页数量，最多 30。'),
  offset: z.number().int().min(0).max(100_000).optional().describe('翻页时传上一页的 nextOffset。'),
};
const page = (item) =>
  z.object({
    items: z.array(item).describe('本页结果。'),
    nextOffset: z.number().int().nullable().describe('下一页从此位置开始。null 表示已到末页。'),
  });
const link = z.object({ id, url });
const todoTrashId = z.uuid().describe('本次待办回收的标识，从回收结果或 search_trash 取得。');
const trash = z.object({
  id,
  trashed: z.boolean().describe('是否已移入回收站。'),
  confirmationUrl: url.optional().describe('需要本人在轻笺确认时返回。'),
});
const trashResourceType = z
  .enum(resources.AGENT_TRASH_RESOURCE_TYPES)
  .describe('回收站资料类型，书签、笔记、云空间文件或待办。');
const trashItemId = z.string().trim().min(1).max(128).describe('从回收站查询结果取得的单项 ID，文件使用正整数 ID。');
const trashItem = z.object({
  id: trashItemId,
  resourceType: trashResourceType,
  trashId: todoTrashId.optional(),
  dueAt: isoDate.nullable().optional(),
  occurrenceDate: z.iso.date().nullable().optional(),
  name: z.string().describe('资料移入回收站时的名称。'),
  deletedAt: isoDate.nullable().describe('移入回收站时间，历史资料可能没有记录。'),
  batchCount: z.number().int().min(1).describe('恢复此条目会恢复的资料数，笔记可能包含同批次子页面。'),
});
const todo = z.object({
  id,
  title: z.string(),
  description: z.string(),
  status: todoStatus,
  priority,
  dueAt: isoDate.nullable().describe('截止时间，未设置时为 null。'),
  url,
  listId: id.nullable().optional(),
  tagIds: z.array(id).optional(),
  nextReminderAt: isoDate.nullable().optional(),
  reminderPausedUntil: isoDate.nullable().optional(),
  seriesId: id.nullable().optional(),
  checklist: z.array(z.object({ id: z.string(), text: z.string(), done: z.boolean() })).optional(),
});
const note = z.object({
  id,
  title: z.string(),
  type: z.string().describe('原有的笔记格式，编辑只支持 Markdown 和 HTML。'),
  revision,
  content: z.string().describe('笔记正文片段，每次最多 50,000 个字符。绘图笔记返回空正文。'),
  nextContentOffset: z
    .number()
    .int()
    .nullable()
    .describe('继续读取时传给 get_note 的 contentOffset。null 表示已读取完毕。'),
  url,
});
const bookmark = z.object({
  id,
  name: z.string(),
  url: z.string(),
  description: z.string(),
  tags: z.array(z.object({ id, name: z.string() })).describe('此书签关联的标签。'),
});
const file = z.object({
  id: cloudFileId,
  name: z.string(),
  mimeType: z.string(),
  sizeMb: z.number().describe('文件大小，单位为字节。sizeMb 是历史字段名。'),
  folderId,
  url,
  downloadUrl: url.describe('私有下载入口。GET 时附带当前 Bearer 令牌。'),
});
const folder = z.object({
  id: cloudFolderId,
  name: z.string(),
  parentId: folderId,
  path: z.string(),
  fileCount: z.number().int().describe('该目录直接包含的文件数。'),
  url,
});
const upload = z.object({
  uploadId: requestId,
  uploadUrl: url.describe('仅用于 PUT 文件内容的临时地址。'),
  headers: z.record(z.string(), z.string()).describe('上传时原样发送这些请求头。'),
  expiresAt: isoDate,
  fileName: z.string(),
  fileType: z.string(),
  fileSize,
});

const sampleId = '00000000-0000-4000-8000-000000000001';
const sampleTodoTrashId = '00000000-0000-4000-8000-000000000002';
const sampleRequest = 'sample-request-001';
const sampleRoot = 'https://example.invalid';
const sampleNote = {
  id: sampleId,
  title: '会议记录',
  type: 'markdown',
  revision: 2,
  content: '## 议题',
  nextContentOffset: null,
  url: sampleRoot + '/noteLibrary/demo',
};
const sampleTodo = {
  id: sampleId,
  title: '整理会议纪要',
  description: '',
  status: 'pending',
  priority: 1,
  dueAt: null,
  url: sampleRoot + '/inbox?tab=todo',
};
const sampleBookmark = {
  id: sampleId,
  name: '团队手册',
  url: sampleRoot + '/handbook',
  description: '项目资料',
  tags: [],
};
const sampleFile = {
  id: '24',
  name: '资料.pdf',
  mimeType: 'application/pdf',
  sizeMb: 1048576,
  folderId: '42',
  url: sampleRoot + '/cloudSpace?fileId=24',
  downloadUrl: sampleRoot + '/api/agent/v1/files/24/content',
};
const sampleFolder = {
  id: '42',
  name: '项目资料',
  parentId: null,
  path: '/项目资料',
  fileCount: 1,
  url: sampleRoot + '/cloudSpace?folderId=42',
};
const sampleDeadline = '2030-01-30T16:00:00Z';
const exampleLookup = { id: sampleId };
const exampleFile = { id: sampleFile.id };

export const AGENT_ERRORS = Object.freeze({
  NOTE_IMPORT_NOT_FOUND: '没有找到本账号的导入任务。',
  NOTE_IMPORT_STATE: '当前任务状态不允许这项导入操作。',
  NOTE_IMPORT_TASK_LIMIT: '未完成的笔记导入任务已达到上限。',
  NOTE_IMPORT_ALREADY_RUNNING: '已有导入任务正在处理，请稍后再试。',
  NOTE_IMPORT_SELECTION: '导入条目发生变化，请重新查看并选择。',
  NOTE_IMPORT_TARGET_FROZEN: '导入任务的目标位置已固定。',
  TAG_NAME_EXISTS: '已有同名标签。',
  TODO_PREVIEW_STALE: '待办或计划预览已变更，请重新预览。',
  TODO_REMINDER_REQUIRES_PLAN: '此待办需通过计划编辑或网页修改单次提醒。',
  DUPLICATE_GROUP_BLOCKED: '至少一条待回收书签仍有引用或网页存档。',
  DUPLICATE_TAG_LIMIT_EXCEEDED: '合并后将超过书签的标签数量上限。',
  TOOLBOX_WORKSPACE_UNAVAILABLE: '项目已完成或归档，不能新增资料。',
  TOOLBOX_WORKSPACE_RESOURCE_UNAVAILABLE: '部分资料已删除、无权访问或不可用。',
  TOOLBOX_ARTIFACT_NOT_SAVABLE: '该工坊成果不能保存为笔记。',
  TOOLBOX_IDEMPOTENCY_KEY_REUSED: '此请求标识已用于其他输入。重试原操作时使用相同的输入。',
  TOOLBOX_QUOTE_EXPIRED: '报价已过期，请重新获取报价并请用户确认。',
  INVALID_ARGUMENTS: '参数不符合工具定义。请检查必填字段、格式和长度。',
  RESOURCE_NOT_FOUND: '资源不存在或无法访问。',
  TRASH_ITEM_NOT_FOUND: '当前回收站中找不到这条资料，可能已恢复或移除。',
  NOTE_TREE_RESTORE_CONFLICT: '笔记的恢复范围已变化，请重新查询回收站。',
  TODO_BATCH_STATUS_CONFLICT: '部分待办不存在、无法修改或已经是目标状态，整批未更改。',
  TODO_COMPLETED_READ_ONLY: '请重新打开已完成的待办，再编辑这条待办。',
  NOTE_VERSION_CONFLICT: '笔记已被修改，请重新读取后再编辑。',
  INVALID_NOTE_TYPE: '此操作仅支持文字笔记。',
  BOOKMARK_NAME_EXISTS: '已有同名书签。',
  DUPLICATE_BOOKMARK_URL: '此网址已收藏。',
  INVALID_TAGS: '包含无效或不可访问的标签。',
  FOLDER_NOT_FOUND: '目标文件夹不存在或无法访问。',
  FOLDER_NAME_EXISTS: '同一层已有同名文件夹。',
  FOLDER_DEPTH_EXCEEDED: '文件夹最多支持 8 层。',
  FOLDER_MOVE_CYCLE: '不能将文件夹移动到自身或其子目录。',
  UPLOAD_REQUEST_CONFLICT: '此 requestId 已用于另一项上传。',
  UPLOAD_RECEIPT_EXPIRED: '上传准备记录已失效，请重新准备上传。',
  UPLOAD_NOT_READY: '请先将文件上传成功，再确认入库。',
  STORAGE_QUOTA_EXCEEDED: '云空间剩余容量不足。',
  FILE_NAME_CONFLICT: '已有同名文件。',
  CLOUD_TEXT_EDIT_CONFLICT: '文件已变更，请重新读取后再修改。',
  CLOUD_TEXT_EDIT_FORMAT: '此文件格式不支持文本编辑。',
  CLOUD_TEXT_EDIT_SIZE: '文件内容超过文本编辑上限。',
  CLOUD_TEXT_EDIT_ENCODING: '只支持 UTF-8 文本。',
  CLOUD_TEXT_EDIT_LINE_ENDINGS: '此文件的换行格式不一致，请先在轻笺查看。',
  NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED: '此操作将扩大笔记的公开分享范围，请在轻笺确认。',
  NOTE_TREE_CYCLE: '不能把笔记移入自身或子页面。',
  NOTE_TREE_DEPTH_EXCEEDED: '已超过笔记目录深度上限。',
  TODO_LIST_NOT_FOUND: '待办清单不存在或无法访问。',
  TODO_SERIES_ENDED: '该重复计划已经结束，无法恢复。',
  TODO_NOT_SERIES_INSTANCE: '只能跳过重复计划中的指定实例。',
  TODO_INSTANCE_NOT_PENDING: '只有未完成的待办实例可以跳过。',
  TODO_IDEMPOTENCY_CONFLICT: '该 requestId 已绑定其他参数。请先核对原操作，仅对独立的新操作使用新编号。',
  TODO_IDEMPOTENCY_PROCESSING: '该操作正在处理，请稍后用同一 requestId 重试。',
  TODO_RECEIPT_UNVERIFIED: '无法核实原待办的创建结果，请先核对待办，勿换号补建。',
  PAGE_CURSOR_INVALID: '分页位置无效或已过期。丢弃已有分页结果，按原条件从第一页重新查询。',
  DUPLICATE_GROUP_CHANGED: '重复书签组已变化，请重新查询。',
  TOOL_UNAVAILABLE: '工具暂时无法完成此操作，请稍后再试。',
});

const actionLabels = { read: '查询', create: '新建', update: '修改', delete: '删除', restore: '恢复' };

const batchItems = (fields) => z.array(z.strictObject(fields)).min(1).max(50)
  .refine((items) => new Set(items.map(({ id }) => id)).size === items.length, '同一批次的 ID 须唯一。');
const batchResult = z.object({
  items: z.array(z.union([
    z.object({ id, ok: z.literal(true) }),
    z.object({ id, ok: z.literal(false), code: z.enum(['RESOURCE_NOT_FOUND', 'FOLDER_NOT_FOUND', 'TOOL_UNAVAILABLE']) }),
  ])),
});

// Each item is independently committed. Only public error codes leave the adapter.
async function runBatch(items, apply) {
  const results = [];
  for (const item of items) {
    try {
      await apply(item);
      results.push({ id: item.id, ok: true });
    } catch (error) {
      const missing = ['RESOURCE_NOT_FOUND', 'BOOKMARK_NOT_FOUND', 'FILE_NOT_FOUND'].includes(error.code);
      let code = 'TOOL_UNAVAILABLE';
      if (missing || error.status === 404) code = 'RESOURCE_NOT_FOUND';
      if (error.code === 'FOLDER_NOT_FOUND') code = 'FOLDER_NOT_FOUND';
      results.push({ id: item.id, ok: false, code });
    }
  }
  return { items: results };
}

const patch = (schema) => Object.fromEntries(Object.entries(schema).map(([name, field]) => [name, field.optional()]));
const todoPatch = patch({ title: todoTitle, description: taskDescription, priority });
const tagNames = z
  .array(z.string().trim().min(1).max(255))
  .max(4)
  .describe('仅按当前账号已有的顶级标签名称匹配。子标签或重名标签请使用 tagIds。两者二选一，空数组清空关联。');
const bookmarkPatch = patch({ name: title, url: bookmarkUrl, description: bookmarkDescription, tagIds, tagNames });

export const AGENT_TOOLS = Object.freeze(
  Object.fromEntries([
    define(
      'connection',
      'read',
      'whoami',
      '核对接入账号',
      '核对授权所属账号、到期时间和开放工具。',
      '帮我核对已经接入的轻笺账号。',
      { includePermissions: z.boolean().optional().describe('传 true 同时返回全部授权工具名。') },
      z.object({
        accountId: id,
        displayName: z.string(),
        expiresAt: isoDate.nullable().describe('到期时间。null 表示有效至用户撤销。'),
        toolCount: z.number().int().nonnegative(),
        permissions: z.array(z.string()).optional(),
      }),
      {},
      {
        accountId: sampleId,
        displayName: '示例用户',
        expiresAt: sampleDeadline,
        toolCount: 2,
      },
      ({ includePermissions }, grant) => ({
        accountId: grant.userId,
        displayName: grant.name,
        expiresAt: grant.expiresAt,
        toolCount: grant.tools.length,
        ...(includePermissions ? { permissions: grant.tools } : {}),
      }),
    ),
    defineTodoQuery(todo),
    define(
      'todo',
      'create',
      'create_todo',
      '新建待办',
      '新建单次待办。指定清单时直接传 listId，省略则不归类。截止和首次站内提醒可独立设置，remindAt 必须带时区。重试沿用原 requestId 和参数。',
      '在轻笺加一条待办，今天下午两点提醒我整理会议纪要。',
      {
        ...todoPatch, title: todoTitle, dueAt: isoDate.optional(), remindAt: isoDate.optional(), requestId,
        listId: z.string().trim().min(1).max(64).optional().describe('本人待办清单 ID。'),
      },
      todo.extend({
        createdListId: id.nullable().optional().describe('仅归属已变化时返回原目标，listId 为当前归属。'),
      }),
      { title: sampleTodo.title, requestId: sampleRequest },
      sampleTodo,
      resources.newTodo,
      ['TODO_LIST_NOT_FOUND', 'TODO_IDEMPOTENCY_CONFLICT', 'TODO_IDEMPOTENCY_PROCESSING', 'TODO_RECEIPT_UNVERIFIED', 'RESOURCE_NOT_FOUND'],
    ),
    define(
      'todo',
      'update',
      'update_todo',
      '编辑待办',
      '修改一条待办实例的标题、说明、优先级、清单、标签或子任务，所有修改一起生效。省略字段保留，listId 为 null 移出清单。tagIds 和 checklist 整体替换，空数组清空；追加前用 query_todos 的 detail 读取并保留现有项。',
      '把轻笺里「整理会议纪要」的优先级改为高。',
      { id, ...todoPatch, listId: id.max(64).nullable().optional(), tagIds: tagIds.optional(), checklist: todoChecklist.optional() },
      todo,
      { ...exampleLookup, priority: 2 },
      { ...sampleTodo, priority: 2 },
      resources.editTodo,
      ['RESOURCE_NOT_FOUND', 'TODO_COMPLETED_READ_ONLY', 'TODO_LIST_NOT_FOUND', 'INVALID_TAGS'],
    ),
    define(
      'todo', 'update', 'set_todo_status', '完成或重新打开待办',
      '用 ids 指定待办实例。单条返回当前待办；多条须先确认后传 confirmed=true，最多 30 条，任一条不可修改则整批回滚。',
      '把选中的这几条待办标为完成。',
      variantInput(
        { ids: z.array(id).length(1), status: todoStatus, confirmed: z.literal(true).optional() },
        { ids: z.array(id).min(2).max(30), status: todoStatus, confirmed: z.literal(true) },
      ),
      z.object({ ids: z.array(id), affected: z.number().int().nonnegative(), item: todo.optional() }),
      { ids: [sampleTodo.id], status: 'completed' },
      { ids: [sampleTodo.id], affected: 1, item: { ...sampleTodo, status: 'completed' } },
      resources.changeTodoStatus,
      ['RESOURCE_NOT_FOUND', 'TODO_BATCH_STATUS_CONFLICT'],
    ),
    define(
      'note',
      'read',
      'get_note',
      '查看笔记',
      '读取笔记和版本号。按 nextContentOffset 继续读取，直至取得完整正文。',
      '打开轻笺里的「会议记录」。',
      noteReadFields,
      note,
      exampleLookup,
      sampleNote,
      resources.getNote,
      ['RESOURCE_NOT_FOUND'],
    ),
    define(
      'note', 'create', 'create_note', '新建笔记',
      '创建 Markdown 笔记，或传 templateId 复制模板格式与正文。parentId 指定父笔记。普通笔记用 markdown，模板正文覆盖用 content。重试复用 requestId。',
      '用周报模板在工作笔记下新建一篇。',
      variantInput(
        { title, markdown: content.optional(), parentId: id.nullable().optional(), requestId },
        { templateId: id, title: title.optional(), content: content.optional(), parentId: id.nullable().optional(), requestId },
      ),
      variantOutput(note, link.extend({ title, revision })),
      { title: sampleNote.title, markdown: sampleNote.content, requestId: sampleRequest },
      { ...sampleNote, revision: 1 },
      (input, grant) => input.templateId ? createFromTemplate(input, grant) : resources.newNote(input, grant),
      ['RESOURCE_NOT_FOUND', 'NOTE_VERSION_CONFLICT', 'INVALID_NOTE_TYPE', 'NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED',
        'NOTE_TREE_CYCLE', 'NOTE_TREE_DEPTH_EXCEEDED'],
    ),
    define(
      'note',
      'update',
      'update_note',
      '编辑笔记',
      'rename 改标题，replace 替换完整正文并可改标题，append 在 Markdown 末尾另起一段，服务端自动插入分隔空行。均须传入当前 revision。',
      '把轻笺里的「会议记录」改名为「周会会议记录」。',
      variantInput(
        { action: z.literal('rename'), id, revision, title },
        { action: z.literal('replace'), id, revision, content, title: title.optional() },
        {
          action: z.literal('append'), id, revision,
          markdown: content.min(1).describe('只传要追加的 Markdown 原文，原样保留用户指定的空白。段落之间的分隔空行由服务端添加。'),
        },
      ),
      variantOutput(note, link.extend({ title: z.string(), revision })),
      { ...exampleLookup, action: 'rename', revision: 2, title: '周会会议记录' },
      { ...sampleNote, revision: 3, title: '周会会议记录' },
      (input, grant) => input.action === 'append' ? resources.appendNote(input, grant) : resources.editNote(input, grant),
      ['RESOURCE_NOT_FOUND', 'NOTE_VERSION_CONFLICT', 'INVALID_NOTE_TYPE'],
    ),
    define(
      'cloud', 'read', 'get_cloud_file', '查看文件与下载', '读取文件详情，返回需要 Bearer 令牌的下载入口。',
      '打开轻笺云空间的文件。', { id: cloudFileId }, file, { id: sampleFile.id }, sampleFile,
      cloud.getCloudFile, ['RESOURCE_NOT_FOUND'],
    ),
    define(
      'cloud', 'create', 'upload_cloud_file', '上传云文件或取消上传',
      'prepare 准备上传，重试复用 requestId。将文件 PUT 到返回的 uploadUrl，只发送返回的 headers。PUT 成功后用同一 uploadId 调用 complete 入库，重复确认返回同一文件。cancel 取消未入库的上传，已入库时返回 alreadyConfirmed。',
      '把这个 PDF 上传到轻笺云空间。',
      variantInput(
        { action: z.literal('prepare'), requestId, fileName, fileType, fileSize },
        { action: z.literal('complete'), uploadId: requestId, folderId: folderId.optional() },
        { action: z.literal('cancel'), uploadId: requestId },
      ),
      variantOutput(upload, file, z.object({ uploadId: requestId, cancelled: z.boolean(), alreadyConfirmed: z.boolean() })),
      { action: 'prepare', requestId: sampleRequest, fileName: sampleFile.name, fileType: sampleFile.mimeType, fileSize: 1048576 },
      {
        uploadId: sampleRequest,
        uploadUrl: sampleRoot + '/upload',
        headers: { 'Content-Type': 'application/pdf' },
        expiresAt: sampleDeadline,
        fileName: sampleFile.name,
        fileType: sampleFile.mimeType,
        fileSize: 1048576,
      },
      ({ action, ...input }, grant) => {
        if (action === 'prepare') return cloud.prepareUpload(input, grant);
        if (action === 'complete') return cloud.completeUpload(input, grant);
        return cloud.cancelUpload(input, grant);
      },
      ['UPLOAD_REQUEST_CONFLICT', 'UPLOAD_RECEIPT_EXPIRED', 'UPLOAD_NOT_READY', 'STORAGE_QUOTA_EXCEEDED', 'FOLDER_NOT_FOUND'],
    ),
    define(
      'cloud', 'update', 'organize_cloud_item', '移动或重命名云文件及文件夹',
      'type 选 file 或 folder。rename 传完整新名称 name；move 传目标目录 targetFolderId，null 表示根目录或未分类。批量移动文件用 move_files，每项单独指定目录，最多 50 项。按返回结果重试失败项。',
      '把这个文件夹移到工作目录。',
      variantInput(
        { type: z.enum(['file', 'folder']), action: z.literal('rename'), id: cloudId, name: fileName },
        { type: z.enum(['file', 'folder']), action: z.literal('move'), id: cloudId, targetFolderId: folderId },
        { action: z.literal('move_files'), items: batchItems({ id: cloudFileId, targetFolderId: folderId }) },
      ),
      variantOutput(file, link, batchResult),
      { type: 'file', action: 'rename', ...exampleFile, name: '调研资料.pdf' },
      { ...sampleFile, name: '调研资料.pdf' },
      ({ type, action, id, name, targetFolderId, items }, grant) => {
        if (action === 'move_files') {
          return runBatch(items, (item) => cloud.relocateOwnedFile({ id: item.id, folderId: item.targetFolderId }, grant));
        }
        if (action === 'rename') {
          return type === 'file' ? cloud.renameFile({ id, name }, grant) : cloud.renameFolder({ id, name }, grant);
        }
        return type === 'file'
          ? cloud.moveFile({ id, folderId: targetFolderId }, grant)
          : cloud.moveFolder({ id, parentId: targetFolderId }, grant);
      },
      ['RESOURCE_NOT_FOUND', 'FILE_NAME_CONFLICT', 'FOLDER_NOT_FOUND', 'FOLDER_NAME_EXISTS',
        'FOLDER_MOVE_CYCLE', 'FOLDER_DEPTH_EXCEEDED'],
    ),
    define(
      'cloud',
      'read',
      'list_cloud_folders',
      '浏览文件夹',
      '按关键词或父级目录查看云空间文件夹。只传 pageSize: -1 可一次读取本人的完整目录树。',
      '看看轻笺云空间里「项目资料」下有哪些文件夹。',
      {
        ...paging,
        pageSize: z.union([z.literal(-1), z.number().int().min(1).max(30)]).optional()
          .describe('每页 1–30 个，默认 20。传 -1 返回全部匹配目录，此时 offset 须省略或为 0。'),
        parentId: folderId.optional().describe('父文件夹 ID。省略则不限层级，传 null 只列出根目录下的文件夹。'),
      },
      page(folder),
      { keyword: '项目' },
      { items: [sampleFolder], nextOffset: null },
      cloud.listFolders,
      ['FOLDER_NOT_FOUND'],
    ),
    define(
      'cloud',
      'create',
      'create_cloud_folder',
      '新建文件夹',
      '在云空间根目录或指定父级新建文件夹，同层目录名称唯一。',
      '在轻笺云空间新建「项目资料」文件夹。',
      { name: title, parentId: folderId.optional(), requestId },
      link,
      { name: sampleFolder.name, requestId: sampleRequest },
      { id: '42', url: sampleFolder.url },
      cloud.newFolder,
      ['FOLDER_NOT_FOUND', 'FOLDER_NAME_EXISTS', 'FOLDER_DEPTH_EXCEEDED'],
    ),
    define(
      'bookmark', 'read', 'get_bookmark', '按 ID 或网址查询书签',
      '传 id 获取一条书签的详情，或传完整 HTTP(S) url 查找精确匹配的书签（最多 30 条）。两者选一。',
      '这个网址我收藏过了吗？',
      variantInput({ id }, { url: bookmarkUrl }),
      variantOutput(bookmark, z.object({ items: z.array(z.object({ id, name: z.string(), url: z.string() })) })),
      { id: sampleBookmark.id }, sampleBookmark,
      (input, grant) => input.url ? bookmarkByUrl(input, grant) : resources.getBookmark(input, grant),
      ['RESOURCE_NOT_FOUND'],
    ),
    define(
      'bookmark',
      'create',
      'create_bookmark',
      '新建书签',
      '收藏指定 HTTP 或 HTTPS 网页，可关联已有标签。',
      '把这个网页收藏到轻笺，名称叫「团队手册」。',
      { ...bookmarkPatch, name: title, url: bookmarkUrl, requestId },
      bookmark,
      { requestId: sampleRequest, name: sampleBookmark.name, url: sampleBookmark.url },
      sampleBookmark,
      resources.newBookmark,
      ['DUPLICATE_BOOKMARK_URL', 'BOOKMARK_NAME_EXISTS', 'INVALID_TAGS'],
    ),
    define(
      'bookmark',
      'update',
      'update_bookmark',
      '编辑书签',
      '修改指定书签的名称、网址、说明或标签，只修改传入的字段。多条描述用 set_descriptions，每项指定 id 和 description，最多 50 项；按返回结果重试失败项。',
      '把轻笺里的「团队手册」改名为「团队操作手册」。',
      variantInput(
        { id, ...bookmarkPatch },
        { action: z.literal('set_descriptions'), items: batchItems({ id, description: bookmarkDescription }) },
      ),
      variantOutput(bookmark, batchResult),
      { id: sampleId, name: '团队操作手册' },
      { ...sampleBookmark, name: '团队操作手册' },
      (input, grant) => input.action === 'set_descriptions'
        ? runBatch(input.items, ({ id, description }) =>
          editOwnedBookmark({ userId: grant.userId, id, input: { description } }))
        : resources.editBookmark(input, grant),
      ['RESOURCE_NOT_FOUND', 'DUPLICATE_BOOKMARK_URL', 'BOOKMARK_NAME_EXISTS', 'INVALID_TAGS'],
    ),
    define(
      'trash', 'delete', 'trash_resource', '移入回收站',
      '按 resourceType 和 id 回收一项书签、笔记、文件或待办。含子页面的笔记返回页面确认链接，重复待办仅回收指定实例。',
      '把指定的轻笺待办移入回收站。',
      variantInput(
        { resourceType: z.literal('file'), id: cloudFileId },
        { resourceType: z.enum(['bookmark', 'note', 'todo']), id: trashItemId },
      ),
      trash.extend({ resourceType: trashResourceType, trashId: todoTrashId.optional() }),
      { resourceType: 'todo', id: sampleTodo.id },
      { resourceType: 'todo', id: sampleTodo.id, trashed: true, trashId: sampleTodoTrashId },
      async (input, grant) => {
        const result = input.resourceType === 'file' ? await cloud.trashFile(input, grant) : await resources.trashResource(input, grant);
        return { ...result, resourceType: input.resourceType };
      },
      ['RESOURCE_NOT_FOUND'],
    ),
    define(
      'trash',
      'read',
      'search_trash',
      '搜索回收站',
      '搜索本人回收站，省略 resourceType 同时查询书签、笔记、云文件和待办。返回回收时间和批次数量，待办还返回恢复所需的 trashId。',
      '帮我找一下轻笺回收站里的「会议记录」。',
      {
        resourceType: trashResourceType.optional(),
        keyword: paging.keyword,
        pageSize: paging.pageSize,
        cursor: z.string().min(1).max(2048).optional().describe('沿用上一页的 nextCursor，保持搜索条件一致。'),
      },
      z.object({
        items: z.array(trashItem).describe('本页的回收站条目。'),
        nextCursor: z.string().nullable().describe('用于读取下一页。null 表示已经到末页。'),
      }),
      { resourceType: 'note', keyword: '会议记录', pageSize: 10 },
      {
        items: [
          { id: sampleId, name: sampleNote.title, resourceType: 'note', deletedAt: sampleDeadline, batchCount: 1 },
        ],
        nextCursor: null,
      },
      resources.searchTrash,
    ),
    define(
      'trash',
      'restore',
      'restore_trash_item',
      '恢复回收站条目',
      '按 resourceType 和 id 恢复一个条目。笔记会恢复同批次子页面；待办须同时传本次 trashId，仅恢复该实例。',
      '把轻笺回收站里的「会议记录」恢复回来。',
      variantInput(
        { resourceType: z.literal('file'), id: cloudFileId },
        { resourceType: z.enum(['note', 'bookmark']), id: trashItemId },
        { resourceType: z.literal('todo'), id: trashItemId, trashId: todoTrashId },
      ),
      z.object({
        id: trashItemId,
        resourceType: trashResourceType,
        restoredCount: z.number().int().min(1).describe('实际恢复的资料数量。'),
        rerootedCount: z.number().int().min(0).describe('因原父页面不可用等原因恢复到笔记根目录的页面数量。'),
      }),
      { resourceType: 'note', id: sampleId },
      { resourceType: 'note', id: sampleId, restoredCount: 1, rerootedCount: 0 },
      resources.restoreTrashItem,
      ['TRASH_ITEM_NOT_FOUND', 'NOTE_TREE_RESTORE_CONFLICT'],
    ),
    ...additionalAgentTools,
    ...transferAgentTools,
    ...workflowAgentTools,
    ...moreAgentTools,
  ]),
);

export const AGENT_TOOL_NAMES = Object.freeze(Object.keys(AGENT_TOOLS));

function summary(tool) {
  return {
    name: tool.name,
    group: tool.group,
    action: tool.action,
    title: tool.title,
    description: tool.description,
    examplePrompt: tool.examplePrompt,
    scope: actionLabels[tool.action],
  };
}

export const agentCatalog = () => Object.values(AGENT_TOOLS).map(summary);

export function toolContract(name) {
  if (!Object.hasOwn(AGENT_TOOLS, name)) return null;
  const tool = AGENT_TOOLS[name];
  return {
    ...summary(tool),
    permission: 'lightnote_mcp_grant',
    inputSchema: z.toJSONSchema(tool.input),
    outputSchema: z.toJSONSchema(tool.output),
    exampleInput: tool.exampleInput,
    exampleOutput: tool.exampleOutput,
    errors: ['INVALID_ARGUMENTS', ...tool.errors, 'TOOL_UNAVAILABLE'].map((code) => ({
      code,
      message: AGENT_ERRORS[code],
    })),
  };
}
