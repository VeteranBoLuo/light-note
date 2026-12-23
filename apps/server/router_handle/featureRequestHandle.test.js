import { beforeEach, describe, expect, it, vi } from 'vitest';

const listPublicFeatureRequests = vi.fn();
const listFeatureRequestBoard = vi.fn();
const createFeatureRequest = vi.fn();
const addFeatureSceneNote = vi.fn();
const adminDeleteFeatureRequestUpdate = vi.fn();
const adminUpdateFeatureProgress = vi.fn();
const notifyFeatureRequestFollowers = vi.fn(async () => {});

vi.mock('../util/common.js', () => ({
  resultData: (data = null, status = 200, msg = '') => ({ data, status, msg }),
}));
vi.mock('../util/services/featureRequestService.js', () => ({
  FeatureRequestError: class FeatureRequestError extends Error {},
  addFeatureSceneNote,
  addSubmitterFeatureUpdate: vi.fn(),
  adminDeleteFeatureRequestUpdate,
  adminEditFeatureRequest: vi.fn(),
  adminMergeFeatureRequest: vi.fn(),
  adminReplyFeatureRequest: vi.fn(),
  adminReviewFeatureRequest: vi.fn(),
  adminUpdateFeatureProgress,
  createFeatureRequest,
  getFeatureRequestDetail: vi.fn(),
  listAdminFeatureRequests: vi.fn(),
  listFeatureRequestBoard,
  listMyFeatureRequests: vi.fn(),
  listPublicFeatureRequests,
  notifyFeatureRequestFollowers,
  toggleFeatureRequestVote: vi.fn(),
}));

const { addSceneNote, adminCreate, adminDeleteUpdate, adminUpdateStatus, board, create, listPublic } =
  await import('./featureRequestHandle.js');

const mockRes = () => {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.send = vi.fn().mockReturnValue(res);
  return res;
};

describe('featureRequestHandle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listPublicFeatureRequests.mockResolvedValue({ items: [], total: 0 });
    createFeatureRequest.mockResolvedValue({ id: 'request-1' });
    adminDeleteFeatureRequestUpdate.mockResolvedValue({ requestId: 'request-1', updateId: 'update-2' });
  });

  it('游客可浏览公开看板，且不会携带游客共享账号作为投票身份', async () => {
    const res = mockRes();
    await listPublic({ user: { id: 'visitor-shared', role: 'visitor' }, body: {} }, res);
    expect(listPublicFeatureRequests).toHaveBeenCalledWith(expect.objectContaining({ viewerUserId: '' }));
    expect(res.send).toHaveBeenCalled();

    await board({ user: { id: 'visitor-shared', role: 'visitor' }, body: { keyword: '搜索' } }, mockRes());
    expect(listFeatureRequestBoard).toHaveBeenCalledWith({ viewerUserId: '', keyword: '搜索' });
  });

  it('游客不能写场景留言，登录用户以本人身份写入', async () => {
    const body = { id: 'request-1', content: '每次都要打开找' };
    const denied = mockRes();
    await addSceneNote({ user: { id: 'visitor-shared', role: 'visitor' }, body }, denied);
    expect(denied.status).toHaveBeenCalledWith(403);
    expect(addFeatureSceneNote).not.toHaveBeenCalled();

    await addSceneNote({ user: { id: 'user-1', role: 'user' }, body }, mockRes());
    expect(addFeatureSceneNote).toHaveBeenCalledWith({
      requestId: 'request-1',
      userId: 'user-1',
      content: '每次都要打开找',
    });
  });

  it.each([
    ['进度变化并附答复', { previousStatus: 'evaluating', progressStatus: 'planned', reply: '先做搜索' }, 'planned'],
    ['只写答复', { previousStatus: 'planned', progressStatus: 'planned', reply: '先做搜索' }, 'reply'],
    ['只改更新说明链接', { previousStatus: 'released', progressStatus: 'released', reply: '' }, ''],
  ])('%s时最多通知一次', async (_, saved, event) => {
    adminUpdateFeatureProgress.mockResolvedValue({ requestId: 'request-1', ...saved });
    await adminUpdateStatus({ user: { id: 'root-1', role: 'root' }, body: { id: 'request-1' } }, mockRes());
    expect(notifyFeatureRequestFollowers.mock.calls.map(([input]) => input)).toEqual(
      event ? [{ requestId: 'request-1', event, content: saved.reply, excludeUserId: 'root-1' }] : [],
    );
  });

  it('游客不能直接提交建议', async () => {
    const res = mockRes();
    await create({ user: { id: 'visitor-shared', role: 'visitor' }, body: {} }, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(createFeatureRequest).not.toHaveBeenCalled();
  });

  it('Root 创建内容时明确写入官方规划来源', async () => {
    const req = { user: { id: 'root-1', role: 'root' }, body: { title: '官方规划' } };
    await adminCreate(req, mockRes());
    expect(createFeatureRequest).toHaveBeenCalledWith({
      userId: 'root-1',
      input: req.body,
      sourceType: 'official',
    });
  });

  it('只有 Root 可以删除指定的进度记录', async () => {
    const deniedRes = mockRes();
    await adminDeleteUpdate(
      { user: { id: 'user-1', role: 'user' }, body: { id: 'request-1', updateId: 'update-2' } },
      deniedRes,
    );
    expect(deniedRes.status).toHaveBeenCalledWith(403);
    expect(adminDeleteFeatureRequestUpdate).not.toHaveBeenCalled();

    const rootRes = mockRes();
    await adminDeleteUpdate(
      { user: { id: 'root-1', role: 'root' }, body: { id: 'request-1', updateId: 'update-2' } },
      rootRes,
    );
    expect(adminDeleteFeatureRequestUpdate).toHaveBeenCalledWith({
      requestId: 'request-1',
      updateId: 'update-2',
    });
    expect(rootRes.send).toHaveBeenCalledWith(
      expect.objectContaining({ status: 200, msg: '进度记录已删除' }),
    );
  });
});
