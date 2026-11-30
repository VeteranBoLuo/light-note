import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  pool: { query: vi.fn(), getConnection: vi.fn() },
  connection: { query: vi.fn(), beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn() },
  read: vi.fn(),
  write: vi.fn(),
  freeze: vi.fn(),
  lockOwner: vi.fn(),
  retire: vi.fn(),
  usedBytes: vi.fn(),
  clearDocuments: vi.fn(),
}));

vi.mock('../../db/index.js', () => ({ default: mocks.pool }));
vi.mock('../obsClient.js', () => ({
  bucketBaseUrl: 'https://storage.example',
  buildObjectKey: (id, name) => `files/${id}/${name}`,
  getBoundedObjectBufferFromObs: mocks.read,
  putObjectBodyToObs: mocks.write,
}));
vi.mock('../growth.js', () => ({ getUserSpaceMb: async () => 1 }));
vi.mock('../aiDocument/service.js', () => ({ purgeDocumentSourcesForCloudFiles: mocks.clearDocuments }));
vi.mock('../imagePreview/references.js', () => ({ registerCloudImage: vi.fn(), removeImageReferences: vi.fn() }));
vi.mock('../storageUsage.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getAccountedStorageBytes: mocks.usedBytes,
}));
vi.mock('./cloudLegacyObjectLifecycle.js', () => ({
  lockActiveUploadOwner: mocks.lockOwner,
  queueCloudObjectRetirement: mocks.retire,
}));
vi.mock('./cloudObjectPublication.js', async (importOriginal) => ({
  ...(await importOriginal()),
  lockCloudObjectForPublication: vi.fn(),
}));
vi.mock('./cloudUploadFinalization.js', async (importOriginal) => ({
  ...(await importOriginal()),
  freezeCloudUpload: mocks.freeze,
  trackCloudUpload: vi.fn(),
}));

import { CLOUD_TEXT_EDIT_MAX_BYTES } from '@lightnote/shared/cloud-upload';
import { publishedUploadKey } from './cloudUploadFinalization.js';
import { openCloudTextEdit, overwriteCloudTextFile } from './cloudTextEditService.js';

const request = { userId: 'owner', id: '17' };
const original = {
  id: 17,
  create_by: 'owner',
  file_name: 'sample.md',
  file_type: 'text/plain',
  file_size: 20,
  folder_id: 8,
  obs_key: 'files/owner/published/original',
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.pool.query.mockResolvedValue([[original]]);
  mocks.pool.getConnection.mockResolvedValue(mocks.connection);
  mocks.connection.query.mockImplementation(async (sql) => (sql.includes('SELECT') ? [[original]] : []));
  mocks.connection.rollback.mockResolvedValue(undefined);
  mocks.read.mockResolvedValue(Buffer.from('first\nsecond'));
  mocks.usedBytes.mockResolvedValue(1024 ** 2);
  mocks.freeze.mockImplementation(async (_db, owner, key, { writePublishedObject }) => {
    const objectKey = publishedUploadKey(owner, key);
    await writePublishedObject(objectKey);
    return { objectKey, contentLength: mocks.write.mock.lastCall[1].length };
  });
});

describe('cloud text editing', () => {
  it('opens the complete original and records its BOM and newline convention', async () => {
    mocks.read.mockResolvedValue(Buffer.from('\uFEFF甲\r\n乙\r\n'));
    const edit = await openCloudTextEdit(request);
    expect(edit).toMatchObject({ content: '甲\n乙\n', bom: true, newline: '\r\n', folderId: '8' });
    expect(mocks.read).toHaveBeenCalledWith(
      original.obs_key,
      expect.objectContaining({ maxBytes: CLOUD_TEXT_EDIT_MAX_BYTES }),
    );
  });

  it.each([
    [Buffer.from([0xd6, 0xd0]), 'CLOUD_TEXT_EDIT_ENCODING'],
    [Buffer.from('a\r\nb\nc'), 'CLOUD_TEXT_EDIT_LINE_ENDINGS'],
    [Buffer.alloc(CLOUD_TEXT_EDIT_MAX_BYTES + 1, 32), 'CLOUD_TEXT_EDIT_SIZE'],
  ])(
    'fails closed for a source that cannot be edited without changing its encoding or line endings (%#)',
    async (bytes, code) => {
      mocks.read.mockResolvedValue(bytes);
      await expect(openCloudTextEdit(request)).rejects.toMatchObject({ code });
    },
  );

  it('does not open foreign, deleted or non-text files', async () => {
    mocks.pool.query.mockResolvedValueOnce([[]]).mockResolvedValueOnce([[{ ...original, file_name: 'other.xlsx' }]]);
    await expect(openCloudTextEdit(request)).rejects.toMatchObject({ status: 404 });
    await expect(openCloudTextEdit(request)).rejects.toMatchObject({ code: 'CLOUD_TEXT_EDIT_FORMAT' });
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.pool.query).toHaveBeenCalledWith(expect.stringContaining('create_by = ? AND del_flag = 0'), [
      '17',
      'owner',
    ]);
  });

  it('updates the same record, charges only the size difference and recovers a replay', async () => {
    const { version } = await openCloudTextEdit(request);
    const bytes = Buffer.from('\uFEFF甲\r\n');
    const save = { ...request, version, requestId: 'edit-test-one', bytes };
    const updated = await overwriteCloudTextFile(save);
    expect(updated).toMatchObject({ id: 17, file_name: 'sample.md', folder_id: 8, file_size: bytes.length });
    expect(mocks.write).toHaveBeenCalledWith(updated.obs_key, bytes, 'text/plain; charset=utf-8');
    expect(mocks.lockOwner).toHaveBeenCalledWith(mocks.connection, 'owner');
    expect(mocks.retire).toHaveBeenCalledWith(mocks.connection, 'owner', original.obs_key);
    expect(mocks.clearDocuments).toHaveBeenCalledWith(mocks.connection, 'owner', ['17']);
    expect(mocks.connection.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE files SET obs_key = ?, file_size = ?, directory = ?'),
      [updated.obs_key, bytes.length, 'https://storage.example/files/owner/', '17', 'owner'],
    );

    mocks.pool.query.mockResolvedValue([[updated]]);
    await expect(overwriteCloudTextFile(save)).resolves.toEqual(updated);
    expect(mocks.write).toHaveBeenCalledTimes(1);
  });

  it('rejects a concurrent edit under the owner lock before updating the file', async () => {
    const { version } = await openCloudTextEdit(request);
    mocks.connection.query.mockImplementation(async (sql) =>
      sql.includes('SELECT') ? [[{ ...original, obs_key: 'files/owner/published/newer' }]] : [],
    );
    await expect(
      overwriteCloudTextFile({ ...request, version, requestId: 'edit-test-two', bytes: Buffer.from('draft') }),
    ).rejects.toMatchObject({ code: 'CLOUD_TEXT_EDIT_CONFLICT', status: 409 });
    expect(mocks.connection.rollback).toHaveBeenCalledTimes(1);
    expect(mocks.retire).not.toHaveBeenCalled();
    expect(mocks.connection.query.mock.calls.some(([sql]) => sql.startsWith('UPDATE files'))).toBe(false);
  });
});
