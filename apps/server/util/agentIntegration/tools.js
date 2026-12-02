import { z } from 'zod';
import { NOTE_CONTENT_MAX_LENGTH } from '../contentLimits.js';
import * as resources from './resources.js';
import * as cloud from './cloud.js';
import { define } from './toolDefinition.js';
import { additionalAgentTools } from './additionalTools.js';
import { transferAgentTools } from './transferTools.js';
import { workflowAgentTools } from './workflowTools.js';
import { moreAgentTools } from './moreTools.js';

const id = z.string().min(1).max(128).describe('轻笺资料 ID，从查询结果获取。');
const cloudId = z.string().regex(resources.CLOUD_ID_PATTERN);
const cloudFileId = cloudId.describe('云空间文件 ID，从 search_files 或 list_cloud_files 获取。');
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
  limit: z.number().int().min(1).max(30).optional().describe('每页数量，最多 30。'),
  offset: z.number().int().min(0).max(100_000).optional().describe('翻页时传上一页的 nextOffset。'),
};
const found = z.object({ id, title: z.string(), description: z.string(), url: z.string() });
const page = (item) =>
  z.object({
    items: z.array(item).describe('本页结果。'),
    nextOffset: z.number().int().nullable().describe('下一页从此位置开始。null 表示已到末页。'),
  });
const searchResult = page(found);
const link = z.object({ id, url });
const trash = z.object({
  id,
  trashed: z.boolean().describe('是否已移入回收站。'),
  confirmationUrl: url.optional().describe('需要本人在轻笺确认时返回。'),
});
const trashResourceType = z
  .enum(resources.AGENT_TRASH_RESOURCE_TYPES)
  .describe('回收站资料类型，书签、笔记或云空间文件。');
const trashItemId = z.string().trim().min(1).max(128).describe('从回收站查询结果取得的单项 ID，文件使用正整数 ID。');
const trashItem = z.object({
  id: trashItemId,
  resourceType: trashResourceType,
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
  nextReminderAt: isoDate.nullable().optional(),
  seriesId: id.nullable().optional(),
  checklist: z.array(z.object({ id: z.string(), text: z.string(), done: z.boolean() })).optional(),
});
const todoTrashId = z.uuid().describe('本次待办回收的标识，从回收结果或已回收待办的搜索结果取得。');
const trashedTodo = z.object({
  id,
  title: z.string(),
  trashId: todoTrashId,
  deletedAt: isoDate.describe('本次回收时间。'),
  dueAt: isoDate.nullable().describe('该待办实例的截止时间。'),
  occurrenceDate: z.iso.date().nullable().describe('重复待办的实例日期，用于区分同名实例。'),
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
const exampleFolder = { id: sampleFolder.id };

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
  TODO_IDEMPOTENCY_CONFLICT: '同一 requestId 所对应的操作已变化，请使用新的 requestId。',
  TODO_IDEMPOTENCY_PROCESSING: '该操作正在处理，请稍后用同一 requestId 重试。',
  DUPLICATE_GROUP_CHANGED: '重复书签组已变化，请重新查询。',
  TOOL_UNAVAILABLE: '工具暂时无法完成此操作，请稍后再试。',
});

const actionLabels = { read: '查询', create: '新建', update: '修改', delete: '删除', restore: '恢复' };

function search(
  group,
  name,
  noun,
  sample,
  run,
  extraFields = {},
  extraErrors = [],
  description = `搜索自己轻笺中的${noun}，返回摘要和轻笺资料 ID。`,
) {
  return define(
    group,
    'read',
    name,
    '搜索' + noun,
    description,
    '在轻笺找一下和「会议」有关的' + noun + '。',
    { ...paging, ...extraFields },
    searchResult,
    { keyword: '会议', limit: 10 },
    {
      items: [{ id: sample.id, title: sample.title || sample.name, description: '搜索摘要', url: sample.url }],
      nextOffset: null,
    },
    run,
    extraErrors,
  );
}

function lookup(group, name, noun, sample, run, identifier = id) {
  const description =
    group === 'cloud' ? '读取文件详情，返回需要 Bearer 令牌的下载入口。' : '按资料 ID 读取指定' + noun + '。';
  return define(
    group,
    'read',
    name,
    '查看' + noun,
    description,
    '打开轻笺里的「' + (sample.title || sample.name) + '」。',
    { id: identifier },
    { todo, note, bookmark, cloud: file }[group],
    { id: sample.id },
    sample,
    run,
    ['RESOURCE_NOT_FOUND'],
  );
}

function trashEntry(group, name, noun, identifier, example, run, detail = '') {
  return define(
    group,
    'delete',
    name,
    '回收' + noun,
    '将一条明确指定的' + noun + '移入回收站。' + detail,
    '把轻笺里的「' + (example.title || example.name) + '」移入回收站。',
    { id: identifier },
    trash,
    { id: example.id },
    { id: example.id, trashed: true },
    run,
    ['RESOURCE_NOT_FOUND'],
  );
}

const patch = (schema) => Object.fromEntries(Object.entries(schema).map(([name, field]) => [name, field.optional()]));
const todoPatch = patch({ title: todoTitle, description: taskDescription, priority });
const tagNames = z
  .array(z.string().trim().min(1).max(255))
  .max(4)
  .describe('当前账号已有的标签名称。与 tagIds 二选一，空数组清空关联。');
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
      {},
      z.object({
        accountId: id,
        displayName: z.string(),
        expiresAt: isoDate.nullable().describe('到期时间。null 表示有效至用户撤销。'),
        permissions: z.array(z.string()),
      }),
      {},
      {
        accountId: sampleId,
        displayName: '示例用户',
        expiresAt: sampleDeadline,
        permissions: ['whoami', 'create_note'],
      },
      (_input, grant) => ({
        accountId: grant.userId,
        displayName: grant.name,
        expiresAt: grant.expiresAt,
        permissions: grant.tools,
      }),
    ),
    search('todo', 'search_todos', '待办', sampleTodo, resources.searchResources('todo')),
    lookup('todo', 'get_todo', '待办', sampleTodo, resources.getTodo),
    define(
      'todo',
      'create',
      'create_todo',
      '新建待办',
      '新建单次待办，截止时间和首次站内提醒时间可独立设置。remindAt 必须带时区偏移。',
      '在轻笺加一条待办，今天下午两点提醒我整理会议纪要。',
      { ...todoPatch, title: todoTitle, dueAt: isoDate.optional(), remindAt: isoDate.optional(), requestId },
      todo,
      { title: sampleTodo.title, requestId: sampleRequest },
      sampleTodo,
      resources.newTodo,
    ),
    define(
      'todo',
      'update',
      'update_todo',
      '编辑待办',
      '修改指定待办或重复任务的指定实例的标题、说明或优先级。',
      '把轻笺里「整理会议纪要」的优先级改为高。',
      { id, ...todoPatch },
      todo,
      { ...exampleLookup, priority: 2 },
      { ...sampleTodo, priority: 2 },
      resources.editTodo,
      ['RESOURCE_NOT_FOUND', 'TODO_COMPLETED_READ_ONLY'],
    ),
    define(
      'todo',
      'update',
      'set_todo_status',
      '完成或重新打开',
      '将指定实例标为完成，或重新打开它。',
      '把轻笺里的「整理会议纪要」标为完成。',
      { id, status: todoStatus },
      todo,
      { ...exampleLookup, status: 'completed' },
      { ...sampleTodo, status: 'completed' },
      resources.changeTodoStatus,
      ['RESOURCE_NOT_FOUND'],
    ),
    define(
      'todo',
      'delete',
      'trash_todo',
      '回收待办',
      '回收用户明确指定的一条待办并返回本次回收标识。重复待办只影响指定实例。',
      '把轻笺里的「整理会议纪要」移入回收站。',
      { id },
      trash.extend({ trashId: todoTrashId }),
      { id: sampleTodo.id },
      { id: sampleTodo.id, trashed: true, trashId: sampleTodoTrashId },
      resources.trashTodo,
      ['RESOURCE_NOT_FOUND'],
    ),
    search('note', 'search_notes', '笔记', sampleNote, resources.searchResources('note')),
    define(
      'note',
      'read',
      'get_note',
      '查看笔记',
      '读取笔记和版本号。按 nextContentOffset 继续读取，直至取得完整正文。',
      '打开轻笺里的「会议记录」。',
      {
        id,
        contentOffset: z
          .number()
          .int()
          .min(0)
          .max(NOTE_CONTENT_MAX_LENGTH)
          .optional()
          .describe('正文起始位置，默认从头读取。'),
      },
      note,
      exampleLookup,
      sampleNote,
      resources.getNote,
      ['RESOURCE_NOT_FOUND'],
    ),
    define(
      'note',
      'create',
      'create_note',
      '新建笔记',
      '创建一篇新的 Markdown 笔记。',
      '把这段会议记录保存到轻笺。',
      { title, markdown: content.optional().describe('Markdown 正文。'), requestId },
      note,
      { title: sampleNote.title, markdown: sampleNote.content, requestId: sampleRequest },
      { ...sampleNote, revision: 1 },
      resources.newNote,
    ),
    define(
      'note',
      'update',
      'update_note',
      '编辑笔记',
      '保留原有文字格式，使用当前版本号修改标题或正文。提供正文时替换整篇正文。',
      '把轻笺里的「会议记录」改名为「周会会议记录」。',
      { id, revision, title: title.optional(), content: content.optional() },
      note,
      { ...exampleLookup, revision: 2, title: '周会会议记录' },
      { ...sampleNote, revision: 3, title: '周会会议记录' },
      resources.editNote,
      ['RESOURCE_NOT_FOUND', 'NOTE_VERSION_CONFLICT', 'INVALID_NOTE_TYPE'],
    ),
    trashEntry(
      'note',
      'trash_note',
      '笔记',
      id,
      sampleNote,
      resources.trashResource('note'),
      '含子页面时须到轻笺确认。',
    ),
    search(
      'cloud',
      'search_files',
      '云空间文件',
      sampleFile,
      resources.searchResources('file'),
      {
        folderId: folderId.optional().describe('文件夹 ID，从 list_cloud_folders 获取。省略则搜索全部文件，传 null 只搜未分类文件。'),
      },
      ['FOLDER_NOT_FOUND'],
      '按文件名、文件类型、所在目录名或标签关键词查找本人云空间文件，返回摘要和文件 ID。需要查子目录、筛选 MIME 或按大小排序时，用 list_cloud_files。',
    ),
    lookup('cloud', 'get_cloud_file', '文件与下载', sampleFile, cloud.getCloudFile, cloudFileId),
    define(
      'cloud',
      'create',
      'prepare_cloud_upload',
      '准备上传文件',
      '准备上传，返回供 PUT 使用的临时 URL 和请求头。PUT 时只发送此处的请求头。',
      '把这个 PDF 上传到轻笺云空间。',
      { requestId, fileName, fileType, fileSize },
      upload,
      { requestId: sampleRequest, fileName: sampleFile.name, fileType: sampleFile.mimeType, fileSize: 1048576 },
      {
        uploadId: sampleRequest,
        uploadUrl: sampleRoot + '/upload',
        headers: { 'Content-Type': 'application/pdf' },
        expiresAt: sampleDeadline,
        fileName: sampleFile.name,
        fileType: sampleFile.mimeType,
        fileSize: 1048576,
      },
      cloud.prepareUpload,
      ['STORAGE_QUOTA_EXCEEDED', 'UPLOAD_REQUEST_CONFLICT'],
    ),
    define(
      'cloud',
      'create',
      'complete_cloud_upload',
      '确认上传入库',
      'PUT 成功后，用 uploadId 将已传输的文件保存到云空间。',
      '把刚上传的文件放进轻笺云空间的「项目资料」。',
      { uploadId: requestId, folderId: folderId.optional() },
      file,
      { uploadId: sampleRequest, folderId: '42' },
      sampleFile,
      cloud.completeUpload,
      ['UPLOAD_RECEIPT_EXPIRED', 'UPLOAD_NOT_READY', 'STORAGE_QUOTA_EXCEEDED', 'FOLDER_NOT_FOUND'],
    ),
    define(
      'cloud',
      'update',
      'rename_cloud_file',
      '重命名文件',
      '修改指定文件的完整名称。',
      '把云空间的「资料.pdf」改名为「调研资料.pdf」。',
      { id: cloudFileId, name: fileName },
      file,
      { ...exampleFile, name: '调研资料.pdf' },
      { ...sampleFile, name: '调研资料.pdf' },
      cloud.renameFile,
      ['RESOURCE_NOT_FOUND', 'FILE_NAME_CONFLICT'],
    ),
    define(
      'cloud',
      'update',
      'move_cloud_file',
      '移动文件',
      '将指定文件移到目标文件夹，或移至未分类。',
      '把云空间的「资料.pdf」移到「项目资料」。',
      { id: cloudFileId, folderId },
      file,
      { ...exampleFile, folderId: '42' },
      sampleFile,
      cloud.moveFile,
      ['RESOURCE_NOT_FOUND', 'FOLDER_NOT_FOUND'],
    ),
    trashEntry('cloud', 'trash_cloud_file', '云空间文件', cloudFileId, sampleFile, cloud.trashFile),
    define(
      'cloud',
      'read',
      'list_cloud_folders',
      '浏览文件夹',
      '按关键词或父级目录查看云空间文件夹。',
      '看看轻笺云空间里「项目资料」下有哪些文件夹。',
      { ...paging, parentId: folderId.optional().describe('父文件夹 ID。省略则不限层级，传 null 只列出根目录下的文件夹。') },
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
      'cloud',
      'update',
      'rename_cloud_folder',
      '重命名文件夹',
      '修改指定文件夹的名称。',
      '把云空间的「项目资料」改名为「归档资料」。',
      { id: cloudFolderId, name: title },
      link,
      { ...exampleFolder, name: '归档资料' },
      { id: '42', url: sampleFolder.url },
      cloud.renameFolder,
      ['FOLDER_NOT_FOUND', 'FOLDER_NAME_EXISTS'],
    ),
    define(
      'cloud',
      'update',
      'move_cloud_folder',
      '移动文件夹',
      '移动指定文件夹及所含内容，保留目录结构。',
      '把云空间的「项目资料」移动到「归档」下。',
      { id: cloudFolderId, parentId: folderId },
      link,
      { ...exampleFolder, parentId: '12' },
      { id: '42', url: sampleFolder.url },
      cloud.moveFolder,
      ['FOLDER_NOT_FOUND', 'FOLDER_NAME_EXISTS', 'FOLDER_DEPTH_EXCEEDED', 'FOLDER_MOVE_CYCLE'],
    ),
    define(
      'cloud',
      'delete',
      'delete_cloud_folder',
      '获取文件夹删除确认链接',
      '返回指定文件夹的删除确认链接。由用户在轻笺页面核对并执行删除。',
      '我想删除轻笺云空间的「项目资料」文件夹。',
      { id: cloudFolderId },
      z.object({ id: cloudFolderId, confirmationRequired: z.literal(true), confirmationUrl: url }),
      exampleFolder,
      { ...exampleFolder, confirmationRequired: true, confirmationUrl: sampleFolder.url },
      cloud.confirmFolderDeletion,
      ['FOLDER_NOT_FOUND'],
    ),
    search('bookmark', 'search_bookmarks', '书签', sampleBookmark, resources.searchResources('bookmark')),
    lookup('bookmark', 'get_bookmark', '书签', sampleBookmark, resources.getBookmark),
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
      '修改指定书签的名称、网址、说明或标签，只修改传入的字段。',
      '把轻笺里的「团队手册」改名为「团队操作手册」。',
      { id, ...bookmarkPatch },
      bookmark,
      { id: sampleId, name: '团队操作手册' },
      { ...sampleBookmark, name: '团队操作手册' },
      resources.editBookmark,
      ['RESOURCE_NOT_FOUND', 'DUPLICATE_BOOKMARK_URL', 'BOOKMARK_NAME_EXISTS', 'INVALID_TAGS'],
    ),
    trashEntry('bookmark', 'trash_bookmark', '书签', id, sampleBookmark, resources.trashResource('bookmark')),
    define(
      'trash',
      'read',
      'search_trash',
      '搜索回收站',
      '查找自己的回收站中仍存在的书签、笔记和云空间文件。返回名称、资料 ID、回收时间及同批次笔记数量。',
      '帮我找一下轻笺回收站里的「会议记录」。',
      {
        resourceType: trashResourceType.optional(),
        keyword: paging.keyword,
        limit: paging.limit,
        cursor: z.string().min(1).max(2048).optional().describe('沿用上一页的 nextCursor，保持搜索条件一致。'),
      },
      z.object({
        items: z.array(trashItem).describe('本页的回收站条目。'),
        nextCursor: z.string().nullable().describe('用于读取下一页。null 表示已经到末页。'),
      }),
      { resourceType: 'note', keyword: '会议记录', limit: 10 },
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
      '按回收站查到的类型和 ID 恢复用户明确指定的一条记录。笔记会恢复同一删除批次的子页面。',
      '把轻笺回收站里的「会议记录」恢复回来。',
      { resourceType: trashResourceType, id: trashItemId },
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
    define(
      'trash',
      'read',
      'search_trashed_todos',
      '搜索已回收的待办',
      '查找本人网页或智能体回收后仍可恢复的待办，返回实例日期、截止时间和本次回收标识。',
      '在回收站找一下刚删掉的「整理会议纪要」。',
      paging,
      page(trashedTodo),
      { keyword: sampleTodo.title },
      {
        items: [
          {
            id: sampleTodo.id,
            title: sampleTodo.title,
            trashId: sampleTodoTrashId,
            deletedAt: sampleDeadline,
            dueAt: null,
            occurrenceDate: null,
          },
        ],
        nextOffset: null,
      },
      resources.searchTrashedTodos,
    ),
    define(
      'trash',
      'restore',
      'restore_trashed_todo',
      '恢复已回收的待办',
      '按待办 ID 和回收标识撤回一次回收。重复待办只恢复这一条实例。',
      '把刚才回收的「整理会议纪要」恢复回来。',
      { id, trashId: todoTrashId },
      link.extend({ restored: z.literal(true) }),
      { id: sampleTodo.id, trashId: sampleTodoTrashId },
      { id: sampleTodo.id, restored: true, url: sampleTodo.url },
      resources.restoreTrashedTodo,
      ['TRASH_ITEM_NOT_FOUND'],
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
