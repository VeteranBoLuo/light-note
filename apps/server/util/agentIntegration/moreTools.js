import { z } from 'zod';
import { TOOLBOX_PROCESSING_REQUIREMENT_MAX_CHARS } from '@lightnote/shared/toolbox-protocol';
import pool from '../../db/index.js';
import { createFormsService } from '../collectionForms/service.js';
import { ownPosts } from '../communityFeed/posts.js';
import { communityFeedSchemaReady } from '../communityFeed/schema.js';
import { feedNotificationVisibleSql } from '../communityFeed/notifications.js';
import { getInventory } from '../items.js';
import { canViewLeaderboard, getLeaderboardConfig, leaderboardOpen } from '../leaderboardPolicy.js';
import { COMMUNITY_CHAT_TARGETED_NOTIFICATION_SQL } from '../notificationVisibility.js';
import { isPointsAudienceAccount } from '../pointsAudienceEligibility.js';
import { search as searchPublicResources } from '../publicResources/read.js';
import { publicResourceNotificationVisibleSql } from '../publicResources/notifications.js';
import { publicResourceSchemaReady } from '../publicResources/schema.js';
import { knowledgeManorEnabled, canEnterManor } from '../services/knowledgeManorAccess.js';
import { knowledgeManorService } from '../services/knowledgeManorService.js';
import { readLeaderboard } from '../services/leaderboardRead.js';
import { createFreeOcrJob, createToolboxQuote, createToolboxJob } from '../toolbox/service.js';
import { getWeeklyChallenges } from '../weeklyChallenge.js';
import { AgentAccessError } from './grants.js';
import { getNote, lightNoteUrl, noteUrl, cloudUrl } from './resources.js';
import { getCloudFile } from './cloud.js';
import { define } from './toolDefinition.js';

const text = z.string();
const id = text.trim().min(1).max(128);
const count = z.number().int().nonnegative();
const limit = count.min(1).max(30).optional();
const offset = count.max(500).optional();
const pageSchema = count.min(1).max(1000).optional();
const keyword = text.trim().max(200).optional();
const timestamp = z.iso.datetime({ offset: true });
const fileId = text.regex(/^[1-9]\d{0,14}$/u);
const requestId = text.regex(/^[A-Za-z0-9_-]{8,60}$/u);
const sampleId = '00000000-0000-4000-8000-000000000010';
const sampleRequest = 'example-request';
const sampleUrl = 'https://example.invalid/lightnote';
const sampleTime = '2030-01-02T12:00:00.000Z';
const job = z.object({ id, status: text, url: text });
const jobExample = { id: sampleId, status: 'queued', url: sampleUrl };
const forms = createFormsService(pool);
const identity = ({ userId, role }) => ({ id: userId, role });

function siteLink(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return '';
  const base = new URL(lightNoteUrl('/'));
  const destination = URL.parse(value, base);
  return destination?.origin === base.origin ? destination.href : '';
}

async function listNotifications({ limit = 20, offset = 0 }, { userId, role }) {
  const [feed, publicResources] = await Promise.all([
    communityFeedSchemaReady(pool).catch(() => false),
    publicResourceSchemaReady(pool).catch(() => false),
  ]);
  const where = [
    'user_id=?',
    'is_read=0',
    'del_flag=0',
    'COALESCE(recalled,0)=0',
    COMMUNITY_CHAT_TARGETED_NOTIFICATION_SQL,
    feedNotificationVisibleSql(feed),
    publicResourceNotificationVisibleSql(publicResources),
  ];
  if (role !== 'root') where.push("type<>'opinion_received'");
  const [rows] = await pool.query(
    `SELECT id,type,title,link,create_time FROM notification WHERE ${where.join(' AND ')}
       ORDER BY create_time DESC,id DESC LIMIT ? OFFSET ?`,
    [userId, limit + 1, offset],
  );
  return {
    items: rows.slice(0, limit).map((row) => ({
      id: String(row.id),
      type: row.type,
      title: row.title || '',
      url: siteLink(row.link),
      createdAt: row.create_time ? new Date(row.create_time).toISOString() : null,
    })),
    nextOffset: rows.length > limit ? offset + limit : null,
  };
}

const weekly = async (_input, { userId }) => {
  const result = await getWeeklyChallenges(userId);
  return {
    weekKey: result.weekKey,
    timezone: result.timezone,
    earnedPoints: result.earnedPoints,
    items: result.challenges.map(({ key, metric, target, cur, reward, done, claimable }) => ({
      key,
      metric,
      target,
      current: cur,
      reward,
      done,
      claimable,
    })),
  };
};

const inventory = async (_input, { userId }) => {
  const result = await getInventory(userId);
  return {
    assets: result.assets,
    items: result.items.filter(({ qty }) => qty > 0).map(({ id, name, qty }) => ({ id, name, qty })),
  };
};

async function myRank({ board = 'week', previous = false }, grant) {
  const user = identity(grant);
  const config = getLeaderboardConfig();
  if (board === 'total' && previous) throw new AgentAccessError('INVALID_ARGUMENTS', 400, '总榜没有上期。');
  if (!canViewLeaderboard({ user }) || !leaderboardOpen(config)) {
    return { board, available: false, rank: null, score: null, rewardPoints: null };
  }
  const result = await readLeaderboard(isPointsAudienceAccount(user) ? user.id : null, board, previous, { config });
  return {
    board,
    available: true,
    rank: result.mine?.rank ?? null,
    score: result.mine?.score ?? null,
    rewardPoints: result.mine?.rewardPoints ?? null,
  };
}

async function manorAttention(_input, { userId, role }) {
  if (!knowledgeManorEnabled() || !canEnterManor(role))
    return { available: false, ripe: 0, water: 0, rewards: 0, tankFull: 0 };
  const { ripe, water, rewards, tankFull } = await knowledgeManorService.attention(userId);
  return { available: true, ripe, water, rewards, tankFull };
}

async function publicMaterials({ keyword, type, page }, grant) {
  const result = await searchPublicResources({
    user: identity(grant),
    input: { q: keyword, type, page, pageSize: 20 },
  });
  return {
    total: result.total,
    hasMore: result.hasMore,
    items: result.items.map(({ publicId, kind, title, summary }) => ({
      id: publicId,
      type: kind,
      title,
      summary,
      url: lightNoteUrl('/public-resources/' + encodeURIComponent(publicId)),
    })),
  };
}

async function ownPublicPosts({ cursor, limit = 15 }, grant) {
  const result = await ownPosts({ user: identity(grant), input: { before: cursor, limit } });
  return {
    nextCursor: result.nextCursor,
    items: result.items.map(({ publicId: id, title, displayStatus, pending }) => ({
      id,
      title: title || '',
      status: displayStatus,
      pending,
      url: lightNoteUrl('/community/posts/' + encodeURIComponent(id)),
    })),
  };
}

async function listForms({ keyword, offset = 0 }, { userId }) {
  const items = await forms.list(userId, { search: keyword });
  return {
    items: items.slice(offset, offset + 25).map(({ id, title, status, total, unread }) => ({
      id,
      title,
      status,
      total: Number(total),
      unread: Number(unread),
    })),
    nextOffset: items.length > offset + 25 ? offset + 25 : null,
  };
}

async function formStats({ id }, { userId }) {
  const { summary, questions } = await forms.statistics(userId, id);
  return {
    id,
    total: Number(summary.total),
    valid: Number(summary.valid),
    spam: Number(summary.spam),
    questions: questions.map(({ id, answered, choices }) => ({
      id,
      answered,
      choices: choices.map(({ option_id: id, count }) => ({ id, count: Number(count) })),
    })),
  };
}

async function openConfirmation({ action, id }, grant) {
  let url;
  if (action === 'share_note' || action === 'share_file') {
    if (!id) throw new AgentAccessError('INVALID_ARGUMENTS', 400, '请提供要共享的资料 ID。');
    if (action === 'share_note') {
      await getNote({ id }, grant);
      url = noteUrl(id);
    } else {
      if (!/^[1-9]\d{0,14}$/u.test(id)) throw new AgentAccessError('INVALID_ARGUMENTS', 400, '文件 ID 无效。');
      await getCloudFile({ id }, grant);
      url = cloudUrl(id);
    }
  } else {
    url = action === 'post_community' ? lightNoteUrl('/community') : lightNoteUrl('/settings', { section: 'export' });
  }
  return { action, confirmationRequired: true, url };
}

function jobResult(value) {
  return { id: value.id, status: value.status, url: lightNoteUrl('/toolbox/task/' + encodeURIComponent(value.id)) };
}

async function startOcr({ ids, requestId }, { userId }) {
  return jobResult(
    await createFreeOcrJob({
      userId,
      clientRequestId: 'mcp:' + requestId,
      rawInput: { resourceRefs: ids.map((id) => ({ type: 'file', id })), options: { recognitionMode: 'basic' } },
    }),
  );
}

async function quoteWork({ tool, items, billingMedium, title, question, requestId }, { userId }) {
  const { id, toolId, expiresAt, quotedPoints } = await createToolboxQuote({
    userId,
    toolId: tool,
    billingMedium,
    clientRequestId: 'mcp:' + requestId,
    rawInput: {
      resourceRefs: items,
      options: { title, question, ...(tool === 'ocr_to_text' ? { recognitionMode: 'ai' } : {}) },
    },
  });
  return {
    id,
    toolId,
    billingMedium,
    expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
    quotedPoints: billingMedium === 'points' ? quotedPoints : null,
  };
}

async function startQuotedJob({ quoteId, requestId }, { userId }) {
  return jobResult(await createToolboxJob({ userId, quoteId, clientRequestId: 'mcp:' + requestId }));
}

export const moreAgentTools = [
  define(
    'workspace',
    'read',
    'list_unread_notifications',
    '查询未读站内通知',
    '按轻笺站内通知的可见范围返回本人未读通知摘要。',
    '我有哪些未读通知？',
    { limit, offset },
    z.object({
      items: z.array(z.object({ id, type: text, title: text, url: text, createdAt: timestamp.nullable() })),
      nextOffset: count.nullable(),
    }),
    {},
    { items: [], nextOffset: null },
    listNotifications,
  ),
  define(
    'account',
    'read',
    'get_weekly_challenges',
    '查询本周成长任务',
    '查看本人本周挑战、进度和可领奖项。',
    '我的本周成长任务做到哪一步了？',
    {},
    z.object({
      weekKey: text.nullable(),
      timezone: text.nullable(),
      earnedPoints: count,
      items: z.array(
        z.object({
          key: text,
          metric: text,
          target: count,
          current: count,
          reward: count,
          done: z.boolean(),
          claimable: z.boolean(),
        }),
      ),
    }),
    {},
    { weekKey: null, timezone: null, earnedPoints: 0, items: [] },
    weekly,
  ),
  define(
    'account',
    'read',
    'get_my_leaderboard_rank',
    '查看个人榜单名次',
    '查看本人本周、本月或总榜名次，未开放或未上榜时返回空名次。',
    '我现在轻笺月榜排第几？',
    { board: z.enum(['week', 'month', 'total']).optional(), previous: z.boolean().optional() },
    z.object({
      board: text,
      available: z.boolean(),
      rank: count.nullable(),
      score: z.number().nullable(),
      rewardPoints: count.nullable(),
    }),
    { board: 'month' },
    { board: 'month', available: true, rank: null, score: null, rewardPoints: null },
    myRank,
  ),
  define(
    'account',
    'read',
    'get_inventory',
    '查看背包',
    '查看本人背包内已有物品数量、积分、额外空间和 AI 额度。',
    '我还有几张补签卡？',
    {},
    z.object({
      assets: z.object({ points: z.number(), storageBonusMb: z.number(), aiBonusTokens: z.number() }),
      items: z.array(z.object({ id, name: text, qty: count })),
    }),
    {},
    { assets: { points: 0, storageBonusMb: 0, aiBonusTokens: 0 }, items: [] },
    inventory,
  ),
  define(
    'account',
    'read',
    'get_manor_attention',
    '查看庄园待办事项',
    '查看本人庄园成熟作物、可领水、奖励和满载鱼缸的数量。',
    '我庄园有什么可以收的？',
    {},
    z.object({ available: z.boolean(), ripe: count, water: count, rewards: count, tankFull: count }),
    {},
    { available: true, ripe: 0, water: 0, rewards: 0, tankFull: 0 },
    manorAttention,
  ),
  define(
    'search',
    'read',
    'search_public_resources',
    '检索公开资料',
    '检索对当前账号可见的公开书签或笔记，返回公开详情链接。',
    '轻笺公开资料里有哪些关于读书笔记的例子？',
    { keyword, type: z.enum(['all', 'bookmark', 'note']).optional(), page: pageSchema },
    z.object({
      total: count,
      hasMore: z.boolean(),
      items: z.array(z.object({ id, type: text, title: text, summary: text, url: text })),
    }),
    { keyword: '读书' },
    { total: 0, hasMore: false, items: [] },
    publicMaterials,
  ),
  define(
    'workspace',
    'read',
    'list_my_community_posts',
    '查看本人社区投稿状态',
    '查看本人投稿的标题、可见状态、审核中标记和原帖入口。',
    '我刚发到广场的帖子审核通过了吗？',
    { cursor: text.regex(/^\d{1,20}$/u).optional(), limit },
    z.object({
      nextCursor: text.nullable(),
      items: z.array(z.object({ id, title: text, status: text, pending: z.boolean(), url: text })),
    }),
    {},
    { nextCursor: null, items: [] },
    ownPublicPosts,
  ),
  define(
    'workshop',
    'read',
    'list_collection_forms',
    '查看本人的收集表单',
    '查找自己创建的表单和答卷总量，不读取单条提交内容。',
    '我有哪些正在收集的问卷？',
    { keyword, offset },
    z.object({
      items: z.array(z.object({ id, title: text, status: text, total: count, unread: count })),
      nextOffset: count.nullable(),
    }),
    {},
    { items: [], nextOffset: null },
    listForms,
  ),
  define(
    'workshop',
    'read',
    'get_collection_form_statistics',
    '查询本人表单汇总',
    '查询本人表单的总数、有效数和题目选项汇总，不返回填答人身份或原始答案。',
    '这份收集表单一共收了多少份？',
    { id },
    z.object({
      id,
      total: count,
      valid: count,
      spam: count,
      questions: z.array(z.object({ id, answered: count, choices: z.array(z.object({ id, count })) })),
    }),
    { id: sampleId },
    { id: sampleId, total: 0, valid: 0, spam: 0, questions: [] },
    formStats,
    ['RESOURCE_NOT_FOUND'],
  ),
  define(
    'workspace',
    'read',
    'get_website_confirmation_link',
    '打开需本人确认的操作',
    '返回笔记或文件的分享入口、社区入口或数据导出设置页。请在轻笺完成确认。',
    '帮我打开这篇笔记的分享确认位置。',
    { action: z.enum(['share_note', 'share_file', 'post_community', 'export_account']), id: id.optional() },
    z.object({ action: text, confirmationRequired: z.literal(true), url: text }),
    { action: 'share_note', id: sampleId },
    { action: 'share_note', confirmationRequired: true, url: sampleUrl },
    openConfirmation,
    ['RESOURCE_NOT_FOUND'],
  ),
  define(
    'workshop',
    'create',
    'start_basic_ocr',
    '识别云文件里的文字',
    '提交本账号明确指定的云文件做免费基础 OCR，返回任务 ID。沿用免费识别的额度、文件和排队限制。',
    '对这份扫描件做基础文字识别。',
    { ids: z.array(fileId).min(1).max(10), requestId },
    job,
    { ids: ['42'], requestId: sampleRequest },
    jobExample,
    startOcr,
    ['TOOLBOX_IDEMPOTENCY_KEY_REUSED'],
  ),
  define(
    'workshop',
    'read',
    'quote_workshop_job',
    '查询知识工坊处理报价',
    '为 AI 文字识别或资料转笔记获取绑定材料和计费方式的报价。积分返回报价点数，AI 额度按执行时实际结算量扣除。',
    '先看看用积分把这份文件转成笔记需要多少。',
    {
      tool: z.enum(['ocr_to_text', 'material_to_note']),
      items: z
        .array(z.strictObject({ type: z.enum(['file', 'note', 'bookmark']), id }))
        .min(1)
        .max(10),
      billingMedium: z.enum(['points', 'ai_quota']),
      title: text.max(200).optional(),
      question: text.max(TOOLBOX_PROCESSING_REQUIREMENT_MAX_CHARS).optional(),
      requestId,
    },
    z.object({
      id,
      toolId: text,
      billingMedium: text,
      expiresAt: timestamp.nullable(),
      quotedPoints: count.nullable(),
    }),
    {
      tool: 'material_to_note',
      items: [{ type: 'file', id: '42' }],
      billingMedium: 'points',
      requestId: sampleRequest,
    },
    { id: sampleId, toolId: 'material_to_note', billingMedium: 'points', expiresAt: sampleTime, quotedPoints: 2 },
    quoteWork,
    ['TOOLBOX_IDEMPOTENCY_KEY_REUSED'],
  ),
  define(
    'workshop',
    'create',
    'start_quoted_workshop_job',
    '确认报价并发起工坊任务',
    '先把 quote_workshop_job 的计费方式和报价展示给用户。只在用户明确同意这一报价后提交对应 quoteId 并选择同一授权账号。',
    '我确认按刚才的报价处理这份扫描件。',
    { quoteId: z.uuid(), requestId, confirmed: z.literal(true) },
    job,
    { quoteId: sampleId, requestId: sampleRequest, confirmed: true },
    jobExample,
    startQuotedJob,
    ['TOOLBOX_QUOTE_EXPIRED', 'TOOLBOX_IDEMPOTENCY_KEY_REUSED'],
  ),
];
