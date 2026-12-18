import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aiActionRateLimiter, aiUsageReadRateLimiter } from '../util/requestRateLimit.js';

const query = vi.hoisted(() => vi.fn());
vi.mock('../db/index.js', () => ({ default: { query } }));
const root = { id: 'root-test', role: 'root', sessionId: 'web', isAuthenticated: true };
const serviceMocks = vi.hoisted(() => ({
  getAdminAiExecutionDetail: vi.fn(),
  getAdminAiOperationsOverview: vi.fn(),
  queryAdminAiExecutions: vi.fn(),
}));

vi.mock('../util/services/adminAiOperationsService.js', () => serviceMocks);

const { getAdminAiExecutionDetailHandle, getAdminAiOperationsOverviewHandle, queryAdminAiExecutionsHandle } =
  await import('./adminAiOperationsHandle.js');
const { default: routes } = await import('../router/adminAiOperations.js');

function response() {
  const res = { set: vi.fn() };
  res.status = vi.fn().mockReturnValue(res);
  res.send = vi.fn().mockReturnValue(res);
  return res;
}

describe('adminAiOperationsHandle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    query.mockReset().mockResolvedValue([[{ role: 'root', del_flag: 0 }]]);
  });

  it('运行、能力和用量查询走读取限流，能力变更走操作限流', () => {
    for (const path of [
      '/overview',
      '/executions/query',
      '/executions/detail',
      '/capabilities',
      '/capabilities/change',
      '/capabilities/receipt',
      '/usage',
      '/usage/balance',
    ]) {
      const route = routes.stack.find((layer) => layer.route?.path === path)?.route;
      expect(route?.methods.post).toBe(true);
      expect(route.stack[0].handle).toBe(
        path === '/capabilities/change' ? aiActionRateLimiter : aiUsageReadRateLimiter,
      );
    }
  });

  it('仅允许 Root 自己的普通管理会话读取运行数据', async () => {
    for (const req of [
      { user: { role: 'user' }, body: {} },
      { user: root, agentAuthorization: { id: 'mcp' } },
      { user: root, isAdminPreview: true },
      { user: { ...root, sessionId: '' } },
      { user: root, resourceUser: { id: 'different' } },
      { user: root, adminContext: { id: 'preview-1' }, body: {} },
    ]) {
      const res = response();
      await getAdminAiOperationsOverviewHandle(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
    }
    expect(serviceMocks.getAdminAiOperationsOverview).not.toHaveBeenCalled();
  });

  it('详情查询期间原会话失效，响应不发内容且禁止缓存', async () => {
    query.mockResolvedValueOnce([[{ role: 'root', del_flag: 0 }]]).mockResolvedValueOnce([[]]);
    serviceMocks.getAdminAiExecutionDetail.mockResolvedValue({ private: 'private-detail' });
    const res = response();
    await getAdminAiExecutionDetailHandle({ user: root, body: { executionId: 'e1' } }, res);
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    expect(res.status).toHaveBeenCalledWith(403);
    expect(JSON.stringify(res.send.mock.calls)).not.toContain('private-detail');
  });

  it('将总览、列表和低敏详情委托给统一服务', async () => {
    serviceMocks.getAdminAiOperationsOverview.mockResolvedValue({ summary: { executions: 2 } });
    serviceMocks.queryAdminAiExecutions.mockResolvedValue({ items: [], total: 0 });
    serviceMocks.getAdminAiExecutionDetail.mockResolvedValue({ execution: { id: 'execution-1' }, calls: [] });
    const req = { user: root, body: { executionId: 'execution-1', periodDays: 30 } };

    for (const handler of [
      getAdminAiOperationsOverviewHandle,
      queryAdminAiExecutionsHandle,
      getAdminAiExecutionDetailHandle,
    ]) {
      const res = response();
      await handler(req, res);
      expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
    }
    expect(serviceMocks.getAdminAiOperationsOverview).toHaveBeenCalledWith(req.body);
    expect(serviceMocks.queryAdminAiExecutions).toHaveBeenCalledWith(req.body);
    expect(serviceMocks.getAdminAiExecutionDetail).toHaveBeenCalledWith('execution-1');
  });

  it('只返回稳定错误码，不透传数据库异常原文', async () => {
    serviceMocks.getAdminAiOperationsOverview.mockRejectedValue(
      Object.assign(new Error('password@private-db'), { code: 'AI_OPERATIONS_STORE_UNAVAILABLE', status: 503 }),
    );
    const res = response();
    await getAdminAiOperationsOverviewHandle({ user: root, body: {} }, res);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.send).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 503,
        data: { code: 'AI_OPERATIONS_STORE_UNAVAILABLE' },
        msg: 'AI 运行账本暂不可用',
      }),
    );
    expect(JSON.stringify(res.send.mock.calls)).not.toContain('private-db');
  });
});
