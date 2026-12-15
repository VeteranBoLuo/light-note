import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  batchSetTodoStatus,
  createTodo,
  deleteTodo,
  listTodoPage,
  listTodos,
  queryTodoAttentionCounts,
  reorderTodos,
  setTodoStatus,
  snoozeTodo,
  updateTodo,
} from './todoService.js';

describe('todoService', () => {
  let connection;

  beforeEach(() => {
    connection = { query: vi.fn() };
  });

  it('拒绝空标题，且不执行数据库写入', async () => {
    await expect(createTodo(connection, 'user-1', { title: '   ' })).rejects.toThrow('待办标题不能为空');
    expect(connection.query).not.toHaveBeenCalled();
  });

  it.each([true, false])('历史客户端一次提醒只创建新版计划，管理员维护=%s', async (suppressUserRewards) => {
    connection.query.mockImplementation(async (sql) =>
      sql.includes('FROM todo_plan_requests') ? [[]] : [{ affectedRows: 1 }],
    );
    const { id } = await createTodo(
      connection,
      'user-1',
      {
        title: '处理账单',
        dueAt: '2026-07-20T18:00',
        reminderAt: '2026-07-20T17:00',
      },
      { now: new Date('2026-07-19T00:00:00Z'), suppressUserRewards },
    );
    const calls = connection.query.mock.calls;
    expect(calls.find(([sql]) => sql === 'INSERT INTO todo_items SET ?')[1][0]).toMatchObject({ id, plan_version: 2 });
    expect(calls.some(([sql]) => sql.includes('INSERT IGNORE INTO todo_reminder_jobs'))).toBe(true);
    expect(calls.some(([sql]) => sql.includes('todo_reminders'))).toBe(false);
    expect(calls.some(([sql]) => sql.includes('INSERT IGNORE INTO growth_events'))).toBe(!suppressUserRewards);
  });

  it.each([
    { recurrence: { frequency: 'daily' } },
    { reminder: { mode: 'repeat', channels: ['in_app'] } },
    { reminder: { mode: 'once', channels: ['email'] } },
  ])('拒绝不等价的旧计划，不丢配置也不回写旧版 %o', async (values) => {
    await expect(createTodo(connection, 'owner', { title: '复盘', ...values })).rejects.toMatchObject({ status: 409 });
    expect(connection.query).not.toHaveBeenCalled();
  });

  it('拒绝晚于截止时间的提醒', async () => {
    await expect(
      createTodo(connection, 'user-1', {
        title: '处理账单',
        dueAt: '2026-07-20T17:00',
        reminderAt: '2026-07-20T18:00',
      }),
    ).rejects.toThrow('提醒时间不能晚于截止时间');
    expect(connection.query).not.toHaveBeenCalled();
  });

  it('更新不属于当前用户的待办时返回 null', async () => {
    connection.query.mockResolvedValueOnce([[]]);
    await expect(updateTodo(connection, 'user-2', 'todo-1', { title: '越权更新' })).resolves.toBeNull();
    expect(connection.query).toHaveBeenCalledWith(expect.stringContaining('user_id = ?'), ['todo-1', 'user-2']);
  });

  it('软删除始终带 user_id 条件', async () => {
    connection.query.mockResolvedValueOnce([{ affectedRows: 1 }]).mockResolvedValueOnce([{ affectedRows: 1 }]);
    await expect(deleteTodo(connection, 'user-3', 'todo-2')).resolves.toBe(1);
    expect(connection.query.mock.calls[0][1]).toEqual([
      null,
      expect.stringMatching(/^[a-f0-9-]{36}$/),
      'todo-2',
      'user-3',
    ]);
    expect(connection.query.mock.calls[1][1]).toEqual(['todo-2', 'user-3']);
  });

  it('未迁移数据不会再生成旧任务或投递旧提醒', async () => {
    connection.query.mockResolvedValue([[{ id: 'old', plan_version: 1, status: 'pending' }]]);
    await expect(setTodoStatus(connection, 'owner', 'old', 'completed')).rejects.toMatchObject({ status: 409 });
    await expect(updateTodo(connection, 'owner', 'old', { priority: 2 })).rejects.toMatchObject({ status: 409 });
    await expect(snoozeTodo(connection, 'owner', 'old', '2027-02-02 09:00')).rejects.toMatchObject({ status: 409 });
    expect(connection.query.mock.calls.every(([sql]) => sql.trim().startsWith('SELECT'))).toBe(true);
  });

  it('v2 完成状态按 series_id 进入系列服务并生成下一项', async () => {
    const current = {
      id: 'todo-v2-1',
      title: '浇花',
      description: null,
      checklist: '[]',
      priority: 1,
      status: 'pending',
      start_at: '2026-08-06 09:00:00',
      due_at: '2026-08-06 10:00:00',
      sort_order: 100,
      plan_version: 2,
      series_id: 'series-v2-1',
      occurrence_no: 1,
    };
    connection.query.mockImplementation(async (sql) => {
      if (sql.includes('FROM todo_items') && sql.includes('LIMIT 1 FOR UPDATE')) return [[current]];
      if (sql.includes('UPDATE todo_items') && sql.includes('completed_at')) return [{ affectedRows: 1 }];
      if (sql.includes('UPDATE todo_reminder_jobs')) return [{ affectedRows: 2 }];
      if (sql.includes('SELECT * FROM todo_series')) {
        return [[{ id: 'series-v2-1', status: 'active', repeat_mode: 'after_completion', schedule_rule: '{}' }]];
      }
      if (sql.includes('FROM todo_items WHERE series_id')) {
        return [[{ id: 'already-generated', delFlag: 0, generatedByTodoId: 'todo-v2-1' }]];
      }
      return [{ affectedRows: 1 }];
    });

    await expect(setTodoStatus(connection, 'user-3', current.id, 'completed')).resolves.toBe(1);

    expect(connection.query).toHaveBeenCalledWith(expect.stringContaining('SELECT * FROM todo_series'), [
      'series-v2-1',
      'user-3',
    ]);
    expect(connection.query).toHaveBeenCalledWith(expect.stringContaining('FROM todo_items WHERE series_id'), [
      'series-v2-1',
      2,
    ]);
  });

  it('批量状态操作发现任一目标变化时显式失败，交由外层事务整体回滚', async () => {
    connection.query.mockResolvedValueOnce([[]]);
    await expect(batchSetTodoStatus(connection, 'user-3', ['missing'], 'completed')).rejects.toThrow(
      '部分待办已发生变化',
    );
  });

  it('拖动排序会逐项校验归属并写入优先级和稳定顺序', async () => {
    connection.query.mockResolvedValue([{ affectedRows: 1 }]);
    await expect(
      reorderTodos(connection, 'user-4', [
        { id: 'todo-a', dueAt: '2026-08-01T09:00', priority: 2 },
        { id: 'todo-b', dueAt: null, priority: 0 },
      ]),
    ).resolves.toEqual({ affected: 2 });
    expect(connection.query.mock.calls[0][1]).toEqual([2, 2, 1000, 'todo-a', 'user-4']);
    expect(connection.query.mock.calls[1][1]).toEqual([0, 0, 2000, 'todo-b', 'user-4']);
    expect(connection.query.mock.calls[0][0]).not.toContain('due_at =');
  });

  it('新版待办排序接口始终保留数据库截止时间，时间修改必须改走带范围的 v2 编辑', async () => {
    connection.query.mockResolvedValueOnce([{ affectedRows: 1 }]);

    await expect(
      reorderTodos(connection, 'user-4', [{ id: 'todo-v2', dueAt: '2026-08-02T09:00', priority: 1 }]),
    ).resolves.toEqual({ affected: 1 });
    expect(connection.query.mock.calls[0][0]).not.toContain('due_at =');
  });

  it('v2 稍后提醒只写 reminder jobs，不会回流旧调度表', async () => {
    connection.query
      .mockResolvedValueOnce([
        [
          {
            id: 'todo-v2',
            plan_version: 2,
            instance_timezone: 'Asia/Shanghai',
            status: 'pending',
          },
        ],
      ])
      .mockResolvedValueOnce([[{ id: 'job-1', channel: 'in_app', status: 'pending' }]])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);

    const result = await snoozeTodo(connection, 'user-5', 'todo-v2', '2099-08-07T09:00');

    expect(result).toMatchObject({ id: 'todo-v2', snoozedJobs: 1 });
    expect(connection.query.mock.calls[2][0]).toContain('UPDATE todo_reminder_jobs');
    expect(connection.query.mock.calls.every(([sql]) => !sql.includes('todo_reminders'))).toBe(true);
  });

  it('带偏移的绝对时间只移动每个渠道最近的一次，保留实例时区和秒数', async () => {
    connection.query
      .mockResolvedValueOnce([[{ id: 'current', plan_version: 2, instance_timezone: 'Asia/Singapore' }]])
      .mockResolvedValueOnce([
        [
          { id: 'in-app-first', channel: 'in_app' },
          { id: 'email-first', channel: 'email' },
          { id: 'in-app-later', channel: 'in_app' },
          { id: 'email-later', channel: 'email' },
        ],
      ])
      .mockResolvedValue([{ affectedRows: 1 }]);
    const result = await snoozeTodo(connection, 'owner', 'current', new Date('2099-08-07T05:10:17-04:00'));
    expect(result.snoozedJobs).toBe(2);
    expect(connection.query.mock.calls.slice(2).map(([, params]) => params)).toEqual([
      ['2099-08-07 09:10:17', '2099-08-07 17:10:17', 'in-app-first', 'owner'],
      ['2099-08-07 09:10:17', '2099-08-07 17:10:17', 'email-first', 'owner'],
    ]);
  });

  it('筛选全部时不追加完成状态条件', async () => {
    connection.query.mockResolvedValueOnce([[]]).mockResolvedValueOnce([[{ total: 0 }]]);

    await expect(listTodos(connection, 'user-4', { status: 'all' })).resolves.toEqual([]);

    expect(connection.query.mock.calls[0]).toEqual([expect.not.stringContaining('status = ?'), ['user-4']]);
  });

  it('议程在完整筛选集合按计划时间分组排序后分页，不受提醒和列表分组影响', async () => {
    connection.query.mockResolvedValue([[]]);
    await listTodoPage(connection, 'user-4', {
      organization: true,
      presentation: 'agenda',
      status: 'all',
      limit: 2,
      includeTotal: false,
    });
    const [sql, params] = connection.query.mock.calls[0];
    const order = sql.slice(sql.lastIndexOf('ORDER BY'));
    expect(sql).toContain('user_id = ?');
    expect(sql).toContain('(start_at IS NOT NULL OR due_at IS NOT NULL OR occurrence_date IS NOT NULL)');
    expect(order).toContain("WHEN status = 'completed' THEN 3");
    expect(order).toContain('COALESCE(completed_at, update_time) END DESC');
    expect(order).toContain('COALESCE(start_at, due_at, CAST(occurrence_date AS DATETIME)) END ASC');
    expect(order).not.toContain('actionAt');
    expect(order).not.toContain('list_id');
    expect(params).toEqual(['user-4', 3, 0]);
  });

  it('智能排序统一使用下一次提醒、计划时间与优先级，并稳定格式化实例日期', async () => {
    connection.query.mockResolvedValueOnce([[]]);

    await listTodoPage(connection, 'user-4', {
      status: 'pending',
      sort: 'smart',
      includeTotal: false,
    });

    const [sql] = connection.query.mock.calls[0];
    expect(sql).toContain("DATE_FORMAT(occurrence_date, '%Y-%m-%d') AS occurrenceDate");
    expect(sql).toContain('MIN(j.scheduled_at_local)');
    expect(sql).toContain('AS actionAt');
    expect(sql).toContain('priority DESC');
    expect(sql).toContain('actionAt ASC');
    expect(sql).toContain('occurrence_no ASC');
  });

  it('支持按下一步时间和优先级排序，未知排序仍拒绝', async () => {
    connection.query.mockResolvedValue([[]]);
    await expect(listTodoPage(connection, 'user-4', { sort: 'action', includeTotal: false })).resolves.toMatchObject({
      items: [],
    });
    await expect(listTodoPage(connection, 'user-4', { sort: 'priority', includeTotal: false })).resolves.toMatchObject({
      items: [],
    });
    await expect(listTodoPage(connection, 'user-4', { sort: 'random' })).rejects.toThrow('无效的待办筛选参数');
  });

  it('工作台逾期筛选同时覆盖已过截止时间和已错过的计划实例', async () => {
    connection.query.mockResolvedValueOnce([[]]);

    const result = await listTodoPage(connection, 'user-4', {
      status: 'pending',
      due: 'overdue',
      sort: 'due',
      limit: 3,
      includeTotal: false,
    });

    expect(result.items).toEqual([]);
    const [sql, params] = connection.query.mock.calls[0];
    expect(sql).toContain('status = ?');
    expect(sql).toContain('due_at IS NOT NULL AND due_at < NOW()');
    expect(sql).toContain('occurrence_date IS NOT NULL AND occurrence_date < CURDATE()');
    expect(params).toEqual(['user-4', 'pending', 4, 0]);
  });

  it('工作台今日筛选覆盖今天到期和今天计划的实例', async () => {
    connection.query.mockResolvedValueOnce([[]]);

    await listTodoPage(connection, 'user-4', {
      status: 'pending',
      due: 'today',
      sort: 'due',
      limit: 5,
      includeTotal: false,
    });

    const [sql] = connection.query.mock.calls[0];
    expect(sql).toContain('due_at >= NOW() AND due_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)');
    expect(sql).toContain('occurrence_date = CURDATE()');
  });

  it('Agent 可按计划日期和已触发的精确提醒分钟筛选同名待办', async () => {
    connection.query.mockResolvedValueOnce([[]]).mockResolvedValueOnce([[{ total: 0 }]]);

    await listTodoPage(connection, 'user-4', {
      status: 'pending',
      keyword: '推广',
      planDate: '2026-08-20',
      reminderAt: '2026-08-20 16:00',
      limit: 20,
      view: 'summary',
    });

    const [sql, params] = connection.query.mock.calls[0];
    expect(sql).toContain('reminder_job.scheduled_at_local >= ?');
    expect(sql).toContain("reminder_job.status <> 'cancelled'");
    expect(sql).toContain('legacy_reminder.scheduled_at >= ?');
    expect(sql).toContain('occurrence_date = ?');
    expect(params).toEqual([
      'user-4',
      'pending',
      '%推广%',
      '%推广%',
      '2026-08-20',
      '2026-08-20',
      '2026-08-20',
      '2026-08-20',
      '2026-08-20',
      '2026-08-20 16:00:00',
      '2026-08-20 16:01:00',
      '2026-08-20 16:00:00',
      '2026-08-20 16:01:00',
      21,
      0,
    ]);
  });

  it('拒绝不存在的计划日期和提醒时间，不把无效条件降级成全量查询', async () => {
    await expect(listTodoPage(connection, 'user-4', { planDate: '2026-02-30' })).rejects.toThrow('无效的待办计划日期');
    await expect(listTodoPage(connection, 'user-4', { reminderAt: '2026-08-20 25:00' })).rejects.toThrow(
      '无效的待办提醒时间',
    );
    expect(connection.query).not.toHaveBeenCalled();
  });

  it('最近创建按系列创建时间排序，不被后台滚动生成实例顶到最前', async () => {
    connection.query.mockResolvedValueOnce([[]]);
    await listTodoPage(connection, 'user-4', { status: 'pending', sort: 'newest', includeTotal: false });
    const [sql] = connection.query.mock.calls[0];
    expect(sql).toContain('SELECT s.create_time FROM todo_series s WHERE s.id = todo_items.series_id');
    expect(sql).toContain('occurrence_no ASC');
  });

  it('拒绝未知的 due 筛选取值', async () => {
    await expect(listTodoPage(connection, 'user-4', { due: 'someday' })).rejects.toThrow('无效的待办筛选参数');
    expect(connection.query).not.toHaveBeenCalled();
  });

  describe('queryTodoAttentionCounts 导航角标计数', () => {
    it('只统计未完成且未删除的待办，一次查询同时得到逾期与今天', async () => {
      connection.query.mockResolvedValueOnce([[{ todoOverdueTotal: 1, todoDueTodayTotal: 2, todoDueWeekTotal: 5 }]]);

      const result = await queryTodoAttentionCounts(connection, 'user-9');

      expect(result).toEqual({ todoOverdueTotal: 1, todoDueTodayTotal: 2, todoDueWeekTotal: 5, todoAttentionTotal: 3 });
      expect(connection.query).toHaveBeenCalledTimes(1);
      const [sql, params] = connection.query.mock.calls[0];
      expect(sql).toContain("status = 'pending'");
      expect(sql).toContain('del_flag = 0');
      expect(params).toEqual(['user-9']);
    });

    /**
     * 角标与待办列表、工作台摘要必须共用同一份日期定义。
     * 分界点是「当前时刻」而不是「今天 00:00」：今天已过截止时间的待办算逾期，
     * 与列表分组一致；断言这两段 SQL 与 due=overdue / due=today 完全一致。
     */
    it('复用列表的同一份日期边界，不另写一套 SQL', async () => {
      connection.query.mockResolvedValueOnce([[{ todoOverdueTotal: 0, todoDueTodayTotal: 0 }]]);
      await queryTodoAttentionCounts(connection, 'user-9');
      const [attentionSql] = connection.query.mock.calls[0];

      connection.query.mockReset();
      connection.query.mockResolvedValueOnce([[]]);
      await listTodoPage(connection, 'user-9', { status: 'pending', due: 'overdue', includeTotal: false });
      const [overdueSql] = connection.query.mock.calls[0];

      connection.query.mockReset();
      connection.query.mockResolvedValueOnce([[]]);
      await listTodoPage(connection, 'user-9', { status: 'pending', due: 'today', includeTotal: false });
      const [todaySql] = connection.query.mock.calls[0];

      const OVERDUE = 'due_at IS NOT NULL AND due_at < NOW()';
      const TODAY = 'due_at IS NOT NULL AND due_at >= NOW() AND due_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)';
      expect(overdueSql).toContain(OVERDUE);
      expect(todaySql).toContain(TODAY);
      expect(attentionSql).toContain(OVERDUE);
      expect(attentionSql).toContain(TODAY);
    });

    /**
     * 互斥性是这个口径的正确性前提：overdue 用 `< NOW()`、today 用 `>= NOW()`，
     * 同一条待办不可能同时落进两个 SUM，因此总数恒等于两个分项之和。
     */
    it('逾期与今天互斥，普通无日期待办仍被排除，计划实例按 occurrence_date 归档', async () => {
      connection.query.mockResolvedValueOnce([[{ todoOverdueTotal: 4, todoDueTodayTotal: 3 }]]);

      const result = await queryTodoAttentionCounts(connection, 'user-9');
      expect(result.todoAttentionTotal).toBe(result.todoOverdueTotal + result.todoDueTodayTotal);

      const [sql] = connection.query.mock.calls[0];
      // 分界点互补：一边严格早于当前时刻，另一边从当前时刻起算
      expect(sql).toContain('due_at < NOW()');
      expect(sql).toContain('due_at >= NOW()');
      // 上界封在明天 00:00，未来待办不计入
      expect(sql).toContain('DATE_ADD(CURDATE(), INTERVAL 1 DAY)');
      // 普通无日期待办不进任何一档；固定日程即使没有 due_at，也按实例日统计。
      expect(sql.match(/due_at IS NOT NULL/g)).toHaveLength(3);
      expect(sql).toContain('occurrence_date < CURDATE()');
      expect(sql).toContain('occurrence_date = CURDATE()');
    });

    it('没有任何待办时 SUM 返回 NULL，计数归一为 0 而不是 NaN', async () => {
      connection.query.mockResolvedValueOnce([[{ todoOverdueTotal: null, todoDueTodayTotal: null }]]);

      await expect(queryTodoAttentionCounts(connection, 'user-9')).resolves.toEqual({
        todoOverdueTotal: 0,
        todoDueTodayTotal: 0,
        todoDueWeekTotal: 0,
        todoAttentionTotal: 0,
      });
    });

    it('结果行缺失时不抛错，按 0 处理', async () => {
      connection.query.mockResolvedValueOnce([[]]);

      await expect(queryTodoAttentionCounts(connection, 'user-9')).resolves.toEqual({
        todoOverdueTotal: 0,
        todoDueTodayTotal: 0,
        todoDueWeekTotal: 0,
        todoAttentionTotal: 0,
      });
    });
  });

  it('Agent 摘要分页不读取说明或提醒邮箱，并返回清单进度和下一页游标', async () => {
    connection.query
      .mockResolvedValueOnce([
        [
          {
            id: 'todo-1',
            planVersion: 2,
            title: '整理发票',
            checklist: JSON.stringify([
              { id: 'a', text: '归档', done: true },
              { id: 'b', text: '核对', done: false },
            ]),
            priority: 2,
            status: 'pending',
            startAt: null,
            dueAt: '2026-07-24 10:00:00',
            actionAt: '2026-07-23 09:00:00',
            completedAt: null,
          },
          {
            id: 'todo-2',
            title: '下一条',
            checklist: '[]',
            priority: 1,
            status: 'pending',
          },
        ],
      ])
      .mockResolvedValueOnce([[{ total: 2 }]])
      .mockResolvedValueOnce([
        [{ todoId: 'todo-1', mode: 'once_per_instance', triggerType: 'at_start', channels: ['in_app', 'email'] }],
      ])
      .mockResolvedValueOnce([[{ todoId: 'todo-1', scheduledAtLocal: '2026-07-23 09:00:00' }]]);

    const result = await listTodoPage(connection, 'user-5', { status: 'pending', limit: 1, view: 'summary' });

    expect(connection.query.mock.calls[0][0]).toContain('LIMIT ? OFFSET ?');
    expect(connection.query.mock.calls[0][0]).not.toContain('description');
    expect(connection.query.mock.calls[0][1]).toEqual(['user-5', 'pending', 2, 0]);
    expect(JSON.stringify(result)).not.toContain('targetEmail');
    expect(result).toEqual({
      items: [
        {
          id: 'todo-1',
          planVersion: 2,
          series: null,
          seriesId: null,
          occurrenceNo: null,
          occurrenceDate: null,
          instanceTimezone: null,
          title: '整理发票',
          priority: 2,
          status: 'pending',
          startAt: null,
          dueAt: '2026-07-24 10:00:00',
          actionAt: '2026-07-23 09:00:00',
          planDate: '2026-07-24',
          completedAt: null,
          checklistProgress: { completed: 1, total: 2 },
          reminderChannels: ['in_app', 'email'],
          nextReminderAt: '2026-07-23 09:00:00',
          configuredReminderAt: null,
          reminderAt: '2026-07-23 09:00:00',
        },
      ],
      total: 2,
      nextCursor: expect.any(String),
    });
  });

  it('Agent 摘要在提醒 Job 已投递后仍从 V2 实例规则还原精确提醒时间', async () => {
    connection.query
      .mockResolvedValueOnce([
        [
          {
            id: 'todo-v2',
            title: '推广',
            checklist: JSON.stringify([
              { id: 'a', text: '小红书', done: false },
              { id: 'b', text: 'CSDN', done: true },
              { id: 'c', text: '掘金', done: true },
              { id: 'd', text: 'OSChina', done: true },
            ]),
            priority: 1,
            status: 'pending',
            startAt: null,
            dueAt: null,
            actionAt: '2026-08-20 00:00:00',
            completedAt: null,
            planVersion: 2,
            seriesId: null,
            occurrenceNo: 1,
            occurrenceDate: '2026-08-20',
            instanceTimezone: 'Asia/Shanghai',
          },
        ],
      ])
      .mockResolvedValueOnce([[{ total: 1 }]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([
        [
          {
            id: 'rule-1',
            todoId: 'todo-v2',
            seriesId: null,
            mode: 'once_per_instance',
            triggerType: 'fixed_time',
            fixedTime: '16:00:00',
            offsetMinutes: null,
            intervalMinutes: null,
            maxCount: null,
            stopType: null,
            channels: JSON.stringify(['in_app']),
            targetEmail: null,
            quietPolicy: 'defer_once',
            scheduleJson: null,
          },
        ],
      ])
      .mockResolvedValueOnce([[]]);

    const result = await listTodoPage(connection, 'user-5', {
      status: 'pending',
      keyword: '推广',
      reminderAt: '2026-08-20 16:00',
      limit: 20,
      view: 'summary',
    });

    expect(result.items).toEqual([
      expect.objectContaining({
        id: 'todo-v2',
        planDate: '2026-08-20',
        checklistProgress: { completed: 3, total: 4 },
        reminderChannels: ['in_app'],
        nextReminderAt: null,
        configuredReminderAt: '2026-08-20T16:00:00',
        reminderAt: '2026-08-20T16:00:00',
        matchedReminderAt: '2026-08-20 16:00:00',
      }),
    ]);
  });

  it('Agent 精确查询旧版已投递提醒时仍返回安全的提醒时间和渠道', async () => {
    connection.query
      .mockResolvedValueOnce([
        [
          {
            id: 'todo-legacy-sent',
            title: '推广',
            checklist: '[]',
            priority: 1,
            status: 'pending',
            startAt: null,
            dueAt: null,
            actionAt: null,
            completedAt: null,
            planVersion: 2,
            seriesId: null,
            occurrenceNo: null,
            occurrenceDate: '2026-08-20',
            instanceTimezone: null,
          },
        ],
      ])
      .mockResolvedValueOnce([[{ total: 1 }]])
      .mockResolvedValueOnce([
        [
          {
            todoId: 'todo-legacy-sent',
            channel: 'in_app',
            scheduledAt: '2026-08-20 16:00:00',
            startAt: null,
            intervalMinutes: null,
          },
        ],
      ])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]]);

    const result = await listTodoPage(connection, 'user-5', {
      status: 'pending',
      reminderAt: '2026-08-20 16:00',
      limit: 20,
      view: 'summary',
    });

    expect(connection.query.mock.calls[2][0]).toContain("status = 'sent'");
    expect(connection.query.mock.calls[2][1]).toEqual([
      'todo-legacy-sent',
      'user-5',
      '2026-08-20 16:00:00',
      '2026-08-20 16:01:00',
    ]);
    expect(result.items[0]).toMatchObject({
      reminderChannels: ['in_app'],
      nextReminderAt: null,
      configuredReminderAt: '2026-08-20 16:00:00',
      reminderAt: '2026-08-20 16:00:00',
      matchedReminderAt: '2026-08-20 16:00:00',
    });
  });

  it('Agent 摘要兼容数据库以 Date 对象返回开始时间', async () => {
    const startAt = new Date(2026, 7, 20, 9, 30, 0);
    connection.query
      .mockResolvedValueOnce([
        [
          {
            id: 'todo-date-object',
            title: '线下会议',
            checklist: '[]',
            priority: 1,
            status: 'pending',
            startAt,
            dueAt: null,
            actionAt: startAt,
            completedAt: null,
            planVersion: 1,
            seriesId: null,
            occurrenceNo: null,
            occurrenceDate: null,
            instanceTimezone: null,
          },
        ],
      ])
      .mockResolvedValueOnce([[{ total: 1 }]])
      .mockResolvedValueOnce([[]]);

    const result = await listTodoPage(connection, 'user-5', {
      status: 'pending',
      limit: 20,
      view: 'summary',
    });

    expect(result.items[0].planDate).toBe('2026-08-20');
  });
});
