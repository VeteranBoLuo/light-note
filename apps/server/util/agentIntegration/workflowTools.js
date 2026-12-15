import { z } from 'zod';
import { define, variantInput, variantOutput } from './toolDefinition.js';
import * as work from './workflowResources.js';

const text = z.string();
const id = text.trim().min(1).max(128);
const count = z.number().int().nonnegative();
const version = count.min(1);
const offset = count.max(1_000_000).optional();
const requestId = text.regex(/^[A-Za-z0-9_-]{8,64}$/u);
const hash = text.regex(/^[a-f0-9]{64}$/u);
const date = z.iso.date();
const time = text.regex(/^\d{2}:\d{2}$/u);
const timestamp = z.iso.datetime({ offset: true });
const materialType = z.enum(['bookmark', 'note', 'file']);
export const todoChecklist = z
  .array(
    z.strictObject({
      id: text.min(1).max(64).optional(),
      text: text.trim().min(1).max(200),
      done: z.boolean().optional(),
    }),
  )
  .max(50);
const sampleId = '00000000-0000-4000-8000-000000000010';
const sampleArtifactId = '00000000-0000-4000-8000-000000000011';
const sampleHash = '0'.repeat(64);
const sampleRef = { id: sampleId, url: 'https://example.invalid/lightnote' };
const sampleTitle = '会议纪要';
const sampleTime = '2030-01-02T12:00:00.000Z';
const exampleRequest = 'workflow-example';
const ref = z.object({ id, url: text });
const title = text.trim().min(1).max(255);
const titled = ref.extend({ title: text, revision: version });
const noteWrite = { ...sampleRef, title: sampleTitle, revision: 1 };
const noteErrors = [
  'RESOURCE_NOT_FOUND',
  'NOTE_VERSION_CONFLICT',
  'INVALID_NOTE_TYPE',
  'NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED',
];
const todoErrors = [
  'RESOURCE_NOT_FOUND',
  'TODO_COMPLETED_READ_ONLY',
  'TODO_PREVIEW_STALE',
  'TODO_REMINDER_REQUIRES_PLAN',
  'TODO_IDEMPOTENCY_CONFLICT',
  'TODO_IDEMPOTENCY_PROCESSING',
];
const plan = {
  title: text.trim().min(1).max(200),
  description: text.max(10_000).optional(),
  priority: z.number().int().min(0).max(2).optional(),
  checklist: todoChecklist.optional(),
  timezone: text.min(1).max(64).describe('IANA 时区，例如 Asia/Singapore。'),
  anchorDate: date,
  startTime: time.optional(),
  dueTime: time.optional(),
  frequency: z.enum(['daily', 'weekly', 'monthly']).optional(),
  interval: count.min(1).max(365).optional(),
  weekdays: z.array(count.min(1).max(7)).max(7).optional(),
  occurrences: count.min(1).max(100).optional(),
  untilDate: date.optional(),
  reminderTime: time.optional().describe('每项站内提醒的本地时刻。'),
};
const samplePlan = {
  title: sampleTitle,
  timezone: 'Asia/Singapore',
  anchorDate: '2030-01-02',
  frequency: 'weekly',
  reminderTime: '14:00',
};
const planPreview = z.object({
  previewHash: hash,
  contextHash: hash.nullable(),
  occurrences: z.array(z.object({ date: date.nullable(), startAt: text.nullable(), dueAt: text.nullable() })),
  warnings: z.array(text),
});
const project = z.object({
  id,
  title: text,
  kind: text,
  status: text,
  nextStep: text,
  resourceCount: count,
  openItemCount: count,
});
const projectExample = {
  id: sampleId,
  title: '项目资料',
  kind: 'research',
  status: 'active',
  nextStep: '',
  resourceCount: 0,
  openItemCount: 0,
};

export const workflowAgentTools = [
  define(
    'todo',
    'update',
    'set_todo_reminder',
    '设置、推迟、暂停或恢复待办提醒',
    'set / cancel 设置或取消新版单次待办提醒。snooze 仅推迟所传实例各渠道的下一次提醒。pause_week / resume 对单次任务只影响本任务，对重复任务影响整个系列的提醒，待办计划继续运行。at 必须带时区，每次新操作使用新的 requestId，重试复用原值。',
    '把这次待办的下一次提醒推迟到明天下午两点。',
    variantInput(
      { action: z.enum(['set', 'snooze']), id, at: timestamp, requestId },
      { action: z.enum(['cancel', 'pause_week', 'resume']), id, requestId },
    ),
    z.object({
      action: z.enum(['set', 'cancel', 'snooze', 'pause_week', 'resume']),
      todoId: id, scope: z.enum(['instance', 'series']), targetId: id, url: text,
      reminderPausedUntil: timestamp.nullable().optional(),
    }),
    { action: 'snooze', id: sampleId, at: sampleTime, requestId: exampleRequest },
    { action: 'snooze', todoId: sampleId, scope: 'instance', targetId: sampleId, url: sampleRef.url },
    work.setReminder,
    todoErrors,
  ),
  define(
    'todo',
    'read',
    'preview_todo_plan',
    '预览单次或重复待办计划',
    '预览日、周、月计划和站内提醒。修改已有计划时指定 todoId，读取随后保存所需的上下文摘要。',
    '先预览每周三下午两点提醒的待办计划。',
    { ...plan, todoId: id.optional() },
    planPreview,
    samplePlan,
    { previewHash: sampleHash, contextHash: null, occurrences: [], warnings: [] },
    work.previewPlan,
    todoErrors,
  ),
  define(
    'todo',
    'update',
    'save_todo_plan',
    '创建或修改待办计划',
    '用预览时相同的字段和 previewHash 保存计划。编辑时带原 todoId、contextHash，并明确范围 current、future 或 series。省略待办 ID 时新建。',
    '按刚才预览的安排新建每周待办。',
    {
      ...plan,
      todoId: id.optional(),
      scope: z.enum(['current', 'future', 'series']).optional(),
      previewHash: hash,
      contextHash: hash.nullable().optional(),
      requestId,
    },
    ref.extend({ seriesId: id.nullable() }),
    { ...samplePlan, previewHash: sampleHash, requestId: exampleRequest },
    { ...sampleRef, seriesId: sampleId },
    work.savePlan,
    todoErrors,
  ),
  define(
    'note',
    'update',
    'snapshot_note_version',
    '保存当前笔记版本',
    '为指定文字笔记的当前版本保存手动快照。同一版本重复调用不会创建重复快照。',
    '先给这篇笔记存一个历史版本。',
    { id, revision: version },
    titled,
    { id: sampleId, revision: 1 },
    noteWrite,
    work.snapshotNote,
    noteErrors,
  ),
  define(
    'note',
    'restore',
    'restore_note_version',
    '恢复笔记历史版本',
    '将指定笔记恢复到该笔记的一份历史版本。先备份当前内容并生成新版本。当前 revision 变化时拒绝覆盖。',
    '把这篇笔记恢复到刚才查看的旧版本。',
    { id, versionId: id, revision: version },
    titled,
    { id: sampleId, versionId: sampleId, revision: 1 },
    { ...noteWrite, revision: 2 },
    work.restoreVersion,
    noteErrors,
  ),
  define(
    'bookmark',
    'update',
    'archive_bookmark',
    '发起网页存档',
    '把明确指定的本人书签加到站内网页存档队列。通过 query_bookmark_archive 的 status 操作查看进度。',
    '把我收藏的团队手册保存成网页存档。',
    { id },
    z.object({ id, status: text, ok: z.boolean(), reason: text.nullable() }),
    { id: sampleId },
    { id: sampleId, status: 'pending', ok: true, reason: null },
    work.archiveBookmark,
    ['RESOURCE_NOT_FOUND'],
  ),
  define(
    'bookmark',
    'update',
    'recheck_bookmark_link',
    '复查书签链接状态',
    '用站内的链接检查服务复查一条本人书签，只记录观测结果。',
    '查一下我收藏的这个链接还能打开吗？',
    { id },
    z.object({ id, status: text, ok: z.boolean() }),
    { id: sampleId },
    { id: sampleId, status: 'unknown', ok: true },
    work.checkBookmark,
    ['RESOURCE_NOT_FOUND'],
  ),
  define(
    'bookmark',
    'delete',
    'resolve_duplicate_bookmarks',
    '处理一组重复书签',
    '先预览并请用户确认保留一个书签，其余全部移入回收站。任一待回收书签有引用或网页存档，整组操作都会被拒绝。',
    '保留选中的这个书签，把这一组里确认的重复项移入回收站。',
    {
      groupKey: hash,
      expectedContextHash: hash.describe('取自 query_duplicate_bookmarks 按 groupKey 预览后返回的 contextHash。'),
      keepBookmarkId: id.describe('本组唯一要保留的书签 ID。'),
      deleteBookmarkIds: z.array(id).min(1).max(50).describe('同组除保留项外的全部书签 ID。'),
      mergeTags: z.boolean().optional(),
      requestId,
      confirmed: z.literal(true),
    },
    z.object({
      keepBookmarkId: id,
      deletedBookmarkIds: z.array(id),
      deletedCount: count,
      movedToTrash: z.literal(true),
    }),
    {
      groupKey: sampleHash,
      expectedContextHash: sampleHash,
      keepBookmarkId: sampleId,
      deleteBookmarkIds: ['example-other-bookmark'],
      requestId: exampleRequest,
      confirmed: true,
    },
    { keepBookmarkId: sampleId, deletedBookmarkIds: ['example-other-bookmark'], deletedCount: 1, movedToTrash: true },
    work.resolveDuplicates,
    ['DUPLICATE_GROUP_CHANGED', 'DUPLICATE_GROUP_BLOCKED', 'DUPLICATE_TAG_LIMIT_EXCEEDED'],
  ),
  define(
    'workspace',
    'update',
    'set_resource_pin',
    '置顶或取消置顶资料',
    '按明确目标和状态设置本人书签、笔记或文件的置顶。重复设置同一状态不会反转。',
    '把这篇轻笺笔记置顶。',
    { type: materialType, id, pinned: z.boolean() },
    z.object({ type: materialType, id, pinned: z.boolean() }),
    { type: 'note', id: sampleId, pinned: true },
    { type: 'note', id: sampleId, pinned: true },
    work.setResourcePin,
    ['RESOURCE_NOT_FOUND'],
  ),
  define(
    'tag',
    'update',
    'update_tag',
    '修改标签名称或说明',
    '修改本人指定标签的名称或说明，已有标签关联和未传入字段保持原值。',
    '把「项目旧」改名为「项目资料」。',
    { id, name: title.optional(), description: text.max(500).optional() },
    z.object({ id, name: text, description: text }),
    { id: sampleId, name: '项目资料' },
    { id: sampleId, name: '项目资料', description: '' },
    work.updateTag,
    ['RESOURCE_NOT_FOUND', 'TAG_NAME_EXISTS'],
  ),
  define(
    'workspace',
    'update',
    'mark_daily_review_item',
    '记录今日回顾进度',
    '以 get_daily_workspace 的 review 返回的 reviewItemId 为指定条目记录打开回顾、延后七天或忽略。',
    '这条轻笺回顾我已经看过了。',
    { id, action: z.enum(['open', 'snooze_7d', 'dismiss']) },
    ref.extend({ action: text, done: count }),
    { id: sampleId, action: 'open' },
    { ...sampleRef, action: 'open', done: 1 },
    work.markReview,
  ),
  define(
    'workshop', 'read', 'query_projects', '查看项目列表或详情',
    '列出项目，可按 kind、status 筛选并用 offset 翻页。单传 id 查询项目概况、下一步及前 50 个看板事项。',
    '看看我的写作项目有哪些事项。',
    variantInput(
      { kind: z.enum(['research', 'learning', 'writing']).optional(),
        status: z.enum(['active', 'paused', 'completed', 'archived']).optional(), offset },
      { id },
    ),
    variantOutput(
      project.extend({ items: z.array(z.object({ id, title: text, status: text, lane: text })) }),
      z.object({ items: z.array(project), nextOffset: count.nullable() }),
    ),
    {}, { items: [projectExample], nextOffset: null },
    (input, grant) => input.id ? work.getProject(input, grant) : work.listProjects(input, grant),
    ['RESOURCE_NOT_FOUND'],
  ),
  define(
    'workshop',
    'update',
    'add_project_resources',
    '把资料加入项目',
    '把明确指定的本人资料加入可编辑项目。引用按账号验证和去重。',
    '将这几篇轻笺笔记加入我的研究项目。',
    {
      id,
      items: z
        .array(z.strictObject({ type: materialType, id }))
        .min(1)
        .max(30),
    },
    project,
    { id: sampleId, items: [{ type: 'note', id: sampleId }] },
    projectExample,
    work.addProjectResources,
    ['RESOURCE_NOT_FOUND', 'TOOLBOX_WORKSPACE_UNAVAILABLE', 'TOOLBOX_WORKSPACE_RESOURCE_UNAVAILABLE'],
  ),
  define(
    'workshop',
    'create',
    'save_workshop_artifact',
    '把工坊成果保存成笔记',
    '按成果 ID 将本人已有的工坊成果保存成笔记，可选择标题和目录。同一成果版本重试返回同一保存回执。',
    '把这份 OCR 成果存成轻笺笔记。',
    {
      id: id.describe('成果 ID，取自 query_workshop_tasks 按 id 查询后返回的 artifactId。'),
      title: title.optional(),
      parentId: id.nullable().optional(),
      requestId,
    },
    ref.extend({ idempotent: z.boolean() }),
    { id: sampleArtifactId, requestId: exampleRequest },
    { ...sampleRef, idempotent: false },
    work.saveArtifact,
    ['RESOURCE_NOT_FOUND', 'NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED', 'TOOLBOX_ARTIFACT_NOT_SAVABLE'],
  ),
  define(
    'workshop',
    'update',
    'cancel_workshop_task',
    '取消工坊任务',
    '取消本人的工坊任务，是否仍可取消和费用恢复沿用工坊规则。',
    '取消刚才还在排队的 OCR 任务。',
    { id: id.describe('工坊任务 ID，从发起任务或 query_workshop_tasks 的列表获取。') },
    z.object({ id, status: text }),
    { id: sampleId },
    { id: sampleId, status: 'cancelled' },
    work.cancelWorkshopTask,
    ['RESOURCE_NOT_FOUND'],
  ),
];
