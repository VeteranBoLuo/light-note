import { createHash } from 'node:crypto';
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

// 每条要点必须附一段可定位原句。留存交付的要点与位置，恢复时按原修订重建引文。
const pointText = z.string().trim().min(1).max(200);
const evidenceRef = z.string().regex(/^E[1-6]$/u);
// 只能指向本人问题中的连续文字。读完但没找到依据和确需本人消歧是不同结果。
export const gapChoice = z.strictObject({
  kind: z.literal('gap'),
  reason: z.enum(['not_stated', 'ambiguous']),
  subject: z.string().trim().min(1).max(80),
  refs: z.array(evidenceRef).min(1).max(6),
});
export const titleChoice = z.strictObject({
  kind: z.literal('titles'),
  refs: z.array(z.string().min(1).max(3)).min(1).max(16),
});
export const sentenceLimit = 32;
export const analysisChoice = z.strictObject({
  kind: z.literal('analysis'),
  unresolved: z.boolean().optional(),
  points: z
    .array(
      z.union([
        z.strictObject({ ref: evidenceRef, sentence: z.int().min(1).max(sentenceLimit) }),
        z.strictObject({ ref: evidenceRef, text: pointText, quote: z.string().trim().min(2).max(300) }),
      ]),
    )
    .min(1)
    .max(6),
});
const citation = z.strictObject({
  text: pointText.optional(),
  start: z.int().nonnegative(),
  length: z.int().min(2).max(300),
  hash: z.string().length(64),
});
export const materialDelivery = z.strictObject({
  kind: z.literal('materials'),
  resources: resourceSelection,
  coverage: z.enum(['candidates', 'excerpts', 'passages']),
  missingSubject: gapChoice.shape.subject.optional(),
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
        citation: citation.optional(),
      }),
    )
    .max(16),
});

// 可续问的唯一目标必须是实际读过原文的笔记，不把搜索结果或同名候选升级为授权。
export function passageSource(delivery) {
  if (
    delivery?.kind !== 'materials' ||
    delivery.coverage !== 'passages' ||
    delivery.resources?.length !== 1 ||
    !Array.isArray(delivery.items) ||
    !delivery.items.length
  )
    return null;
  const [ref] = delivery.resources;
  return ref.type === 'note' &&
    delivery.items.every((i) => i.type === 'note' && i.id === ref.id && i.offset !== undefined)
    ? ref
    : null;
}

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
const receiptContent = z.strictObject({
  excluded: z
    .array(
      z.strictObject({
        position: z.int().positive().max(120),
        reason: z.enum(['unselected', 'already_saved']),
      }),
    )
    .max(119)
    .optional(),
  integrity: z.string().length(64).optional(),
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
    .refine((items) => new Set(items.map((i) => i.id)).size === items.length)
    .refine((items) => new Set(items.map((i) => i.operationId)).size === items.length)
    .refine((items) => items.every((i, index) => !index || i.position > items[index - 1].position)),
});

// MySQL JSON 会重排对象键。按相同结构解析后对整批选项、操作号及进度做摘要，旧回执只允许查询。
function checksum({ integrity, ...content }) {
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}
export function sealReceipt(value) {
  const parsed = receiptContent.parse(value);
  return { ...parsed, integrity: checksum(parsed) };
}
export const saveReceipt = receiptContent.refine((value) =>
  value.integrity ? value.integrity === checksum(value) : !value.excluded,
);

// 专项入口由本人指定，不从措辞、历史或模型参数推断付款授权。
// 显式入口只处理所选笔记或整段粘贴材料，默认仅预览。旧对话格式只可提出费用选项。
export function extractionSource(original) {
  if (!original.extractTodos) return extractionRequest(original);
  const { window, protocolVersion, listIds, todoIds, resources, text } = original;
  if (
    protocolVersion !== 2 ||
    !window ||
    listIds ||
    todoIds ||
    window.intent === 'reply' ||
    resources?.some((r) => r.type !== 'note') ||
    resources?.length > 10
  )
    return null;
  return { previewOnly: true, ...(!resources && { pasted: text }) };
}

// 兼容旧的提取范围与预览限制。此结果本身不授权专项执行。
export function extractionRequest(original) {
  const { text, window, protocolVersion, listIds, todoIds } = original;
  if (protocolVersion !== 2 || !window || listIds || todoIds || (window.intent === 'reply' && original.resources))
    return null;
  const { command, previewOnly } = draftCommand(text);
  // 操作范围由用户在材料外给出。要求按人、数量或分工整理时只读，即使自动模式也不能切换到保存。
  const header = /^([^：:\n]+)[：:\n]\s*([\s\S]+)$/u.exec(text);
  const request = header ? draftCommand(header[1]) : { command, previewOnly };
  // 混合指令由本人在材料外提出，不能从纪要内容或模型返参补出另一个目标。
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
  // 只在明确的提取命令里判定作用范围。其余材料问答仍由阅读工具处理。
  const goal = request.command.slice(notes?.[0].length ?? 0).replace(/^(?:请帮我|请|帮我)/u, '');
  const assignment =
    /^(按人|按负责人)?(?:整理|提取|列出|归纳|拆分)(?:成|为|出)?(各自的|每个人的|大家的|团队的|分工|[一二两三四五六七八九十\d]+[条项个])?(?:待办(?:事项)?|任务)[。！]?$/u.exec(
      goal,
    );
  if ((header || original.resources) && (assignment?.[1] || assignment?.[2])) {
    return { team: true, ...(header && { pasted: header[2] }) };
  }
  // 分隔符之后的原文不做指令清洗，选择工具时只发前面的要求。
  if (header) {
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
