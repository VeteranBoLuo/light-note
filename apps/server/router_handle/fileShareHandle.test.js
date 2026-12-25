import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const connection = {
    beginTransaction: vi.fn(),
    commit: vi.fn(),
    rollback: vi.fn(),
    release: vi.fn(),
    query: vi.fn(),
  };
  return { connection, pool: { getConnection: vi.fn(async () => connection), query: vi.fn() } };
});

vi.mock('../db/index.js', () => ({ default: mocks.pool }));

const { clearInactiveFileShares, deleteFileShare, rotateFileShare, updateFileShareExpiry } = await import(
  './fileShareHandle.js'
);

const row = (overrides = {}) => ({
  id: 'share-1',
  file_id: 9,
  owner_user_id: 'owner-1',
  description: '给客户',
  access_code_hash: 'scrypt$salt$hash',
  file_del_flag: 0,
  status: 'active',
  revoked_at: null,
  expires_at: new Date(Date.now() + 3600_000),
  access_count: 1,
  max_access_count: 5,
  download_count: 0,
  max_download_count: 2,
  ...overrides,
});

async function call(handler, body) {
  const res = { send: vi.fn((value) => (res.body = value)) };
  await handler({ user: { id: 'owner-1' }, body: { shareId: 'share-1', ...body }, headers: {} }, res);
  return res.body;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.connection.query.mockReset();
});

describe('文件分享管理', () => {
  it.each([
    ['有效', {}, 200],
    ['已过期', { expires_at: new Date(0) }, 200],
    ['已停止', { status: 'revoked' }, 409],
    ['下载次数用完', { download_count: 2 }, 409],
    ['文件已删除', { file_del_flag: 1 }, 409],
  ])('%s的链接修改有效期返回正确结果', async (_name, changes, status) => {
    mocks.connection.query.mockResolvedValueOnce([[row(changes)]]).mockResolvedValue([{ affectedRows: 1 }]);
    const body = await call(updateFileShareExpiry, { expiresInDays: 7 });
    expect(body.status).toBe(status);
    expect(mocks.connection.query.mock.calls.some(([sql]) => sql.startsWith('UPDATE file_shares SET expires_at'))).toBe(
      status === 200,
    );
  });

  it.each([
    ['有效', {}, 404],
    ['已过期', { expires_at: new Date(0) }, 200],
  ])('%s的链接删除记录返回正确结果', async (_name, changes, status) => {
    mocks.connection.query.mockResolvedValueOnce([[row(changes)]]).mockResolvedValue([{ affectedRows: 1 }]);
    expect((await call(deleteFileShare)).status).toBe(status);
    expect(mocks.connection.query.mock.calls.some(([sql]) => sql.startsWith('DELETE'))).toBe(status === 200);
  });

  it('清除失效记录限定本人和这个文件', async () => {
    mocks.pool.query.mockResolvedValueOnce([{ affectedRows: 2 }]);
    expect((await call(clearInactiveFileShares, { fileId: 9 })).data).toEqual({ deleted: 2 });
    expect(mocks.pool.query.mock.calls[0][1]).toEqual([9, 'owner-1']);
    expect((await call(clearInactiveFileShares, {})).status).toBe(400);
    expect(mocks.pool.query).toHaveBeenCalledOnce();
  });

  it('换新链接沿用原设置，已失效的链接不能换新', async () => {
    mocks.connection.query.mockResolvedValueOnce([[row()]]).mockResolvedValue([{ affectedRows: 1 }]);
    expect((await call(rotateFileShare, { keepSettings: true })).data.replacedShareId).toBe('share-1');
    const [, params] = mocks.connection.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO file_shares'));
    expect(params.slice(5)).toEqual(['给客户', 'scrypt$salt$hash', expect.any(Number), 5, 2]);

    mocks.connection.query.mockReset().mockResolvedValueOnce([[row({ expires_at: new Date(0) })]]);
    expect((await call(rotateFileShare, { keepSettings: true })).status).toBe(409);
    expect(mocks.connection.query).toHaveBeenCalledOnce();
  });
});
