import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ visitor: false, admin: false, restoreNotes: vi.fn(), images: vi.fn() }));
vi.mock('../util/auth.js', () => ({
  ensureNotVisitor: (_req, res) => {
    if (state.visitor) res.sendStatus(401);
    return !state.visitor;
  },
}));
vi.mock('../util/common.js', () => ({
  resultData: (data, status = 200, msg = '') => ({ data, status, msg }),
  L: (_req, zh) => zh,
}));
vi.mock('../util/dataRestore/compare.js', () => ({ readRestoreInventory: vi.fn(), readRestoreNoteContents: vi.fn() }));
vi.mock('../util/dataRestore/images.js', () => ({
  publishRestoreImages: state.images,
  receiveRestoreImages: () => (_req, _res, next) => next(),
  resolveRestoreImages: vi.fn(),
}));
vi.mock('../util/dataRestore/write.js', () => ({
  restoreBookmarks: vi.fn(),
  restoreFile: vi.fn(),
  restoreNotes: state.restoreNotes,
  restoreStructure: vi.fn(),
  trashExtras: vi.fn(),
}));
const { default: router } = await import('./dataRestore.js');

describe('恢复接口', () => {
  let server;
  const post = async (path, body = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    return response.status === 200 ? JSON.parse(text) : { status: response.status };
  };
  beforeAll(() => {
    const app = express();
    app.use(express.json(), (req, _res, next) => {
      req.user = { id: 'me', role: 'user' };
      if (state.admin) req.adminContext = {};
      next();
    });
    app.use(router);
    server = app.listen(0);
  });
  afterAll(() => server.close());
  beforeEach(() => {
    Object.assign(state, { visitor: false, admin: false });
    vi.clearAllMocks();
  });

  it('账号只取当前登录的人，不采用请求里带的', async () => {
    state.restoreNotes.mockResolvedValue([{ id: 'n', status: 'added' }]);
    expect(await post('/notes', { userId: 'other', userRole: 'root', items: [] })).toMatchObject({
      status: 200,
      data: [{ id: 'n', status: 'added' }],
    });
    expect(state.restoreNotes).toHaveBeenCalledWith({ userId: 'me', userRole: 'user', items: [] });
  });

  it('游客和管理员代看都不能恢复', async () => {
    state.visitor = true;
    expect((await post('/notes')).status).toBe(401);
    Object.assign(state, { visitor: false, admin: true });
    expect((await post('/notes')).status).toBe(403);
    expect(state.restoreNotes).not.toHaveBeenCalled();
  });

  it('只返回稳定错误码，不带内部信息', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    state.restoreNotes.mockRejectedValue(Object.assign(new Error('secret sql'), { code: 'ER_BAD_FIELD_ERROR' }));
    const failed = await post('/notes');
    expect(failed).toMatchObject({ status: 503, data: { errorCode: 'RESTORE_FAILED' } });
    expect(JSON.stringify(failed)).not.toContain('secret');
    state.restoreNotes.mockRejectedValue(Object.assign(new Error('x'), { code: 'RESTORE_REQUEST_INVALID', status: 400 }));
    expect(await post('/notes')).toMatchObject({ status: 400, data: { errorCode: 'RESTORE_REQUEST_INVALID' } });
    log.mockRestore();
  });
});
