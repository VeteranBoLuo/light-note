import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const connection = {
    beginTransaction: vi.fn(),
    commit: vi.fn(),
    rollback: vi.fn(),
    release: vi.fn(),
    query: vi.fn(),
  };
  return {
    connection,
    pool: { getConnection: vi.fn(async () => connection), query: vi.fn() },
    issueNoteShareTicket: vi.fn(),
    readNoteShareTicket: vi.fn(),
    getSharedNotePage: vi.fn(),
    listSharedNoteChildren: vi.fn(),
  };
});

vi.mock('../db/index.js', () => ({ default: mocks.pool }));
vi.mock('../util/noteShareTicket.js', () => ({
  issueNoteShareTicket: mocks.issueNoteShareTicket,
  readNoteShareTicket: mocks.readNoteShareTicket,
}));
vi.mock('../util/services/noteShareService.js', () => {
  class NoteShareScopeError extends Error {}
  return {
    NoteShareScopeError,
    getSharedNotePage: mocks.getSharedNotePage,
    listSharedNoteChildren: mocks.listSharedNoteChildren,
  };
});

const {
  clearInactiveNoteShares,
  copyOwnerNoteShare,
  deleteNoteShare,
  getNoteShareImage,
  getNoteSharePage,
  listNoteShares,
  resolveNoteShare,
  rotateNoteShare,
  updateNoteShareExpiry,
} = await import('./noteShareHandle.js');

function mockRes() {
  const res = { headers: new Map(), body: null };
  res.set = vi.fn((name, value) => {
    res.headers.set(name, value);
    return res;
  });
  res.send = vi.fn((body) => {
    res.body = body;
    return res;
  });
  res.cookie = vi.fn(() => res);
  res.vary = vi.fn(() => res);
  res.sendFile = vi.fn();
  res.status = vi.fn(() => res);
  res.end = vi.fn();
  return res;
}

function activeShareRow(overrides = {}) {
  return {
    id: 'share-1',
    root_note_id: 'root-1',
    owner_user_id: 'owner-1',
    scope_type: 'subtree',
    root_title: '公开项目',
    root_type: 'markdown',
    root_del_flag: 0,
    creator_name: 'Alice',
    description: '只读资料',
    access_code_hash: null,
    expires_at: new Date(Date.now() + 60_000),
    status: 'active',
    revoked_at: null,
    access_count: 0,
    max_access_count: null,
    ...overrides,
  };
}

describe('owner share deletion', () => {
  it.each([
    ['active', {}, false],
    ['revoked', { revoked_at: new Date() }, true],
    ['expired', { expires_at: new Date(0) }, true],
    ['access_limit_reached', { access_count: 2, max_access_count: 2 }, true],
    ['note_unavailable', { root_del_flag: 1 }, true],
  ])('checks the current %s state under lock before deleting', async (_state, changes, deletable) => {
    vi.clearAllMocks();
    mocks.connection.query.mockResolvedValueOnce([[activeShareRow(changes)]]).mockResolvedValue([{ affectedRows: 1 }]);
    const res = mockRes();
    await deleteNoteShare({ user: { id: 'owner-1' }, body: { shareId: 'share-1' }, headers: {} }, res);
    expect(mocks.connection.query.mock.calls[0]).toEqual([expect.stringContaining('FOR UPDATE'), ['share-1', 'owner-1']]);
    expect(res.body.status).toBe(deletable ? 200 : 404);
    expect(mocks.connection.query.mock.calls.some(([sql]) => sql.startsWith('DELETE'))).toBe(deletable);
  });
});

describe('owner share expiry', () => {
  const request = (body = {}) => ({
    user: { id: 'owner-1' },
    body: { shareId: 'share-1', expiresInDays: 30, ...body },
    headers: {},
  });

  it.each([
    ['active', {}, true],
    ['expired', { expires_at: new Date(0) }, true],
    ['revoked', { status: 'revoked', revoked_at: new Date() }, false],
    ['access_limit_reached', { access_count: 2, max_access_count: 2 }, false],
    ['expired and exhausted', { expires_at: new Date(0), access_count: 2, max_access_count: 2 }, false],
    ['note_unavailable', { root_del_flag: 1 }, false],
  ])('%s：仅有效或单纯过期的链接可以改有效期', async (_state, changes, allowed) => {
    vi.clearAllMocks();
    mocks.connection.query.mockResolvedValueOnce([[activeShareRow(changes)]]).mockResolvedValue([{ affectedRows: 1 }]);
    const res = mockRes();
    await updateNoteShareExpiry(request(), res);
    expect(mocks.connection.query.mock.calls[0]).toEqual([expect.stringContaining('FOR UPDATE'), ['share-1', 'owner-1']]);
    expect(res.body.status).toBe(allowed ? 200 : 409);
    const update = mocks.connection.query.mock.calls.find(([sql]) => sql.startsWith('UPDATE note_shares SET expires_at'));
    expect(update?.[1]).toEqual(allowed ? [30 * 86400, 'share-1'] : undefined);
    expect(mocks.connection[allowed ? 'commit' : 'rollback']).toHaveBeenCalledOnce();
  });

  it('有效期不合法时不占用数据库连接', async () => {
    vi.clearAllMocks();
    const res = mockRes();
    await updateNoteShareExpiry(request({ expiresAt: '2000-01-01T00:00:00Z' }), res);
    expect(res.body).toMatchObject({ status: 400, data: { errorCode: 'SHARE_EXPIRY_INVALID' } });
    expect(mocks.pool.getConnection).not.toHaveBeenCalled();
  });

  it('清除失效记录只作用于本人这篇笔记，且由数据库判断是否失效', async () => {
    vi.clearAllMocks();
    mocks.pool.query.mockResolvedValueOnce([{ affectedRows: 3 }]);
    const res = mockRes();
    await clearInactiveNoteShares({ user: { id: 'owner-1' }, body: { rootNoteId: 'root-1' }, headers: {} }, res);
    expect(mocks.pool.query.mock.calls[0][0]).toContain('expires_at <= NOW()');
    expect(mocks.pool.query.mock.calls[0][1]).toEqual(['root-1', 'owner-1']);
    expect(res.body.data).toEqual({ deleted: 3 });
    const missing = mockRes();
    await clearInactiveNoteShares({ user: { id: 'owner-1' }, body: {}, headers: {} }, missing);
    expect(missing.body.status).toBe(400);
    expect(mocks.pool.query).toHaveBeenCalledOnce();
  });
});

describe('owner share copy and rotation', () => {
  it('换新链接沿用原范围、访问码摘要、次数和剩余时间', async () => {
    vi.clearAllMocks();
    vi.stubEnv('NOTE_SHARE_RECOVERY_SECRET', 'x'.repeat(32));
    const row = activeShareRow({
      access_code_hash: 'scrypt$salt$hash',
      max_access_count: 10,
      access_count: 3,
      expires_at: new Date(Date.now() + 3600_000),
    });
    mocks.connection.query.mockResolvedValueOnce([[row]]).mockResolvedValue([{ affectedRows: 1 }]);
    const res = mockRes();
    await rotateNoteShare(
      { user: { id: 'owner-1' }, body: { shareId: 'share-1', keepSettings: true }, headers: {} },
      res,
    );
    expect(res.body).toMatchObject({ status: 200, data: { replacedShareId: 'share-1' } });
    const [, params] = mocks.connection.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO note_shares'));
    expect(params.slice(1, 4)).toEqual(['root-1', 'owner-1', 'subtree']);
    expect(params.slice(7)).toEqual(['只读资料', 'scrypt$salt$hash', expect.any(Number), 10]);
    expect(params[9]).toBeGreaterThan(3590);
    expect(params[9]).toBeLessThanOrEqual(3600);
    vi.unstubAllEnvs();
  });

  it.each([copyOwnerNoteShare, rotateNoteShare])('rejects a share revoked by an earlier transaction', async (action) => {
    vi.clearAllMocks();
    mocks.connection.query.mockResolvedValueOnce([[activeShareRow({ status: 'revoked' })]]);
    const res = mockRes();
    await action({ user: { id: 'owner-1' }, body: { shareId: 'share-1' }, headers: {} }, res);
    expect(res.body).toMatchObject({ status: 409, data: { errorCode: 'NOTE_SHARE_INACTIVE' } });
    expect(mocks.connection.query).toHaveBeenCalledTimes(1);
    expect(mocks.connection.rollback).toHaveBeenCalledOnce();
  });

  it('paginates tied timestamps without returning raw tokens in background refreshes', async () => {
    const created = new Date(2026, 11, 10, 12, 0, 0);
    const rows = Array.from({ length: 51 }, (_, i) => activeShareRow({
      id: String(51 - i), create_time: created, token_sealed: Buffer.alloc(71),
    }));
    mocks.pool.query.mockResolvedValueOnce([rows]);
    const req = { user: { id: 'owner-1' }, body: { paged: true, rootNoteId: 'root-1' } };
    const res = mockRes();
    await listNoteShares(req, res);
    expect(res.body.data.items).toHaveLength(50);
    expect(res.body.data.items[0].canCopy).toBe(true);
    expect(res.body.data.items[0]).not.toHaveProperty('token');
    expect(res.body.data.nextCursor).toEqual({ time: '2026-12-10 12:00:00', id: '2' });
    mocks.pool.query.mockResolvedValueOnce([[rows[50]]]);
    const next = mockRes();
    await listNoteShares({ ...req, body: { ...req.body, cursor: res.body.data.nextCursor } }, next);
    expect(mocks.pool.query).toHaveBeenLastCalledWith(expect.stringContaining('s.id < ?'), [
      'owner-1', 'root-1', created, created, '2', 51,
    ]);
    expect(next.body.data.items.map((row) => row.id)).toEqual(['1']);
    expect(next.body.data.nextCursor).toBeNull();
  });

  it('never backfills a cached token that does not match the stored digest', async () => {
    vi.clearAllMocks();
    mocks.connection.query.mockResolvedValueOnce([[activeShareRow({ token_hash: '0'.repeat(64), token_sealed: null })]]);
    const res = mockRes();
    await copyOwnerNoteShare({ user: { id: 'owner-1' }, body: { shareId: 'share-1', token: 'other' }, headers: {} }, res);
    expect(res.body).toMatchObject({ status: 409, data: { errorCode: 'NOTE_SHARE_TOKEN_UNAVAILABLE' } });
    expect(mocks.connection.query).toHaveBeenCalledTimes(1);
  });
});

describe('note share public resolve', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connection.beginTransaction.mockResolvedValue();
    mocks.connection.commit.mockResolvedValue();
    mocks.connection.rollback.mockResolvedValue();
    mocks.pool.query.mockResolvedValue([{ affectedRows: 0 }]);
    mocks.issueNoteShareTicket.mockResolvedValue({ token: 'ticket-value', expiresIn: 1800 });
    mocks.readNoteShareTicket.mockResolvedValue(null);
    mocks.getSharedNotePage.mockResolvedValue({
      page: {
        id: 'root-1',
        parent_id: null,
        title: '公开项目',
        content: '# 内容',
        type: 'markdown',
        revision: 2,
      },
      breadcrumb: [{ id: 'root-1', title: '公开项目' }],
    });
    mocks.listSharedNoteChildren.mockResolvedValue([]);
  });

  it('只用令牌摘要查库，成功后一次计数并返回短时阅读票据与安全响应头', async () => {
    mocks.connection.query
      .mockResolvedValueOnce([[activeShareRow()]])
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    const token = 't'.repeat(43);
    const res = mockRes();

    await resolveNoteShare(
      { body: { token }, ip: '203.0.113.8', headers: { 'accept-language': 'zh-CN' }, socket: {} },
      res,
    );

    expect(mocks.connection.query.mock.calls[0][0]).toContain('s.token_hash = ?');
    expect(mocks.connection.query.mock.calls[0][1][0]).toMatch(/^[a-f0-9]{64}$/u);
    expect(mocks.connection.query.mock.calls[0][1][0]).not.toContain(token);
    expect(
      mocks.connection.query.mock.calls.some(([sql]) => String(sql).includes('access_count = access_count + 1')),
    ).toBe(true);
    expect(mocks.connection.commit).toHaveBeenCalledTimes(1);
    expect(mocks.issueNoteShareTicket).toHaveBeenCalledWith({
      shareId: 'share-1',
      rootNoteId: 'root-1',
      ownerUserId: 'owner-1',
      scopeType: 'subtree',
    });
    expect(res.headers).toEqual(
      new Map([
        ['Cache-Control', 'no-store'],
        ['Referrer-Policy', 'no-referrer'],
        ['X-Robots-Tag', 'noindex, nofollow, noarchive'],
      ]),
    );
    expect(res.body).toMatchObject({
      status: 200,
      data: {
        accessTicket: 'ticket-value',
        share: { rootNoteId: 'root-1', rootType: 'markdown', scopeType: 'subtree' },
        page: { id: 'root-1', content: '# 内容', type: 'markdown' },
      },
    });
    expect(res.cookie).toHaveBeenCalledWith(
      'ln-note-share-image',
      'ticket-value',
      expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/api/note/share/image/share-1/' }),
    );
  });

  it('旧链接成功读取后可在另一个所有者会话还原，失效或代管时隐藏令牌', async () => {
    vi.stubEnv('NOTE_SHARE_RECOVERY_SECRET', 'owner-recovery-test-key'.repeat(2));
    try {
      const token = 'legacy-token'.repeat(4);
      const row = activeShareRow({ token_sealed: null });
      mocks.connection.query.mockResolvedValueOnce([[row]]).mockResolvedValue([{ affectedRows: 1 }]);
      await resolveNoteShare({ body: { token }, headers: {}, socket: {} }, mockRes());
      const update = mocks.connection.query.mock.calls.find(([sql]) => sql.includes('SET token_sealed = ?'));
      const [sealed, id] = update[1];
      expect(id).toBe(row.id);
      expect(sealed.includes(Buffer.from(token))).toBe(false);
      for (const [status, isAdminPreview, expected] of [
        ['active', false, token], ['active', true, null], ['revoked', false, null],
      ]) {
        mocks.pool.query.mockResolvedValueOnce([[{ ...row, status, token_sealed: sealed }]]);
        const res = mockRes();
        await listNoteShares({ user: { id: 'owner-1' }, body: {}, isAdminPreview }, res);
        expect(res.headers.get('Cache-Control')).toBe('no-store');
        expect(res.body.data[0].token).toBe(expected);
        expect(res.body.data[0]).not.toHaveProperty('token_sealed');
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('访问次数耗尽时不读取正文、不签发票据也不增加计数', async () => {
    mocks.connection.query
      .mockResolvedValueOnce([[activeShareRow({ access_count: 1, max_access_count: 1 })]])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = mockRes();

    await resolveNoteShare({ body: { token: 't'.repeat(43) }, ip: '203.0.113.8', headers: {}, socket: {} }, res);

    expect(mocks.getSharedNotePage).not.toHaveBeenCalled();
    expect(mocks.issueNoteShareTicket).not.toHaveBeenCalled();
    expect(
      mocks.connection.query.mock.calls.some(([sql]) => String(sql).includes('access_count = access_count + 1')),
    ).toBe(false);
    expect(mocks.connection.commit).toHaveBeenCalledTimes(1);
    expect(res.body).toMatchObject({ status: 410, data: { errorCode: 'SHARE_ACCESS_LIMIT_REACHED' } });
  });

  it('同一阅读会话刷新时不重复计数，达到上限后仍可继续当前会话', async () => {
    const existingTicket = {
      shareId: 'share-1',
      rootNoteId: 'root-1',
      ownerUserId: 'owner-1',
      scopeType: 'subtree',
    };
    mocks.readNoteShareTicket.mockResolvedValue(existingTicket);
    mocks.connection.query
      .mockResolvedValueOnce([
        [activeShareRow({ access_count: 1, max_access_count: 1, access_code_hash: 'protected' })],
      ])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = mockRes();

    await resolveNoteShare(
      {
        body: { token: 't'.repeat(43), accessTicket: 'a'.repeat(43) },
        ip: '203.0.113.8',
        headers: {},
        socket: {},
      },
      res,
    );

    expect(mocks.readNoteShareTicket).toHaveBeenCalledWith('a'.repeat(43));
    expect(mocks.getSharedNotePage).toHaveBeenCalled();
    expect(mocks.issueNoteShareTicket).toHaveBeenCalledWith(existingTicket);
    expect(
      mocks.connection.query.mock.calls.some(([sql]) => String(sql).includes('access_count = access_count + 1')),
    ).toBe(false);
    expect(
      mocks.connection.query.mock.calls.some(
        ([sql, params]) => String(sql).includes('INSERT INTO note_share_events') && params?.[2] === 'session_resumed',
      ),
    ).toBe(true);
    expect(res.body).toMatchObject({ status: 200, data: { accessTicket: 'ticket-value' } });
  });

  it('其他分享的阅读票据不能绕过当前分享的访问上限', async () => {
    mocks.readNoteShareTicket.mockResolvedValue({
      shareId: 'share-2',
      rootNoteId: 'root-2',
      ownerUserId: 'owner-1',
      scopeType: 'subtree',
    });
    mocks.connection.query
      .mockResolvedValueOnce([[activeShareRow({ access_count: 1, max_access_count: 1 })]])
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = mockRes();

    await resolveNoteShare(
      {
        body: { token: 't'.repeat(43), accessTicket: 'a'.repeat(43) },
        ip: '203.0.113.8',
        headers: {},
        socket: {},
      },
      res,
    );

    expect(mocks.getSharedNotePage).not.toHaveBeenCalled();
    expect(mocks.issueNoteShareTicket).not.toHaveBeenCalled();
    expect(res.body).toMatchObject({ status: 410, data: { errorCode: 'SHARE_ACCESS_LIMIT_REACHED' } });
  });

  it('短时票据读取把分享状态与正文范围校验放在同一事务连接', async () => {
    const ticket = {
      shareId: 'share-1',
      rootNoteId: 'root-1',
      ownerUserId: 'owner-1',
      scopeType: 'subtree',
    };
    mocks.readNoteShareTicket.mockResolvedValue(ticket);
    mocks.connection.query.mockResolvedValueOnce([[activeShareRow()]]);
    const res = mockRes();

    await getNoteSharePage({ body: { accessTicket: 'a'.repeat(43), noteId: 'root-1' }, headers: {} }, res);

    expect(mocks.getSharedNotePage).toHaveBeenCalledWith({ db: mocks.connection, ticket, noteId: 'root-1' });
    expect(mocks.connection.beginTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.connection.commit).toHaveBeenCalledTimes(1);
    expect(mocks.connection.rollback).not.toHaveBeenCalled();
    expect(mocks.connection.release).toHaveBeenCalledTimes(1);
    expect(res.body).toMatchObject({ status: 200, data: { page: { id: 'root-1' } } });
  });

  it('原图读取使用同一阅读会话复核当前分享、页面范围、内嵌引用和归属', async () => {
    const ticket = { shareId: 'share-1', rootNoteId: 'root-1', ownerUserId: 'owner-1', scopeType: 'subtree' };
    mocks.readNoteShareTicket.mockResolvedValue(ticket);
    mocks.connection.query
      .mockResolvedValueOnce([[activeShareRow()]])
      .mockResolvedValueOnce([[{ owner: 'owner-1' }]]);
    mocks.getSharedNotePage.mockResolvedValueOnce({
      page: { content: '![插图](/uploads/note-fixture.png)', type: 'markdown' },
    });
    const res = mockRes();
    await getNoteShareImage({
      params: { shareId: 'share-1', noteId: 'root-1', fileName: 'note-fixture.png' },
      headers: { cookie: 'ln-note-share-image=' + 'a'.repeat(43) },
    }, res);

    expect(mocks.getSharedNotePage).toHaveBeenCalledWith({ db: mocks.connection, ticket, noteId: 'root-1' });
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(res.sendFile).toHaveBeenCalledWith('note-fixture.png', expect.any(Object), expect.any(Function));
    expect(mocks.connection.commit).toHaveBeenCalled();
    expect(mocks.connection.release).toHaveBeenCalled();
  });

  it.each([{ status: 'revoked' }, { expires_at: new Date(0) }])(
    '已签发的阅读会话也停止交付失效分享的图片',
    async (overrides) => {
      const ticket = { shareId: 'share-1', rootNoteId: 'root-1', ownerUserId: 'owner-1', scopeType: 'subtree' };
      mocks.readNoteShareTicket.mockResolvedValue(ticket);
      mocks.connection.query.mockResolvedValueOnce([[activeShareRow(overrides)]]);
      const res = mockRes();
      await getNoteShareImage({
        params: { shareId: 'share-1', noteId: 'root-1', fileName: 'note-fixture.png' },
        headers: { cookie: 'ln-note-share-image=' + 'a'.repeat(43) },
      }, res);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.sendFile).not.toHaveBeenCalled();
      expect(mocks.getSharedNotePage).not.toHaveBeenCalled();
      expect(mocks.connection.rollback).toHaveBeenCalled();
      expect(mocks.connection.release).toHaveBeenCalled();
    },
  );
});
