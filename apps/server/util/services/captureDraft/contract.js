import { z } from 'zod';
import { BOOKMARK_BATCH_MAX_CHARS, BOOKMARK_BATCH_MAX_URLS, BOOKMARK_BATCH_AI_MAX_URLS } from '@lightnote/shared';
import { AI_TODO_EXTRACTION_MAX_CHARS } from '@lightnote/shared/ai-skill-protocol';
import { aiSkillError } from '../../aiSkill/errors.js';

const id = z.string().regex(/^[A-Za-z0-9._:@/-]{1,128}$/u);
const ref = z.strictObject({ type: z.enum(['note', 'file']), id, version: id.optional() });
const requestId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,64}$/u)
  .describe('一次提取的请求标识，重试沿用原值');
const refs = z.array(ref).min(1).max(10);
const sourceSchema = { oneOf: [{ required: ['text'] }, { required: ['resourceRefs'] }] };
const distinct = (values) => new Set(values).size === values.length;
const oneSource = ({ text, resourceRefs }) =>
  text !== undefined
    ? !!text.trim() && !resourceRefs
    : !!resourceRefs && distinct(resourceRefs.map((r) => r.type + ':' + r.id));

export const bookmarkInput = z
  .strictObject({
    requestId,
    text: z.string().max(BOOKMARK_BATCH_MAX_CHARS).optional(),
    resourceRefs: refs.optional(),
  })
  .refine(oneSource)
  .meta(sourceSchema);
export const todoInput = z
  .strictObject({
    requestId,
    text: z.string().max(AI_TODO_EXTRACTION_MAX_CHARS).optional(),
    resourceRefs: refs.optional().describe('同一次选择至多 10 篇笔记或 5 个文件，不能混合'),
    sourceDate: z.iso.date().optional().describe('仅传原文中可确定的日期'),
    instruction: z.string().max(1000).optional(),
    recognizeImages: z.boolean().optional(),
  })
  .refine(oneSource)
  .refine(({ resourceRefs, recognizeImages }) => {
    const type = resourceRefs?.[0]?.type;
    return (
      (!recognizeImages || type === 'file') &&
      (type !== 'file' || resourceRefs.length <= 5) &&
      (!type || resourceRefs.every((r) => r.type === type))
    );
  })
  .meta(sourceSchema);

const tagIds = z.array(id).max(4).refine(distinct);
const name = z.string().trim().min(1).max(255);
export const bookmarkFields = z
  .strictObject({
    name,
    description: z.string().trim().max(255),
    tagIds,
    tagNames: z.array(name).max(4).refine(distinct),
  })
  .refine((v) => v.tagIds.length + v.tagNames.length <= 4);
const minute = z
  .string()
  .regex(/^\d{4}-\d\d-\d\d (?:[01]\d|2[0-3]):[0-5]\d:00$/u)
  .refine((value) => z.iso.date().safeParse(value.slice(0, 10)).success);
export const todoFields = z.strictObject({
  title: name.max(200),
  description: z.string().trim().max(2000),
  priority: z.int().min(0).max(2),
  checklist: z.array(name.max(200)).max(50),
  plannedAt: z.union([z.iso.date(), minute]).nullable(),
  dueAt: minute.nullable(),
  remindAt: minute.nullable(),
  listId: id.max(64).nullable(),
  tagIds,
});

const receipt = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('created'), resourceId: id }),
  z.strictObject({ status: z.literal('duplicate') }),
  z.strictObject({ status: z.literal('skipped') }),
  z.strictObject({ status: z.literal('failed'), code: z.string() }),
]);
const row = {
  itemId: z.uuid(),
  selected: z.boolean(),
  sourceId: z.string(),
  receipt: receipt.nullable(),
};
const bookmark = z.strictObject({
  ...row,
  url: z.string().max(255),
  count: z.int().positive(),
  similar: z.boolean(),
  saved: z.boolean(),
  fields: bookmarkFields,
  aiRequestId: z.uuid().nullable(),
});
const todo = z.strictObject({
  ...row,
  sourceQuote: z.string().min(1).max(300),
  owner: z.enum(['self', 'other', 'unknown']),
  timing: z.enum(['deadline', 'plan', 'reminder', 'unclear', 'none']),
  reminderSuggestion: z.string().nullable(),
  fields: todoFields,
  previewHash: z.string(),
});
const version = { draftId: z.uuid(), revision: z.int().positive() };
const base = {
  ...version,
  reviewHash: z.string().length(64),
  timezone: z.string(),
  resourceRefs: z.array(ref.required()),
  warnings: z.array(z.string()),
  complete: z.boolean(),
};
export const bookmarkOutput = z.strictObject({
  ...base,
  tool: z.literal('prepare_bookmarks'),
  items: z.array(bookmark).max(BOOKMARK_BATCH_MAX_URLS),
  duplicates: z.int(),
  invalid: z.int(),
  overflow: z.int(),
});
export const todoOutput = z.strictObject({
  ...base,
  tool: z.literal('extract_todos'),
  items: z.array(todo).max(20),
  aiRequestId: z.uuid(),
  modelCalled: z.boolean(),
});
export const draftOutput = z.discriminatedUnion('tool', [bookmarkOutput, todoOutput]);
export const reviewContent = z.discriminatedUnion('tool', [
  bookmarkOutput.omit({ reviewHash: true }),
  todoOutput.omit({ reviewHash: true }),
]);
export const readInput = z.strictObject({ draftId: version.draftId });
export const confirmInput = z.strictObject({ ...version, reviewHash: base.reviewHash });
export const enrichInput = z.strictObject({
  ...version,
  itemIds: z.array(z.uuid()).min(1).max(BOOKMARK_BATCH_AI_MAX_URLS).refine(distinct),
});
export const reviseInput = z.strictObject({
  ...version,
  changes: z
    .array(
      z.union([
        z.strictObject({ itemId: z.uuid(), remove: z.literal(true) }),
        z
          .strictObject({
            itemId: z.uuid(),
            selected: z.boolean().optional(),
            fields: z.union([z.strictObject(bookmarkFields.shape).partial(), todoFields.partial()]).optional(),
          })
          .refine((c) => c.selected !== undefined || Object.keys(c.fields || {}).length > 0),
      ]),
    )
    .min(1)
    .max(BOOKMARK_BATCH_MAX_URLS)
    .refine((rows) => distinct(rows.map((r) => r.itemId))),
});

export function parse(schema, raw) {
  const result = schema.safeParse(raw);
  if (!result.success) throw aiSkillError('CAPTURE_INVALID', '请核对输入、资料范围和草稿字段');
  return result.data;
}
