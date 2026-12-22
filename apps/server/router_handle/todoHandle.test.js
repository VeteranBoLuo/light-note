import { beforeEach, describe, expect, it, vi } from 'vitest';

const connection = {
  beginTransaction: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
  query: vi.fn(),
};
const getConnection = vi.fn(async () => connection);
const poolQuery = vi.fn();
const ensureNotVisitor = vi.fn(() => true);
const createTodoItem = vi.fn(async () => ({ id: 'todo-1' }));
const updateTodoItem = vi.fn(async () => ({ id: 'todo-1' }));
const deleteTodoItem = vi.fn(async () => 1);
const listTodos = vi.fn(async () => []);
const queryTodoPendingCount = vi.fn(async () => 0);
const setTodoStatus = vi.fn(async () => 1);
const restoreTodoItem = vi.fn(async () => 1);
const batchSetTodoStatus = vi.fn(async () => ({ affected: 1, ids: ['todo-1'] }));
const batchDeleteTodos = vi.fn(async () => ({ affected: 1, ids: ['todo-1'] }));
const batchRestoreTodos = vi.fn(async () => ({ affected: 1, ids: ['todo-1'] }));
const reorderTodos = vi.fn(async () => ({ affected: 1 }));
const snoozeTodoItem = vi.fn(async () => ({ id: 'todo-1' }));
const completeGrowthTask = vi.hoisted(() => vi.fn(async () => ({})));

vi.mock('../db/index.js', () => ({ default: { getConnection, query: poolQuery } }));
vi.mock('../util/common.js', () => ({
  resultData: (data = null, status = 200, msg = '') => ({ data, status, msg }),
  L: (_req, zh) => zh,
}));
vi.mock('../util/auth.js', () => ({ ensureNotVisitor }));
vi.mock('../util/growthTaskCompletion.js', () => ({ completeGrowthTask }));
vi.mock('../util/services/todoService.js', () => ({
  createTodo: createTodoItem,
  updateTodo: updateTodoItem,
  deleteTodo: deleteTodoItem,
  listTodos,
  queryTodoPendingCount,
  setTodoStatus,
  restoreTodo: restoreTodoItem,
  batchSetTodoStatus,
  batchDeleteTodos,
  batchRestoreTodos,
  reorderTodos,
  snoozeTodo: snoozeTodoItem,
}));

const {
  batchRestoreTodo,
  batchStatusTodo,
  completeTodo,
  countTodo,
  createTodo,
  createTodoV2,
  deleteTodoV2,
  listTodo,
  previewTodoV2,
  reorderTodo,
  restoreTodo,
  snoozeTodo,
  updatePreviewTodoV2,
  updateTodoV2,
  updateTodo,
  organizeTodos,
} = await import('./todoHandle.js');

const mockRes = () => ({ send: vi.fn() });

describe('todoHandle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ensureNotVisitor.mockReturnValue(true);
    getConnection.mockResolvedValue(connection);
    createTodoItem.mockResolvedValue({ id: 'todo-1' });
    listTodos.mockResolvedValue([]);
    queryTodoPendingCount.mockResolvedValue(0);
    setTodoStatus.mockResolvedValue(1);
    connection.query.mockReset();
  });

  it('旧版计划仅新写入提示刷新，已完成的同一请求仍返回原回执', async () => {
    const req = { user: { id: 'owner' }, body: { todoId: 'todo-1', idempotencyKey: 'original', title: '标题' } };
    const res = mockRes();
    connection.query.mockResolvedValueOnce([{ affectedRows: 1 }]);
    await updateTodoV2(req, res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({
      status: 409, data: { errorCode: 'CLIENT_REFRESH_REQUIRED' }, msg: expect.stringContaining('刷新'),
    }));
    expect(connection.rollback).toHaveBeenCalledOnce();
    const requestHash = connection.query.mock.calls[0][1][0].request_hash;
    connection.query.mockRejectedValueOnce({ code: 'ER_DUP_ENTRY' }).mockResolvedValueOnce([[{
      action: 'update', requestHash, status: 'succeeded', responseJson: JSON.stringify({ id: 'todo-1' }),
    }]]);
    await updateTodoV2(req, res);
    expect(res.send).toHaveBeenLastCalledWith(expect.objectContaining({
      status: 200, data: { id: 'todo-1', replayed: true },
    }));
    expect(connection.query).toHaveBeenCalledTimes(3);
  });

  it.each([
    [updateTodo, { id: 'todo-1', checklist: [] }],
    [organizeTodos, { ids: ['todo-1'], scope: 'current', listId: null, tagIds: [] }],
  ])('旧编辑请求缺版本时不写入 %s', async (handler, body) => {
    const res = mockRes();
    await handler({ user: { id: 'owner' }, body }, res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({
      status: 409, data: { errorCode: 'CLIENT_REFRESH_REQUIRED' },
    }));
    expect(updateTodoItem).not.toHaveBeenCalled();
    expect(connection.query).not.toHaveBeenCalled();
  });

  it('显式选择当前范围的批量整理仍能同时修改清单和标签', async () => {
    const res = mockRes();
    const ids = ['todo-1', 'todo-2'];
    connection.query.mockResolvedValueOnce([ids.map(id => ({ id, status: 'pending' }))])
      .mockResolvedValue([{ affectedRows: ids.length }]);
    await organizeTodos({
      user: { id: 'owner' }, body: { ids, scope: 'current', listId: null, tagIds: [] },
    }, res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200, data: { affected: 2 } }));
  });

  it('新版整理路由即使请求丢失版本和部分字段也不能降级至普通更新', async () => {
    const res = mockRes();
    await organizeTodos({
      route: { path: '/organization/edit' }, user: { id: 'owner' }, body: { ids: ['todo-1'], tagIds: [] },
    }, res);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({
      status: 409, data: { errorCode: 'CLIENT_REFRESH_REQUIRED' },
    }));
    expect(connection.query).not.toHaveBeenCalled();
  });

  it('带版本的清单仍做并发校验，清单以外的快速更新保持兼容', async () => {
    for (const body of [{ checklist: [], editVersion: 'v1' }, { priority: 2 }]) {
      const res = mockRes();
      await updateTodo({ user: { id: 'owner' }, body: { id: 'todo-1', ...body } }, res);
      expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
      expect(updateTodoItem).toHaveBeenLastCalledWith(connection, 'owner', 'todo-1',
        { id: 'todo-1', ...(body.checklist ? { checklist: [] } : { priority: 2 }) }, { editVersion: body.editVersion });
    }
  });

  it('游客可只读预览自己的新版示例，不开启事务或写入', async () => {
    ensureNotVisitor.mockReturnValue(false);
    poolQuery.mockResolvedValueOnce([[{ id: 'sample', seriesId: null }]]);
    const res = mockRes();
    await updatePreviewTodoV2({ user: { id: 'visitor', role: 'visitor' }, body: { todoId: 'sample', userId: 'other', title: '示例' } }, res);
    expect(ensureNotVisitor).not.toHaveBeenCalled();
    expect(poolQuery).toHaveBeenCalledWith(expect.stringContaining('user_id = ?'), ['sample', 'visitor']);
    expect(poolQuery.mock.calls.every(([sql]) => sql.trim().startsWith('SELECT'))).toBe(true);
    expect(getConnection).not.toHaveBeenCalled();
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200, data: expect.objectContaining({ todoId: 'sample', scope: 'current' }) }));
  });

  it('游客不能借预览读取不属于自己的任务', async () => {
    ensureNotVisitor.mockReturnValue(false);
    poolQuery.mockResolvedValueOnce([[]]);
    const res = mockRes();
    await updatePreviewTodoV2({ user: { id: 'visitor', role: 'visitor' }, body: { todoId: 'foreign', title: '示例' } }, res);
    expect(poolQuery).toHaveBeenCalledWith(expect.stringContaining('user_id = ?'), ['foreign', 'visitor']);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 404 }));
    expect(getConnection).not.toHaveBeenCalled();
  });

  it.each([createTodoV2, updateTodoV2, deleteTodoV2])('游客浏览新版计划仍不允许实际写入：%s', async handler => {
    ensureNotVisitor.mockReturnValue(false);
    await handler({ user: { id: 'visitor', role: 'visitor' }, body: { todoId: 'sample', title: '示例' } }, mockRes());
    expect(ensureNotVisitor).toHaveBeenCalledTimes(1);
    expect(getConnection).not.toHaveBeenCalled();
    expect(poolQuery).not.toHaveBeenCalled();
  });

  it('创建待办使用当前用户和事务', async () => {
    const req = { user: { id: 'u1', role: 'user' }, body: { title: '测试' } };
    const res = mockRes();
    await createTodo(req, res);
    expect(createTodoItem).toHaveBeenCalledWith(connection, 'u1', req.body, { suppressUserRewards: false });
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(connection.release).toHaveBeenCalledTimes(1);
  });

  it('管理员代维护创建待办时同时抑制成长事实和提交后成长任务', async () => {
    const req = {
      user: { id: 'subject-1', role: 'user' },
      body: { title: '代维护任务' },
      adminContext: { mode: 'maintain' },
      suppressUserRewards: true,
    };

    await createTodo(req, mockRes());

    expect(createTodoItem).toHaveBeenCalledWith(connection, 'subject-1', req.body, { suppressUserRewards: true });
    expect(completeGrowthTask).not.toHaveBeenCalled();
  });

  it('创建待办的内部数据库错误不会把敏感详情返回客户端', async () => {
    const error = Object.assign(new Error('Unknown column secret_internal_field in field list'), {
      code: 'ER_BAD_FIELD_ERROR',
    });
    createTodoItem.mockRejectedValueOnce(error);
    const res = mockRes();

    await createTodo({ user: { id: 'u1', role: 'user' }, body: { title: '测试' } }, res);

    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(res.send).toHaveBeenCalledWith({
      data: null,
      status: 500,
      msg: '待办服务暂时不可用，请稍后重试',
    });
  });

  it('游客写入在获取连接前被拦截', async () => {
    ensureNotVisitor.mockReturnValueOnce(false);
    await createTodo({ user: { id: 'visitor', role: 'visitor' }, body: { title: 'x' } }, mockRes());
    expect(getConnection).not.toHaveBeenCalled();
  });

  it('游客可以预览待办计划，预览不触发写入拦截', async () => {
    const res = mockRes();

    await previewTodoV2(
      {
        user: { id: 'visitor', role: 'visitor' },
        body: {
          taskMode: 'single',
          title: '游客预览',
          timing: { timezone: 'Asia/Shanghai', anchorDate: null, startTime: null, dueTime: null },
          plan: { type: 'once' },
          reminder: { mode: 'none', channels: [] },
          singleTaskReminder: { version: 1, mode: 'none', channels: [] },
        },
      },
      res,
    );

    expect(ensureNotVisitor).not.toHaveBeenCalled();
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
  });

  it('完成待办始终带 userId，避免跨用户修改', async () => {
    await completeTodo({ user: { id: 'u2', role: 'user' }, body: { id: 'todo-1' } }, mockRes());
    expect(setTodoStatus).toHaveBeenCalledWith(connection, 'u2', 'todo-1', 'completed');
  });

  it('待办已删除时完成接口返回未找到，不再把影响 0 行误报为成功', async () => {
    setTodoStatus.mockResolvedValueOnce(0);
    connection.query.mockResolvedValueOnce([[{ status: 'pending', del_flag: 1 }]]);
    const res = mockRes();

    await completeTodo({ user: { id: 'u2', role: 'user' }, body: { id: 'todo-deleted' } }, res);

    expect(res.send).toHaveBeenCalledWith({
      data: { errorCode: 'TODO_NOT_FOUND' },
      status: 404,
      msg: '该待办已删除或不存在',
    });
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.commit).not.toHaveBeenCalled();
  });

  it('待办已完成时返回幂等终态，前端可直接收起完成按钮', async () => {
    setTodoStatus.mockResolvedValueOnce(0);
    connection.query.mockResolvedValueOnce([[{ status: 'completed', del_flag: 0 }]]);
    const res = mockRes();

    await completeTodo({ user: { id: 'u2', role: 'user' }, body: { id: 'todo-completed' } }, res);

    expect(res.send).toHaveBeenCalledWith({
      data: { affected: 0, state: 'completed' },
      status: 200,
      msg: '',
    });
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it('游客列表只读查询共享示例待办', async () => {
    const res = mockRes();
    const items = [{ id: 'visitor-todo-1', title: '示例待办', status: 'pending' }];
    listTodos.mockResolvedValueOnce(items);
    queryTodoPendingCount.mockResolvedValueOnce(1);
    await listTodo({ user: { id: 'visitor', role: 'visitor' }, body: {} }, res);
    expect(listTodos).toHaveBeenCalledWith(expect.anything(), 'visitor', { status: 'all', sort: 'smart', keyword: '', organization: true });
    expect(queryTodoPendingCount).toHaveBeenCalledWith(expect.anything(), 'visitor');
    expect(res.send).toHaveBeenCalledWith({ data: { items, total: 1, pendingTotal: 1 }, status: 200, msg: '' });
  });

  it('游客待办数量只读查询共享示例数据', async () => {
    const res = mockRes();
    queryTodoPendingCount.mockResolvedValueOnce(3);
    await countTodo({ user: { id: 'visitor', role: 'visitor' } }, res);
    expect(queryTodoPendingCount).toHaveBeenCalledWith(expect.anything(), 'visitor');
    expect(res.send).toHaveBeenCalledWith({ data: { pendingTotal: 3 }, status: 200, msg: '' });
  });

  it('待处理列表默认查询全部完成状态', async () => {
    await listTodo({ user: { id: 'u1', role: 'user' }, body: {} }, mockRes());
    expect(listTodos).toHaveBeenCalledWith(expect.anything(), 'u1', { status: 'all', sort: 'smart', keyword: '', organization: true });
  });

  it('撤销完成的批量状态请求只信任布尔标记并在事务内执行', async () => {
    const req = {
      user: { id: 'u3', role: 'user' },
      body: { ids: ['todo-1'], status: 'pending', undoCompletion: true },
    };
    await batchStatusTodo(req, mockRes());
    expect(batchSetTodoStatus).toHaveBeenCalledWith(connection, 'u3', ['todo-1'], 'pending', {
      undoCompletion: true,
    });
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it('恢复、排序和稍后提醒均使用当前用户身份', async () => {
    const user = { id: 'u4', role: 'user' };
    await restoreTodo({ user, body: { id: 'todo-1' } }, mockRes());
    await batchRestoreTodo({ user, body: { ids: ['todo-1'] } }, mockRes());
    await reorderTodo({ user, body: { items: [{ id: 'todo-1', priority: 2 }] } }, mockRes());
    await snoozeTodo({ user, body: { id: 'todo-1', targetAt: '2026-08-01T09:00' } }, mockRes());
    expect(restoreTodoItem).toHaveBeenCalledWith(connection, 'u4', 'todo-1');
    expect(batchRestoreTodos).toHaveBeenCalledWith(connection, 'u4', ['todo-1']);
    expect(reorderTodos).toHaveBeenCalledWith(connection, 'u4', [{ id: 'todo-1', priority: 2 }]);
    expect(snoozeTodoItem).toHaveBeenCalledWith(connection, 'u4', 'todo-1', '2026-08-01T09:00');
  });
});
