import { permits, reviewEnabled } from './capabilityPolicy.js';
import { TITLE_TOKEN_LIMIT } from './billingPolicy.js';
import { personalEvidence } from './personalEvidence.js';
import { editCandidate, pendingEdit, resolveEdit, canShorten } from './draftReply.js';
import { reminderRequest, reminderTime } from './reminder.js';
import { todoRequestDate } from '../services/todoDueDay.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { extractBookmarkBatch } from '@lightnote/shared';
import redis from '../redisClient.js';
import { bookmarkRows, preview, reviseRows, todoRows } from '../services/captureDraft/items.js';
import { bookmarkOutput, todoOutput } from '../services/captureDraft/contract.js';
import { digest } from '../services/captureDraft/store.js';
import { openCloudTextEdit } from '../services/cloudTextEditService.js';
import { assistantId, decideAssistantStep, effectiveAssistantMode } from './permissionPolicy.js';
import { currentResources } from './resourceQuery.js';
import {
  draftCommand,
  fileBookmarkRequest,
  fileLinkSource,
  fileSelection,
  resourceSelection,
  reviewDelivery,
} from './resourceContract.js';

const REVIEW_TTL_SECONDS = 15 * 60;
const proposal = todoOutput.omit({ reviewHash: true, modelCalled: true, aiRequestId: true }).extend({
  tool: z.literal('propose_todo'),
  fixedAtOffset: z
    .string()
    .regex(/^[+-]\d{2}:\d{2}$/u)
    .optional(),
});
const boundSources = {
  resourceRefs: z.union([
    z.tuple([]),
    resourceSelection.max(10).refine((refs) => refs.every((ref) => ref.type === 'note')),
  ]),
};
const extraction = todoOutput.omit({ reviewHash: true }).extend(boundSources);
const bookmarks = bookmarkOutput.omit({ reviewHash: true }).extend({
  resourceRefs: boundSources.resourceRefs.or(z.tuple([fileSelection])),
});
const group = z
  .array(z.discriminatedUnion('tool', [bookmarks, proposal, extraction]))
  .min(1)
  .max(2);

const cacheContent = z.union([
  group,
  z.strictObject({
    drafts: group,
    requireSelection: z.literal(true),
    choice: pendingEdit.optional(),
    destinations: z
      .record(
        z.uuid(),
        z.strictObject({
          id: assistantId.max(36),
          name: z.string().min(1).max(80),
          version: z.string().length(64),
        }),
      )
      .optional(),
    originalTitles: z.record(z.uuid(), z.string().min(1).max(200)).optional(),
  }),
]);

export const creationTools = [
  {
    name: 'prepare_bookmarks',
    flow: 'flow:save_bookmark/assistant',
    action: '收藏本条消息中的全部链接',
    instruction: '要求收藏且消息中已有网址时选 prepare_bookmarks 一次，由系统提取全部链接。缺少网址请用户粘贴。',
    description: '本人明确要求收藏消息内的全部链接时，生成书签预览。仅调用一次，不替用户勾选或保存。',
    input: z.strictObject({ sourceRef: z.literal('message') }),
  },
  {
    name: 'propose_todo',
    flow: 'flow:save_todo/assistant',
    action: '新增普通待办或一次站内提醒',
    instruction: '提醒只摘录最终有效的时间原话，缺时刻用 time 追问，原问题只缺时刻时只摘录本人补充的时刻。',
    description:
      '本人要求新增待办时，从原话逐字摘录要做的事作为标题，去掉创建指令，保留任务动作。指定站内提醒时 reminderQuote 只填时间原话。每项调用一次，不保存。',
    input: z.strictObject({
      title: z.string().trim().min(1).max(200),
      reminderQuote: z.string().trim().min(1).max(64).optional(),
    }),
  },
];

// 业务能力的投影只用于缩小候选，执行与交付仍须复核。停用后重新开放不复活原请求。
export function availableCreationTools(policy, basis) {
  return creationTools.filter((tool) => permits(policy, [tool.flow], basis));
}

// 旧任务的确认权限只能读取已登记的版本，不能在缺失时补建默认设置。
export async function reviewPreferences(conn, userId, lock = false) {
  const [[row]] = await conn.query(
    `SELECT mode,mode_version AS modeVersion FROM ai_assistant_preferences WHERE user_id=?${lock ? ' FOR UPDATE' : ''}`,
    [userId],
  );
  return row;
}

export function canReview(current, prefs, task) {
  return (
    current?.userId === task.userId &&
    current.version === task.policyRevision &&
    current.tokenLimit === task.tokenLimit &&
    effectiveAssistantMode(current, prefs) !== 'view_only'
  );
}

const singleUrl = (url) => /^https?:\/\/[\x21-\x7e]+$/iu.test(url) && !/https?:\/\/.*https?:\/\//iu.test(url);
// 同一目标若可能夹带条件、额外动作或目标，不能据模型划出的标题判断请求完整。
const compoundTitle =
  /[和与及并再或不别勿没若]|顺便|另外|然后|同时|接着|之后|翻译|引用|预览|能否|可否|如何|怎么|什么|帮我|新增|添加|保存|收藏|删除|修改|分享|发送|清单|标签|优先级/u;
const timeOrQualifier = /[每点时]|本周|下周|周[一二三四五六日天]|明天|后天|今天|早上|上午|下午|晚上/u;

function ordinaryTitle(title, named = false) {
  if (
    !title ||
    (!named &&
      /[?!]|别存|别建|勿建|勿存|能否|可否|能不能|假如|假设|先看|举例|举个例|翻译成|什么意思|怎么用|了吗|吗$/u.test(
        title,
      )) ||
    /[，。？！、：“”「」]|如果|不要|先别|别保存|先不|取消|不需要|不用|仅预览|只预览|成功后|否则|查不到|要么|全部|提醒|截止|标签|每天|每周|每月|今天|明天|后天|明[早晚]|今[早晚]|下周|周[一二三四五六日天]|点钟|[零〇一二两三四五六七八九十]点|\d[:时点月]|\d{4}-\d{2}-\d{2}|https?:|(?:新增|添加|新建)待办/u.test(
      title,
    )
  )
    return false;
  return true;
}

// 模型只提议。原始目标必须能从本人本轮逐项还原，不能从模型选择的子集反推用户只要这些。
function matchDirectRequest(text, calls) {
  const titles = [];
  const urls = [];
  let namedTitle = false;
  for (const clause of text
    .split(/[\n；]+/u)
    .map((s) => s.trim())
    .filter(Boolean)) {
    const bookmarks =
      /^(?:请|帮我|请帮我)?(?:收藏|添加书签|新增书签|保存书签)(?:这些链接|这个链接|链接)?[：:\s]*(.+)$/u.exec(clause);
    if (bookmarks) {
      for (const part of bookmarks[1].split(/(?:\s+和\s+|[\s、，]+)/u)) {
        const batch = extractBookmarkBatch(part);
        if (
          !/^https?:\/\//iu.test(part) ||
          batch.items.length !== 1 ||
          batch.invalid ||
          batch.duplicates ||
          batch.items[0].url !== part
        )
          return null;
        urls.push(part);
      }
      continue;
    }
    const named = /^(?:请|帮我|请帮我)?(?:新增|新建|添加)(?:一条|一个)?名叫(?:‘([^‘’]+)’|“([^“”]+)”)的待办。?$/u.exec(
      clause,
    );
    const title = named
      ? (named[1] ?? named[2]).trim()
      : /^(?:请|帮我|请帮我)?(?:新增|新建|添加)(?:一条|一个)?待办[：:\s]*(.+)$/u.exec(clause)?.[1];
    if (!ordinaryTitle(title, named)) return null;
    namedTitle = Boolean(named);
    titles.push(title);
  }
  const proposed = calls.filter((c) => c.name === 'propose_todo').map((c) => c.arguments.title);
  const remaining = new Set(titles);
  if (
    proposed.length !== titles.length ||
    // 并行提议的顺序不表示条目身份。逐一消费本人原文中的独立目标，既不漏项也不重复认领。
    proposed.some((t) => !remaining.delete(t)) ||
    calls.length !== titles.length + Number(urls.length > 0) ||
    remaining.size !== 0
  )
    return null;
  return { titles, urls, namedTitle };
}

// 只能证明原文中连续列举了哪些标题，不能证明句子两端的意图。此结果始终仅预览。
// 逐段认领而非按模型返回顺序配对。首尾允许有说明文字，中间不得跨段、漏段或重用一项。
function listedPreview(text, calls) {
  if (calls.length < 2 || calls.some((call) => call.name !== 'propose_todo')) return null;
  const parts = text.split(/[,，、;；\r\n]/u).map((part) => part.trim());
  if (parts.length !== calls.length || extractBookmarkBatch(text).items.length) return null;
  const titles = [];
  const proposed = calls.map((call) => call.arguments.title);
  for (const [index, part] of parts.entries()) {
    const matches = proposed.filter((title) =>
      index === 0 ? part.endsWith(title) : index === parts.length - 1 ? part.startsWith(title) : part === title,
    );
    const [title] = matches;
    if (
      matches.length !== 1 ||
      !ordinaryTitle(title) ||
      titles.includes(title) ||
      text.indexOf(title) !== text.lastIndexOf(title)
    )
      return null;
    titles.push(title);
  }
  return { titles, urls: [], previewOnly: true };
}

// 只核对模型已提议的一个普通目标。目标两侧独立检查，不能跨过目标拼词，也不授予自动写入权。
function matchReviewTarget(text, calls) {
  if (calls.length !== 1 || /[\r\n；;]/u.test(text)) return null;
  const todo = calls[0].name === 'propose_todo';
  if (!todo && calls[0].name !== 'prepare_bookmarks') return null;
  const batch = extractBookmarkBatch(text);
  if (batch.invalid || batch.duplicates || batch.items.length !== (todo ? 0 : 1)) return null;
  const target = todo ? calls[0].arguments.title : batch.items[0].url;
  if (todo) {
    if (
      !ordinaryTitle(target) ||
      !/^[\p{L}\p{N} ]{2,}$/u.test(target) ||
      compoundTitle.test(target) ||
      timeOrQualifier.test(target) ||
      /待办|仅|只|吗/u.test(target)
    )
      return null;
  } else if (!singleUrl(target)) return null;

  const literal = todo && text.includes('“' + target + '”') ? '“' + target + '”' : target;
  const parts = text.split(literal);
  if (parts.length !== 2) return null;

  // 按角色核对，无固定语序。保留分隔，避免跨目标或跨动作拼词。未知成分可能是条件或漏项。
  const tokens = todo
    ? /(待办事项|待办)|(新增|新建|创建|添加|加|建|记|放)|叫/gu
    : /(我的收藏|书签|收藏)|(添加|新增|保存|加|存|放)|(?:这个)?(?:网址|网页|链接)/gu;
  const objects = [];
  let actions = 0;
  const rest = parts
    .map((part) =>
      part.replace(tokens, (_, object, action) => {
        if (object) objects.push(object);
        if (action) actions++;
        return ' ';
      }),
    )
    .join(' ');
  if (objects.length !== 1) return null;
  // “收藏”可以独立作动词。“在收藏里”只表示位置。
  const residue = rest.replace(/请|麻烦|帮我|给我|我的|一下|一?[条个项]|[把将吧，,。！：: ]/gu, '');
  if (actions === 0) {
    if (objects[0] !== '收藏' || residue) return null;
  } else if (actions !== 1 || /[^在进到入成里中为]/u.test(residue)) return null;
  return todo ? { titles: [target], urls: [] } : { titles: [], urls: [target] };
}

// 带提醒的待办只允许一项。可在独立的下一句收藏链接，仍须逐句与工具整组对应。
function matchTimedRequest(original, supplements, requestedAt, calls) {
  const clauses = original.text
    .split(/[；\n]+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  if (clauses.length === 1) return reminderRequest({ original, supplements }, requestedAt, calls);
  if (clauses.length !== 2 || calls.length !== 2 || supplements.length) return null;
  const linkCalls = calls.filter((c) => c.name === 'prepare_bookmarks');
  if (linkCalls.length !== 1) return null;
  const links = matchDirectRequest(clauses[1], linkCalls);
  if (!links?.urls.length || links.titles.length) return null;
  const timed = reminderRequest(
    { original: { ...original, text: clauses[0] }, supplements },
    requestedAt,
    calls.filter((c) => c.name === 'propose_todo'),
  );
  return timed && { ...timed, urls: links.urls };
}

function cacheKey(userId, taskId, decisionId) {
  return 'assistant:review:v1:' + digest([userId, taskId, decisionId]);
}
function fingerprint(task, review, raw) {
  return digest([
    task.userId,
    task.requestId,
    task.taskId,
    task.taskVersion,
    task.policyRevision,
    review.decisionId,
    review.modeVersion,
    review.expiresAt,
    ...(review.previewOnly || review.emptyGroup ? [review.previewOnly, review.emptyGroup] : []),
    raw,
  ]);
}

function entries(drafts, decisionId, edit) {
  let position = 0;
  return drafts.flatMap((draft) =>
    draft.items.map((row) => ({
      draft,
      row,
      position: ++position,
      choice: edit?.choice,
      destination: edit?.destinations?.[row.itemId],
      beforeTitle: edit?.originalTitles?.[row.itemId],
      requireSelection: edit?.requireSelection,
      kind: draft.tool === 'prepare_bookmarks' ? 'bookmark' : 'todo',
      id: digest([
        decisionId,
        draft.draftId,
        draft.revision,
        draft.tool,
        draft.timezone,
        draft.fixedAtOffset,
        row.itemId,
        row.url,
        row.fields,
      ]),
    })),
  );
}

export async function validSources(conn, userId, draft) {
  return !draft.resourceRefs.length || Boolean(await currentResources(conn, userId, draft.resourceRefs, true));
}

// 只接受本人从原卡选中的清单。数据库时间精度为秒，名称本身也参与版本核对。
export async function readDestinations(conn, userId, ids) {
  if (!ids.length) return new Map();
  const [rows] = await conn.query(
    `SELECT id, name, color, UNIX_TIMESTAMP(create_time) AS created, UNIX_TIMESTAMP(update_time) AS updated
     FROM todo_lists WHERE user_id=? AND id IN (?) ORDER BY id FOR UPDATE`,
    [userId, [...new Set(ids)]],
  );
  return new Map(
    rows.map(({ id, name, color, created, updated }) => [
      id,
      { id, name, version: digest([userId, id, name, color, created, updated]) },
    ]),
  );
}

export async function validDestinations(conn, userId, items) {
  const expected = items.flatMap((item) => (item.destination ? [item.destination] : []));
  if (!expected.length) return true;
  const current = await readDestinations(
    conn,
    userId,
    expected.map((ref) => ref.id),
  );
  return expected.every((ref) => current.get(ref.id)?.version === ref.version && current.get(ref.id).name === ref.name);
}

function sourceNumber(draft, row) {
  return draft.resourceRefs.findIndex((ref) => ref.type + ':' + ref.id === row.sourceId) + 1;
}

function allowed(req, prefs, task, items, suggestions = false, previewOnly = false) {
  const first = items[0]?.draft;
  if (first?.fixedAtOffset && items.slice(1).some((i) => i.kind !== 'bookmark' || i.draft.resourceRefs.length))
    return false;
  const inferred = first?.tool === 'extract_todos' || Boolean(first?.resourceRefs.length);
  if (suggestions && !inferred) return false;
  // 同卡的两个资料子稿必须绑定同一批、同一顺序、同一修订的笔记。只验首组来源才足以覆盖整卡。
  const last = items.at(-1)?.draft;
  if (
    inferred &&
    last !== first &&
    (first.tool !== 'prepare_bookmarks' ||
      last.tool !== 'extract_todos' ||
      !first.resourceRefs.length ||
      digest(first.resourceRefs) !== digest(last.resourceRefs))
  )
    return false;
  if (
    !items.length ||
    items.some(
      ({ draft, row, destination, kind, requireSelection }) =>
        !draft.complete ||
        (draft.tool === 'extract_todos' && (!inferred || !draft.modelCalled)) ||
        (draft.resourceRefs.length
          ? !inferred || draft.tool === 'propose_todo' || !sourceNumber(draft, row)
          : row.sourceId !== 'input') ||
        row.receipt ||
        row.selected ||
        row.fields.description ||
        row.fields.priority ||
        row.fields.tagIds.length ||
        row.fields.tagNames?.length ||
        (row.fields.listId ?? null) !== (destination?.id ?? null) ||
        (destination && (kind !== 'todo' || suggestions || !requireSelection || draft.revision <= 1)) ||
        (row.fields.remindAt
          ? row !== items[0].row || draft.tool !== 'propose_todo' || row.timing !== 'reminder' || !draft.fixedAtOffset
          : !!draft.fixedAtOffset) ||
        row.fields.plannedAt ||
        (row.fields.dueAt &&
          (!items[0].requireSelection ||
            draft.tool !== 'propose_todo' ||
            draft.revision <= 1 ||
            row.timing !== 'deadline' ||
            row.fields.remindAt ||
            !row.fields.dueAt.endsWith(' 23:59:00'))) ||
        row.fields.checklist?.length ||
        row.aiRequestId ||
        (row.owner &&
          row.owner !== 'self' &&
          !(suggestions && draft.tool === 'extract_todos' && row.owner === 'other')),
    )
  )
    return false;
  const step = decideAssistantStep(
    req,
    {
      userId: task.userId,
      mode: suggestions ? 'view_only' : prefs.mode,
      version: prefs.modeVersion,
      autoEnabled: false,
    },
    {
      userId: task.userId,
      modeVersion: prefs.modeVersion,
      allowed: true,
      cost: 'covered',
      operation: {
        kind: 'create',
        intent: previewOnly ? 'preview' : inferred ? 'inferred' : 'explicit',
        items: items.map((i) => (i.row.fields.remindAt ? 'todo_with_requested_in_app_reminder' : i.kind)),
      },
    },
  );
  return suggestions
    ? step === 'answer'
    : previewOnly
      ? step === 'preview'
      : ['confirm', 'select_and_confirm'].includes(step);
}

// 只能在整轮逐字核对之后调用。去重前数量、首次请求和本轮补充缺一不可。
// 普通标题可能包含第二个动作、条件或时间。语义不够确定时仍走本人确认。
function singleDirectRequest(task, original, supplements, calls, request) {
  if (
    original.window.supportsAutomatic !== true ||
    original.window.intent === 'reply' ||
    task.taskVersion !== 1 + supplements.length ||
    calls.length !== 1 ||
    request.titles.length + request.urls.length !== 1 ||
    /[\n；]/u.test(original.text)
  )
    return false;
  if (supplements.length && (!request.explicitCreation || !supplements[0].supportsAutomatic)) return false;
  if (request.urls.length) return !supplements.length && singleUrl(request.urls[0]);
  const title = request.titles[0];
  // 有明确标题边界时按标题原文核对；口语中并列的多个动作即使被模型合为一项也不自动保存。
  if (request.namedTitle) return true;
  const actions = title.match(/买|取|拿|寄|送|交|打车|打电话|开会|联系|接|去|读|写|跑步|吃|喝|订|预订|整理|复习|看/gu);
  return (
    actions?.length === 1 &&
    title.startsWith(actions[0]) &&
    /^\p{Script=Han}{2,16}$/u.test(title) &&
    !compoundTitle.test(title) &&
    !timeOrQualifier.test(title) &&
    !/[还假例先只吗呢吧请建]/u.test(title)
  );
}

// 预览正文仅缓存一份，决定和内容指纹随原交付入库。每一版使用新键，不覆盖已经展示的版本。
export async function prepareDirectReview(db, req, task, context, calls, policy, bindAutomatic) {
  const { original, supplements } = context;
  const clarify = { kind: 'clarification', reason: 'scope' };
  if (
    original.protocolVersion !== 2 ||
    !original.window ||
    original.resources ||
    original.listIds ||
    original.todoIds ||
    supplements.length > 1
  )
    return clarify;
  const timed = calls.some((c) => c.arguments.reminderQuote) || supplements.length > 0;
  const message = draftCommand(original.text);
  const reply = supplements[0] && draftCommand(supplements[0].text);
  const direct = timed
    ? matchTimedRequest(
        { ...original, text: message.command },
        reply ? [{ ...supplements[0], text: reply.command }] : [],
        task.requestedAt,
        calls,
      )
    : matchDirectRequest(message.command, calls);
  const request =
    direct ??
    (!timed &&
      (matchReviewTarget(message.command, calls) ??
        (original.window.intent !== 'reply' && listedPreview(message.command, calls))));
  const previewOnly = Boolean(message.previewOnly || reply?.previewOnly || request?.previewOnly);
  if (!request) return timed ? { kind: 'clarification', reason: 'time' } : clarify;
  const prefs = await reviewPreferences(db, task.userId);
  const current = await policy(task.userId);
  if (!canReview(current, prefs, task) || prefs.modeVersion !== original.window.modeVersion) return clarify;
  const timezone = original.timeZone;
  const base = () => ({ draftId: randomUUID(), revision: 1, resourceRefs: [], timezone });
  const drafts = [];
  if (request.urls.length) {
    const batch = await bookmarkRows({ text: request.urls.join('\n') }, [], task.userId, { database: db });
    if (batch.invalid || batch.overflow || !batch.complete) return clarify;
    // 预览会合并完全相同的链接，按原文首次出现的顺序和次数复核，不能只信 complete。
    const counts = new Map();
    for (const url of request.urls) counts.set(url, (counts.get(url) ?? 0) + 1);
    const urls = [...counts.keys()];
    if (
      batch.items.length !== urls.length ||
      batch.items.some((row, i) => row.url !== urls[i] || row.count !== counts.get(row.url))
    )
      return clarify;
    drafts.push({ ...base(), ...batch, items: batch.items.map((row) => ({ ...row, selected: false })) });
  }
  if (request.titles.length) {
    drafts.push({
      ...base(),
      tool: 'propose_todo',
      fixedAtOffset: request.time?.offset,
      complete: true,
      warnings: [],
      items: request.titles.map((title) => {
        const fields = {
          title,
          description: '',
          priority: 0,
          checklist: [],
          plannedAt: null,
          dueAt: null,
          remindAt: request.time?.local ?? null,
          listId: null,
          tagIds: [],
        };
        return {
          itemId: randomUUID(),
          sourceId: 'input',
          sourceQuote: title,
          owner: 'self',
          timing: request.time ? 'reminder' : 'none',
          reminderSuggestion: null,
          selected: false,
          receipt: null,
          fields,
          previewHash: preview(fields, timezone, request.time?.offset),
        };
      }),
    });
  }
  // 保持原文顺序，先提交待办和其排期。过期须重选时还没有任何已提交的书签。
  if (request.time && request.urls.length) drafts.reverse();
  const checked = group.parse(drafts);
  const items = entries(checked, task.runId);
  if (!allowed(req, prefs, task, items, false, previewOnly)) return clarify;
  if (request.time && request.time.epochMs <= Date.now()) return { kind: 'clarification', reason: 'time' };
  if (items.every((i) => i.row.saved)) return { kind: 'answer', text: '这些链接已经收藏，没有新增书签。' };
  const expiresAt = Date.now() + REVIEW_TTL_SECONDS * 1000;
  if (
    direct &&
    bindAutomatic &&
    !previewOnly &&
    effectiveAssistantMode(current, prefs) === 'auto_execute' &&
    singleDirectRequest(task, original, supplements, calls, request)
  ) {
    // 原始内容只留在本次调用栈里。既不签发待点击的卡，也不能从重放或后台补账恢复提交权。
    const review = { kind: 'review', decisionId: task.runId, modeVersion: prefs.modeVersion, expiresAt };
    const raw = JSON.stringify(checked);
    const receipt = reviewDelivery.parse({ ...review, reviewHash: fingerprint(task, review, raw) });
    bindAutomatic(raw);
    return receipt;
  }
  return cacheReview(task, checked, prefs.modeVersion, expiresAt, { previewOnly });
}

export const selectionLinkTool = {
  name: 'prepare_bookmarks',
  description: '只准备本轮所选材料中的链接以供本人核对。不能保存。',
  input: z.strictObject({ sourceRef: z.literal('selection') }),
};

// 只允许本人明确要求处理整组选材。模型看不到原文，提取链接和精确查重由已有服务完成。
export function selectedBookmarkPlan({ original, supplements }) {
  const { resources, protocolVersion, window } = original;
  const { command: text } = draftCommand(original.text);
  if (
    protocolVersion !== 2 ||
    !window ||
    window.intent === 'reply' ||
    supplements.length ||
    !resources?.length ||
    resources.length > 10
  )
    return null;
  const notes =
    resources.every((ref) => ref.type === 'note') &&
    /^(?:请帮我|请|帮我)?(?:把|将)?(?:收藏|保存)?(?:这些|这篇|所选|选中的)?笔记(?:里|中|内)的?(?:所有|全部)链接(?:都)?(?:收藏|保存为书签)?[。！]?$/u.test(
      text,
    ) &&
    /(?:收藏|保存为书签)/u.test(text);
  if (!notes && !fileBookmarkRequest(original)) return null;
  return {
    tools: [selectionLinkTool],
    instruction: '仅调用一次 prepare_bookmarks，来源为 selection，服务端负责提取，禁止声称已保存。',
  };
}

// 解析片段有重叠，可能从网址中间截断。只读取本人已选版本的完整有界文本，不触发解析任务或识图。
export async function fileBookmarkRows(db, userId, ref, signal) {
  try {
    const file = await openCloudTextEdit({ userId, id: ref.id, signal, expectedVersion: ref.version }, db);
    if (!fileLinkSource(file.fileName)) throw Error();
    const batch = await bookmarkRows({ text: file.content }, [], userId, { database: db });
    if (!batch.complete || batch.invalid || batch.overflow) throw Error();
    for (const row of batch.items) row.sourceId = 'file:' + ref.id;
    return batch;
  } catch (error) {
    if (signal.aborted) throw error;
    throw Object.assign(Error('ASSISTANT_FILE_SCOPE'), { code: 'ASSISTANT_FILE_SCOPE', status: 409 });
  }
}

export async function prepareSelectedBookmarks(db, req, task, original, policy, fileBatch) {
  const prefs = await reviewPreferences(db, task.userId);
  if (!canReview(await policy(task.userId), prefs, task) || prefs.modeVersion !== original.window.modeVersion)
    throw Error('ASSISTANT_REVIEW_CHANGED');
  const resourceRefs = original.resources;
  const batch = fileBatch ?? (await bookmarkRows({}, resourceRefs, task.userId, { database: db }));
  if (!batch.complete || batch.invalid || batch.overflow)
    throw Object.assign(Error('ASSISTANT_EXTRACTION_UNAVAILABLE'), {
      code: 'ASSISTANT_EXTRACTION_UNAVAILABLE',
      status: 409,
    });
  if (!batch.items.length) return { kind: 'answer', text: '所选材料中没有可收藏的链接。' };
  if (batch.items.every((row) => row.saved)) return { kind: 'answer', text: '这些链接已经收藏，没有新增书签。' };
  const checked = group.parse([bookmarkDraft(batch, original)]);
  const { previewOnly } = draftCommand(original.text);
  if (!allowed(req, prefs, task, entries(checked, task.runId), false, previewOnly))
    throw Error('ASSISTANT_REVIEW_CHANGED');
  return cacheReview(task, checked, prefs.modeVersion, Date.now() + REVIEW_TTL_SECONDS * 1000, { previewOnly });
}

function bookmarkDraft(batch, original) {
  return {
    ...batch,
    draftId: randomUUID(),
    revision: 1,
    resourceRefs: original.resources,
    timezone: original.timeZone,
    items: batch.items.map((row) => ({ ...row, selected: false })),
  };
}

// 推断项只保存用户看到的标题，证据和原文时间用于核对，不隐式创建描述、子项、优先级或提醒。
export async function prepareExtractionReview(
  req,
  task,
  prefs,
  response,
  original,
  { suggestions, links, previewOnly, sourceTexts, team },
) {
  const timezone = original.timeZone;
  const content = todoRows(response, timezone);
  // 他人的两处原文由只读分工协议核对，仅能展示。本人仍须通过原有独立核验。
  const required = new Set();
  const rows = content.items.filter((row) =>
    row.owner === 'other' ? team && suggestions : personalEvidence(row, sourceTexts, required),
  );
  if (!suggestions) {
    const incomplete = rows.some((row) => !required.delete(JSON.stringify([row.sourceId, row.fields.title])));
    if (incomplete || required.size)
      throw Object.assign(Error('ASSISTANT_EXTRACTION_UNAVAILABLE'), {
        code: 'ASSISTANT_EXTRACTION_UNAVAILABLE',
        status: 409,
      });
  }
  if (!rows.length && !links?.items.length)
    return { kind: 'empty_extraction', ...(links && { mixed: true }), ...(team && { team: true }) };
  const items = rows.map((row) => {
    const fields = {
      title: row.fields.title,
      description: '',
      priority: 0,
      checklist: [],
      plannedAt: null,
      dueAt: null,
      remindAt: null,
      listId: null,
      tagIds: [],
    };
    return { ...row, fields, selected: false, previewHash: preview(fields, timezone) };
  });
  const drafts = [];
  if (links?.items.length) drafts.push(bookmarkDraft(links, original));
  if (items.length)
    drafts.push({
      ...content,
      draftId: randomUUID(),
      revision: 1,
      resourceRefs: original.resources ?? [],
      timezone,
      items,
    });
  const checked = group.parse(drafts);
  if (!allowed(req, prefs, task, entries(checked, task.runId), suggestions, previewOnly))
    throw Error('ASSISTANT_EXTRACTION_UNAVAILABLE');
  const emptyGroup = links && (!items.length ? 'todos' : !links.items.length ? 'bookmarks' : undefined);
  return cacheReview(task, checked, prefs.modeVersion, Date.now() + REVIEW_TTL_SECONDS * 1000, {
    suggestions,
    previewOnly: !suggestions && previewOnly,
    emptyGroup,
  });
}

async function cacheReview(task, checked, modeVersion, expiresAt, { suggestions, edit, previewOnly, emptyGroup } = {}) {
  const raw = JSON.stringify(edit ? cacheContent.parse({ drafts: checked, ...edit }) : checked);
  const review = {
    kind: 'review',
    decisionId: task.runId,
    modeVersion,
    expiresAt,
    ...(previewOnly && { previewOnly: true }),
    ...(emptyGroup && { emptyGroup }),
  };
  const ttl = Math.ceil((expiresAt - Date.now()) / 1000);
  if (ttl <= 0) throw Object.assign(Error('ASSISTANT_REVIEW_EXPIRED'), { status: 409 });
  // 同一轮 AI 改稿先备好原稿，再独立写入候选。只有数据库选定的指纹可读，不能覆盖上一版。
  const reviewHash = fingerprint(task, review, raw);
  const stored = await redis.set(cacheKey(task.userId, task.taskId, reviewHash), raw, {
    NX: true,
    EX: Math.min(ttl, REVIEW_TTL_SECONDS),
  });
  if (!stored) throw Error('ASSISTANT_PREVIEW_UNAVAILABLE');
  const receipt = reviewDelivery.parse({ ...review, reviewHash });
  return suggestions ? { ...receipt, kind: 'suggestions' } : receipt;
}

// 以原始条目标识保留对照。移出或手动改名后不再保留该条旧标题，其他条目不受重新编号影响。
function originalTitles(items, skip) {
  return Object.fromEntries(items.filter((i) => i !== skip && i.beforeTitle).map((i) => [i.row.itemId, i.beforeTitle]));
}

function destinations(items) {
  return Object.fromEntries(
    items
      .filter((i) => i.destination && i.draft.items.some((r) => r.itemId === i.row.itemId))
      .map((i) => [i.row.itemId, i.destination]),
  );
}

// 编辑只更新预览，保留条目标识和原到期时间。新决定覆盖整组，原选项不能迁移。
export async function reviseReview({ task, review, items, destination }, data) {
  const edit = data.enableSelection && review.previewOnly ? {} : resolveEdit(items, data);
  if (!edit) return null;
  const drafts = [...new Set(items.map((i) => i.draft))];
  if ('listId' in data) {
    const target = edit.target;
    if (
      target?.kind !== 'todo' ||
      target.row.fields.listId === data.listId ||
      (destination?.id ?? null) !== data.listId
    )
      return null;
    const { draft, row } = target;
    draft.items = reviseRows(draft, [{ itemId: row.itemId, fields: { listId: data.listId } }]);
    draft.revision++;
    target.destination = destination;
  } else if (edit.keep) {
    for (const draft of drafts) {
      const changes = draft.items
        .filter((row) => row !== edit.keep.row)
        .map(({ itemId }) => ({ itemId, remove: true }));
      draft.items = reviseRows(draft, changes);
      draft.revision++;
    }
  } else if (edit.weekday) {
    const draft = drafts[0];
    const date = todoRequestDate(task.requestedAt, draft.timezone);
    const day = date.add({ days: (edit.weekday - date.dayOfWeek + 7) % 7 });
    const due = reminderTime('23:59', day, draft.timezone);
    if (!due || due.epochMs <= Date.now() || draft.items.every((row) => row.fields.dueAt === due.local))
      throw Object.assign(Error('ASSISTANT_DRAFT_INSTRUCTION'), { code: 'ASSISTANT_DRAFT_INSTRUCTION' });
    const changes = draft.items.map(({ itemId }) => ({ itemId, fields: { dueAt: due.local } }));
    draft.items = reviseRows(draft, changes).map((row) => ({ ...row, timing: 'deadline' }));
    draft.revision++;
  } else if (edit.target && !applyEdit(items, edit)) return null;
  // 澄清、撤销澄清也换卡。批量删到只剩一项时仍要重新勾选。
  const meta =
    'listId' in data || items.length > 1 || items[0].requireSelection || review.previewOnly
      ? {
          requireSelection: true,
          choice: edit.choice,
          destinations: destinations(items),
          originalTitles: originalTitles(
            edit.keep ? [edit.keep] : items,
            edit.reminderQuote || 'listId' in data ? null : edit.target,
          ),
        }
      : undefined;
  const next = { ...task, runId: randomUUID(), taskVersion: task.taskVersion + 1 };
  return cacheReview(next, group.parse(drafts.filter((d) => d.items.length)), review.modeVersion, review.expiresAt, {
    edit: meta,
    previewOnly: review.previewOnly && !data.enableSelection,
    emptyGroup: review.emptyGroup,
  });
}

function applyEdit(items, { target, title, reminderQuote, remove }) {
  if (target.row.saved) return false;
  const { draft, row } = target;
  const field = target.kind === 'bookmark' ? 'name' : 'title';
  let fields;
  if (remove) {
    if (!items.some((i) => i !== target && !i.row.saved)) return false;
  } else if (reminderQuote) {
    if (!row.fields.remindAt || target !== items[0]) return false;
    const time = reminderTime(reminderQuote, row.fields.remindAt.slice(0, 10), draft.timezone);
    if (
      !time ||
      (time.local === row.fields.remindAt && time.offset === draft.fixedAtOffset) ||
      time.epochMs <= Date.now()
    )
      throw Object.assign(Error('ASSISTANT_REMINDER_TIME'), { code: 'ASSISTANT_REMINDER_TIME' });
    draft.fixedAtOffset = time.offset;
    fields = { remindAt: time.local };
  } else {
    if (row.fields[field] === title) return false;
    fields = { [field]: title };
  }
  draft.items = reviseRows(draft, [{ itemId: row.itemId, fields, remove }]);
  draft.revision++;
  return true;
}

export async function readReviewCache(userId, taskId, { decisionId, reviewHash }) {
  // 兼容切换前尚在 15 分钟期限内的卡片。无论命中哪一版都必须验完整指纹。
  return (await redis.get(cacheKey(userId, taskId, reviewHash))) ?? redis.get(cacheKey(userId, taskId, decisionId));
}

// 在事务外检查当前备份，避免用进程内副本重新生成已失效的草稿。
export async function intactReviewCache(task, review) {
  const raw = await readReviewCache(task.userId, task.taskId, review);
  return !!raw && fingerprint(task, review, raw) === review.reviewHash;
}

export async function verifyReview(conn, req, task, review, prefs, raw, now, remaining) {
  if (
    !raw ||
    task.runId !== review.decisionId ||
    prefs.modeVersion !== review.modeVersion ||
    !Number.isFinite(now) ||
    now >= review.expiresAt ||
    fingerprint(task, review, raw) !== review.reviewHash
  )
    return null;
  const parsed = cacheContent.safeParse(JSON.parse(raw));
  if (!parsed.success) return null;
  const items = Array.isArray(parsed.data)
    ? entries(parsed.data, review.decisionId)
    : entries(parsed.data.drafts, review.decisionId, parsed.data);
  if (!(await reviewEnabled(conn, task, items, review.kind === 'suggestions'))) return null;
  if (!allowed(req, prefs, task, items, review.kind === 'suggestions', review.previewOnly)) return null;
  // 已完成或未勾选的项只供对账，不再要求它们的目标仍可写。
  const writing = remaining
    ? items.filter((item) => remaining.some((r) => r.id === item.id && r.status === 'pending'))
    : items;
  if (!(await validDestinations(conn, task.userId, writing))) return null;
  return (await validSources(conn, task.userId, items[0].draft)) ? items : null;
}

// 原稿与结果共用同一新执行号、同一到期时间。保留的旧标题只进入短期内容缓存。
export function titleReview(task, { review, items, target }, value) {
  const text = target.row.fields.name ?? target.row.fields.title;
  if (value !== undefined && !applyEdit(items, { target, title: value })) return null;
  const drafts = group.parse([...new Set(items.map((i) => i.draft))]);
  return cacheReview(task, drafts, review.modeVersion, review.expiresAt, {
    edit: {
      requireSelection: true,
      destinations: destinations(items),
      originalTitles: { ...originalTitles(items), [target.row.itemId]: target.beforeTitle ?? text },
    },
    previewOnly: review.previewOnly,
    emptyGroup: review.emptyGroup,
  });
}

export function displayReview(review, items, retry = false) {
  const { requireSelection, choice } = items[0];
  return {
    ...review,
    ...(requireSelection && { requireSelection }),
    ...(choice && {
      choice: {
        title: choice.title,
        targetIds: items.filter((item) => editCandidate(item, choice)).map((item) => item.id),
      },
    }),
    items: items.map(({ id, kind, row, draft, position, beforeTitle, destination }) => ({
      ...(destination && { list: { id: destination.id, name: destination.name } }),
      ...(!retry &&
        !choice &&
        review.kind === 'review' &&
        canShorten(row, draft) && { shortenLimit: TITLE_TOKEN_LIMIT }),
      ...(beforeTitle && { beforeTitle }),
      id,
      position,
      kind,
      selected: false,
      timezone: draft.timezone,
      ...(kind === 'bookmark' &&
        draft.resourceRefs.length > 0 && {
          source: draft.resourceRefs[0].type === 'file' ? 'file' : sourceNumber(draft, row),
        }),
      ...(draft.tool === 'extract_todos' && {
        evidence: {
          ...(row.owner === 'other' && { other: true }),
          quote: row.sourceQuote,
          source: sourceNumber(draft, row),
        },
      }),
      ...(row.fields.dueAt && { dueAt: row.fields.dueAt }),
      ...(row.fields.remindAt && {
        reminder: { local: row.fields.remindAt, offset: draft.fixedAtOffset, timezone: draft.timezone },
      }),
      title: kind === 'bookmark' ? row.fields.name : row.fields.title,
      ...(kind === 'bookmark' ? { url: row.url, saved: row.saved, count: row.count, similar: row.similar } : {}),
    })),
  };
}
