import { resultData } from '../util/common.js';
import {
  FeatureRequestError,
  addFeatureSceneNote,
  addSubmitterFeatureUpdate,
  adminDeleteFeatureRequestUpdate,
  adminEditFeatureRequest,
  adminMergeFeatureRequest,
  adminReplyFeatureRequest,
  adminReviewFeatureRequest,
  adminUpdateFeatureProgress,
  createFeatureRequest,
  getFeatureRequestDetail,
  listAdminFeatureRequests,
  listFeatureRequestBoard,
  listMyFeatureRequests,
  listPublicFeatureRequests,
  notifyFeatureRequestFollowers,
  toggleFeatureRequestVote,
} from '../util/services/featureRequestService.js';

const actor = (req) => req.billingUser || req.user || {};
const viewer = (req) => req.resourceUser || req.user || {};

function sendError(res, error) {
  if (error instanceof FeatureRequestError) {
    return res.status(error.status).send(resultData({ code: error.code }, error.status, error.message));
  }
  console.error('[共建轻笺] 请求失败:', error?.message || error);
  return res.status(500).send(resultData(null, 500, '共建轻笺服务暂时不可用，请稍后重试'));
}

function requireRegistered(req, res) {
  const user = actor(req);
  if (!user.id || user.role === 'visitor') {
    res.status(403).send(resultData({ code: 'LOGIN_REQUIRED' }, 403, '请先注册或登录'));
    return null;
  }
  return user;
}

function requireRoot(req, res) {
  const user = actor(req);
  if (user.role !== 'root') {
    res.status(403).send(resultData({ code: 'ROOT_REQUIRED' }, 403, '没有操作权限'));
    return null;
  }
  return user;
}

export async function board(req, res) {
  try {
    const currentViewer = viewer(req);
    const data = await listFeatureRequestBoard({
      viewerUserId: currentViewer.role === 'visitor' ? '' : currentViewer.id,
      keyword: req.body?.keyword,
    });
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}

// 旧版页面仍在使用的分页列表，新页面改用 board；下一次发版后可以删除。
export async function listPublic(req, res) {
  try {
    const currentViewer = viewer(req);
    const data = await listPublicFeatureRequests({
      viewerUserId: currentViewer.role === 'visitor' ? '' : currentViewer.id,
      filters: req.body?.filters,
      pagination: req.body,
    });
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function getDetail(req, res) {
  try {
    const currentViewer = viewer(req);
    const data = await getFeatureRequestDetail({
      id: String(req.body?.id || ''),
      viewerUserId: currentViewer.role === 'visitor' ? '' : currentViewer.id,
      viewerRole: actor(req).role || currentViewer.role || 'visitor',
      actorUserId: actor(req).id,
    });
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function create(req, res) {
  const user = requireRegistered(req, res);
  if (!user) return;
  try {
    const data = await createFeatureRequest({ userId: user.id, input: req.body || {} });
    return res.send(resultData(data, 200, '建议已提交，审核后会公开展示'));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function listMine(req, res) {
  const user = requireRegistered(req, res);
  if (!user) return;
  try {
    return res.send(resultData(await listMyFeatureRequests({ userId: user.id, pagination: req.body })));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function toggleVote(req, res) {
  const user = requireRegistered(req, res);
  if (!user) return;
  try {
    const data = await toggleFeatureRequestVote({
      requestId: String(req.body?.id || ''),
      userId: user.id,
    });
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function addSubmitterUpdate(req, res) {
  const user = requireRegistered(req, res);
  if (!user) return;
  try {
    const data = await addSubmitterFeatureUpdate({
      requestId: String(req.body?.id || ''),
      userId: user.id,
      content: req.body?.content,
    });
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function addSceneNote(req, res) {
  const user = requireRegistered(req, res);
  if (!user) return;
  try {
    const data = await addFeatureSceneNote({
      requestId: String(req.body?.id || ''),
      userId: user.id,
      content: req.body?.content,
    });
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function listAdmin(req, res) {
  if (!requireRoot(req, res)) return;
  try {
    return res.send(resultData(await listAdminFeatureRequests({ filters: req.body?.filters, pagination: req.body })));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function adminCreate(req, res) {
  const root = requireRoot(req, res);
  if (!root) return;
  try {
    const data = await createFeatureRequest({ userId: root.id, input: req.body || {}, sourceType: 'official' });
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function adminReview(req, res) {
  const root = requireRoot(req, res);
  if (!root) return;
  try {
    const data = await adminReviewFeatureRequest({
      requestId: String(req.body?.id || ''),
      moderationStatus: req.body?.moderationStatus,
      reply: req.body?.reply,
      actorUserId: root.id,
    });
    const event = data.moderationStatus === 'published' ? 'published' : data.moderationStatus;
    notifyFeatureRequestFollowers({
      requestId: data.requestId,
      event,
      content: req.body?.reply,
      excludeUserId: root.id,
    }).catch(() => {});
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function adminReply(req, res) {
  const root = requireRoot(req, res);
  if (!root) return;
  try {
    const data = await adminReplyFeatureRequest({
      requestId: String(req.body?.id || ''),
      content: req.body?.content,
      actorUserId: root.id,
    });
    notifyFeatureRequestFollowers({
      requestId: data.requestId,
      event: 'reply',
      content: data.content,
      excludeUserId: root.id,
    }).catch(() => {});
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function adminUpdateStatus(req, res) {
  const root = requireRoot(req, res);
  if (!root) return;
  try {
    const data = await adminUpdateFeatureProgress({
      requestId: String(req.body?.id || ''),
      progressStatus: req.body?.progressStatus,
      releaseUrl: req.body?.releaseUrl,
      reply: req.body?.reply,
      actorUserId: root.id,
    });
    // 一次保存只通知一次：进度有变化就发进度，附带答复；只写了答复才发答复。
    const moved = data.previousStatus !== data.progressStatus;
    if (moved || data.reply) {
      notifyFeatureRequestFollowers({
        requestId: data.requestId,
        event: moved ? data.progressStatus : 'reply',
        content: data.reply,
        excludeUserId: root.id,
      }).catch(() => {});
    }
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function adminDeleteUpdate(req, res) {
  if (!requireRoot(req, res)) return;
  try {
    const data = await adminDeleteFeatureRequestUpdate({
      requestId: String(req.body?.id || ''),
      updateId: String(req.body?.updateId || ''),
    });
    return res.send(resultData(data, 200, '进度记录已删除'));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function adminMerge(req, res) {
  const root = requireRoot(req, res);
  if (!root) return;
  try {
    const data = await adminMergeFeatureRequest({
      requestId: String(req.body?.id || ''),
      targetRequestId: String(req.body?.targetRequestId || ''),
      content: req.body?.content,
      actorUserId: root.id,
    });
    notifyFeatureRequestFollowers({
      requestId: data.requestId,
      event: 'merged',
      excludeUserId: root.id,
    }).catch(() => {});
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}

export async function adminEdit(req, res) {
  const root = requireRoot(req, res);
  if (!root) return;
  try {
    const data = await adminEditFeatureRequest({
      requestId: String(req.body?.id || ''),
      input: req.body || {},
      actorUserId: root.id,
    });
    return res.send(resultData(data));
  } catch (error) {
    return sendError(res, error);
  }
}
