import { beforeEach, describe, expect, it, vi } from 'vitest';

const removeInboxRelations = vi.hoisted(() => vi.fn());
vi.mock('../resourceInbox.js', () => ({ removeInboxRelations }));
vi.mock('../../db/index.js', () => ({ default: {} }));
vi.mock('../obsClient.js', () => ({ buildObjectKey: (userId, name) => `files/${userId}/${name}` }));
vi.mock('../aiDocument/service.js', () => ({ purgeDocumentSourcesForCloudFiles: vi.fn() }));
vi.mock('../imagePreview/cleanup.js', () => ({ deferCloudImageDeletion: vi.fn(), deleteUnmanagedObject: vi.fn() }));
vi.mock('./cloudLegacyObjectLifecycle.js', () => ({
  lockActiveUploadOwner: vi.fn(),
  queueCloudObjectRetirement: vi.fn(),
}));

const { deferCloudImageDeletion } = await import('../imagePreview/cleanup.js');
const { lockActiveUploadOwner, queueCloudObjectRetirement } = await import('./cloudLegacyObjectLifecycle.js');
const { permanentlyDeleteOwnedCloudFiles, softDeleteOwnedCloudFiles } = await import('./cloudFileDeletionService.js');

function deletionConnection(files) {
  return {
    beginTransaction: vi.fn().mockResolvedValue(),
    query: vi.fn().mockResolvedValueOnce([files]).mockResolvedValue([{ affectedRows: files.length }]),
    commit: vi.fn().mockResolvedValue(),
    rollback: vi.fn().mockResolvedValue(),
    release: vi.fn(),
  };
}

describe('cloudFileDeletionService', () => {
  beforeEach(() => {
    removeInboxRelations.mockReset();
    removeInboxRelations.mockResolvedValue(0);
  });

  it('复用软删除语义：移入回收站、移除待整理关系并撤销分享', async () => {
    const connection = {
      query: vi
        .fn()
        .mockResolvedValueOnce([{ affectedRows: 2 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }]),
    };

    await expect(
      softDeleteOwnedCloudFiles(connection, { userId: 'user-1', fileIds: [3, '3', 7, 0, 'invalid'] }),
    ).resolves.toEqual({ fileIds: [3, 7], deletedFileCount: 2 });

    expect(connection.query.mock.calls[0]).toEqual([
      expect.stringContaining('SET del_flag = 1, deleted_at = NOW()'),
      [3, 7, 'user-1'],
    ]);
    expect(removeInboxRelations).toHaveBeenCalledWith(connection, {
      userId: 'user-1',
      items: [
        { resourceType: 'file', resourceId: '3' },
        { resourceType: 'file', resourceId: '7' },
      ],
    });
    expect(connection.query.mock.calls[1]).toEqual([expect.stringContaining("status = 'revoked'"), [3, 7, 'user-1']]);
  });

  it('大批量删除会分批执行，避免生成超长 IN 参数', async () => {
    const connection = { query: vi.fn().mockResolvedValue([{ affectedRows: 200 }]) };
    const fileIds = Array.from({ length: 201 }, (_, index) => index + 1);

    await softDeleteOwnedCloudFiles(connection, { userId: 'user-1', fileIds });

    expect(removeInboxRelations).toHaveBeenCalledTimes(2);
    expect(connection.query).toHaveBeenCalledTimes(4);
    expect(connection.query.mock.calls[0][1]).toHaveLength(201);
    expect(connection.query.mock.calls[2][1]).toEqual([201, 'user-1']);
  });

  it('提交死锁后换事务重读目标，只返回最终提交的数量', async () => {
    const ordinary = { id: 3, file_name: 'first.txt' };
    const image = { id: 7, obs_key: 'files/user-1/second.png' };
    const first = deletionConnection([ordinary, image]);
    first.commit.mockRejectedValueOnce(Object.assign(new Error('deadlock'), { code: 'ER_LOCK_DEADLOCK' }));
    const second = deletionConnection([image]);
    deferCloudImageDeletion.mockResolvedValueOnce([ordinary]).mockResolvedValueOnce([]);
    const database = { getConnection: vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second) };

    await expect(permanentlyDeleteOwnedCloudFiles({ userId: 'user-1', fileIds: [3, 7] }, database)).resolves.toBe(1);

    expect(first.rollback).toHaveBeenCalledTimes(1);
    expect(first.release.mock.invocationCallOrder[0]).toBeLessThan(database.getConnection.mock.invocationCallOrder[1]);
    expect(lockActiveUploadOwner.mock.invocationCallOrder.at(-1)).toBeLessThan(second.query.mock.invocationCallOrder[0]);
    expect(second.query.mock.calls[1][1]).toEqual(['user-1', '7']);
    expect(second.query.mock.calls[2][1]).toEqual(['7', 'user-1']);
    expect(queueCloudObjectRetirement).toHaveBeenLastCalledWith(first, 'user-1', 'files/user-1/first.txt');
    expect(second.commit).toHaveBeenCalledTimes(1);
  });

  it('提交断线时报告结果未知，不重放当前批次', async () => {
    const connection = deletionConnection([]);
    connection.commit.mockRejectedValueOnce(Object.assign(new Error('connection lost'), { code: 'ECONNRESET' }));
    const database = { getConnection: vi.fn().mockResolvedValue(connection) };

    await expect(permanentlyDeleteOwnedCloudFiles({ userId: 'user-1', fileIds: [3] }, database)).rejects.toMatchObject({
      code: 'TRASH_DELETE_OUTCOME_UNKNOWN',
    });
    expect(database.getConnection).toHaveBeenCalledTimes(1);
    expect(connection.release).toHaveBeenCalledTimes(1);
  });

  it('持续死锁时最多执行三次，全部释放连接后返回失败', async () => {
    const connection = deletionConnection([]);
    const deadlock = Object.assign(new Error('deadlock'), { code: 'ER_LOCK_DEADLOCK' });
    connection.query.mockReset().mockRejectedValue(deadlock);
    const database = { getConnection: vi.fn().mockResolvedValue(connection) };

    await expect(permanentlyDeleteOwnedCloudFiles({ userId: 'user-1', fileIds: [3] }, database)).rejects.toBe(deadlock);
    expect(connection.rollback).toHaveBeenCalledTimes(3);
    expect(connection.release).toHaveBeenCalledTimes(3);
    expect(connection.commit).not.toHaveBeenCalled();
  });
});
