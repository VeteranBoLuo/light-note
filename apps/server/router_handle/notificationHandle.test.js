import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../util/communityFeed/schema.js',()=>({communityFeedSchemaReady:vi.fn(async()=>false)}));
const markSnapshot=vi.fn(async()=>2);
vi.mock('../util/notificationReadSnapshot.js',()=>({markNotificationSnapshotRead:(...args)=>markSnapshot(...args)}));
const query = vi.fn();
const getConnection = vi.fn();

vi.mock('../db/index.js', () => ({ default: { query, getConnection } }));
vi.mock('../util/common.js', () => ({
  resultData: (data = null, status = 200, msg = '') => ({ data, status, msg }),
}));
vi.mock('../util/auth.js', () => ({ ensureNotVisitor: vi.fn(() => true) }));
vi.mock('../util/notification.js', () => ({ createNotification: vi.fn() }));
vi.mock('../util/emailDelivery.js', () => ({
  EMAIL_EFFECTIVE_STATUS_SQL:
    "CASE WHEN e.status = 'sending' AND e.update_time < DATE_SUB(NOW(), INTERVAL 10 MINUTE) THEN 'unknown' ELSE e.status END",
  maskEmail: (value) => String(value).replace(/^(.{2}).*(@.*)$/u, '$1***$2'),
}));

const { nativeSync, adminStats, adminList, adminDelete, adminEmailStats, adminEmailList, adminEmailDetail, list, unreadCount, markAllRead } =
  await import('./notificationHandle.js');

const mockRes = () => ({ send: vi.fn() });

describe('待办提醒通知状态', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('列表标记待处理、已完成和已删除待办，供前端收起失效操作', async () => {
    query
      .mockResolvedValueOnce([
        [
          { id: 'n1', type: 'todo_reminder', meta: { todoId: 'todo-pending' } },
          { id: 'n2', type: 'todo_reminder', meta: JSON.stringify({ todoId: 'todo-completed' }) },
          { id: 'n3', type: 'todo_reminder', meta: { todoId: 'todo-deleted' } },
          { id: 'n4', type: 'todo_reminder', meta: { todoId: 'todo-skipped' } },
        ],
      ])
      .mockResolvedValueOnce([[{ total: 4 }]])
      .mockResolvedValueOnce([[{ unreadTotal: 1 }]])
      .mockResolvedValueOnce([
        [
          { id: 'todo-pending', status: 'pending' },
          { id: 'todo-completed', status: 'completed' },
          { id: 'todo-skipped', status: 'pending', instanceState: 'skipped' },
        ],
      ]);
    const res = mockRes();

    await list({ user: { id: 'user-1', role: 'user' }, body: { currentPage: 1, pageSize: 20 } }, res);

    const payload = res.send.mock.calls[0][0];
    expect(payload.status).toBe(200);
    expect(payload.data.items.map((item) => item.todoState)).toEqual(['pending', 'completed', 'unavailable', 'unavailable']);
    expect(query.mock.calls[3][0]).toContain('WHERE user_id = ? AND del_flag = 0 AND id IN (?,?,?,?)');
    expect(query.mock.calls[3][1]).toEqual(['user-1', 'todo-pending', 'todo-completed', 'todo-deleted', 'todo-skipped']);
    for (const callIndex of [0, 1, 2]) {
      expect(query.mock.calls[callIndex][0]).toContain("JSON_EXTRACT(meta, '$.kind')");
      expect(query.mock.calls[callIndex][0]).toContain("IN ('reply', 'mention')");
    }
  });
});

describe('聊天室通知中心可见性与旧客户端兼容', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('宽屏通知中心可以按成长、AI 例程和系统兜底分组筛选', async () => {
    for (const [type, expectedSql, expectedParams] of [
      ['system', 'type IN (?,?,?)', ['user-1', 'system', 'collection_form_submission', 'signup_source_survey']],
      ['growth', 'type IN (?,?,?,?,?)', ['user-1', 'level_up', 'streak_risk', 'collection_form_reward', 'manor_digest', 'manor_water_expiring']],
      ['ai_routine', 'type IN (?,?)', ['user-1', 'daily_brief', 'ai_routine']],
      [
        'system_group',
        'type NOT IN (?,?,?,?,?,?,?,?,?,?,?)',
        ['user-1', 'todo_reminder', 'level_up', 'streak_risk', 'collection_form_reward', 'manor_digest', 'manor_water_expiring', 'daily_brief', 'ai_routine', 'community_chat', 'community_feed', 'public_resource'],
      ],
    ]) {
      query
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[{ total: 0 }]])
        .mockResolvedValueOnce([[{ unreadTotal: 0 }]]);
      const res = mockRes();

      await list({ user: { id: 'user-1', role: 'user' }, body: { type } }, res);

      expect(query.mock.calls.at(-3)[0]).toContain(expectedSql);
      expect(query.mock.calls.at(-3)[1].slice(0, expectedParams.length)).toEqual(expectedParams);
      expect(res.send.mock.calls[0][0]).toMatchObject({ status: 200, data: { total: 0 } });
    }
  });

  it('系统兜底在筛选、计数和批量已读中同样排除反馈等独立分类', async () => {
    query.mockResolvedValueOnce([[]]).mockResolvedValueOnce([[{ total: 3 }]]).mockResolvedValueOnce([[{ unreadTotal: 8 }]]);
    const req = { user: { id: 'recipient', role: 'root' }, body: { type: 'system_rest', unreadOnly: true, currentPage: 2, pageSize: 2 } };
    const res = mockRes();
    await list(req, res);
    const [[rows, params], [total, scope], [unread, global]] = query.mock.calls;
    expect(rows).toMatch(/is_read = 0 AND type NOT IN .*ORDER BY.*LIMIT .*OFFSET/s);
    expect(total).toContain('is_read = 0 AND type NOT IN');
    expect(scope).toEqual(expect.arrayContaining(['opinion_reply', 'opinion_received', 'todo_reminder', 'community_feed', 'daily_brief']));
    expect(scope).not.toContain('system');
    expect(params).toEqual([...scope, 2, 2]);
    expect(global).toEqual(['recipient']);
    expect(unread).toContain('is_read = 0');
    expect(res.send.mock.calls[0][0].data).toMatchObject({ currentPage: 2, total: 3, unreadTotal: 8 });
    await markAllRead(req, mockRes());
    expect(markSnapshot.mock.calls.at(-1)[2]).toEqual(scope);
  });

  it('只看全部未读复用过滤后的计数，不再单独查询角标', async () => {
    query.mockResolvedValueOnce([[]]).mockResolvedValueOnce([[{ total: 23 }]]);
    const res = mockRes();
    await list({ user: { id: 'reader' }, body: { type: 'all', unreadOnly: true } }, res);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls.every(([sql]) => sql.includes('is_read = 0'))).toBe(true);
    expect(res.send.mock.calls[0][0].data).toMatchObject({ total: 23, unreadTotal: 23 });
  });

  it('旧客户端要求完全排除聊天室时，列表、分页总数和未读总数使用同一个排除条件', async () => {
    query
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ total: 2 }]])
      .mockResolvedValueOnce([[{ unreadTotal: 1 }]]);
    const res = mockRes();

    await list(
      {
        user: { id: 'user-1', role: 'user' },
        body: { currentPage: 1, pageSize: 20, excludeCommunityChat: true },
      },
      res,
    );

    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[0][0]).toContain("type <> 'community_chat'");
    expect(query.mock.calls[1][0]).toContain("type <> 'community_chat'");
    expect(query.mock.calls[2][0]).toContain("type <> 'community_chat'");
    expect(res.send.mock.calls[0][0].data).toMatchObject({ total: 2, unreadTotal: 1 });
  });

  it.each(['root', 'user'])('反馈分组统一筛选回复和新反馈，并按 %s 权限限制新反馈', async (role) => {
    query.mockResolvedValueOnce([[]]).mockResolvedValueOnce([[{ total: 0 }]]).mockResolvedValueOnce([[{ unreadTotal: 0 }]]);
    const req = { user: { id: 'recipient', role }, body: { type: 'feedback' } };
    await list(req, mockRes());
    expect(query.mock.calls[0][1].slice(0, 3)).toEqual(['recipient', 'opinion_reply', 'opinion_received']);
    for (const [sql] of query.mock.calls) {
      expect(sql.includes("type <> 'opinion_received'")).toBe(role !== 'root');
    }
    await markAllRead(req, mockRes());
    expect(markSnapshot.mock.calls.at(-1)[2]).toEqual(['recipient', 'opinion_reply', 'opinion_received']);
  });

  it('旧客户端的铃铛计数和全部已读仍可完全排除聊天室通知', async () => {
    query.mockResolvedValueOnce([[{ type: 'system', c: 2 }]]);
    const unreadRes = mockRes();
    const markAllRes = mockRes();

    await unreadCount({ user: { id: 'user-1', role: 'user' }, body: { excludeCommunityChat: true } }, unreadRes);
    await markAllRead({ user: { id: 'user-1', role: 'user' }, body: { excludeCommunityChat: true } }, markAllRes);

    expect(query.mock.calls[0][0]).toContain("type <> 'community_chat'");
    expect(markSnapshot.mock.calls.at(-1)[1].join(' ')).toContain("type <> 'community_chat'");
    expect(unreadRes.send.mock.calls[0][0].data).toEqual({ unreadTotal: 2, byType: { system: 2 } });
    expect(markAllRes.send.mock.calls[0][0].data).toEqual({ updated: 2 });
  });
});

describe('通知中心管理员删除', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    query.mockReset();
    getConnection.mockReset();
    query.mockResolvedValue([{ affectedRows: 3 }]);
  });

  it('仅 root 可以删除通知批次', async () => {
    const res = mockRes();
    await adminDelete({ user: { role: 'user' }, body: { batchId: 'batch-1' } }, res);

    expect(query).not.toHaveBeenCalled();
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
  });

  it('缺少批次标识时拒绝执行', async () => {
    const res = mockRes();
    await adminDelete({ user: { role: 'root' }, body: {} }, res);

    expect(query).not.toHaveBeenCalled();
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 400 }));
  });

  it('归档整批管理员通知并保留事实行，同时限制为 system/other 类型', async () => {
    query.mockReset().mockResolvedValue([{ affectedRows: 1 }]);
    const connection = {
      beginTransaction: vi.fn(),
      commit: vi.fn(),
      rollback: vi.fn(),
      release: vi.fn(),
      query: vi.fn(async () => [{ affectedRows: 3 }]),
    };
    getConnection.mockResolvedValue(connection);
    const res = mockRes();
    await adminDelete(
      {
        user: { id: 'root-1', role: 'root' },
        requestId: 'request-archive',
        body: {
          batchId: 'batch-1',
          reason: '历史通知完成归档',
          confirmed: true,
          confirmText: '确认归档通知',
        },
      },
      res,
    );

    const [sql, params] = connection.query.mock.calls.find(([statement]) =>
      String(statement).includes('UPDATE notification'),
    );
    expect(sql).toContain('admin_archived = 1');
    expect(sql).toContain('batch_id = ? OR id = ?');
    expect(sql).toContain('type IN (?,?)');
    expect(params).toEqual(['batch-1', 'batch-1', 'system', 'other']);
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(res.send.mock.calls[0][0].data).toMatchObject({ archived: 3, deleted: 3, requestId: 'request-archive' });
  });
});

describe('通知中心邮件发送记录', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    query.mockReset();
  });

  it('拒绝普通用户和管理员预览上下文读取邮件记录', async () => {
    const userRes = mockRes();
    const previewRes = mockRes();

    await adminEmailStats({ user: { role: 'user' } }, userRes);
    await adminEmailStats({ user: { role: 'root' }, adminContext: { id: 'ctx-1' } }, previewRes);

    expect(query).not.toHaveBeenCalled();
    expect(userRes.send).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
    expect(previewRes.send).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
  });

  it('会话角色为 root 时仍复核数据库中的实时角色和删除状态', async () => {
    query.mockResolvedValueOnce([[{ role: 'user', del_flag: 0 }]]);
    const res = mockRes();

    await adminEmailStats({ user: { id: 'root-1', role: 'root' } }, res);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain('SELECT role, del_flag FROM user');
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
  });

  it('返回今日 SMTP 状态统计', async () => {
    query
      .mockResolvedValueOnce([[{ role: 'root', del_flag: 0 }]])
      .mockResolvedValueOnce([[{ total: 8, accepted: 6, failed: 1, unknownCount: 1 }]]);
    const res = mockRes();

    await adminEmailStats({ user: { id: 'root-1', role: 'root' } }, res);

    expect(res.send).toHaveBeenCalledWith({
      data: { total: 8, accepted: 6, failed: 1, unknown: 1 },
      status: 200,
      msg: '',
    });
  });

  it('邮件列表使用参数化筛选并对收件邮箱脱敏', async () => {
    query
      .mockResolvedValueOnce([[{ role: 'root', del_flag: 0 }]])
      .mockResolvedValueOnce([
        [
          {
            id: 'mail-1',
            emailType: 'todo_reminder',
            recipientEmail: 'person@example.com',
            subject: '待办提醒',
            status: 'accepted',
          },
        ],
      ])
      .mockResolvedValueOnce([[{ total: 1 }]]);
    const res = mockRes();

    await adminEmailList(
      {
        user: { id: 'root-1', role: 'root' },
        body: {
          emailType: 'todo_reminder',
          status: 'accepted',
          keyword: 'person',
          startDate: '2026-07-26',
          currentPage: 1,
          pageSize: 20,
        },
      },
      res,
    );

    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[1][0]).toContain('e.email_type = ?');
    expect(query.mock.calls[1][0]).toContain('e.recipient_email LIKE ?');
    expect(query.mock.calls[1][1]).toEqual([
      'todo_reminder',
      'accepted',
      '%person%',
      '%person%',
      '%person%',
      '2026-07-26 00:00:00',
      20,
      0,
    ]);
    expect(res.send.mock.calls[0][0].data.items[0].recipientEmail).toBe('pe***@example.com');
  });

  it('详情只按记录 ID 参数化查询', async () => {
    query
      .mockResolvedValueOnce([[{ role: 'root', del_flag: 0 }]])
      .mockResolvedValueOnce([[{ id: 'mail-1', recipientEmail: 'person@example.com' }]]);
    const res = mockRes();

    await adminEmailDetail({ user: { id: 'root-1', role: 'root' }, body: { id: 'mail-1' } }, res);

    expect(query.mock.calls[1][0]).toContain('WHERE e.id = ?');
    expect(query.mock.calls[1][1]).toEqual(['mail-1']);
    expect(res.send).toHaveBeenCalledWith(
      expect.objectContaining({ status: 200, data: expect.objectContaining({ id: 'mail-1' }) }),
    );
  });
});

describe('浏览器通知定位', () => {
  beforeEach(() => {
    query.mockReset();
    getConnection.mockResolvedValue({
      query: (sql, params) => (sql.startsWith('SET TRANSACTION') ? Promise.resolve([]) : query(sql, params)),
      beginTransaction: vi.fn(),
      commit: vi.fn(),
      rollback: vi.fn(),
      release: vi.fn(),
    });
  });
  it('按 owner 定位目标所在页，稳定处理相同时间并不执行已读或待办写入', async () => {
    query
      .mockResolvedValueOnce([[{ id: 'n-target', create_time: '2026-09-08 08:00:00' }]])
      .mockResolvedValueOnce([[{ ahead: 43 }]])
      .mockResolvedValueOnce([[{ id: 'n-target', type: 'system', meta: {}, is_read: 0 }]])
      .mockResolvedValueOnce([[{ total: 50 }]])
      .mockResolvedValueOnce([[{ unreadTotal: 4 }]]);
    const res = mockRes();
    await list({ user: { id: 'u1', role: 'user' }, body: { notificationId: 'n-target', pageSize: 20 } }, res);
    expect(res.send.mock.calls[0][0].data).toMatchObject({ currentPage: 3, targetFound: true });
    expect(query.mock.calls[0][1]).toEqual(['u1', 'n-target']);
    expect(query.mock.calls[2][1]).toEqual(['u1', 20, 40]);
    expect(query.mock.calls.every(([sql]) => /^\s*SELECT/.test(sql))).toBe(true);
  });
  it('不存在或无权访问时回到通知列表，不泄露其他账号信息', async () => {
    query
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ total: 0 }]])
      .mockResolvedValueOnce([[{ unreadTotal: 0 }]]);
    const res = mockRes();
    await list({ user: { id: 'u1', role: 'user' }, body: { notificationId: 'someone-elses' } }, res);
    expect(res.send.mock.calls[0][0].data).toMatchObject({ targetFound: false, items: [] });
    expect(query).toHaveBeenCalledTimes(4);
  });
});


describe('通知管理只读优化', () => {
  beforeEach(() => { query.mockReset(); });
  it('一次聚合返回完整统计且保留数字转换', async () => {
    query.mockResolvedValueOnce([[{totalSent:'5',totalRead:'2',totalRecalled:'1',batches:'3'}]]);
    const res=mockRes();await adminStats({user:{role:'root'}},res);
    expect(query).toHaveBeenCalledTimes(1);
    expect(res.send).toHaveBeenCalledWith({status:200,msg:'',data:{totalSent:5,totalRead:2,totalRecalled:1,batches:3}});
    expect(query.mock.calls[0][1]).toEqual(['system','other']);
  });
  it('发送列表与总数并发，完整完成后才返回',async()=>{
    let finish;query.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;})).mockResolvedValueOnce([[{total:2}]]);
    const res=mockRes();const done=adminList({user:{role:'root'},body:{currentPage:2,pageSize:5}},res);
    expect(query).toHaveBeenCalledTimes(2);expect(query.mock.calls[0][1]).toEqual(['system','other',5,5]);
    await Promise.resolve();expect(res.send).not.toHaveBeenCalled();finish([[{batchId:'legacy',recipients:1}]]);await done;
    expect(res.send.mock.calls[0][0].data).toEqual({items:[{batchId:'legacy',recipients:1}],total:2,currentPage:2,pageSize:5});
  });
  it('发送列表双失败保留第一查询错误',async()=>{
    query.mockRejectedValueOnce(new Error('list failure')).mockRejectedValueOnce(new Error('count failure'));
    const res=mockRes();await adminList({user:{role:'root'},body:{}},res);
    expect(res.send).toHaveBeenCalledWith({status:500,data:null,msg:'获取发送记录失败: list failure'});
  });
});


describe('原生通知同步权限', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it('游客、无身份与管理代操作上下文均不允许读取', async () => {
    for (const req of [{}, { user: { id: 'v', role: 'visitor' } }, { user: { id: 'root', role: 'root' }, adminContext: {} }]) {
      const res = mockRes(); await nativeSync(req, res);
      expect(res.send.mock.calls[0][0].status).toBe(403);
    }
    expect(query).not.toHaveBeenCalled();
  });
  it('基线绑定会话身份，忽略客户端传入的其他账号', async () => {
    query.mockResolvedValueOnce([[{ now: '2026-10-08 12:00:00.000000' }]]);
    const res = mockRes();
    await nativeSync({ user: { id: 'alice', role: 'user' }, body: { owner: 'bob', userId: 'bob' } }, res);
    expect(res.send.mock.calls[0][0].data.owner).toBe('alice');
    expect(res.send.mock.calls[0][0].data.items).toEqual([]);
  });
});
