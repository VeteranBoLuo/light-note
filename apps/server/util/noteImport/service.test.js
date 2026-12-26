import { beforeEach, describe, it, expect, vi } from 'vitest';
const state = vi.hoisted(() => ({ task: null, active: [], queries: [], shares: [] }));
const db = vi.hoisted(() => ({
  query: vi.fn(),
  beginTransaction: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
}));
vi.mock('../../db/index.js', () => ({ default: { ...db, getConnection: async () => db } }));
vi.mock('../services/noteService.js', () => ({ createNote: vi.fn() }));
vi.mock('../noteShareExposure.js', () => ({ queryActiveInheritedNoteShares: async () => state.shares }));
vi.mock('../services/noteTreeService.js', () => ({
  loadOwnedNoteTree: async () => ({}),
  assertValidNoteParentFromSnapshot: vi.fn(),
}));
vi.mock('../imagePreview/references.js', () => ({ registerAsset: vi.fn() }));
vi.mock('../noteImages.js', () => ({ NOTE_IMAGE_DIR: '/tmp/unused-import-images' }));
const { startImport, saveImportDraft, createImportTask, ownedTask, dismissImport, clearImportHistory, getImportTask } = await import('./service.js');
beforeEach(() => {
  vi.clearAllMocks();
  state.task = {
    id: 'task',
    owner_id: 'owner',
    status: 'review',
    parent_id: null,
    expires_at: new Date(Date.now() + 60000),
  };
  state.active = [];
  state.shares = [];
  state.queries = [];
  state.unfinished = 0;
  state.items = [
    { id: 'folder', parent_item_id: null, type: 'folder', status: 'ready', selected: 1 },
    { id: 'item', parent_item_id: 'folder', type: 'markdown', status: 'ready', selected: 1 },
    { id: 'broken', parent_item_id: null, type: 'markdown', status: 'failed', selected: 0 },
  ];
  db.query.mockImplementation(async (sql, args) => {
    state.queries.push([sql, args]);
    if (sql.includes('SELECT * FROM note_import_tasks')) return [[...(args[1] === 'owner' ? [state.task] : [])]];
    if (sql.includes('SELECT id FROM note_import_tasks')) return [state.active];
    if (sql.includes('SELECT id,type,status FROM note_import_items'))
      return [state.items.map(({ id, type, status }) => ({ id, type, status }))];
    if (sql.includes('SELECT id,parent_item_id,type,status,selected FROM note_import_items')) return [state.items];
    if (sql.startsWith('SELECT id,parent_id FROM note')) return [[{ id: args[0], parent_id: null }]];
    if (sql.includes('COUNT(*) AS count')) return [[{ count: state.unfinished }]];
    return [[]];
  });
});
describe('import confirmation', () => {
  it('rejects cross-owner access', async () => {
    await expect(ownedTask(db, 'other', 'task')).rejects.toMatchObject({ code: 'NOTE_IMPORT_NOT_FOUND' });
  });
  it('requires share confirmation before queuing and rolls back', async () => {
    state.shares = [{ shareId: 'share', rootNoteId: 'root', expiresAt: '2030' }];
    await expect(
      startImport('owner', 'task', { parentId: 'shared', items: [{ id: 'item', title: 'Hello' }] }),
    ).rejects.toMatchObject({
      code: 'NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED',
    });
    expect(db.rollback).toHaveBeenCalled();
    expect(state.queries.some(([sql]) => sql.includes("status='queued'"))).toBe(false);
  });
  it('queues an explicit selection with a frozen target fingerprint', async () => {
    await startImport('owner', 'task', { items: [{ id: 'item', title: ' Hello ' }] });
    expect(db.commit).toHaveBeenCalled();
    const update = state.queries.find(([sql]) => sql.includes("status='queued'"));
    expect(update[1][1]).toMatch(/^[a-f0-9]{64}$/);
  });
  it('makes double confirmation a no-op', async () => {
    state.task.status = 'running';
    await startImport('owner', 'task', {});
    expect(state.queries.some(([sql]) => sql.startsWith('UPDATE'))).toBe(false);
  });
  it('prevents simultaneous account imports', async () => {
    state.active = [{ id: 'other' }];
    await expect(startImport('owner', 'task', { items: [{ id: 'item', title: 'x' }] })).rejects.toMatchObject({
      code: 'NOTE_IMPORT_ALREADY_RUNNING',
    });
  });
  it('rejects forged and duplicated items', async () => {
    await expect(
      startImport('owner', 'task', {
        items: [
          { id: 'item', title: 'x' },
          { id: 'item', title: 'x' },
        ],
      }),
    ).rejects.toMatchObject({ code: 'NOTE_IMPORT_SELECTION' });
  });
  it('does not retry expired staging', async () => {
    state.task.expires_at = new Date(0);
    await expect(startImport('owner', 'task', {})).rejects.toMatchObject({ code: 'NOTE_IMPORT_STATE' });
  });
});

describe('核对过程随时保存', () => {
  const writes = () => state.queries.filter(([sql]) => sql.startsWith('UPDATE'));
  it('分别保存位置、层级、勾选和标题', async () => {
    await saveImportDraft('owner', 'task', {
      parentId: 'parent',
      keepFolders: false,
      items: [{ id: 'item', selected: false, title: ' 新标题 ' }],
    });
    expect(writes().map(([sql, args]) => [sql.match(/SET (\w+)=/)[1], args[0]])).toEqual([
      ['parent_id', 'parent'],
      ['keep_folders', 0],
      ['selected', 0],
      ['title', '新标题'],
    ]);
  });
  it.each([
    [{ id: 'folder', selected: true }],
    [{ id: 'broken', selected: true }],
    [{ id: 'other', selected: true }],
    [{ id: 'item', title: '   ' }],
  ])('拒绝不能导入的条目和空标题 %j', async (item) => {
    await expect(saveImportDraft('owner', 'task', { items: [item] })).rejects.toMatchObject({
      code: 'NOTE_IMPORT_SELECTION',
    });
    expect(db.rollback).toHaveBeenCalled();
  });
  it('已经开始导入后不再接受修改', async () => {
    state.task.status = 'running';
    await expect(saveImportDraft('owner', 'task', { parentId: null })).rejects.toMatchObject({
      code: 'NOTE_IMPORT_STATE',
    });
  });
  it('不带条目开始导入时沿用已保存的勾选和位置，并选中有内容的文件夹', async () => {
    state.task.parent_id = 'parent';
    await startImport('owner', 'task', {});
    const folder = writes().find(([sql, args]) => sql.includes('selected=1') && Array.isArray(args[1]));
    expect(folder[1][1]).toEqual(['folder']);
    expect(writes().find(([sql]) => sql.includes("status='queued'"))[1][0]).toBe('parent');
  });
  it('不保留层级时文件夹不会变成页面', async () => {
    state.task.keep_folders = 0;
    await startImport('owner', 'task', {});
    expect(writes().some(([sql, args]) => sql.includes('selected=1') && Array.isArray(args[1]))).toBe(false);
  });
  it('一篇都没选时不能开始', async () => {
    state.items[1].selected = 0;
    await expect(startImport('owner', 'task', {})).rejects.toMatchObject({ code: 'NOTE_IMPORT_SELECTION' });
  });
});

describe('新建导入', () => {
  it('先放掉自己中断的空任务，再按未完成数量限制', async () => {
    state.unfinished = 5;
    await expect(createImportTask('owner', { parentId: 'parent' })).rejects.toMatchObject({
      code: 'NOTE_IMPORT_TASK_LIMIT',
    });
    const release = state.queries.findIndex(([sql]) => sql.includes("status='uploading' AND upload_bytes=0"));
    const count = state.queries.findIndex(([sql]) => sql.includes('COUNT(*) AS count'));
    expect(release).toBeGreaterThan(-1);
    expect(release).toBeLessThan(count);
  });
  it('拒绝格式不对的位置', async () => {
    await expect(createImportTask('owner', { parentId: { id: 'x' } })).rejects.toMatchObject({
      code: 'NOTE_IMPORT_TARGET_INVALID',
    });
  });
});

describe('import task dismissal', () => {
  it.each(['uploading', 'review', 'paused', 'completed', 'failed', 'expired'])(
    'hides %s without deleting notes or idempotency records',
    async (status) => {
      state.task.status = status;
      await dismissImport('owner', 'task');
      expect(db.commit).toHaveBeenCalled();
      const writes = state.queries.filter(([sql]) => /^(UPDATE|DELETE|INSERT)/.test(sql));
      expect(writes).toHaveLength(1);
      expect(writes[0][0]).toContain("error_code='NOTE_IMPORT_DISMISSED'");
    },
  );
  it('读取阶段可以放弃，并收回租约让 Worker 停下', async () => {
    state.task.status = 'parsing';
    state.task.lease_until = new Date(Date.now() + 60000);
    await dismissImport('owner', 'task');
    expect(db.commit).toHaveBeenCalled();
    expect(state.queries.find(([sql]) => sql.startsWith('UPDATE'))[0]).toContain('lease_token=NULL');
  });
  it.each(['queued', 'running'])('rejects active %s tasks', async (status) => {
    state.task.status = status;
    await expect(dismissImport('owner', 'task')).rejects.toMatchObject({ code: 'NOTE_IMPORT_ACTIVE' });
    expect(db.rollback).toHaveBeenCalled();
  });
  it('rejects active leases and cross-account deletion', async () => {
    state.task.lease_until = new Date(Date.now() + 60000);
    await expect(dismissImport('owner', 'task')).rejects.toMatchObject({ code: 'NOTE_IMPORT_ACTIVE' });
    await expect(dismissImport('other', 'task')).rejects.toMatchObject({ code: 'NOTE_IMPORT_NOT_FOUND' });
  });
  it('prevents dismissed tasks from being accessed or restarted', async () => {
    state.task.error_code = 'NOTE_IMPORT_DISMISSED';
    await expect(startImport('owner', 'task', {})).rejects.toMatchObject({ code: 'NOTE_IMPORT_NOT_FOUND' });
  });
  it('exposes upload bytes and expired staging accurately', async () => {
    state.task.upload_bytes = 23;
    state.task.expires_at = new Date(0);
    expect(await getImportTask('owner', 'task')).toMatchObject({ status: 'expired', uploadBytes: 23, expiresAt: state.task.expires_at });
  });
});

it('returns null progress and warning details for legacy tasks', async () => {
  const original = db.query.getMockImplementation();
  db.query.mockImplementation((sql, args) =>
    sql.includes('source_name,type,status,selected,warnings,')
      ? Promise.resolve([[{ id: 'item', warnings: '["missing_image"]', image_count: 15 }]])
      : original(sql, args),
  );
  const task = await getImportTask('owner', 'task');
  expect(task.progress).toBeNull();
  expect(task.finishedAt).toBeNull();
  expect(task.items[0].warningDetails).toBeNull();
  expect(task.items[0].warnings).toEqual(['missing_image']);
  expect(task.items[0]).toMatchObject({ tags: [], excerpt: '', cover: null, parentItemId: null });
  expect(task).toMatchObject({ source: null, keepFolders: true });
});
it('clears execution progress on retry without reselecting successful items', async () => {
  state.task.status = 'completed';
  await startImport('owner', 'task', { parentId: null });
  const updates = state.queries.filter(([sql]) => sql.startsWith('UPDATE note_import_items'));
  expect(updates).toHaveLength(1);
  expect(updates[0][0]).toContain("status='failed'");
  expect(state.queries.some(([sql]) => sql.includes("progress_json=NULL,finished_at=NULL,status='queued'"))).toBe(true);
});

describe('clear finished import history', () => {
  it('scopes the atomic clear to the owner and eligible tasks without deleting notes', async () => {
    db.query.mockResolvedValueOnce([{ affectedRows: 3 }]);
    expect(await clearImportHistory('owner')).toEqual({ clearedCount: 3 });
    expect(db.query).toHaveBeenCalledTimes(1);
    const [sql, args] = db.query.mock.calls[0];
    expect(args).toEqual(['owner']);
    expect(sql).toContain('WHERE owner_id=?');
    expect(sql).toContain("status IN ('completed','failed','expired')");
    expect(sql).toContain("status NOT IN ('parsing','queued','running')");
    expect(sql).toContain('lease_until<NOW()');
    expect(sql).toContain("error_code<>'NOTE_IMPORT_DISMISSED'");
    expect(sql).toContain('expires_at=NOW()');
    expect(sql).toContain("status=IF(status='expired','expired','failed')");
  });
  it('returns zero when there is no eligible history', async () => {
    db.query.mockResolvedValueOnce([{ affectedRows: 0 }]);
    expect(await clearImportHistory('owner')).toEqual({ clearedCount: 0 });
  });
});
