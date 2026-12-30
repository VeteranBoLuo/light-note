import pool from '../../db/index.js';
import { generateUUID } from '../agent/data.js';
import { createNotification } from '../notification.js';

export const FEATURE_REQUEST_CATEGORIES = Object.freeze([
  'bookmark',
  'note',
  'cloud',
  'tag',
  'ai',
  'experience',
  'other',
]);
export const FEATURE_MODERATION_STATUSES = Object.freeze([
  'pending_review',
  'published',
  'rejected',
  'merged',
  'hidden',
]);
export const FEATURE_PROGRESS_STATUSES = Object.freeze([
  'evaluating',
  'planned',
  'in_progress',
  'released',
  'declined',
]);

const categorySet = new Set(FEATURE_REQUEST_CATEGORIES);
const moderationSet = new Set(FEATURE_MODERATION_STATUSES);
const progressSet = new Set(FEATURE_PROGRESS_STATUSES);
// 还没有结果的建议；顺序就是看板上的排列顺序。
const openProgress = Object.freeze(['in_progress', 'planned', 'evaluating']);
const adminGroups = new Map([
  ['pending', ['pending_review']],
  ['public', ['published']],
  ['closed', ['rejected', 'hidden', 'merged']],
]);
const publicSortSql = Object.freeze({
  updated: 'fr.update_time DESC',
  newest: 'fr.create_time DESC',
  popular: 'fr.vote_count DESC, fr.update_time DESC',
});

export class FeatureRequestError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const cleanText = (value, maxLength) =>
  String(value || '')
    .trim()
    .slice(0, maxLength);
function assertStillOpen(progressStatus) {
  if (openProgress.includes(progressStatus)) return;
  throw new FeatureRequestError(
    'REQUEST_CLOSED',
    progressStatus === 'released' ? '这条建议已经上线了' : '这条建议暂不考虑，已停止收集意见',
    409,
  );
}
const pageParams = (input = {}) => {
  const currentPage = Math.max(1, Math.floor(Number(input.currentPage) || 1));
  const pageSize = Math.min(40, Math.max(1, Math.floor(Number(input.pageSize) || 12)));
  return { currentPage, pageSize, offset: (currentPage - 1) * pageSize };
};

function validateDraft(input = {}) {
  const title = cleanText(input.title, 160);
  const content = cleanText(input.content, 6000);
  const category = categorySet.has(input.category) ? input.category : 'other';
  if (title.length < 4) throw new FeatureRequestError('TITLE_TOO_SHORT', '建议标题至少需要 4 个字符');
  if (content.length < 10) throw new FeatureRequestError('CONTENT_TOO_SHORT', '请补充使用场景和期望效果');
  return { title, content, category, showIdentity: input.showIdentity !== false };
}

const requestSelect = (viewerUserId = '', includePrivateIdentity = false, reuseOwnerAvatar = false) => ({
  sql: `
    SELECT fr.id,fr.title,fr.content,fr.category,fr.source_type,fr.show_identity,
           fr.moderation_status,fr.progress_status,fr.merged_to_id,fr.developer_reply,
           fr.release_url,fr.vote_count,fr.published_at,fr.released_at,fr.create_time,fr.update_time,
           CASE WHEN fr.source_type = 'user' AND fr.show_identity = 1 THEN COALESCE(u.alias, '轻笺用户') ELSE NULL END AS submitter_alias,
           CASE WHEN fr.source_type = 'user' AND fr.show_identity = 1 THEN ${reuseOwnerAvatar ? '1' : 'u.head_picture'} ELSE NULL END AS submitter_avatar,
           ${includePrivateIdentity ? 'u.alias AS owner_alias, u.head_picture AS owner_avatar,' : ''}
           (fr.submitter_user_id = ?) AS viewer_is_owner,
           EXISTS(
             SELECT 1 FROM feature_request_votes fv
             WHERE fv.request_id = fr.id AND fv.user_id = ?
           ) AS viewer_voted
      FROM feature_requests fr
      LEFT JOIN user u ON u.id = fr.submitter_user_id
  `,
  params: [viewerUserId || '', viewerUserId || ''],
});

export async function createFeatureRequest({ userId, input, sourceType = 'user', db = pool }) {
  const draft = validateDraft(input);
  const normalizedSourceType = sourceType === 'official' ? 'official' : 'user';
  const id = generateUUID();
  const updateId = generateUUID();
  const isOfficial = normalizedSourceType === 'official';
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(
      `INSERT INTO feature_requests
        (id,title,content,category,source_type,submitter_user_id,show_identity,moderation_status,progress_status,published_at)
       VALUES (?,?,?,?,?,?,?, ?, 'evaluating', CASE WHEN ? = 'published' THEN NOW() ELSE NULL END)`,
      [
        id,
        draft.title,
        draft.content,
        draft.category,
        normalizedSourceType,
        userId,
        isOfficial ? 0 : draft.showIdentity ? 1 : 0,
        isOfficial ? 'published' : 'pending_review',
        isOfficial ? 'published' : 'pending_review',
      ],
    );
    await connection.query(
      `INSERT INTO feature_request_updates
        (id,request_id,type,content,actor_user_id,create_time)
       VALUES (?,?,?,?,?,NOW())`,
      [
        updateId,
        id,
        isOfficial ? 'official_created' : 'submitted',
        isOfficial ? '轻笺团队发布了官方规划' : '建议已提交，等待审核',
        userId,
      ],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  if (!isOfficial) {
    await notifyFeatureRequestAdmins({ requestId: id, updateId, event: 'submitted', actorUserId: userId, db });
  }
  return {
    id,
    ...draft,
    sourceType: normalizedSourceType,
    moderationStatus: isOfficial ? 'published' : 'pending_review',
    progressStatus: 'evaluating',
  };
}

export async function listPublicFeatureRequests({ viewerUserId = '', filters = {}, pagination = {}, db = pool }) {
  const { currentPage, pageSize, offset } = pageParams(pagination);
  const progressStatus = progressSet.has(filters.progressStatus) ? filters.progressStatus : '';
  const category = categorySet.has(filters.category) ? filters.category : '';
  const keyword = cleanText(filters.keyword, 100);
  const sort = publicSortSql[filters.sort] ? filters.sort : 'updated';
  const where = ['fr.del_flag = 0', "fr.moderation_status = 'published'"];
  const params = [];
  if (progressStatus) {
    where.push('fr.progress_status = ?');
    params.push(progressStatus);
  }
  if (category) {
    where.push('fr.category = ?');
    params.push(category);
  }
  if (keyword) {
    where.push('(fr.title LIKE ? OR fr.content LIKE ?)');
    params.push(`%${keyword}%`, `%${keyword}%`);
  }
  const selected = requestSelect(viewerUserId);
  // 保留原查询口径；独立列表与计数同时读取，全部完成后再返回。
  const [[rows], [[countRow]], [summaryRows]] = await Promise.all([
    db.query(`${selected.sql} WHERE ${where.join(' AND ')} ORDER BY ${publicSortSql[sort]} LIMIT ? OFFSET ?`, [
      ...selected.params,
      ...params,
      pageSize,
      offset,
    ]),
    db.query(`SELECT COUNT(*) AS total FROM feature_requests fr WHERE ${where.join(' AND ')}`, params),
    db.query(
      `SELECT progress_status, COUNT(*) AS total
         FROM feature_requests
        WHERE del_flag = 0 AND moderation_status = 'published'
        GROUP BY progress_status`,
    ),
  ]);
  const summary = Object.fromEntries(FEATURE_PROGRESS_STATUSES.map((status) => [status, 0]));
  for (const row of summaryRows) summary[row.progress_status] = Number(row.total || 0);
  return {
    items: rows,
    total: Number(countRow?.total || 0),
    summary,
    currentPage,
    pageSize,
  };
}

// 搜索只多返回命中处的短摘录，不把整篇正文和答复带回看板。
export async function listFeatureRequestBoard({ viewerUserId = '', keyword = '', db = pool }) {
  const term = cleanText(keyword, 100);
  const match = term ? `CASE
    WHEN LOCATE(?, fr.title) THEN NULL
    WHEN LOCATE(?, fr.content) THEN SUBSTRING(fr.content, GREATEST(1, LOCATE(?, fr.content) - 10), 160)
    ELSE SUBSTRING(fr.developer_reply, GREATEST(1, LOCATE(?, fr.developer_reply) - 10), 160)
    END AS match_text,
    (LOCATE(?, fr.content) = 0 AND LOCATE(?, fr.developer_reply) > 0) AS match_reply,` : '';
  const [items] = await db.query(
    `SELECT fr.id,fr.title,fr.category,fr.source_type,fr.progress_status,fr.vote_count,
            CASE WHEN fr.progress_status IN (?) THEN LEFT(fr.content, 400) END AS content,
            CASE WHEN fr.progress_status = 'released' THEN COALESCE(fr.released_at, fr.update_time) END AS released_at,
            CASE WHEN fr.progress_status = 'released' THEN fr.release_url END AS release_url,
            ${match}
            (fr.submitter_user_id = ?) AS viewer_is_owner,
            EXISTS(
              SELECT 1 FROM feature_request_votes fv
              WHERE fv.request_id = fr.id AND fv.user_id = ?
            ) AS viewer_voted
       FROM feature_requests fr
      WHERE fr.del_flag = 0 AND fr.moderation_status = 'published'
        ${term ? 'AND (LOCATE(?, fr.title) OR LOCATE(?, fr.content) OR LOCATE(?, fr.developer_reply))' : ''}
      ORDER BY FIELD(fr.progress_status, ?, 'released', 'declined'),
               CASE WHEN fr.progress_status = 'released' THEN COALESCE(fr.released_at, fr.update_time) END DESC,
               fr.vote_count DESC, fr.update_time DESC, fr.id
      LIMIT 500`,
    [openProgress, ...(term ? Array(6).fill(term) : []), viewerUserId, viewerUserId, ...(term ? [term, term, term] : []), openProgress],
  );
  return { items };
}

export async function listMyFeatureRequests({ userId, pagination = {}, db = pool }) {
  const { currentPage, pageSize, offset } = pageParams(pagination);
  const supported = pagination.scope === 'supported';
  // 投票不授予额外权限，隐藏、合并和删除后也不应通过计数暴露。
  const votedRows = `FROM feature_request_votes fv JOIN feature_requests fr ON fr.id = fv.request_id
    WHERE fv.user_id = ? AND fr.del_flag = 0 AND fr.moderation_status = 'published'`;
  const ownFilter = 'WHERE fr.del_flag = 0 AND fr.submitter_user_id = ?';
  const selected = requestSelect(userId);
  const [rows] = supported
    ? await db.query(
        `SELECT fr.id,fr.title,fr.moderation_status,fr.progress_status,fr.update_time,fr.released_at
         ${votedRows} ORDER BY fr.update_time DESC, fr.id LIMIT ? OFFSET ?`,
        [userId, pageSize, offset],
      )
    : await db.query(
        `${selected.sql} ${ownFilter} ORDER BY fr.create_time DESC, fr.id LIMIT ? OFFSET ?`,
        [...selected.params, userId, pageSize, offset],
      );
  const [[counts]] = await db.query(
    `SELECT (SELECT COUNT(*) FROM feature_requests fr ${ownFilter}) AS mine,
            (SELECT COUNT(*) ${votedRows}) AS supported`,
    [userId, userId],
  );
  return { items: rows, counts, total: Number(supported ? counts.supported : counts.mine), currentPage, pageSize };
}

export async function listAdminFeatureRequests({ filters = {}, pagination = {}, db = pool }) {
  const { currentPage, pageSize, offset } = pageParams(pagination);
  const moderationStatus = moderationSet.has(filters.moderationStatus) ? filters.moderationStatus : '';
  const progressStatus = progressSet.has(filters.progressStatus) ? filters.progressStatus : '';
  const group = adminGroups.get(filters.group);
  const keyword = cleanText(filters.keyword, 100);
  const where = ['fr.del_flag = 0'];
  const params = [];
  if (group) {
    where.push('fr.moderation_status IN (?)');
    params.push(group);
  }
  if (moderationStatus) {
    where.push('fr.moderation_status = ?');
    params.push(moderationStatus);
  }
  if (progressStatus) {
    where.push('fr.progress_status = ?');
    params.push(progressStatus);
  }
  if (keyword) {
    where.push('(fr.title LIKE ? OR fr.content LIKE ? OR u.alias LIKE ?)');
    params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
  }
  // 同一行两个头像字段来自同一用户；数据库只传输一次，随后还原原有公开字段。
  const selected = requestSelect('', true, true);
  const [rows] = await db.query(
    `${selected.sql} WHERE ${where.join(' AND ')} ORDER BY fr.update_time DESC LIMIT ? OFFSET ?`,
    [...selected.params, ...params, pageSize, offset],
  );
  const [[countRow]] = await db.query(
    `SELECT COUNT(*) AS total
       FROM feature_requests fr LEFT JOIN user u ON u.id = fr.submitter_user_id
      WHERE ${where.join(' AND ')}`,
    params,
  );
  const items = rows.map((row) => ({
    ...row,
    submitter_avatar: Number(row.submitter_avatar) === 1 ? row.owner_avatar : null,
  }));
  const result = { items, total: Number(countRow?.total || 0), currentPage, pageSize };
  return group ? { ...result, counts: await countAdminGroups(keyword, db) } : result;
}

/** 各分组的数量随搜索词变化，搜索时能看出命中落在哪一组。 */
async function countAdminGroups(keyword, db) {
  const term = `%${keyword}%`;
  const [rows] = await db.query(
    `SELECT fr.moderation_status, COUNT(*) AS total
       FROM feature_requests fr LEFT JOIN user u ON u.id = fr.submitter_user_id
      WHERE fr.del_flag = 0 AND (fr.title LIKE ? OR fr.content LIKE ? OR u.alias LIKE ?)
      GROUP BY fr.moderation_status`,
    [term, term, term],
  );
  return Object.fromEntries(
    [...adminGroups].map(([group, statuses]) => [
      group,
      rows.reduce((sum, row) => sum + (statuses.includes(row.moderation_status) ? Number(row.total) : 0), 0),
    ]),
  );
}

export async function getFeatureRequestDetail({
  id,
  viewerUserId = '',
  viewerRole = 'visitor',
  actorUserId = viewerUserId,
  db = pool,
}) {
  const isRoot = viewerRole === 'root';
  const selected = requestSelect(viewerUserId, isRoot);
  const [rows] = await db.query(
    `${selected.sql}
      WHERE fr.id = ? AND fr.del_flag = 0
        AND (fr.moderation_status IN ('published','merged') OR fr.submitter_user_id = ? OR ? = 'root')
      LIMIT 1`,
    [...selected.params, id, viewerUserId || '', viewerRole],
  );
  const request = rows[0];
  if (!request) throw new FeatureRequestError('NOT_FOUND', '建议不存在或尚未公开', 404);
  const [updates] = await db.query(
    `SELECT fu.id,fu.type,fu.content,fu.from_status,fu.to_status,fu.create_time,
            CASE WHEN u.role = 'root' THEN 'developer' ELSE 'submitter' END AS actor_type
       FROM feature_request_updates fu
       LEFT JOIN user u ON u.id = fu.actor_user_id
      WHERE fu.request_id = ? AND fu.type <> 'scene_note' ORDER BY fu.create_time ASC`,
    [id],
  );
  let mergedTo = null;
  if (request.merged_to_id) {
    const [[target]] = await db.query(
      `SELECT id,title FROM feature_requests
        WHERE id = ? AND del_flag = 0 AND moderation_status IN ('published','merged') LIMIT 1`,
      [request.merged_to_id],
    );
    mergedTo = target || null;
  }
  const detail = { ...request, updates, mergedTo, sceneNotes: [] };
  if (isRoot || viewerUserId) detail.sceneNotes = await listSceneNotes(id, isRoot ? '' : viewerUserId, db);
  if (isRoot && request.moderation_status === 'published') {
    detail.followerCount = (await listFollowersToNotify(id, actorUserId, db)).length;
  }
  return detail;
}

/** 场景留言只给开发者看；登录用户只能看到自己写的，authorId 为空表示开发者读取全部。 */
async function listSceneNotes(requestId, authorId, db) {
  const [rows] = await db.query(
    `SELECT fu.id,fu.content,fu.create_time,u.alias,u.head_picture AS avatar
       FROM feature_request_updates fu
       LEFT JOIN user u ON u.id = fu.actor_user_id
      WHERE fu.request_id = ? AND fu.type = 'scene_note' ${authorId ? 'AND fu.actor_user_id = ?' : ''}
      ORDER BY fu.create_time DESC LIMIT 200`,
    authorId ? [requestId, authorId] : [requestId],
  );
  return rows;
}

export async function toggleFeatureRequestVote({ requestId, userId, db = pool }) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[request]] = await connection.query(
      `SELECT progress_status FROM feature_requests
        WHERE id = ? AND del_flag = 0 AND moderation_status = 'published' FOR UPDATE`,
      [requestId],
    );
    if (!request) throw new FeatureRequestError('NOT_FOUND', '公开建议不存在', 404);
    assertStillOpen(request.progress_status);
    const [[existing]] = await connection.query(
      'SELECT 1 AS voted FROM feature_request_votes WHERE request_id = ? AND user_id = ? LIMIT 1',
      [requestId, userId],
    );
    let voted;
    if (existing) {
      await connection.query('DELETE FROM feature_request_votes WHERE request_id = ? AND user_id = ?', [
        requestId,
        userId,
      ]);
      voted = false;
    } else {
      await connection.query('INSERT INTO feature_request_votes (request_id,user_id,create_time) VALUES (?,?,NOW())', [
        requestId,
        userId,
      ]);
      voted = true;
    }
    const [[countRow]] = await connection.query(
      'SELECT COUNT(*) AS total FROM feature_request_votes WHERE request_id = ?',
      [requestId],
    );
    const voteCount = Number(countRow?.total || 0);
    await connection.query('UPDATE feature_requests SET vote_count = ?, update_time = update_time WHERE id = ?', [
      voteCount,
      requestId,
    ]);
    await connection.commit();
    return { voted, voteCount };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function addSubmitterFeatureUpdate({ requestId, userId, content, db = pool }) {
  const text = cleanText(content, 2000);
  if (text.length < 2) throw new FeatureRequestError('CONTENT_REQUIRED', '补充内容不能为空');
  const [[request]] = await db.query(
    `SELECT id FROM feature_requests
      WHERE id = ? AND submitter_user_id = ? AND del_flag = 0
        AND moderation_status IN ('pending_review','published') LIMIT 1`,
    [requestId, userId],
  );
  if (!request) throw new FeatureRequestError('FORBIDDEN', '当前建议不可补充', 403);
  const updateId = generateUUID();
  await db.query(
    `INSERT INTO feature_request_updates
      (id,request_id,type,content,actor_user_id,create_time)
     VALUES (?,?,'submitter_addition',?,?,NOW())`,
    [updateId, requestId, text, userId],
  );
  await db.query('UPDATE feature_requests SET update_time = NOW() WHERE id = ?', [requestId]);
  await notifyFeatureRequestAdmins({ requestId, updateId, event: 'submitter_addition', actorUserId: userId, db });
  return { requestId, content: text };
}

/** 其他用户补充的使用场景，只有开发者和本人能看到：不公开展示，也不改变建议的更新时间。 */
export async function addFeatureSceneNote({ requestId, userId, content, db = pool }) {
  const text = cleanText(content, 2000);
  if (text.length < 2) throw new FeatureRequestError('CONTENT_REQUIRED', '请先写下使用场景');
  const [[request]] = await db.query(
    `SELECT submitter_user_id,progress_status FROM feature_requests
      WHERE id = ? AND del_flag = 0 AND moderation_status = 'published' LIMIT 1`,
    [requestId],
  );
  if (!request) throw new FeatureRequestError('NOT_FOUND', '公开建议不存在', 404);
  if (request.submitter_user_id === userId) {
    throw new FeatureRequestError('OWN_REQUEST', '自己提出的建议请直接补充说明', 409);
  }
  assertStillOpen(request.progress_status);
  const updateId = generateUUID();
  await db.query(
    `INSERT INTO feature_request_updates
      (id,request_id,type,content,actor_user_id,create_time)
     VALUES (?,?,'scene_note',?,?,NOW())`,
    [updateId, requestId, text, userId],
  );
  await notifyFeatureRequestAdmins({ requestId, updateId, event: 'scene_note', actorUserId: userId, db });
  return { requestId, id: updateId };
}

const adminNotificationTitles = Object.freeze({
  submitted: ['收到新的共建建议', 'New co-build suggestion'],
  submitter_addition: ['用户补充了共建建议', 'Co-build suggestion updated'],
  scene_note: ['有人说了使用场景', 'New use case on a suggestion'],
});

// 管理审核提醒独立于用户的共建进度订阅；只携带事件摘要，正文由详情接口重新鉴权。
async function notifyFeatureRequestAdmins({ requestId, updateId, event, actorUserId, db }) {
  try {
    const [admins] = await db.query(
      `SELECT id, COALESCE(JSON_UNQUOTE(JSON_EXTRACT(preferences, '$.lang')), 'zh-CN') AS lang
         FROM user WHERE role = 'root' AND del_flag = 0 AND id <> ?`,
      [actorUserId],
    );
    const results = await Promise.allSettled(
      admins.map((admin) => {
        const en = admin.lang === 'en-US';
        return createNotification(
          admin.id,
          {
            type: 'feature_request',
            title: adminNotificationTitles[event][en ? 1 : 0],
            content: en
              ? 'Open the suggestion to view its details and current status.'
              : '点击查看建议详情和当前处理状态。',
            link: `/co-build/${requestId}`,
            meta: { requestId, event },
            sourceType: 'feature_request_admin',
            sourceId: updateId,
          },
          db,
        );
      }),
    );
    if (results.some((result) => result.status === 'rejected')) {
      console.error('[共建轻笺] FEATURE_REQUEST_ADMIN_NOTIFICATION_FAILED');
    }
  } catch {
    console.error('[共建轻笺] FEATURE_REQUEST_ADMIN_NOTIFICATION_FAILED');
  }
}

async function addTimeline(connection, { requestId, type, content, fromStatus = null, toStatus = null, actorUserId }) {
  await connection.query(
    `INSERT INTO feature_request_updates
      (id,request_id,type,content,from_status,to_status,actor_user_id,create_time)
     VALUES (?,?,?,?,?,?,?,NOW())`,
    [generateUUID(), requestId, type, content || null, fromStatus, toStatus, actorUserId || null],
  );
}

export async function adminReviewFeatureRequest({ requestId, moderationStatus, reply = '', actorUserId, db = pool }) {
  if (!['published', 'rejected', 'hidden'].includes(moderationStatus)) {
    throw new FeatureRequestError('INVALID_STATUS', '无效的审核状态');
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[request]] = await connection.query(
      'SELECT * FROM feature_requests WHERE id = ? AND del_flag = 0 FOR UPDATE',
      [requestId],
    );
    if (!request) throw new FeatureRequestError('NOT_FOUND', '建议不存在', 404);
    const replyText = cleanText(reply, 4000);
    await connection.query(
      `UPDATE feature_requests
          SET moderation_status = ?,
              developer_reply = CASE WHEN ? <> '' THEN ? ELSE developer_reply END,
              published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at,NOW()) ELSE published_at END,
              update_time = NOW()
        WHERE id = ?`,
      [moderationStatus, replyText, replyText, moderationStatus, requestId],
    );
    await addTimeline(connection, {
      requestId,
      type: 'moderation',
      content: replyText,
      fromStatus: request.moderation_status,
      toStatus: moderationStatus,
      actorUserId,
    });
    await connection.commit();
    return { requestId, moderationStatus, previousStatus: request.moderation_status };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function adminReplyFeatureRequest({ requestId, content, actorUserId, db = pool }) {
  const text = cleanText(content, 4000);
  if (!text) throw new FeatureRequestError('CONTENT_REQUIRED', '回复内容不能为空');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[request]] = await connection.query(
      'SELECT id FROM feature_requests WHERE id = ? AND del_flag = 0 FOR UPDATE',
      [requestId],
    );
    if (!request) throw new FeatureRequestError('NOT_FOUND', '建议不存在', 404);
    await connection.query('UPDATE feature_requests SET developer_reply = ?, update_time = NOW() WHERE id = ?', [
      text,
      requestId,
    ]);
    await addTimeline(connection, { requestId, type: 'developer_reply', content: text, actorUserId });
    await connection.commit();
    return { requestId, content: text };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/** 进度、答复和更新说明链接一次保存；releaseUrl 未传时保留原链接，传空则清除。 */
export async function adminUpdateFeatureProgress({
  requestId,
  progressStatus,
  releaseUrl,
  reply = '',
  actorUserId,
  db = pool,
}) {
  if (!progressSet.has(progressStatus)) throw new FeatureRequestError('INVALID_STATUS', '无效的产品进度');
  const replyText = cleanText(reply, 4000);
  const safeReleaseUrl = cleanText(releaseUrl, 500);
  if (safeReleaseUrl && !/^https?:\/\//i.test(safeReleaseUrl) && !safeReleaseUrl.startsWith('/')) {
    throw new FeatureRequestError('INVALID_RELEASE_URL', '更新日志链接格式不正确');
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[request]] = await connection.query(
      `SELECT id,progress_status FROM feature_requests
        WHERE id = ? AND del_flag = 0 AND moderation_status = 'published' FOR UPDATE`,
      [requestId],
    );
    if (!request) throw new FeatureRequestError('NOT_FOUND', '公开建议不存在', 404);
    await connection.query(
      `UPDATE feature_requests
          SET progress_status = ?,
              release_url = CASE WHEN ? THEN release_url ELSE ? END,
              released_at = CASE WHEN ? = 'released' THEN COALESCE(released_at,NOW()) ELSE NULL END,
              developer_reply = CASE WHEN ? <> '' THEN ? ELSE developer_reply END,
              update_time = NOW()
        WHERE id = ?`,
      [
        progressStatus,
        releaseUrl === undefined,
        safeReleaseUrl || null,
        progressStatus,
        replyText,
        replyText,
        requestId,
      ],
    );
    if (request.progress_status !== progressStatus) {
      await addTimeline(connection, {
        requestId,
        type: progressStatus === 'released' ? 'release' : 'status_change',
        content: safeReleaseUrl,
        fromStatus: request.progress_status,
        toStatus: progressStatus,
        actorUserId,
      });
    }
    if (replyText) {
      await addTimeline(connection, { requestId, type: 'developer_reply', content: replyText, actorUserId });
    }
    await connection.commit();
    return { requestId, progressStatus, previousStatus: request.progress_status, reply: replyText };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function adminDeleteFeatureRequestUpdate({ requestId, updateId, db = pool }) {
  const safeRequestId = cleanText(requestId, 64);
  const safeUpdateId = cleanText(updateId, 64);
  if (!safeRequestId || !safeUpdateId) {
    throw new FeatureRequestError('INVALID_UPDATE', '请选择要删除的进度记录');
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[update]] = await connection.query(
      `SELECT fu.id,fu.type
         FROM feature_request_updates fu
         JOIN feature_requests fr ON fr.id = fu.request_id
        WHERE fu.id = ? AND fu.request_id = ? AND fr.del_flag = 0
        LIMIT 1 FOR UPDATE`,
      [safeUpdateId, safeRequestId],
    );
    if (!update) throw new FeatureRequestError('UPDATE_NOT_FOUND', '进度记录不存在', 404);
    if (['submitted', 'official_created'].includes(update.type)) {
      throw new FeatureRequestError('PROTECTED_UPDATE', '首次提交记录不能删除', 409);
    }
    await connection.query('DELETE FROM feature_request_updates WHERE id = ? AND request_id = ?', [
      safeUpdateId,
      safeRequestId,
    ]);
    if (['developer_reply', 'moderation'].includes(update.type)) {
      // 最近一条答复还存在建议本身；删掉记录后换成剩下的最近一条，旧答复不再显示，也不会被搜到。
      await connection.query(
        `UPDATE feature_requests
            SET developer_reply = (
                  SELECT content FROM feature_request_updates
                   WHERE request_id = ? AND type IN ('developer_reply','moderation') AND content <> ''
                   ORDER BY create_time DESC LIMIT 1
                ),
                update_time = update_time
          WHERE id = ?`,
        [safeRequestId, safeRequestId],
      );
    }
    await connection.commit();
    return { requestId: safeRequestId, updateId: safeUpdateId, type: update.type };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function adminMergeFeatureRequest({ requestId, targetRequestId, content = '', actorUserId, db = pool }) {
  if (!requestId || !targetRequestId || requestId === targetRequestId) {
    throw new FeatureRequestError('INVALID_TARGET', '请选择另一条公开建议作为合并目标');
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT id,moderation_status FROM feature_requests
        WHERE id IN (?,?) AND del_flag = 0 FOR UPDATE`,
      [requestId, targetRequestId],
    );
    const source = rows.find((row) => row.id === requestId);
    const target = rows.find((row) => row.id === targetRequestId);
    if (!source || !target || target.moderation_status !== 'published') {
      throw new FeatureRequestError('INVALID_TARGET', '合并目标必须是已公开建议', 400);
    }
    await connection.query(
      `UPDATE feature_requests
          SET moderation_status = 'merged', merged_to_id = ?, update_time = NOW()
        WHERE id = ?`,
      [targetRequestId, requestId],
    );
    await addTimeline(connection, {
      requestId,
      type: 'merged',
      content: cleanText(content, 2000),
      fromStatus: source.moderation_status,
      toStatus: 'merged',
      actorUserId,
    });
    await connection.commit();
    return { requestId, targetRequestId };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/** 只改标题、说明和模块；是否公开昵称由提出者决定，开发者编辑时保持不变。 */
export async function adminEditFeatureRequest({ requestId, input, actorUserId, db = pool }) {
  const { title, content, category } = validateDraft(input);
  const [[request]] = await db.query('SELECT id FROM feature_requests WHERE id = ? AND del_flag = 0 LIMIT 1', [
    requestId,
  ]);
  if (!request) throw new FeatureRequestError('NOT_FOUND', '建议不存在', 404);
  await db.query(
    `UPDATE feature_requests
        SET title = ?, content = ?, category = ?, update_time = NOW()
      WHERE id = ?`,
    [title, content, category, requestId],
  );
  await db.query(
    `INSERT INTO feature_request_updates
      (id,request_id,type,content,actor_user_id,create_time)
     VALUES (?,?,'admin_edit',?,?,NOW())`,
    [generateUUID(), requestId, '开发者调整了公开描述', actorUserId],
  );
  return { requestId, title, content, category };
}

const notificationCopy = (event, lang, data = {}) => {
  const en = lang === 'en-US';
  const map = {
    published: en
      ? ['Your suggestion is now public', 'The suggestion has passed review and is now visible on Co-build Light Note.']
      : ['你的建议已公开', '建议已通过审核，现在可以在“共建轻笺”中查看。'],
    reply: en
      ? ['Developer replied to a suggestion', cleanText(data.content, 240)]
      : ['开发者回复了建议', cleanText(data.content, 240)],
    merged: en
      ? ['Suggestion merged', 'This suggestion was merged into a related public request.']
      : ['建议已合并', '这条建议已合并到相关的公开需求中。'],
    planned: en
      ? ['Suggestion is now planned', 'The suggestion has entered the product plan.']
      : ['建议已进入计划', '这条建议已进入产品计划。'],
    in_progress: en
      ? ['Suggestion is in development', 'Development or verification has started.']
      : ['建议正在开发', '这条建议已经开始开发或验证。'],
    released: en
      ? ['Suggested feature released', 'The requested feature is now available.']
      : ['建议功能已上线', '你关注的建议已经上线。'],
    declined: en
      ? ['Suggestion not planned for now', 'Open the suggestion to see more.']
      : ['建议暂不考虑', '这条建议当前暂不考虑，详情中可以查看说明。'],
    rejected: en
      ? [
          'Suggestion not published',
          'This suggestion was not published. You can review its status in My suggestions.',
        ]
      : ['建议暂未公开', '这条建议暂未公开，你可以在“我的建议”中查看状态。'],
    hidden: en
      ? ['Suggestion visibility updated', 'This suggestion is no longer publicly visible.']
      : ['建议展示状态已更新', '这条建议暂时不再公开展示。'],
    evaluating: en
      ? ['Suggestion is being evaluated', 'The suggestion returned to evaluation.']
      : ['建议正在评估', '这条建议已进入评估状态。'],
  };
  const [title, body] = map[event] || map.evaluating;
  // 附了答复就直接带上答复，标题已经说明状态。
  return [title, cleanText(data.content, 240) || body];
};

async function listFollowersToNotify(requestId, excludeUserId, db) {
  const [users] = await db.query(
    `SELECT DISTINCT u.id,
            COALESCE(JSON_UNQUOTE(JSON_EXTRACT(u.preferences, '$.lang')), 'zh-CN') AS lang,
            COALESCE(JSON_UNQUOTE(JSON_EXTRACT(u.preferences, '$.notifyFeatureRequest')), 'true') AS notify_pref
       FROM user u
       JOIN (
         SELECT submitter_user_id AS user_id FROM feature_requests WHERE id = ?
         UNION
         SELECT user_id FROM feature_request_votes WHERE request_id = ?
       ) followers ON followers.user_id = u.id
      WHERE u.del_flag = 0`,
    [requestId, requestId],
  );
  return users.filter((item) => item.id !== excludeUserId && item.notify_pref !== 'false');
}

export async function notifyFeatureRequestFollowers({ requestId, event, content = '', excludeUserId = '', db = pool }) {
  try {
    const users = await listFollowersToNotify(requestId, excludeUserId, db);
    await Promise.all(
      users.map((item) => {
        const [title, notificationContent] = notificationCopy(event, item.lang, { content });
        return createNotification(item.id, {
          type: 'feature_request',
          title,
          content: notificationContent,
          link: `/co-build/${requestId}`,
          meta: { requestId, event },
        });
      }),
    );
  } catch (error) {
    console.error('[共建轻笺] 写入状态通知失败:', error.message);
  }
}
