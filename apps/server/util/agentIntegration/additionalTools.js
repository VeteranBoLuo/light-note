import { knowledgeQuery, resourceKeyword, resourceType, resourceTypes } from '../services/resourceReadContract.js';
import { z } from 'zod';
import { CLOUD_TEXT_EDIT_MAX_BYTES } from '@lightnote/shared/cloud-upload';
import pool from '../../db/index.js';
import { FILE_CATEGORY_ORDER } from '@lightnote/shared/file-category';
import { getResourceStats } from '../services/resourceStatsService.js';
import { getCloudStorageOverview } from '../services/cloudStorageOverviewService.js';
import { getTemplate, listTemplates, queryBookmarkArchive, readDocumentChunks } from './workflowResources.js';
import * as adapter from './additionalResources.js';
import { getTodo, searchFiles } from './resources.js';
import { define, variantInput, variantOutput } from './toolDefinition.js';

const id = z.string().trim().min(1).max(128).describe('从轻笺查询结果取得的资料 ID。');
const cloudId = z.string().regex(/^[1-9]\d{0,14}$/u);
const cloudFileId = cloudId.describe('云空间文件 ID，从 query_cloud_files 获取。');
const cloudFolderId = cloudId.describe('云空间文件夹 ID，从 list_cloud_folders 获取。');
const text = z.string();
const count = z.number().int().min(0);
const timestamp = z.iso.datetime({ offset: true });
const keyword = resourceKeyword.optional().describe('搜索关键词，省略时返回列表。');
const pageSize = z.number().int().min(1).max(30).optional();
const pageSizeOrAll = z.union([pageSize.unwrap(), z.literal(-1)]).optional();
const offset = count.max(100_000).optional();
const cloudFileQuery = {
  folderId: cloudFolderId.nullable().optional().describe('省略时查询全部文件，传 null 只查询未分类文件。'),
  keyword, pageSize, offset,
};
const textSlice = {
  offset: count.max(CLOUD_TEXT_EDIT_MAX_BYTES).optional(),
  limit: count.min(1).max(30_000).optional(),
};
const cursor = text.min(1).max(2048).optional().describe('上一页的 nextCursor。翻页时保持筛选条件一致。');
const pageNumber = count.min(1).max(1000).optional();
const requestId = text.regex(/^[A-Za-z0-9_-]{8,64}$/u).describe('同一次操作的唯一标识，重试时复用。');
const materialType = z.enum(['note', 'file', 'bookmark']);
const materialId = z.object({ type: materialType, id });
const sampleId = '00000000-0000-4000-8000-000000000010';
const sampleArtifactId = '00000000-0000-4000-8000-000000000011';
const fakeHash = '0'.repeat(64);
const sampleURL = 'https://example.invalid/lightnote';
const sampleTime = '2030-01-02T12:00:00.000Z';
const sampleRequest = 'example-request-001';
const ref = z.object({ id, url: text });
const named = z.object({ id, name: text });
const itemLink = ref.extend({ title: text });
const searchItem = itemLink.extend({ type: resourceType, description: text });
const todoStatus = z.enum(['pending', 'completed']);
const offsetPage = (item) => z.object({ items: z.array(item), nextOffset: count.nullable() });
const cursorPage = (item) => z.object({ items: z.array(item), nextCursor: text.nullable() });
const numberedPage = (item) => z.object({ items: z.array(item), nextPage: count.nullable() });
const namedExample = { id: sampleId, name: '项目资料' };
const exampleLink = { id: sampleId, url: sampleURL };
const searchExample = { ...exampleLink, type: 'note', title: '周会纪要', description: '项目讨论记录' };
const empty = { items: [] };
const emptyCursor = { items: [], nextCursor: null };
const emptyOffset = { items: [], nextOffset: null };
const emptyNumbered = { items: [], nextPage: null };
const resourceMissing = ['RESOURCE_NOT_FOUND'];

// Both the MCP advertisement and the website catalog consume the same definitions.
const read = (group, ...tool) => define(group, 'read', ...tool);
const create = (group, ...tool) => define(group, 'create', ...tool);
const update = (group, ...tool) => define(group, 'update', ...tool);
const hash = text.regex(/^[a-f0-9]{64}$/u);
const tagCount = z.object({ bookmark: count, note: count, file: count, total: count });
const tag = named.extend({
  description: text,
  counts: tagCount,
  todoCounts: z.object({ total: count, pending: count }),
  url: text,
});
const tagExample = {
  ...namedExample,
  description: '',
  counts: { bookmark: 1, note: 2, file: 0, total: 3 },
  todoCounts: { total: 1, pending: 1 },
  url: sampleURL,
};
const version = z.object({
  id,
  title: text,
  type: text,
  sourceRevision: count.nullable(),
  createdAt: timestamp.nullable(),
});
const cloudErrors = [
  'RESOURCE_NOT_FOUND',
  'CLOUD_TEXT_EDIT_CONFLICT',
  'CLOUD_TEXT_EDIT_FORMAT',
  'CLOUD_TEXT_EDIT_SIZE',
  'CLOUD_TEXT_EDIT_ENCODING',
  'CLOUD_TEXT_EDIT_LINE_ENDINGS',
  'STORAGE_QUOTA_EXCEEDED',
];
const treeErrors = [
  'RESOURCE_NOT_FOUND',
  'NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED',
  'NOTE_TREE_CYCLE',
  'NOTE_TREE_DEPTH_EXCEEDED',
];
const searchFilters = {
  keyword,
  types: resourceTypes,
  tagNames: z.array(text.trim().min(1).max(255)).max(12).optional(),
  tagState: z.literal('untagged').optional(),
  date: z.enum(['7d', '30d', '365d']).optional(),
  hasDescription: z.boolean().optional().describe('仅查书签。false 匹配缺失、空串或纯空白的说明。'),
  titleState: z.literal('untitled').optional().describe('仅查笔记。匹配空白标题及中英文默认标题。'),
  noteType: z.enum(['text', 'markdown', 'html', 'drawing']).optional().describe('text 包含所有非绘画笔记。'),
};
const searchCursor = z.object({ type: resourceType, offset: count.max(100_000), proof: text.max(128).optional() });
const bookmarkEntry = named.extend({ url: text });
const duplicateGroup = z.object({
  groupKey: hash,
  url: text,
  memberCount: count,
  recommendedKeepBookmarkId: id,
  canResolve: z.boolean(),
});
const workshopTask = z.object({ id, toolId: text, status: text });
const todoMutationErrors = ['TODO_IDEMPOTENCY_CONFLICT', 'TODO_IDEMPOTENCY_PROCESSING'];

export function defineTodoQuery(detail) {
  return read(
    'todo', 'query_todos', '查看待办列表、详情或概览',
    'list 默认只列未完成，可按计划、到期、标签和清单筛选。detail 按 id 读取一条实例。overview 返回全账号逾期、今天和本周到期等数量。',
    '看一下今天到期但还没完成的待办。',
    variantInput(
      { action: z.literal('detail'), id },
      { action: z.literal('overview') },
      {
        action: z.literal('list'),
        keyword,
        status: z.enum(['all', 'pending', 'completed']).optional().describe('默认 pending（未完成）。用 all 包含已完成待办。'),
        due: z
          .enum(['today', 'overdue'])
          .optional()
          .describe('按到期情况筛选。today 表示今天尚未逾期，overdue 表示已逾期。无截止时间的重复待办按实例日期判断。'),
        planDate: z.iso.date().optional().describe('按计划日期筛选。依次取开始日期、截止日期或重复实例日期。'),
        scope: z
          .enum(['today', 'week', 'overdue', 'scheduled'])
          .optional()
          .describe('today 和 week 按截止日期匹配今天和本周，包含这段时间内已逾期的待办。overdue 指截止时间已过，scheduled 指有计划时间或实例日期。'),
        listId: id.nullable().optional(),
        tagId: id.optional(),
        priority: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
        cursor,
        pageSize,
      },
    ),
    variantOutput(detail, cursorPage(
      itemLink.extend({
        priority: count,
        status: todoStatus,
        dueAt: timestamp.nullable(),
        nextReminderAt: timestamp.nullable(),
        planDate: z.iso.date().nullable(),
        listId: id.nullable(),
        tags: z.array(named),
        checklistProgress: z.object({ completed: count, total: count }),
      }),
    ).extend({ total: count }), z.object({
      pending: count,
      todoOverdueTotal: count,
      todoDueTodayTotal: count,
      todoDueWeekTotal: count,
      todoAttentionTotal: count,
    })),
    { action: 'list', scope: 'today', status: 'pending' }, { ...emptyCursor, total: 0 },
    (input, grant) => {
      if (input.action === 'detail') return getTodo(input, grant);
      if (input.action === 'overview') return adapter.todoOverview(input, grant);
      return adapter.browseTodoItems(input, grant);
    }, [...resourceMissing, 'PAGE_CURSOR_INVALID'],
  );
}

export const additionalAgentTools = [
  read(
    'cloud', 'query_cloud_files', '搜索或浏览云空间文件',
    '按标签、目录名、文件类型或文件名找文件用 search，返回标题和摘要。按目录浏览、包含子目录、筛选 MIME 或按大小排序用 list，返回文件名、大小和类型，关键词只匹配文件名。翻页保留查询条件并传回 nextOffset。',
    '列出项目目录及子目录中最大的十个 PDF。',
    variantInput(
      { mode: z.literal('search'), ...cloudFileQuery },
      {
        mode: z.literal('list'),
        ...cloudFileQuery,
        descendants: z.boolean().optional().describe('指定目录 ID 时，传 true 包含子目录。'),
        mime: text.regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]*$/iu).max(100).optional(),
        order: z.enum(['latest', 'size']).optional(),
      },
    ),
    variantOutput(
      offsetPage(itemLink.extend({ description: text })),
      offsetPage(ref.extend({ name: text, mimeType: text, folderId: cloudFolderId.nullable(), sizeBytes: count })),
    ),
    { mode: 'list', folderId: '42', descendants: true, order: 'size', mime: 'application/pdf', pageSize: 10 },
    emptyOffset,
    (input, grant) => input.mode === 'search' ? searchFiles(input, grant) : adapter.browseCloudFiles(input, grant),
    ['FOLDER_NOT_FOUND'],
  ),
  read(
    'cloud', 'read_cloud_file_content', '读取云文件正文',
    'original 分段读取可编辑的 UTF-8 文本，返回对象版本；parsed 分页读取已有解析结果与定位，未解析时返回空列表。按同一 source 的 nextOffset 续读。',
    '这份合同的付款条款在哪页？',
    variantInput(
      { source: z.literal('original'), id: cloudFileId, ...textSlice },
      { source: z.literal('parsed'), id: cloudFileId, offset: count.max(1_000_000).optional(), pageSize: count.min(1).max(5).optional() },
    ),
    variantOutput(z.object({
      id: cloudFileId,
      version: hash,
      fileName: text,
      fileType: text,
      content: text,
      nextOffset: count.nullable(),
    }), ref.extend({
      title: text,
      items: z.array(z.object({ index: count, locator: text, locatorType: text, content: text })),
      nextOffset: count.nullable(),
    })),
    { source: 'parsed', id: '42' }, { ...exampleLink, id: '42', title: '合同.pdf', items: [], nextOffset: null },
    (input, grant) => input.source === 'original' ? adapter.readCloudText(input, grant) : readDocumentChunks(input, grant),
    cloudErrors,
  ),
  update(
    'cloud',
    'overwrite_cloud_text',
    '按版本修改云空间文本文件',
    '用已读取的对象版本替换文本文件的完整正文。保留编码标记和换行约定。文件被修改时返回冲突。',
    '把云空间的 README.md 更新为我给出的全文。',
    { id: cloudFileId, version: hash, requestId, content: text.max(CLOUD_TEXT_EDIT_MAX_BYTES) },
    ref,
    { id: '24', version: fakeHash, requestId: sampleRequest, content: '# 新内容' },
    { id: '24', url: sampleURL },
    adapter.writeCloudText,
    cloudErrors,
  ),
  read(
    'search',
    'search_resources',
    '搜索笔记、书签、待办和文件',
    '按标题、关键词、标签或日期找本人资料。result=count 只计数；tagState=untagged 查无标签资料，默认笔记、文件与书签。hasDescription 查书签，titleState 和 noteType 查笔记。整理页待打标签列表用 view=organize，沿用该页忽略项和排序。续页传回 nextCursor。查正文摘录用 search_knowledge，查公开内容用 search_public_resources。',
    '找一下我上周收集的、带「项目」标签的轻笺资料。',
    variantInput(
      { ...searchFilters, result: z.literal('list').optional(), pageSize, cursor: searchCursor.optional(),
        fields: z.literal('titles').optional().describe('仅定位时使用，只返回类型、ID、标题。用 types 限定资料类型。') },
      { ...searchFilters, result: z.literal('count') },
      { view: z.literal('organize'), type: materialType.optional(), keyword, pageSize, cursor },
    ),
    variantOutput(
      z.object({ items: z.array(searchItem), nextCursor: searchCursor.nullable() }),
      z.object({ total: count }),
      cursorPage(itemLink.extend({ type: materialType })),
      z.object({ items: z.array(z.strictObject({ id, type: resourceType, title: text })), nextCursor: searchCursor.nullable() }),
    ),
    { keyword: '会议', types: ['note', 'todo'] },
    { items: [searchExample], nextCursor: null },
    (input, grant) => input.view === 'organize'
      ? adapter.untaggedResources(input, grant)
      : adapter.searchAllResources(input, grant),
    ['PAGE_CURSOR_INVALID'],
  ),
  read(
    'search',
    'search_knowledge',
    '搜索资料正文',
    '找本人资料的正文原句或出处，返回原文摘录和位置。检索笔记、书签正文、文件及待办中已索引的内容。',
    '在我的轻笺资料里找一下哪份文件提到了交付期限。',
    {
      query: knowledgeQuery,
      types: resourceTypes,
      limit: count.min(1).max(20).optional(),
    },
    z.object({
      items: z.array(itemLink.extend({ type: resourceType, excerpt: text, sectionTitle: text, location: text })),
    }),
    { query: '交付期限' },
    {
      items: [
        { ...exampleLink, type: 'note', title: '项目计划', excerpt: '交付期限为周五', sectionTitle: '', location: '' },
      ],
    },
    adapter.searchKnowledge,
  ),
  read(
    'search',
    'list_resource_backlinks',
    '查看资料反向引用',
    '查看哪些笔记和待办引用了指定资料，返回已验证归属的来源。',
    '哪些轻笺笔记引用了这份会议材料？',
    { type: resourceType, id, limit: pageSize },
    z.object({ items: z.array(itemLink.extend({ type: z.enum(['note', 'todo']) })), hasMore: z.boolean() }),
    { type: 'note', id: sampleId },
    { items: [], hasMore: false },
    adapter.resourceBacklinks,
    resourceMissing,
  ),
  read(
    'todo',
    'list_todo_lists',
    '查看待办清单',
    '列出本人待办清单及每个清单的待办和已完成数量。',
    '轻笺里有哪些待办清单？',
    {},
    z.object({ items: z.array(named.extend({ color: text, pendingTotal: count, completedTotal: count })) }),
    {},
    { items: [{ ...namedExample, color: '#6554ed', pendingTotal: 1, completedTotal: 2 }] },
    adapter.todoLists,
  ),
  update(
    'todo',
    'save_todo_list',
    '新建或编辑待办清单',
    '传入清单 ID 时改名或换颜色，省略 ID 时新建清单。重试沿用同一个 requestId。',
    '在轻笺新建一个「本周工作」待办清单。',
    {
      id: id.optional(),
      name: text.trim().min(1).max(40),
      color: text.regex(/^#[a-f0-9]{6}$/iu).optional(),
      requestId,
    },
    named.extend({ color: text }),
    { name: '本周工作', requestId: sampleRequest },
    { ...namedExample, color: '#6554ed' },
    adapter.updateTodoList,
    ['TODO_LIST_NOT_FOUND', ...todoMutationErrors],
  ),
  update(
    'todo',
    'set_todo_series_pause',
    '暂停或恢复重复待办计划',
    '暂停或恢复整条重复计划及其提醒。用户须明确指定整条计划，系列 ID 可从 query_todos 的 detail 获取。',
    '暂停我的每周例行复盘计划。',
    {
      seriesId: id.describe('重复计划的系列 ID，取自 query_todos 的 detail 返回的 seriesId。'),
      action: z.enum(['pause', 'resume']),
      requestId,
    },
    z.object({ seriesId: id, status: z.enum(['paused', 'active']), affectedJobs: count }),
    { seriesId: sampleId, action: 'pause', requestId: sampleRequest },
    { seriesId: sampleId, status: 'paused', affectedJobs: 1 },
    adapter.todoSeriesStatus,
    ['RESOURCE_NOT_FOUND', 'TODO_SERIES_ENDED', ...todoMutationErrors],
  ),
  update(
    'todo',
    'skip_todo_instance',
    '跳过一次重复待办',
    '取消明确指定的一次重复待办实例及其提醒。',
    '只跳过本周这一次例行复盘。',
    { id },
    z.object({ todoId: id, state: z.literal('skipped'), affectedJobs: count }),
    { id: sampleId },
    { todoId: sampleId, state: 'skipped', affectedJobs: 1 },
    adapter.skipTodo,
    ['RESOURCE_NOT_FOUND', 'TODO_NOT_SERIES_INSTANCE', 'TODO_INSTANCE_NOT_PENDING'],
  ),
  read(
    'note', 'query_note_tree', '浏览笔记目录或路径',
    'children 列根层或 parentId 的直属子页，可传 pageSize=-1 取整层，offset 须省略或为 0。path 传笔记 id，返回从根到当前笔记的路径。',
    '看看这个项目下面有哪几篇笔记。',
    variantInput(
      { action: z.literal('children'), parentId: id.nullable().optional(), pageSize: pageSizeOrAll, offset },
      { action: z.literal('path'), id },
    ),
    variantOutput(
      offsetPage(itemLink.extend({ parentId: id.nullable(), type: text, revision: count, childCount: count, isTop: z.boolean() })),
      z.object({ items: z.array(itemLink) }),
    ),
    { action: 'children', parentId: null }, emptyOffset,
    (input, grant) => input.action === 'path' ? adapter.noteBreadcrumb(input, grant) : adapter.noteChildren(input, grant),
    resourceMissing,
  ),
  update(
    'note',
    'move_note',
    '移动笔记',
    '把一篇笔记和其子页移至指定父笔记或根目录，沿用目录深度、循环和分享范围限制。',
    '把这篇笔记移到项目目录。',
    { id, parentId: id.nullable() },
    ref,
    { id: sampleId, parentId: null },
    exampleLink,
    adapter.moveNote,
    treeErrors,
  ),
  read(
    'note', 'query_note_versions', '查看笔记历史版本',
    '传笔记 id 列出历史版本；加 versionId 读取该版正文，长正文用 offset 和 limit 分段。',
    '看看这篇笔记上一个版本写了什么。',
    variantInput({ id }, { id, versionId: id, ...textSlice }),
    variantOutput(z.object({ items: z.array(version) }), version.extend({ content: text, nextOffset: count.nullable() })),
    { id: sampleId }, empty,
    (input, grant) => input.versionId ? adapter.readNoteVersion(input, grant) : adapter.noteVersions(input, grant),
    resourceMissing,
  ),
  read(
    'note', 'query_note_templates', '列出模板或读取模板正文',
    'list 按 source 列 personal（默认）、builtin 或 all，按 nextOffset 翻页。get 传模板 id，长正文用 offset 续读。',
    '列出所有个人和内置模板。',
    variantInput(
      { action: z.literal('list'), source: z.enum(['personal', 'builtin', 'all']).optional(), offset, pageSize },
      { action: z.literal('get'), id, offset: count.max(1_000_000).optional() },
    ),
    variantOutput(
      offsetPage(named.extend({ source: z.enum(['personal', 'builtin']), title: text.optional(),
        description: text.optional(), type: text.optional() })),
      z.object({ id, name: text, title: text, type: text, content: text, nextOffset: count.nullable() }),
    ),
    { action: 'list' }, emptyOffset,
    (input, grant) => input.action === 'get' ? getTemplate(input, grant) : listTemplates(input, grant),
    resourceMissing,
  ),
  read(
    'tag', 'query_tags', '查询标签、详情和关联资料',
    'list 列出或搜索标签，pageSize=-1 取全部匹配标签，page 须省略或为 1。get 传 id 看数量和关联标签；resources 传 id 分页列关联书签、文件或笔记，可按 type 筛选。标签下的待办用 query_todos 的 list。',
    '列出我所有的标签。',
    variantInput(
      { action: z.literal('list'), keyword, page: pageNumber, pageSize: pageSizeOrAll, includeEmpty: z.boolean().optional() },
      { action: z.literal('get'), id },
      { action: z.literal('resources'), id, type: materialType.optional(), keyword, page: pageNumber, pageSize },
    ),
    variantOutput(numberedPage(searchItem).extend({ total: count }), numberedPage(tag), tag.extend({ related: z.array(named) })),
    { action: 'list', keyword: '项目' }, { items: [tagExample], nextPage: null },
    (input, grant) => {
      if (input.action === 'get') return adapter.tagOverview(input, grant);
      if (input.action === 'resources') return adapter.tagResources(input, grant);
      return adapter.tags(input, grant);
    },
    resourceMissing,
  ),
  create(
    'tag',
    'create_tag',
    '创建标签',
    '创建本人标签。同名有效标签已存在时返回原标签。',
    '在轻笺里建一个「读书」标签。',
    { name: text.trim().min(1).max(255), description: text.trim().max(500).optional() },
    named.extend({ created: z.boolean(), url: text }),
    { name: '读书' },
    { ...namedExample, created: true, url: sampleURL },
    adapter.newTag,
  ),
  define(
    'tag',
    'delete',
    'delete_tag',
    '删除标签',
    '不可恢复地删除本人指定的单个标签，并解除与资料、待办和收集表单的关联。资料本身保留。先确认标签及影响，只有用户明确同意后才调用。',
    '我确认删除「项目资料」标签，并解除它的所有关联。',
    { id, confirmed: z.literal(true).describe('已获得用户对这次不可恢复删除的明确确认。') },
    named.extend({ deleted: z.literal(true) }),
    { id: sampleId, confirmed: true },
    { ...namedExample, deleted: true },
    adapter.removeTag,
    resourceMissing,
  ),
  update(
    'tag',
    'change_resource_tags',
    '给资料批量添加或移除标签',
    '给最多 30 条书签、笔记或文件添加或移除标签。核对 outcome 和各项实际变更，unavailable 不算成功，unchanged 表示已满足。',
    '给这几篇笔记加上「项目」标签。',
    { items: z.array(materialId).min(1).max(30), tagIds: z.array(id).min(1).max(8), action: z.enum(['add', 'remove']) },
    z.object({
      requestedItemCount: count,
      validItemCount: count,
      invalidItemCount: count,
      affectedRelationCount: count,
      skippedRelationCount: count,
      outcome: z.enum(['complete', 'partial', 'none']),
      items: z.array(materialId.extend({
        status: z.enum(['changed', 'unchanged', 'unavailable']),
        changedTagIds: z.array(id),
      })),
    }),
    { items: [{ type: 'note', id: sampleId }], tagIds: [sampleId], action: 'add' },
    {
      requestedItemCount: 1,
      validItemCount: 1,
      invalidItemCount: 0,
      affectedRelationCount: 1,
      skippedRelationCount: 0,
      outcome: 'complete',
      items: [{ type: 'note', id: sampleId, status: 'changed', changedTagIds: [sampleId] }],
    },
    adapter.changeResourceTags,
    ['INVALID_TAGS'],
  ),
  read(
    'bookmark',
    'list_frequent_bookmarks',
    '查看常用书签',
    '列出近期常用书签及轻笺记录的打开次数。',
    '我在轻笺最常打开哪些书签？',
    {},
    z.object({ items: z.array(bookmarkEntry.extend({ clicks: count })) }),
    {},
    empty,
    adapter.frequentBookmarks,
  ),
  read(
    'bookmark', 'query_duplicate_bookmarks', '查询重复书签组及预览',
    '分页列出相同网址的书签组；单传 groupKey 预览组成员、建议保留项、引用阻挡及处理所需的 contextHash。',
    '看看这一组重复书签应该保留哪一个。',
    variantInput({ cursor, pageSize }, { groupKey: hash }),
    variantOutput(cursorPage(duplicateGroup), duplicateGroup.extend({
      recommendationReason: text, contextHash: hash,
      members: z.array(bookmarkEntry.extend({ tags: z.array(named), guard: z.object({ blockerCount: count }) })),
    })),
    {}, emptyCursor,
    (input, grant) => input.groupKey ? adapter.duplicateBookmarkPreview(input, grant) : adapter.duplicateBookmarks(input, grant),
    ['DUPLICATE_GROUP_CHANGED', 'PAGE_CURSOR_INVALID'],
  ),
  read(
    'bookmark', 'query_bookmark_archive', '查询网页存档状态或正文',
    'status 查看排队、就绪或失败状态；read 直接分段读取当前网址的存档正文，尚未就绪时返回状态和原因。',
    '读一下这条书签已存档的网页。',
    variantInput({ action: z.literal('status'), id }, { action: z.literal('read'), id, ...textSlice }),
    variantOutput(
      ref.extend({ available: z.literal(true), title: text, summary: text, content: text, nextOffset: count.nullable() }),
      z.object({ id, status: text, available: z.boolean(), reason: text.nullable() }),
    ),
    { action: 'status', id: sampleId }, { id: sampleId, status: 'idle', available: false, reason: null },
    queryBookmarkArchive, resourceMissing,
  ),
  read(
    'workspace',
    'get_resource_stats',
    '统计资源数量',
    '一次查询本人正常区的书签、笔记、云文件、标签和待办总数。笔记含子页面和绘画，标签含空标签，待办含未完成和已完成的正常实例。include 可同时选择 fileTypes（文件分类）和 storage（容量及正常区、回收站占用）。',
    '我有多少个文件，其中视频有多少？',
    { include: z.array(z.enum(['fileTypes', 'storage'])).max(2).optional() },
    z.object({
      storage: z.object({
        quotaMB: z.number().min(0),
        quotaBytes: count,
        usedBytes: count,
        activeBytes: count,
        trashBytes: count,
        remainingBytes: count,
        sharedWithTrash: z.boolean(),
      }).optional(),
      bookmarkTotal: count,
      noteTotal: count,
      fileTotal: count,
      tagTotal: count,
      todoTotal: count,
      fileTypes: z.object(Object.fromEntries(FILE_CATEGORY_ORDER.map((category) => [category, count]))).optional(),
    }),
    { include: ['fileTypes'] },
    {
      bookmarkTotal: 3, noteTotal: 1, tagTotal: 4, todoTotal: 2, fileTotal: 5,
      fileTypes: { image: 3, video: 2, audio: 0, pdf: 0, word: 0, excel: 0, ppt: 0, text: 0, compress: 0, other: 0 },
    },
    async (input, { userId, role }) => {
      const [stats, storage] = await Promise.all([
        getResourceStats(pool, userId, input),
        input.include?.includes('storage') ? getCloudStorageOverview(userId, role) : undefined,
      ]);
      return storage ? { ...stats, storage } : stats;
    },
  ),
  read(
    'workspace',
    'list_inbox_resources',
    '查看待整理资料',
    '查询轻笺待整理清单，可按类型或关键词筛选。',
    '我的轻笺收件箱还有哪些资料没整理？',
    { type: materialType.optional(), keyword, cursor, pageSize },
    cursorPage(z.object({ id, type: materialType, title: text, source: text })).extend({
      total: count,
      pendingTotal: count,
    }),
    {},
    { ...emptyCursor, total: 0, pendingTotal: 0 },
    adapter.inbox,
    ['PAGE_CURSOR_INVALID'],
  ),
  update(
    'workspace',
    'change_inbox_resources',
    '添加或完成待整理资料',
    '将明确指定的至多 30 条本人资料加入待整理，或标为整理完成。',
    '把这份文件加到待整理。',
    { items: z.array(materialId).min(1).max(30), action: z.enum(['enqueue', 'complete']) },
    z.object({
      added: count.optional(),
      reopened: count.optional(),
      ignored: count.optional(),
      completed: count.optional(),
    }),
    { items: [{ type: 'note', id: sampleId }], action: 'enqueue' },
    { added: 1, reopened: 0, ignored: 0 },
    adapter.changeInbox,
    resourceMissing,
  ),
  read(
    'workspace', 'get_daily_workspace', '查看今日简报与回顾',
    'include 选择 brief、review 或两者。只读取已有内容。两项同时查询时，unavailable 标出未能读取的部分。reviewItemId 可用于标记回顾进度。',
    '看看我今天的简报和回顾。',
    { include: z.array(z.enum(['brief', 'review'])).min(1).max(2) },
    z.object({
      unavailable: z.array(z.enum(['brief', 'review'])).optional(),
      brief: z.object({ date: z.iso.date(), status: text, enabled: z.boolean(), headline: text, url: text, recommendation: text.optional(),
        insights: z.array(z.object({ text, sources: z.array(z.object({ type: text, id: text, title: text, url: text })) })).optional(),
      }).optional(),
      review: z.object({
        generated: z.boolean(),
        date: z.iso.date().nullable(),
        progress: z.object({ done: count, total: count, pending: count }),
        items: z.array(itemLink.extend({ type: materialType, action: text, reviewItemId: id.optional() })),
      }).optional(),
    }),
    { include: ['brief'] },
    { brief: { date: '2030-01-02', status: 'not_generated', enabled: true, headline: '', url: sampleURL } },
    async ({ include }, grant) => {
      const sections = [...new Set(include)];
      const readSection = { brief: adapter.dailyBrief, review: adapter.dailyReview };
      const results = await Promise.allSettled(sections.map((name) => readSection[name]({}, grant)));
      if (results.every((item) => item.status === 'rejected')) throw results[0].reason;
      const workspace = {};
      for (const [index, result] of results.entries()) {
        if (result.status === 'fulfilled') workspace[sections[index]] = result.value;
        else (workspace.unavailable ??= []).push(sections[index]);
      }
      return workspace;
    },
  ),
  read(
    'account',
    'get_growth_overview',
    '查询等级和积分',
    '返回本人等级、经验、积分余额、连续签到天数和距下一级经验。',
    '我在轻笺还有多少积分？',
    {},
    z.object({
      exp: count,
      level: count,
      points: count,
      streak: count,
      expToNext: count.nullable(),
      checkedInToday: z.boolean(),
    }),
    {},
    { exp: 50, level: 1, points: 20, streak: 1, expToNext: 450, checkedInToday: true },
    adapter.growthOverview,
  ),
  read(
    'account',
    'get_ai_usage',
    '查询 AI 用量',
    '查询本人 AI 调用与 Token 统计，默认最近七天。',
    '轻笺这周用了多少 AI Token？',
    { days: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional() },
    z.object({
      chargedTokens: count,
      providerTokens: count,
      todayChargedTokens: count,
      modelActions: count,
      billingMode: text,
    }),
    { days: 7 },
    {
      chargedTokens: 100,
      providerTokens: 120,
      todayChargedTokens: 20,
      modelActions: 1,
      billingMode: 'daily_with_permanent',
    },
    adapter.aiUsage,
  ),
  read(
    'account',
    'list_points_entries',
    '查看积分流水',
    '读取消费、奖励等积分明细及变动值，按记录分页。',
    '我最近的积分都花在哪了？',
    { filter: z.enum(['all', 'earned', 'spent', 'lottery', 'system']).optional(), cursor, pageSize },
    cursorPage(
      z.object({ delta: z.number().int(), reason: text, sourceName: text, createdAt: timestamp.nullable() }),
    ).extend({ total: count }),
    { filter: 'spent' },
    { ...emptyCursor, total: 0 },
    adapter.pointsEntries,
  ),
  read(
    'workshop',
    'list_workshop_tools',
    '查看知识工坊能力',
    '列出站内目前可用的工坊工具、执行方式与计费类别。',
    '轻笺的知识工坊可以做什么？',
    {},
    z.object({ items: z.array(z.object({ id, executionMode: text, billingMedium: text })) }),
    {},
    empty,
    adapter.toolboxCatalog,
  ),
  read(
    'workshop', 'query_workshop_tasks', '查看工坊任务列表或进度',
    '无参数时列出正在处理、有成果、需关注和近期任务。传 id 查看任务状态、阶段及可读取或保存的 artifactId。',
    '刚才提交的工坊任务做完了吗？',
    { id: id.optional() },
    variantOutput(
      z.object({ active: z.array(workshopTask), ready: z.array(workshopTask), recent: z.array(workshopTask),
        attention: z.array(workshopTask) }),
      workshopTask.extend({ stage: text.nullable(), artifactId: id.nullable() }),
    ),
    {}, { active: [], ready: [], recent: [], attention: [] },
    (input, grant) => input.id ? adapter.toolboxJob(input, grant) : adapter.toolboxJobs(input, grant),
    resourceMissing,
  ),
  read(
    'workshop',
    'read_workshop_artifact',
    '读取工坊成果文字',
    '按成果 ID 分段读取本人可查看的文字成果。用 nextOffset 继续读取。',
    '读一下刚生成的工坊成果。',
    { id: id.describe('成果 ID，取自 query_workshop_tasks 按 id 查询后返回的 artifactId。'), ...textSlice },
    z.object({ id, title: text, type: text, contentType: text, content: text, nextOffset: count.nullable() }),
    { id: sampleArtifactId },
    {
      id: sampleArtifactId,
      title: '扫描件转文字',
      type: 'text',
      contentType: 'text/plain',
      content: '荟萃正文',
      nextOffset: null,
    },
    adapter.toolboxArtifact,
    resourceMissing,
  ),
];
