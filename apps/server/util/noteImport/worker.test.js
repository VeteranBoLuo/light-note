import { beforeEach, describe, it, expect, vi } from 'vitest';
const s = vi.hoisted(() => ({
  task: null,
  item: null,
  rows: [],
  notes: {},
  payload: null,
  writes: [],
  seen: new Map(),
  localIds: ['task'],
  ensureTag: null,
}));
const db = vi.hoisted(() => ({
  query: vi.fn(),
  beginTransaction: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
}));
const createNote = vi.hoisted(() => vi.fn());
vi.mock('../../db/index.js', () => ({ default: { ...db, getConnection: async () => db } }));
vi.mock('../services/noteService.js', () => ({ createNote }));
vi.mock('../noteShareExposure.js', () => ({ queryActiveInheritedNoteShares: async () => [] }));
vi.mock('../services/tagService.js', () => ({ ensureTag: (input) => s.ensureTag(input) }));
vi.mock('../services/noteTreeService.js', () => ({
  loadOwnedNoteTree: vi.fn(),
  assertValidNoteParentFromSnapshot: vi.fn(),
}));
vi.mock('../imagePreview/references.js', () => ({ registerAsset: vi.fn() }));
vi.mock('../noteImages.js', () => ({ NOTE_IMAGE_DIR: '/tmp/unused-import-images' }));
vi.mock('./storage.js', () => ({
  taskDirectory: () => '/tmp/unused',
  localImportTaskIds: async () => s.localIds,
  publishImportImage: vi.fn(),
  readJson: async () => s.payload,
  importError: (code, status = 400) => Object.assign(new Error(code), { code, status }),
}));
const { processImportTask, targetFingerprint } = await import('./service.js');
beforeEach(async () => {
  vi.clearAllMocks();
  s.writes = [];
  s.localIds = ['task'];
  s.seen.clear();
  s.task = { id: 'task', owner_id: 'owner', status: 'queued', stop_requested: 0, parent_id: null, lease_token: null };
  s.item = { id: 'item', title: 'Hello', type: 'markdown' };
  s.payload = { content: 'Hello', images: [] };
  s.notes = {};
  s.rows = ['before', 'item', 'after'].map((id) => ({ id, parent_item_id: null, type: 'markdown', status: 'ready', selected: 1 }));
  s.ensureTag = vi.fn(async ({ name, parentId }) => ({ id: `${parentId || ''}/${name}` }));
  db.query.mockImplementation(async (sql, args = []) => {
    if (sql.startsWith('UPDATE')) {
      s.writes.push([sql, args]);
      if (sql.startsWith('UPDATE note_import_tasks SET lease_token=?')) s.task.lease_token = args[0];
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('SELECT * FROM note_import_tasks')) return [[s.task]];
    if (sql.includes('SELECT * FROM note_import_items')) return [[...(s.item ? [s.item] : [])]];
    if (sql.includes('SELECT id,parent_item_id,type,status,selected,note_id')) return [s.rows];
    if (sql.includes('SELECT role FROM user')) return [[{ role: 'user' }]];
    if (sql.startsWith('SELECT id,parent_id FROM note')) return [args[0] in s.notes ? [{ id: args[0], parent_id: s.notes[args[0]] }] : []];
    return [[]];
  });
  s.task.share_fingerprint = (await targetFingerprint(db, 'owner', null)).fingerprint;
  createNote.mockImplementation(async (input) => {
    await input.beforeCreate(db);
    if (!s.seen.has(input.idempotencyKey)) s.seen.set(input.idempotencyKey, 'note');
    return { id: s.seen.get(input.idempotencyKey) };
  });
});
describe('import worker recovery', () => {
  it('创建时传递批次有序幂等 ID，供顶部插入及失败续跑定位', async () => {
    const { actionIdempotencyUuid } = await import('../agent/actionIdempotency.js');
    await processImportTask();
    expect(createNote).toHaveBeenCalledWith(expect.objectContaining({
      placementBatchNoteIds: ['before', 'item', 'after'].map((id) =>
        actionIdempotencyUuid(`note-import:owner:task:${id}`, 'note')),
    }));
  });
  it('子页面放进已经导入的上级，同批顺序只看同一个上级', async () => {
    const { actionIdempotencyUuid } = await import('../agent/actionIdempotency.js');
    s.item.parent_item_id = 'folder';
    s.rows = [
      { id: 'folder', parent_item_id: null, type: 'folder', status: 'completed', selected: 1, note_id: 'folder-note' },
      { id: 'item', parent_item_id: 'folder', type: 'markdown', status: 'ready', selected: 1 },
      { id: 'after', parent_item_id: null, type: 'markdown', status: 'ready', selected: 1 },
    ];
    s.notes = { 'folder-note': null };
    await processImportTask();
    expect(createNote.mock.calls[0][0]).toMatchObject({
      note: { parentId: 'folder-note' },
      placementBatchNoteIds: [actionIdempotencyUuid('note-import:owner:task:item', 'note')],
    });
  });
  it('链接指向同批笔记，没选中的只留文字；标签按上下级还原', async () => {
    const id = (n) => `00000000-0000-0000-0000-00000000000${n}`;
    s.rows = [
      { id: id(1), parent_item_id: null, type: 'markdown', status: 'ready', selected: 1 },
      { id: id(2), parent_item_id: null, type: 'markdown', status: 'ready', selected: 0 },
    ];
    s.item.summary_json = JSON.stringify({ tags: ['旅行/云南', '骑行'] });
    const link = (n, text) => `[${text}](https://note-import.invalid/note/${id(n)})`;
    s.payload = { content: `${link(1, '清单')} ${link(2, '草稿')}`, images: [] };
    await processImportTask();
    const input = createNote.mock.calls[0][0];
    expect(input.note.content).toMatch(/^\[清单\]\(\/noteLibrary\/[0-9a-f-]{36}\) 草稿$/);
    expect(input.initialTagIds).toEqual(['/旅行/云南', '/骑行']);
  });
  it('does not claim shared database tasks without local staging', async () => {
    s.localIds = [];
    expect(await processImportTask()).toBe(false);
    expect(createNote).not.toHaveBeenCalled();
    expect(s.writes).toHaveLength(0);
  });
  it('limits lease acquisition to locally staged task IDs', async () => {
    await processImportTask();
    const claim = db.query.mock.calls.find(([sql]) => sql.includes('LIMIT 1 FOR UPDATE'));
    expect(claim[0]).toContain('id IN (?)');
    expect(claim[1]).toEqual([['task']]);
  });
  it('uses a stable idempotency identity on a reclaimed item', async () => {
    await processImportTask();
    await processImportTask();
    expect(createNote).toHaveBeenCalledTimes(2);
    expect(s.seen.size).toBe(1);
    expect(createNote.mock.calls[0][0]).toMatchObject({ suppressUserRewards: true, userId: 'owner' });
    expect(s.writes.filter(([sql]) => sql.includes("status='completed',note_id"))).toHaveLength(2);
  });
  it('stops without creating remaining notes', async () => {
    s.task.stop_requested = 1;
    await processImportTask();
    expect(createNote).not.toHaveBeenCalled();
    expect(s.writes.some(([, args]) => args[0] === 'paused')).toBe(true);
  });
  it('pauses when the confirmed share fingerprint changes', async () => {
    s.task.share_fingerprint = 'old';
    await processImportTask();
    expect(s.seen.size).toBe(0);
    expect(s.writes.some(([, args]) => args[0] === 'paused' && args[1] === 'NOTE_IMPORT_TARGET_CHANGED')).toBe(true);
  });
  it('records one failure and keeps the remaining queue runnable', async () => {
    createNote.mockRejectedValue(Object.assign(new Error(), { code: 'NOTE_IMPORT_CONTENT_LIMIT' }));
    await processImportTask();
    expect(s.writes.some(([sql]) => sql.includes("note_import_items SET status='failed'"))).toBe(true);
    expect(s.writes.some(([sql]) => sql.includes("SET status='running'"))).toBe(true);
  });
  it('does not mark a committed note failed when the outcome needs reconciliation', async () => {
    createNote.mockRejectedValue(Object.assign(new Error(), { commitOutcomeUnknown: true }));
    await processImportTask();
    expect(s.writes.some(([sql]) => sql.includes("note_import_items SET status='failed'"))).toBe(false);
    expect(s.writes.some(([, args]) => args[0] === 'paused')).toBe(true);
  });
});

it('publishes running before creating the first note and persists lease-bound phases', async () => {
  createNote.mockImplementation(async (input) => {
    expect(s.writes.some(([sql]) => sql.includes("SET status='running',progress_json=NULL"))).toBe(true);
    expect(
      s.writes.filter(([sql]) => sql.includes('SET progress_json=?')).map(([, args]) => JSON.parse(args[0]).stage),
    ).toEqual(['publishing_images', 'writing_note']);
    await input.beforeCreate(db);
    return { id: 'note' };
  });
  await processImportTask();
  expect(createNote).toHaveBeenCalledTimes(1);
  for (const [sql, args] of s.writes.filter(([sql]) => sql.includes('SET progress_json=?'))) {
    expect(sql).toContain('lease_token=?');
    expect(sql).toContain('lease_until>NOW()');
    expect(args[2]).toBe(s.task.lease_token);
  }
});
it('does not create notes after progress loses its lease', async () => {
  const original = db.query.getMockImplementation();
  db.query.mockImplementation((sql, args) =>
    sql.includes('SET progress_json=?') ? Promise.resolve([{ affectedRows: 0 }]) : original(sql, args),
  );
  await processImportTask();
  expect(createNote).not.toHaveBeenCalled();
});
