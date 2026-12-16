import { z } from 'zod';
import { noteReadFields } from '../services/resourceReadContract.js';

const version = z.iso.datetime();
export const fileSelection = z.strictObject({
  type: z.literal('file'),
  id: z.string().regex(/^[1-9]\d{0,19}$/u),
  version: z.string().regex(/^[a-f0-9]{64}$/u),
});
export const fileLinkSource = (title) => /\.(txt|md|markdown)$/iu.test(title);
// 只剥离命令两端的独立限制语句，工具入参仍须逐项匹配。两段覆盖“先给我看，别保存”。
const limit = /^(?:先给我看|只给我看看|先预览|只预览|仅预览|(?:先)?(?:别|不要)(?:保存|存))$/u;
export function draftCommand(text) {
  let command = text.trim();
  for (let i = 0; i < 2; i++) {
    const prefix = /^([^，,。；\n]{1,8})[，,。；\n]/u.exec(command);
    if (prefix && limit.test(prefix[1])) command = command.slice(prefix[0].length).trimStart();
    const suffix = /[，,。；\s]([^，,。；！\s]{1,8})[。！]?$/u.exec(command);
    if (suffix && limit.test(suffix[1]))
      command = command
        .slice(0, suffix.index)
        .trimEnd()
        .replace(/[，,。；]$/u, '');
  }
  return { command, previewOnly: command !== text.trim() };
}

// 只对明确的条件新增提前说明限制。其他输入仍须经过完整的逐项匹配，未命中不代表允许创建。
export function requiresConditionalSave(text) {
  const command = draftCommand(text).command.replace(/[\s，,、；;]+/gu, '');
  if (/^(?:请帮我|帮我|请)?(?:先)?(?:翻译|解释|举例|假设|示例|为什么|如何)/u.test(command)) return false;
  const allOrNone = /要么(?:全部?|一起|都)(?:存|保存|新增|创建|收藏|成功)要么/u;
  const dependsOnResult =
    /(?:(?:成功(?:之?后|了)?|存好后?|(?:查不到|找不到|没找到|不存在)(?:时|的话)?)(?:才|再|就|然后)(?:能|可以)?|(?:成功|失败|存好)之?后)(?:请)?(?:帮我)?(?:保存|存|添加|新增|新建|创建|收藏)/u;
  return allOrNone.test(command) || dependsOnResult.test(command);
}

export function fileBookmarkRequest({ resources, text, protocolVersion, window }) {
  return (
    protocolVersion === 2 &&
    window &&
    window.intent !== 'reply' &&
    resources?.length === 1 &&
    resources[0].type === 'file' &&
    /^(?:(?:请帮我|请|帮我)?(?:收藏|保存)(?:这份|这个|所选|选中的)?文件(?:里|中|内)的?(?:所有|全部)链接[。！]?|Bookmark all links in the selected file\.?)$/iu.test(
      draftCommand(text).command,
    )
  );
}
export const resourceSelection = z
  .array(
    z.discriminatedUnion('type', [
      z.strictObject({ type: z.literal('note'), id: noteReadFields.id, version, revision: z.int().positive() }),
      z.strictObject({ type: z.literal('bookmark'), id: noteReadFields.id, version }),
    ]),
  )
  .min(1)
  .max(50);
// 云文件只进指定草稿流程，不能随资料检索、引用或续问扩大范围。
export const turnSelection = resourceSelection.or(z.tuple([fileSelection]));

// 回执只留引用、页位置和最终呈现的检索摘录。笔记原文与标题按原修订回读。
export const materialDelivery = z.strictObject({
  kind: z.literal('materials'),
  resources: resourceSelection,
  coverage: z.enum(['candidates', 'excerpts', 'passages']),
  more: z.boolean(),
  unresolved: z.boolean(),
  items: z
    .array(
      z.strictObject({
        type: z.enum(['note', 'bookmark']),
        id: noteReadFields.id,
        offset: z.int().nonnegative().optional(),
        excerpt: z.string().max(1222).optional(),
        titleHash: z.string().length(64),
      }),
    )
    .max(16),
});

export const evidenceChoice = z.strictObject({
  kind: z.literal('evidence'),
  refs: z
    .array(z.string().regex(/^E[0-6]$/u))
    .min(1)
    .max(6),
  unresolved: z.boolean(),
});

export const reviewDelivery = z.strictObject({
  kind: z.literal('review'),
  decisionId: z.uuid(),
  modeVersion: z.int().positive(),
  expiresAt: z.int().positive(),
  previewOnly: z.literal(true).optional(),
  emptyGroup: z.enum(['todos', 'bookmarks']).optional(),
  reviewHash: z.string().regex(/^[a-f0-9]{64}$/u),
});

// 仅保存不含正文的批准依据和各项业务回执，禁止用客户端字段重建原操作。
export const saveReceipt = z.strictObject({
  kind: z.literal('receipts'),
  review: reviewDelivery,
  reviewVersion: z.int().positive(),
  items: z
    .array(
      z
        .strictObject({
          id: z.string().regex(/^[a-f0-9]{64}$/u),
          position: z.int().positive().max(120),
          operationId: z.uuid(),
          jobId: z.uuid().optional(),
          kind: z.enum(['bookmark', 'todo']),
          status: z.enum(['pending', 'created', 'duplicate', 'name_conflict']),
          resourceId: z.string().min(1).max(64).optional(),
        })
        .refine((i) => i.kind === 'bookmark' || !['duplicate', 'name_conflict'].includes(i.status))
        .refine((i) => !i.jobId || (i.status === 'created' && i.kind === 'todo'))
        .refine((i) => Boolean(i.resourceId) === (i.status === 'created')),
    )
    .min(1)
    .max(120)
    .refine((items) => new Set(items.map((i) => i.operationId)).size === items.length)
    .refine((items) => items.every((i, index) => !index || i.position > items[index - 1].position)),
});

// 只提取本人所给的范围标记，登记请求与执行时用相同规则。原文中的命令不能改变本轮范围。
export function extractionRequest(original) {
  const { text, window, protocolVersion, listIds, todoIds } = original;
  if (protocolVersion !== 2 || !window || listIds || todoIds) return null;
  // 混合指令由本人在材料外提出，不能从纪要内容或模型返参补出另一个目标。
  const { command, previewOnly } = draftCommand(text);
  const notes =
    /^(?:请帮我|帮我|请)?(?:把|从|将)?(?:这篇|这些|所选|选中的)?(?:周会纪要|会议纪要|笔记|纪要|材料)(?:里|中)?的?/u.exec(
      command,
    );
  if (notes) {
    const goals = command.slice(notes[0].length).replace(/[。！]$/u, '');
    const linksFirst =
      /^(?:整理|提取|列出)?(?:没|未)收藏的链接(?:整理出来)?[，,、和并] *(?:列出|提取|整理)(?:我负责的(?:事情|事项|待办)|我的待办)$/u;
    const todosFirst =
      /^(?:整理|提取|列出)(?:我负责的(?:事情|事项|待办)|我的待办)(?:和|及|，|并) *(?:整理|提取|列出)?(?:没|未)收藏的链接$/u;
    if (linksFirst.test(goals) || todosFirst.test(goals)) return { withLinks: true, previewOnly };
  }
  // 分隔符之后的原文不做指令清洗，选择工具时只发前面的要求。
  const header = /^([^：:\n]+)[：:\n]\s*([\s\S]+)$/u.exec(text);
  if (header) {
    const request = draftCommand(header[1]);
    if (
      /^(?:请帮我|请|帮我)?(?:从(?:以下|这段|下面的)?(?:会议纪要|纪要|原文|材料|文本)(?:里|中)?)?(?:提取|整理)(?:出)?(?:我的|本人)?待办(?:事项)?$/u.test(
        request.command,
      )
    )
      return { pasted: header[2], previewOnly: request.previewOnly || previewOnly };
  }
  const selected =
    /^(?:请帮我|请|帮我)?(?:从(?:这些|这篇|所选|选中的)?(?:笔记|纪要|材料)(?:里|中)?)?(?:提取|整理)(?:出)?(?:我的|本人)?待办(?:事项)?[。！]?$/u.test(
      command,
    );
  return selected ? { previewOnly } : null;
}
