import { beforeEach, describe, expect, it, vi } from 'vitest';

const pool = { getConnection: vi.fn(), query: vi.fn() };
const generateUUID = vi.fn();
const createNotification = vi.fn();

vi.mock('../../db/index.js', () => ({ default: pool }));
vi.mock('../agent/data.js', () => ({ generateUUID }));
vi.mock('../notification.js', () => ({ createNotification }));

const {
  addFeatureSceneNote,
  adminDeleteFeatureRequestUpdate,
  adminEditFeatureRequest,
  adminUpdateFeatureProgress,
  createFeatureRequest,
  getFeatureRequestDetail,
  toggleFeatureRequestVote,
} = await import('./featureRequestService.js');

const createConnection = () => ({
  beginTransaction: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
  query: vi.fn(),
});

describe('featureRequestService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    generateUUID.mockReturnValueOnce('request-1').mockReturnValueOnce('update-1');
  });

  it('官方规划直接公开，并在时间线明确标记为官方来源', async () => {
    const connection = createConnection();
    connection.query.mockResolvedValue([{ affectedRows: 1 }]);
    const db = { getConnection: vi.fn(async () => connection) };

    const result = await createFeatureRequest({
      userId: 'root-1',
      sourceType: 'official',
      input: { title: '支持文件对话能力', content: '支持上传文件后生成摘要与笔记。', category: 'ai' },
      db,
    });

    expect(result).toEqual(expect.objectContaining({ sourceType: 'official', moderationStatus: 'published' }));
    expect(connection.query.mock.calls[0][1]).toEqual(expect.arrayContaining(['official', 'root-1', 'published']));
    expect(connection.query.mock.calls[1][1]).toEqual([
      'update-1',
      'request-1',
      'official_created',
      '轻笺团队发布了官方规划',
      'root-1',
    ]);
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(connection.release).toHaveBeenCalledTimes(1);
  });

  it('普通用户建议进入待审核状态且不会伪装成公开内容', async () => {
    const connection = createConnection();
    connection.query.mockResolvedValue([{ affectedRows: 1 }]);
    const db = { getConnection: vi.fn(async () => connection), query: vi.fn().mockResolvedValue([[]]) };

    const result = await createFeatureRequest({
      userId: 'user-1',
      input: { title: '希望支持批量整理', content: '在书签页批量选择后统一推荐标签。' },
      db,
    });

    expect(result.moderationStatus).toBe('pending_review');
    expect(connection.query.mock.calls[1][1][2]).toBe('submitted');
  });

  it('合并后的建议仍可通过原链接查看，并返回合并目标', async () => {
    const db = {
      query: vi
        .fn()
        .mockResolvedValueOnce([[{ id: 'request-1', moderation_status: 'merged', merged_to_id: 'request-2' }]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValueOnce([[{ id: 'request-2', title: '统一目标' }]]),
    };

    const result = await getFeatureRequestDetail({ id: 'request-1', db });

    expect(db.query.mock.calls[0][0]).toContain("IN ('published','merged')");
    expect(result.mergedTo).toEqual({ id: 'request-2', title: '统一目标' });
  });

  it('投票在事务中按明细表重新计数，避免并发增减造成漂移', async () => {
    const connection = createConnection();
    connection.query
      .mockResolvedValueOnce([[{ progress_status: 'planned' }]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([[{ total: 3 }]])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    const db = { getConnection: vi.fn(async () => connection) };

    await expect(toggleFeatureRequestVote({ requestId: 'request-1', userId: 'user-1', db })).resolves.toEqual({
      voted: true,
      voteCount: 3,
    });
    expect(connection.query.mock.calls[4][1]).toEqual([3, 'request-1']);
    expect(connection.commit).toHaveBeenCalledTimes(1);
  });

  it.each(['released', 'declined'])('已经有结果的建议（%s）不再接受投票，也不改动已有票数', async (progress) => {
    const connection = createConnection();
    connection.query.mockResolvedValueOnce([[{ progress_status: progress }]]);
    const db = { getConnection: vi.fn(async () => connection) };

    await expect(toggleFeatureRequestVote({ requestId: 'request-1', userId: 'user-1', db })).rejects.toMatchObject({
      code: 'REQUEST_CLOSED',
      status: 409,
    });
    expect(connection.query).toHaveBeenCalledTimes(1);
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.commit).not.toHaveBeenCalled();
  });

  describe('Root 删除单条进度记录', () => {
    const remove = async (type) => {
      const connection = createConnection();
      connection.query.mockResolvedValue([{ affectedRows: 1 }]);
      connection.query.mockResolvedValueOnce([[{ id: 'update-2', type }]]);
      const db = { getConnection: vi.fn(async () => connection) };
      const result = adminDeleteFeatureRequestUpdate({ requestId: 'request-1', updateId: 'update-2', db });
      return { connection, result };
    };

    it('普通进度只删除这一条记录', async () => {
      const { connection, result } = await remove('status_change');
      await expect(result).resolves.toEqual({ requestId: 'request-1', updateId: 'update-2', type: 'status_change' });
      expect(connection.query.mock.calls[1]).toEqual([
        'DELETE FROM feature_request_updates WHERE id = ? AND request_id = ?',
        ['update-2', 'request-1'],
      ]);
      expect(connection.query).toHaveBeenCalledTimes(2);
      expect(connection.commit).toHaveBeenCalledTimes(1);
    });

    it.each(['developer_reply', 'moderation'])('删除答复（%s）后，建议上的答复改为剩下的最近一条', async (type) => {
      const { connection, result } = await remove(type);
      await result;
      const [sql, params] = connection.query.mock.calls[2];
      expect(sql).toMatch(/SET developer_reply = \(\s*SELECT content FROM feature_request_updates/);
      expect(sql).toContain('update_time = update_time');
      expect(params).toEqual(['request-1', 'request-1']);
      expect(connection.commit).toHaveBeenCalledTimes(1);
    });

    it.each(['submitted', 'official_created'])('起始时间线记录 %s 受保护，不能被删除', async (type) => {
      const { connection, result } = await remove(type);
      await expect(result).rejects.toMatchObject({ code: 'PROTECTED_UPDATE', status: 409 });
      expect(connection.query).toHaveBeenCalledTimes(1);
      expect(connection.rollback).toHaveBeenCalledTimes(1);
    });
  });

  describe('进度与答复一次保存', () => {
    const save = async (current, input) => {
      const connection = createConnection();
      connection.query.mockResolvedValue([{ affectedRows: 1 }]);
      connection.query.mockResolvedValueOnce([[{ id: 'request-1', progress_status: current }]]);
      const db = { getConnection: vi.fn(async () => connection) };
      const result = await adminUpdateFeatureProgress({ requestId: 'request-1', actorUserId: 'root-1', db, ...input });
      const [, update, ...timeline] = connection.query.mock.calls;
      expect(connection.commit).toHaveBeenCalledTimes(1);
      return { result, update: update[1], timeline: timeline.map(([, params]) => params.slice(2, 6)) };
    };

    it('进度变化并附答复时，同一事务写入两条记录', async () => {
      const { result, timeline } = await save('evaluating', { progressStatus: 'planned', reply: '  下个版本先做搜索  ' });
      expect(result).toMatchObject({ previousStatus: 'evaluating', progressStatus: 'planned', reply: '下个版本先做搜索' });
      expect(timeline).toEqual([
        ['status_change', null, 'evaluating', 'planned'],
        ['developer_reply', '下个版本先做搜索', null, null],
      ]);
    });

    it('进度没变只写答复时，不重复记录进度', async () => {
      const { timeline } = await save('planned', { progressStatus: 'planned', reply: '本周开始' });
      expect(timeline).toEqual([['developer_reply', '本周开始', null, null]]);
    });

    it('只改更新说明链接时不新增记录；未传链接则保留，传空则清除', async () => {
      const changed = await save('released', { progressStatus: 'released', releaseUrl: '/updateLogs' });
      expect(changed.timeline).toEqual([]);
      expect(changed.update.slice(1, 3)).toEqual([false, '/updateLogs']);
      const kept = await save('released', { progressStatus: 'released', reply: '补充说明' });
      expect(kept.update.slice(1, 3)).toEqual([true, null]);
      const cleared = await save('released', { progressStatus: 'released', releaseUrl: ' ' });
      expect(cleared.update.slice(1, 3)).toEqual([false, null]);
    });
  });

  it('开发者编辑公开内容时，不改动提出者是否显示昵称', async () => {
    const db = {
      query: vi
        .fn()
        .mockResolvedValueOnce([[{ id: 'request-1' }]])
        .mockResolvedValue([{ affectedRows: 1 }]),
    };
    const input = { title: '改后的标题', content: '改后的正文内容写在这里', category: 'note', showIdentity: false };
    await adminEditFeatureRequest({ requestId: 'request-1', input, actorUserId: 'root-1', db });
    const [sql, params] = db.query.mock.calls[1];
    expect(sql).not.toContain('show_identity');
    expect(params).toEqual(['改后的标题', '改后的正文内容写在这里', 'note', 'request-1']);
  });

  describe('场景留言只给开发者看', () => {
    const detail = async (viewer) => {
      const query = vi.fn(async (sql) => {
        if (sql.includes("fu.type = 'scene_note'")) return [[{ id: 'note-1', content: '合同都是 PDF' }]];
        if (sql.includes('feature_request_updates')) return [[]];
        if (sql.includes('feature_request_votes WHERE request_id'))
          return [
            [
              { id: 'root-1', notify_pref: 'true' },
              { id: 'user-1', notify_pref: 'true' },
              { id: 'muted', notify_pref: 'false' },
            ],
          ];
        return [[{ id: 'request-1', moderation_status: 'published' }]];
      });
      const result = await getFeatureRequestDetail({ id: 'request-1', db: { query }, ...viewer });
      return { query, result, notes: query.mock.calls.find(([sql]) => sql.includes("fu.type = 'scene_note'")) };
    };

    it('公开的进度记录始终排除场景留言', async () => {
      const { query, result, notes } = await detail({});
      expect(query.mock.calls[1][0]).toContain("fu.type <> 'scene_note'");
      expect(notes).toBeUndefined();
      expect(result.sceneNotes).toEqual([]);
      expect(result).not.toHaveProperty('followerCount');
    });

    it('登录用户只读取自己写的，开发者读取全部并得到真实的通知人数', async () => {
      const own = await detail({ viewerUserId: 'user-1', viewerRole: 'user' });
      expect(own.notes[0]).toContain('fu.actor_user_id = ?');
      expect(own.notes[1]).toEqual(['request-1', 'user-1']);
      expect(own.result).not.toHaveProperty('followerCount');

      const root = await detail({ viewerUserId: 'root-1', viewerRole: 'root', actorUserId: 'root-1' });
      expect(root.notes[0]).not.toContain('fu.actor_user_id = ?');
      expect(root.result.sceneNotes).toHaveLength(1);
      expect(root.result.followerCount).toBe(1);
    });

    const add = (request) => {
      const db = { query: vi.fn().mockResolvedValue([[]]) };
      db.query.mockResolvedValueOnce([request ? [request] : []]);
      return { db, result: addFeatureSceneNote({ requestId: 'request-1', userId: 'user-1', content: '每次都要打开找', db }) };
    };

    it('写入后不改变建议的更新时间', async () => {
      const { db, result } = add({ submitter_user_id: 'author', progress_status: 'planned' });
      await expect(result).resolves.toMatchObject({ requestId: 'request-1' });
      expect(db.query.mock.calls[1][0]).toContain("'scene_note'");
      expect(db.query.mock.calls.some(([sql]) => sql.includes('UPDATE feature_requests'))).toBe(false);
    });

    it.each([
      [null, 'NOT_FOUND', 404],
      [{ submitter_user_id: 'user-1', progress_status: 'planned' }, 'OWN_REQUEST', 409],
      [{ submitter_user_id: 'author', progress_status: 'released' }, 'REQUEST_CLOSED', 409],
    ])('不存在、自己提出或已经有结果的建议不能写入：%j', async (request, code, status) => {
      const { db, result } = add(request);
      await expect(result).rejects.toMatchObject({ code, status });
      expect(db.query).toHaveBeenCalledTimes(1);
    });
  });
});
