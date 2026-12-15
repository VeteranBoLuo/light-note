import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  realLifecycle: false,
  multipartHead: vi.fn(),
  putObjectToObs: vi.fn(),
  copyObjectInObs: vi.fn(),
  routes: new Map(),
  pool: { query: vi.fn(), getConnection: vi.fn() },
  getUserSpaceMb: vi.fn(),
  awardCreate: vi.fn(),
  deleteObjectFromObs: vi.fn(),
  getObjectMetadataFromObs: vi.fn(),
  createUploadSignedUrl: vi.fn(() => ({ url: 'https://upload.example', headers: {}, expiresIn: 900 })),
  removeInboxRelations: vi.fn(),
  purgeDocumentSourcesForCloudFiles: vi.fn(),
  recordFirstOwnResource: vi.fn(),
}));

vi.mock('express', () => ({
  default: {
    Router: () => ({
      get(path, ...handlers) {
        mocks.routes.set(path, handlers);
      },
      post(path, ...handlers) {
        mocks.routes.set(path, handlers);
      },
    }),
  },
}));
vi.mock('multer', () => ({ default: () => ({ single: () => (_req, _res, next) => next?.() }) }));
vi.mock('../db/index.js', () => ({ default: mocks.pool }));
vi.mock('../util/common.js', () => ({
  resultData: (data, status = 200, msg = '') => ({ data, status, msg }),
  snakeCaseKeys: (value) => value,
  L: (_req, zh) => zh,
}));
vi.mock('../util/growth.js', () => ({
  awardCreate: mocks.awardCreate,
  getUserSpaceMb: mocks.getUserSpaceMb,
}));
vi.mock('../util/obsClient.js', () => ({
  bucketBaseUrl: 'https://bucket.example',
  buildObjectKey: (userId, fileName) => `files/${userId}/${fileName}`,
  buildObjectUrl: (key) => `https://bucket.example/${key}`,
  createDownloadSignedUrl: () => ({ url: 'https://signed.example' }),
  createUploadSignedUrl: mocks.createUploadSignedUrl,
  deleteObjectFromObs: mocks.deleteObjectFromObs,
  getObjectMetadataFromObs: mocks.getObjectMetadataFromObs,
  putObjectToObs: mocks.putObjectToObs,
  copyObjectInObs: mocks.copyObjectInObs,
}));
vi.mock('../util/cloudMultipartObs.js', () => ({ headCloudMultipart: (...args) => mocks.multipartHead(...args) }));
vi.mock('../util/imagePreview/service.js', async (importOriginal) => ({
  ...await importOriginal(),
  hydrateImagePreviewStates: vi.fn(),
}));
vi.mock('../router_handle/fileHandle.js', () => ({
  updateFile: vi.fn(),
  getFileInfo: vi.fn(),
  queryFolder: vi.fn(),
  addFolder: vi.fn(),
  ensureFolder: vi.fn(),
  associateFile: vi.fn(),
  updateFolder: vi.fn(),
  moveFolder: vi.fn(),
  deleteFolder: vi.fn(),
  clearFolderFiles: vi.fn(),
  getFileTags: vi.fn(),
  updateFileTags: vi.fn(),
}));
vi.mock('../util/auth.js', () => ({ ensureNotVisitor: () => true }));
vi.mock('../util/conversion.js', () => ({ recordFirstOwnResource: mocks.recordFirstOwnResource }));
vi.mock('../util/resourceInbox.js', async (importOriginal) => ({
  ...await importOriginal(),
  enqueueResources: vi.fn(),
  removeInboxRelations: mocks.removeInboxRelations,
}));
vi.mock('../util/aiDocument/service.js', () => ({
  purgeDocumentSourcesForCloudFiles: mocks.purgeDocumentSourcesForCloudFiles,
}));
vi.mock('../util/imagePreview/references.js', () => ({
  registerCloudImage: vi.fn(),
  removeImageReferences: vi.fn(),
  syncCloudImageById: vi.fn(),
}));

await import('./file.js');
const { cleanupLegacyCloudObject } = await import('../util/services/cloudLegacyObjectLifecycle.js');
const { deleteUnmanagedObject } = await import('../util/imagePreview/cleanup.js');
const { abortManagedCloudUpload, confirmManagedCloudUpload } =
  await import('../util/services/managedCloudUploadService.js');
const { publishedUploadKey } = await import('../util/services/cloudUploadFinalization.js');
const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = `upload_integrity_${randomUUID().replaceAll('-', '')}`;
let admin, db;
const key = () => `files/user-1/uploads/${randomUUID()}`;
async function confirm(objectKey, fileName = 'report.pdf', folderId = null) {
  let result;
  await mocks.routes.get('/confirmUpload').at(-1)(
    {
      user: { id: 'user-1', role: 'user' },
      suppressUserRewards: true,
      body: { files: [{ objectKey, fileName, fileType: 'application/pdf' }], folderId },
    },
    {
      send: (value) => {
        result = value;
      },
    },
  );
  return result;
}
function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe.skipIf(!socketPath)('ordinary upload integrity with real MySQL transactions', () => {
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//u.test(socketPath)) throw Error('Disposable local socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    await admin.query(`CREATE DATABASE ${schema}`);
    db = mysql.createPool({ socketPath, user: 'root', database: schema, connectionLimit: 8 });
    await db.query(
      `CREATE TABLE user (id VARCHAR(255) PRIMARY KEY, role VARCHAR(20), del_flag INT DEFAULT 0)
       ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci`,
    );
    await db.query("INSERT INTO user VALUES ('user-1','user',0),('other','user',0)");
    await db.query(
      `CREATE TABLE folders (id INT PRIMARY KEY, create_by VARCHAR(255), name VARCHAR(255),
        del_flag INT DEFAULT 0, parent_id INT, sort INT DEFAULT 0, create_time DATETIME DEFAULT CURRENT_TIMESTAMP)
       ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    );
    await db.query(
      `INSERT INTO folders (id,create_by,name,del_flag,parent_id) VALUES
       (1,'user-1','owned',0,NULL),(2,'other','private',0,NULL),
       (3,'user-1','trashed',1,NULL),(4,'user-1','child',0,1)`,
    );
    await db.query(`CREATE TABLE files (search_pinyin VARCHAR(200), search_initials VARCHAR(200),
      id INT PRIMARY KEY AUTO_INCREMENT, create_by VARCHAR(255), file_name VARCHAR(255),
      file_type VARCHAR(255), file_size BIGINT, directory VARCHAR(255), folder_id INT,
      del_flag INT DEFAULT 0, obs_key VARCHAR(500), is_top INT DEFAULT 0, create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE SET NULL,
      KEY owner_key(create_by,obs_key(150))
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query(
      'CREATE TABLE file_shares (id INT PRIMARY KEY, file_id INT, FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE) ENGINE=InnoDB',
    );
    await db.query(
      'CREATE TABLE image_assets (id INT PRIMARY KEY, storage_kind VARCHAR(20), source_locator VARCHAR(500)) ENGINE=InnoDB',
    );
    await db.query('CREATE TABLE tag (id INT PRIMARY KEY, name VARCHAR(255), del_flag INT DEFAULT 0) ENGINE=InnoDB');
    await db.query(
      `CREATE TABLE resource_tag_relations (tag_id INT, resource_type VARCHAR(20), resource_id VARCHAR(255))
       ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci`,
    );
    await db.query(await readFile(new URL('../migrations/20260715_resource_inbox.sql', import.meta.url), 'utf8'));
    const migration = await readFile(
      new URL('../migrations/20260925_cloud_legacy_object_lifecycle.sql', import.meta.url),
      'utf8',
    );
    await db.query(migration);
    await db.query(
      await readFile(new URL('../migrations/20261102_cloud_multipart_uploads.sql', import.meta.url), 'utf8'),
    );
    mocks.pool.query.mockImplementation((...args) => db.query(...args));
    mocks.pool.getConnection.mockImplementation(() => db.getConnection());
  });
  beforeEach(async () => {
    mocks.copyObjectInObs.mockReset().mockResolvedValue({});
    await db.query('DELETE FROM resource_inbox');
    await db.query('DELETE FROM resource_tag_relations');
    await db.query('DELETE FROM tag');
    await db.query('DELETE FROM file_shares');
    await db.query('DELETE FROM files');
    await db.query('DELETE FROM image_assets');
    await db.query('DELETE FROM cloud_legacy_object_lifecycle');
    await db.query('DELETE FROM cloud_multipart_uploads');
    mocks.multipartHead.mockReset();
    mocks.getObjectMetadataFromObs.mockReset().mockResolvedValue({ contentLength: 12 });
    mocks.deleteObjectFromObs.mockReset().mockResolvedValue({});
    mocks.getUserSpaceMb.mockResolvedValue(1024);
  });
  afterAll(async () => {
    await db?.end();
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS ${schema}`);
      await admin.end();
    }
  });
  it.each([2, 3, 999])('rejects foreign/deleted/missing folder %s without inserting a file', async (folderId) => {
    expect((await confirm(key(), 'report.pdf', folderId)).status).toBe(404);
    expect((await db.query('SELECT * FROM files'))[0]).toHaveLength(0);
  });
  it('does not disclose foreign or deleted folder names through historical invalid associations', async () => {
    await db.query(
      "INSERT INTO files (create_by,file_name,file_type,file_size,folder_id) VALUES ('user-1','foreign.pdf','application/pdf',12,2),('user-1','deleted.pdf','application/pdf',12,3)",
    );
    let result;
    await mocks.routes.get('/queryFiles').at(-1)(
      { user: { id: 'user-1', role: 'user' }, body: { filters: {} } },
      {
        send: (value) => {
          result = value;
        },
      },
    );
    expect(result.status).toBe(200);
    expect(result.data).toHaveLength(2);
    expect(result.data.every((file) => file.folderName === null)).toBe(true);
  });
  it('paginates the same pending files for combined filters and preserves inbox status in the ordinary list', async () => {
    await db.query(`INSERT INTO files (id,create_by,file_name,file_type,folder_id,is_top,del_flag,create_time) VALUES
      (101,'user-1','report-a.pdf','application/pdf',1,0,0,'2026-01-02'),
      (102,'user-1','report-z.pdf','application/pdf',4,1,0,'2026-01-01'),
      (103,'user-1','report-completed.pdf','application/pdf',1,0,0,'2026-01-03'),
      (104,'user-1','report-deleted.pdf','application/pdf',1,0,1,'2026-01-03'),
      (105,'other','report-private.pdf','application/pdf',4,0,0,'2026-01-03'),
      (106,'user-1','report-image.png','image/png',1,0,0,'2026-01-03'),
      (107,'user-1','report-untagged.pdf','application/pdf',1,0,0,'2026-01-03'),
      (108,'user-1','invoice.pdf','application/pdf',1,0,0,'2026-01-03'),
      (109,'user-1','report-outside.pdf','application/pdf',NULL,0,0,'2026-01-03'),
      (110,'user-1','report-other-inbox.pdf','application/pdf',1,0,0,'2026-01-03'),
      (111,'user-1','report-note-inbox.pdf','application/pdf',1,0,0,'2026-01-03')`);
    await db.query(`INSERT INTO resource_inbox (id,user_id,resource_type,resource_id,status) VALUES
      ('a','user-1','file','101','pending'),('b','user-1','file','102','pending'),
      ('c','user-1','file','103','completed'),('d','user-1','file','104','pending'),
      ('e','user-1','file','105','pending'),('f','other','file','105','pending'),
      ('g','user-1','file','106','pending'),('h','user-1','file','107','pending'),
      ('i','user-1','file','108','pending'),('j','user-1','file','109','pending'),
      ('k','other','file','110','pending'),('l','user-1','note','111','pending')`);
    await db.query("INSERT INTO tag VALUES (1,'reports',0)");
    await db.query(`INSERT INTO resource_tag_relations (tag_id,resource_type,resource_id)
      SELECT 1,'file',CAST(id AS CHAR) FROM files WHERE id BETWEEN 101 AND 111 AND id <> 107`);

    const filters = {
      pendingOnly: true,
      folderId: '1',
      includeDescendants: true,
      fileName: 'report',
      category: ['pdf'],
      tagId: 1,
    };
    const sort = { field: 'fileName', order: 'asc' };
    const query = async (body) => {
      const send = vi.fn();
      await mocks.routes.get('/queryFiles').at(-1)({ user: { id: 'user-1' }, body }, { send });
      expect(send).toHaveBeenCalledOnce();
      const [result] = send.mock.calls[0];
      expect(result.status).toBe(200);
      return result.data;
    };

    expect(await query({ filters, sort, pageSize: 1 })).toMatchObject({
      items: [{ id: 102, isTop: true, isPending: true, folderName: 'child', tags: [{ id: 1, name: 'reports' }] }],
      total: 2,
      page: 1,
      hasMore: true,
    });
    expect(await query({ filters, sort, pageSize: 1, currentPage: 2 })).toMatchObject({
      items: [{ id: 101, isTop: false, isPending: true }],
      total: 2,
      page: 2,
      hasMore: false,
    });
    expect((await query({ filters, sort })).map(({ id }) => id)).toEqual([102, 101]);
    expect(await query({ filters: { ...filters, includeDescendants: false }, sort, pageSize: 10 })).toMatchObject({
      items: [{ id: 101 }],
      total: 1,
      hasMore: false,
    });
    expect(await query({ filters: { ...filters, fileName: 'no match' }, pageSize: 10 })).toMatchObject({
      items: [],
      total: 0,
      hasMore: false,
    });
    const ordinary = await query({ filters: { ...filters, pendingOnly: false }, sort, pageSize: 10 });
    expect(ordinary.total).toBe(5);
    expect(ordinary.items.map(({ id, isPending }) => [id, isPending])).toEqual([
      [102, true],
      [101, true],
      [103, false],
      [111, false],
      [110, false],
    ]);
  });
  it('keeps legacy objects referenced by files without an explicit object key', async () => {
    await db.query(
      "INSERT INTO files (create_by,file_name,file_size,obs_key,del_flag) VALUES ('user-1','legacy.pdf',12,NULL,1)",
    );
    await deleteUnmanagedObject('files/user-1/legacy.pdf');
    expect(mocks.deleteObjectFromObs).not.toHaveBeenCalled();
  });
  it('accepts owned folders and keeps identity, pin and shares on retry and replacement', async () => {
    const objectKey = key();
    const first = await confirm(objectKey, 'report.pdf', 1);
    expect(first.status).toBe(200);
    const id = first.data[0].fileId;
    await db.query('INSERT INTO file_shares VALUES (1,?)', [id]);
    await db.query('UPDATE files SET is_top=1 WHERE id=?', [id]);
    const retry = await confirm(objectKey, 'report.pdf', 1);
    expect(retry.data[0]).toMatchObject({ fileId: id, alreadyConfirmed: true });
    const replacement = await confirm(key(), 'report.pdf', 1);
    expect(replacement.data[0]).toMatchObject({ fileId: id, status: '已覆盖' });
    expect((await db.query('SELECT * FROM file_shares'))[0]).toHaveLength(1);
    expect((await db.query('SELECT * FROM files'))[0]).toEqual([
      expect.objectContaining({ id, is_top: 1, folder_id: 1 }),
    ]);
  });
  it('reusing a key under another name returns the existing file and does not duplicate it', async () => {
    const objectKey = key();
    const first = await confirm(objectKey, 'a.pdf');
    const again = await confirm(objectKey, 'b.pdf');
    expect(again.data[0]).toMatchObject({ fileId: first.data[0].fileId, filename: 'a.pdf', alreadyConfirmed: true });
    expect((await db.query('SELECT * FROM files'))[0]).toHaveLength(1);
  });
  it('replays a saved file after its disposable upload object has been retired', async () => {
    const objectKey = key();
    const first = await confirm(objectKey, 'a.pdf');
    await db.query("UPDATE cloud_legacy_object_lifecycle SET state='retired',available_at=NULL WHERE object_key=?", [
      objectKey,
    ]);
    mocks.getObjectMetadataFromObs.mockRejectedValue(new Error('Temporary object no longer exists'));
    const retry = await confirm(objectKey, 'old-name.pdf', 999);
    expect(retry.status).toBe(200);
    expect(retry.data[0]).toMatchObject({ fileId: first.data[0].fileId, filename: 'a.pdf', alreadyConfirmed: true });
    expect(mocks.copyObjectInObs).toHaveBeenCalledOnce();
  });
  it.each([0, 1])('preserves objects with another historical file reference, del_flag=%s', async (delFlag) => {
    const objectKey = key();
    await confirm(objectKey, 'a.pdf');
    await db.query(
      "INSERT INTO files (create_by,file_name,file_size,obs_key,del_flag) VALUES ('user-1','b.pdf',12,?,?)",
      [publishedUploadKey('user-1', objectKey), delFlag],
    );
    expect((await confirm(key(), 'a.pdf')).status).toBe(200);
    expect(mocks.deleteObjectFromObs).not.toHaveBeenCalled();
  });
  it('does not resurrect a trashed upload on confirmation retry', async () => {
    const objectKey = key();
    await confirm(objectKey);
    await db.query('UPDATE files SET del_flag=1');
    expect((await confirm(objectKey)).status).toBe(409);
    expect((await db.query('SELECT del_flag FROM files'))[0]).toEqual([{ del_flag: 1 }]);
  });
  it('never trusts client-supplied confirmation state to skip publication or quota checks', async () => {
    let result;
    await mocks.routes.get('/confirmUpload').at(-1)(
      {
        user: { id: 'user-1', role: 'user' },
        suppressUserRewards: true,
        body: { files: [{ objectKey: key(), fileName: 'report.pdf', confirmed: { id: 999, file_name: 'forged' } }] },
      },
      {
        send: (value) => {
          result = value;
        },
      },
    );
    expect(result.status).toBe(200);
    expect(result.data[0].alreadyConfirmed).toBeUndefined();
    expect((await db.query('SELECT * FROM files'))[0]).toHaveLength(1);
  });
  it('rejects duplicate object identities in one batch before any write', async () => {
    const objectKey = key();
    let result;
    await mocks.routes.get('/confirmUpload').at(-1)(
      {
        user: { id: 'user-1', role: 'user' },
        suppressUserRewards: true,
        body: {
          files: [
            { objectKey, fileName: 'a.pdf' },
            { objectKey, fileName: 'b.pdf' },
          ],
        },
      },
      {
        send: (value) => {
          result = value;
        },
      },
    );
    expect(result.status).toBe(400);
    expect((await db.query('SELECT * FROM files'))[0]).toHaveLength(0);
  });
  it('concurrent confirmations publish once with the same ID', async () => {
    const objectKey = key();
    const results = await Promise.all([confirm(objectKey), confirm(objectKey)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(results[0].data[0].fileId).toBe(results[1].data[0].fileId);
    expect((await db.query('SELECT * FROM files'))[0]).toHaveLength(1);
  });
  it('a successful stale HEAD cannot publish after cleanup has claimed the object', async () => {
    const objectKey = key(),
      entered = deferred(),
      resume = deferred();
    mocks.getObjectMetadataFromObs.mockImplementationOnce(async () => {
      entered.resolve();
      await resume.promise;
      return { contentLength: 12 };
    });
    const pending = confirm(objectKey);
    await entered.promise;
    await deleteUnmanagedObject(objectKey);
    resume.resolve();
    expect((await pending).status).toBe(409);
    expect((await db.query('SELECT * FROM files'))[0]).toHaveLength(0);
    expect(mocks.deleteObjectFromObs).toHaveBeenCalledWith(objectKey);
  });
  it('failed remote deletion keeps a retryable tombstone and rejects new publication', async () => {
    const objectKey = key();
    mocks.deleteObjectFromObs.mockRejectedValueOnce(new Error('OBS unavailable'));
    await expect(deleteUnmanagedObject(objectKey)).rejects.toThrow('OBS unavailable');
    expect((await db.query('SELECT state,available_at FROM cloud_legacy_object_lifecycle'))[0][0]).toMatchObject({
      state: 'deleting',
      available_at: expect.any(Date),
    });
    expect((await confirm(objectKey)).status).toBe(409);
  });
  it('the worker retries failed random-object cleanup outside the claiming transaction', async () => {
    const objectKey = key();
    mocks.deleteObjectFromObs.mockRejectedValueOnce(new Error('temporary'));
    await expect(deleteUnmanagedObject(objectKey)).rejects.toThrow('temporary');
    await db.query('UPDATE cloud_legacy_object_lifecycle SET available_at=NOW()');
    const remove = vi.fn(async () => {
      expect((await confirm(objectKey)).status).toBe(409);
    });
    expect(await cleanupLegacyCloudObject({ database: db, remove, env: { LIGHTNOTE_RUNTIME_ENV: 'test' } })).toBe(true);
    expect(remove).toHaveBeenCalledWith(objectKey);
    expect(
      (await db.query('SELECT state FROM cloud_legacy_object_lifecycle WHERE object_key=?', [objectKey]))[0],
    ).toEqual([{ state: 'retired' }]);
  });
  it('publication winning first protects the object from later cleanup', async () => {
    const objectKey = key();
    expect((await confirm(objectKey)).status).toBe(200);
    await deleteUnmanagedObject(publishedUploadKey('user-1', objectKey));
    expect(mocks.deleteObjectFromObs).not.toHaveBeenCalled();
  });
  it('image assets protect an object even without a cloud file row', async () => {
    const objectKey = key();
    await db.query("INSERT INTO image_assets VALUES (1,'obs',?)", [objectKey]);
    await deleteUnmanagedObject(objectKey);
    expect(mocks.deleteObjectFromObs).not.toHaveBeenCalled();
  });
  it('retry keeps a renamed file and succeeds after the original target folder is unavailable', async () => {
    const objectKey = key();
    const first = await confirm(objectKey, 'original.pdf', 1);
    await db.query("UPDATE files SET file_name='renamed.pdf',folder_id=NULL");
    const retry = await confirm(objectKey, 'original.pdf', 999);
    expect(retry.status).toBe(200);
    expect(retry.data[0]).toMatchObject({
      fileId: first.data[0].fileId,
      filename: 'renamed.pdf',
      alreadyConfirmed: true,
    });
  });
  it('managed abort and ordinary confirmation share the durable deletion boundary', async () => {
    const objectKey = key();
    await abortManagedCloudUpload({ userId: 'user-1', objectKey });
    expect((await confirm(objectKey)).status).toBe(409);
  });
  async function multipartReady() {
    const sessionId = randomUUID(),
      objectKey = `files/user-1/published/multipart/${sessionId}`,
      size = 6 * 1024 ** 3;
    await db.query(
      `INSERT INTO cloud_multipart_uploads
      (id,request_id,user_id,object_key,upload_id,file_name,file_type,file_size,folder_id,state,final_etag,expires_at)
      VALUES (?,?,'user-1',?,'upload-id','backup.zip','application/zip',?,1,'ready','final',DATE_ADD(NOW(),INTERVAL 1 HOUR))`,
      [sessionId, sessionId, objectKey, size],
    );
    mocks.multipartHead.mockResolvedValue({ size, etag: 'final', sessionId });
    return { sessionId, objectKey, size };
  }
  async function confirmMultipart(item, folderId = 1, extra = []) {
    let result;
    await mocks.routes.get('/confirmUpload').at(-1)(
      {
        user: { id: 'user-1', role: 'user' },
        suppressUserRewards: true,
        body: {
          files: [{ multipartSessionId: item.sessionId, fileName: 'untrusted.zip', fileSize: 1 }, ...extra],
          folderId,
        },
      },
      {
        send: (r) => {
          result = r;
        },
      },
    );
    return result;
  }
  it('multipart confirmation uses server metadata, preserves overwrite identity and never copies the large object', async () => {
    const item = await multipartReady();
    mocks.getUserSpaceMb.mockResolvedValue(20000);
    await db.query(
      "INSERT INTO files (id,create_by,file_name,file_size,obs_key) VALUES (91,'user-1','backup.zip',5,'files/user-1/old')",
    );
    const response = await confirmMultipart(item);
    expect(response.status).toBe(200);
    expect(response.data[0]).toMatchObject({ fileId: 91, status: '已覆盖' });
    const [[saved]] = await db.query('SELECT file_name,file_size,obs_key,folder_id FROM files WHERE id=91');
    expect(saved).toMatchObject({
      file_name: 'backup.zip',
      file_size: item.size,
      obs_key: item.objectKey,
      folder_id: 1,
    });
    expect(mocks.copyObjectInObs).not.toHaveBeenCalled();
    const again = await confirmMultipart(item, 2);
    expect(again.data[0]).toMatchObject({ fileId: 91, alreadyConfirmed: true });
    await db.query("UPDATE files SET obs_key='files/user-1/newer',file_name='newer.zip',file_size=17 WHERE id=91");
    const newer = await confirmMultipart(item);
    expect(newer.data[0]).toMatchObject({ fileId: 91, filename: 'newer.zip', alreadyConfirmed: true });
    expect((await db.query('SELECT file_size FROM files WHERE id=91'))[0][0].file_size).toBe(17);
    const { cloudMultipartUploads } = await import('../util/services/cloudMultipartUploadService.js');
    expect(await cloudMultipartUploads.abort({ userId: 'user-1', sessionId: item.sessionId })).toMatchObject({
      alreadyConfirmed: true,
      fileId: 91,
    });
  });
  it('multipart quota is checked at save; a later retry only saves, and mixed direct files still freeze normally', async () => {
    const item = await multipartReady();
    const denied = await confirmMultipart(item);
    expect(denied.status).toBe(413);
    expect((await db.query('SELECT state FROM cloud_multipart_uploads WHERE id=?', [item.sessionId]))[0][0].state).toBe(
      'ready',
    );
    mocks.getUserSpaceMb.mockResolvedValue(20000);
    const response = await confirmMultipart(item, 1, [
      { objectKey: key(), fileName: 'small.pdf', fileType: 'application/pdf' },
    ]);
    expect(response.status).toBe(200);
    expect(response.data).toHaveLength(2);
    expect(mocks.copyObjectInObs).toHaveBeenCalledTimes(1);
    expect(Number((await db.query('SELECT SUM(file_size) AS n FROM files'))[0][0].n)).toBe(item.size + 12);
  });
  it('managed confirmation cannot republish a retired ordinary upload', async () => {
    const objectKey = key();
    await deleteUnmanagedObject(objectKey);
    await expect(
      confirmManagedCloudUpload({ userId: 'user-1', userRole: 'user', objectKey, fileName: 'report.pdf' }),
    ).rejects.toMatchObject({ code: 'UPLOAD_OBJECT_RETIRED' });
  });
});
