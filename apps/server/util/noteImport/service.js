import { managedUploadUrl } from '../uploadOrigin.js';
import { createProgressReporter } from './progress.js';
import { registerAsset } from '../imagePreview/references.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pool from '../../db/index.js';
import { createNote } from '../services/noteService.js';
import { ensureTag } from '../services/tagService.js';
import { linkNotesToCreatedNote } from '../services/noteReferenceService.js';
import { actionIdempotencyUuid } from '../agent/actionIdempotency.js';
import { queryActiveInheritedNoteShares } from '../noteShareExposure.js';
import { loadOwnedNoteTree, assertValidNoteParentFromSnapshot } from '../services/noteTreeService.js';
import { NOTE_IMAGE_DIR } from '../noteImages.js';
import { NOTE_IMPORT_LIMITS } from '@lightnote/shared/note-transfer';
import { taskDirectory, localImportTaskIds, publishImportImage, readJson, importError } from './storage.js';
import { finalizeNoteLinks, planPlacement, resolveParentId, selectedFolderIds } from './structure.js';

export async function transaction(fn) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const result = await fn(db);
    await db.commit();
    return result;
  } catch (e) {
    await db.rollback();
    throw e;
  } finally {
    db.release();
  }
}
export async function ownedTask(db, owner, id, lock = false) {
  const [[task]] = await db.query(
    `SELECT * FROM note_import_tasks WHERE id=? AND owner_id=?${lock ? ' FOR UPDATE' : ''}`,
    [id, owner],
  );
  if (!task || task.error_code === 'NOTE_IMPORT_DISMISSED') throw importError('NOTE_IMPORT_NOT_FOUND', 404);
  return task;
}
/** 从最外层到这篇笔记的路径，不存在时为空。按主键逐层查，笔记再多也不变慢。 */
async function noteTrail(db, owner, noteId) {
  const trail = [];
  for (let id = noteId; id && !trail.includes(id); ) {
    const [[note]] = await db.query('SELECT id,parent_id FROM note WHERE id=? AND create_by=? AND del_flag=0', [id, owner]);
    if (!note) break;
    trail.unshift(note.id);
    id = note.parent_id;
  }
  return trail;
}
async function shareState(db, owner, parentId) {
  const ancestorIds = parentId ? await noteTrail(db, owner, parentId) : [];
  if (parentId && !ancestorIds.length) throw importError('NOTE_IMPORT_TARGET_INVALID', 404);
  const shares = ancestorIds.length ? await queryActiveInheritedNoteShares(db, { userId: owner, ancestorIds }) : [];
  return {
    shared: shares.length > 0,
    fingerprint: createHash('sha256')
      .update(JSON.stringify(shares.map((s) => [s.shareId, s.rootNoteId, String(s.expiresAt)]).sort()))
      .digest('hex'),
  };
}
/** 选定位置和开始导入时完整校验一次；写入过程中只复核上级还在、分享范围没变。 */
export async function targetFingerprint(db, owner, parentId) {
  if (parentId) assertValidNoteParentFromSnapshot(await loadOwnedNoteTree(owner, { db }), { parentId });
  return shareState(db, owner, parentId);
}
const readTaskJson = (value) => (value ? JSON.parse(value) : null);
const isExpired = (task) =>
  !['parsing', 'queued', 'running'].includes(task.status) && new Date(task.expires_at) < new Date();
/** 只有能打开的上级页面才返回标题；根目录和已删除的位置由界面说明。两边表的排序规则不同，不能直接联表。 */
async function parentTitles(owner, tasks) {
  const ids = [...new Set(tasks.map((task) => task.parent_id).filter(Boolean))];
  const [notes] = ids.length
    ? await pool.query('SELECT id,title FROM note WHERE id IN (?) AND create_by=? AND del_flag=0', [ids, owner])
    : [[]];
  return new Map(notes.map((note) => [note.id, note.title]));
}
const describeTask = async (owner, task) => ({
  id: task.id,
  status: isExpired(task) ? 'expired' : task.status,
  uploadBytes: Number(task.upload_bytes),
  progress: readTaskJson(task.progress_json),
  finishedAt: task.finished_at || null,
  expiresAt: task.expires_at || null,
  parentId: task.parent_id,
  parentTitle: (await parentTitles(owner, [task])).get(task.parent_id) ?? null,
  keepFolders: Number(task.keep_folders ?? 1) !== 0,
  source: readTaskJson(task.source_json),
  errorCode: task.error_code,
  createTime: task.create_time,
});
/** 轮询只读任务状态和篇数，不带每篇内容，一次导入上千篇时也很小。 */
export async function getImportProgress(owner, id) {
  const task = await ownedTask(pool, owner, id);
  const [[counts]] = await pool.query(
    "SELECT COALESCE(SUM(selected=1),0) AS total,COALESCE(SUM(status='completed'),0) AS completed,COALESCE(SUM(selected=1 AND status='failed'),0) AS failed FROM note_import_items WHERE task_id=? AND type<>'folder'",
    [id],
  );
  return {
    ...(await describeTask(owner, task)),
    counts: { total: Number(counts.total), completed: Number(counts.completed), failed: Number(counts.failed) },
  };
}
export async function getImportTask(owner, id) {
  const task = await ownedTask(pool, owner, id);
  const [items] = await pool.query(
    'SELECT id,parent_item_id,title,source_name,type,status,selected,warnings,warning_details,summary_json,image_count,error_code,note_id FROM note_import_items WHERE task_id=? ORDER BY position',
    [id],
  );
  const noteIds = items.map((item) => item.note_id).filter(Boolean);
  const [active] = noteIds.length
    ? await pool.query('SELECT id FROM note WHERE id IN (?) AND create_by=? AND del_flag=0', [noteIds, owner])
    : [[]];
  const available = new Set(active.map((note) => note.id));
  return {
    ...(await describeTask(owner, task)),
    items: items.map((i) => {
      const summary = readTaskJson(i.summary_json) || {};
      return {
        id: i.id,
        parentItemId: i.parent_item_id || null,
        title: i.title,
        sourceName: i.source_name,
        type: i.type,
        status: i.status,
        selected: !!i.selected,
        warnings: JSON.parse(i.warnings),
        warningDetails: readTaskJson(i.warning_details),
        tags: summary.tags || [],
        excerpt: summary.excerpt || '',
        cover: summary.cover || null,
        imageCount: i.image_count,
        errorCode: i.error_code,
        noteId: i.note_id,
        noteAvailable: i.note_id ? available.has(i.note_id) : false,
      };
    }),
  };
}
export async function listImportTasks(owner) {
  const [rows] = await pool.query(
    `SELECT t.*,
       (SELECT title FROM note_import_items i WHERE i.task_id=t.id AND i.type<>'folder' ORDER BY position LIMIT 1) AS title,
       COALESCE(c.item_count,0) AS item_count,COALESCE(c.completed_count,0) AS completed_count,
       COALESCE(c.failed_count,0) AS failed_count,COALESCE(c.selected_count,0) AS selected_count
     FROM (SELECT * FROM note_import_tasks
            WHERE owner_id=? AND (error_code IS NULL OR error_code<>'NOTE_IMPORT_DISMISSED')
              AND NOT (status='uploading' AND upload_bytes=0)
            ORDER BY create_time DESC LIMIT 30) t
     LEFT JOIN (SELECT task_id,COUNT(*) AS item_count,SUM(status='completed') AS completed_count,
                       SUM(status='failed') AS failed_count,SUM(selected) AS selected_count
                  FROM note_import_items WHERE type<>'folder' AND task_id IN
                    (SELECT id FROM note_import_tasks WHERE owner_id=?) GROUP BY task_id) c ON c.task_id=t.id
     ORDER BY t.create_time DESC`,
    [owner, owner],
  );
  const titles = await parentTitles(owner, rows);
  return rows.map((row) => ({
    id: row.id,
    status: isExpired(row) ? 'expired' : row.status,
    source: readTaskJson(row.source_json),
    parent_id: row.parent_id,
    parentTitle: titles.get(row.parent_id) ?? null,
    error_code: row.error_code,
    create_time: row.create_time,
    expires_at: row.expires_at,
    upload_bytes: Number(row.upload_bytes),
    title: row.title,
    item_count: Number(row.item_count),
    selected_count: Number(row.selected_count),
    completed_count: Number(row.completed_count),
    failed_count: Number(row.failed_count),
  }));
}
// Clear only terminal history. The conditional update is atomic with retry/worker writes.
export async function clearImportHistory(owner) {
  const [result] = await pool.query(
    "UPDATE note_import_tasks SET status=IF(status='expired','expired','failed'),error_code='NOTE_IMPORT_DISMISSED',progress_json=NULL,expires_at=NOW() WHERE owner_id=? AND (status IN ('completed','failed','expired') OR (expires_at<NOW() AND status NOT IN ('parsing','queued','running'))) AND (lease_until IS NULL OR lease_until<NOW()) AND (error_code IS NULL OR error_code<>'NOTE_IMPORT_DISMISSED')",
    [owner],
  );
  return { clearedCount: Number(result.affectedRows) };
}
// Hide task history without removing notes or the idempotency evidence.
export async function dismissImport(owner, id) {
  await transaction(async (db) => {
    const task = await ownedTask(db, owner, id, true);
    // 读取阶段还没有写入笔记，可以随时放弃；收回租约后 Worker 会自行停下，不会再改回状态。
    if (
      ['queued', 'running'].includes(task.status) ||
      (task.status !== 'parsing' && task.lease_until && new Date(task.lease_until) > new Date())
    )
      throw importError('NOTE_IMPORT_ACTIVE', 409);
    await db.query(
      "UPDATE note_import_tasks SET status=IF(status='expired','expired','failed'),error_code='NOTE_IMPORT_DISMISSED',progress_json=NULL,lease_token=NULL,lease_until=NULL,expires_at=NOW() WHERE id=?",
      [id],
    );
  });
}
const normalizeParentId = (value) => {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.length > 128) throw importError('NOTE_IMPORT_TARGET_INVALID');
  return value;
};
export async function createImportTask(owner, { requestId, parentId = null } = {}) {
  const id = requestId ? actionIdempotencyUuid(owner + ':' + requestId, 'agent-note-import') : randomUUID();
  const target = normalizeParentId(parentId);
  await transaction(async (db) => {
    await db.query('SELECT id FROM user WHERE id=? FOR UPDATE', [owner]);
    if (requestId) {
      const [[existing]] = await db.query('SELECT id FROM note_import_tasks WHERE id=? AND owner_id=?', [id, owner]);
      if (existing) return;
    }
    // 上传中断留下的空任务没有内容可继续，不能一直占着名额。
    await db.query(
      "UPDATE note_import_tasks SET status='failed',error_code='NOTE_IMPORT_DISMISSED',expires_at=NOW() WHERE owner_id=? AND status='uploading' AND upload_bytes=0 AND create_time<DATE_SUB(NOW(),INTERVAL 10 MINUTE)",
      [owner],
    );
    const [[{ count }]] = await db.query(
      "SELECT COUNT(*) AS count FROM note_import_tasks WHERE owner_id=? AND status NOT IN ('completed','expired','failed') AND expires_at>NOW()",
      [owner],
    );
    if (count >= 5) throw importError('NOTE_IMPORT_TASK_LIMIT', 409);
    await db.query(
      'INSERT INTO note_import_tasks (id,owner_id,parent_id,expires_at) VALUES (?,?,?,DATE_ADD(NOW(),INTERVAL 24 HOUR))',
      [id, owner, target],
    );
    await fs.mkdir(taskDirectory(id), { recursive: true, mode: 0o700 });
  });
  return { id };
}
export async function requestNoteImportParse(owner, id) {
  return transaction(async (db) => {
    await db.query('SELECT id FROM user WHERE id=? FOR UPDATE', [owner]);
    const task = await ownedTask(db, owner, id, true);
    if (task.status === 'parsing') return { id: task.id };
    if (task.status !== 'uploading' || !Number(task.upload_bytes)) throw importError('NOTE_IMPORT_STATE', 409);
    const [active] = await db.query(
      "SELECT id FROM note_import_tasks WHERE owner_id=? AND id<>? AND status IN ('parsing','queued','running')",
      [owner, task.id],
    );
    if (active.length) throw importError('NOTE_IMPORT_ALREADY_RUNNING', 409);
    await db.query("UPDATE note_import_tasks SET status='parsing' WHERE id=?", [task.id]);
    return { id: task.id };
  });
}

const cleanTitle = (value) => {
  const title = typeof value === 'string' ? value.trim() : '';
  if (!title || title.length > 255) throw importError('NOTE_IMPORT_SELECTION');
  return title;
};
async function readyItems(db, id, items) {
  if (!Array.isArray(items) || items.length > NOTE_IMPORT_LIMITS.documents) throw importError('NOTE_IMPORT_SELECTION');
  const [rows] = await db.query('SELECT id,type,status FROM note_import_items WHERE task_id=?', [id]);
  const known = new Set(rows.filter((row) => row.type !== 'folder' && row.status === 'ready').map((row) => row.id));
  const seen = new Set();
  for (const item of items) {
    if (!known.has(item?.id) || seen.has(item.id)) throw importError('NOTE_IMPORT_SELECTION');
    seen.add(item.id);
  }
  return items;
}
/** 核对过程中的位置、标题和勾选随时保存，关掉窗口或换设备都能接着来。 */
export async function saveImportDraft(owner, id, { parentId, keepFolders, items = [] } = {}) {
  return transaction(async (db) => {
    const task = await ownedTask(db, owner, id, true);
    if (task.status !== 'review' || new Date(task.expires_at) < new Date()) throw importError('NOTE_IMPORT_STATE', 409);
    if (parentId !== undefined)
      await db.query('UPDATE note_import_tasks SET parent_id=? WHERE id=?', [normalizeParentId(parentId), id]);
    if (typeof keepFolders === 'boolean')
      await db.query('UPDATE note_import_tasks SET keep_folders=? WHERE id=?', [keepFolders ? 1 : 0, id]);
    const changes = await readyItems(db, id, items);
    for (const selected of [true, false]) {
      const ids = changes.filter((item) => item.selected === selected).map((item) => item.id);
      if (ids.length)
        await db.query('UPDATE note_import_items SET selected=? WHERE task_id=? AND id IN (?)', [
          selected ? 1 : 0,
          id,
          ids,
        ]);
    }
    for (const item of changes)
      if (item.title !== undefined)
        await db.query('UPDATE note_import_items SET title=? WHERE task_id=? AND id=?', [
          cleanTitle(item.title),
          id,
          item.id,
        ]);
    return { id };
  });
}

export async function startImport(owner, id, input) {
  await transaction(async (db) => {
    await db.query('SELECT id FROM user WHERE id=? FOR UPDATE', [owner]);
    const task = await ownedTask(db, owner, id, true);
    if (['queued', 'running'].includes(task.status)) return;
    if (!['review', 'paused', 'completed'].includes(task.status) || new Date(task.expires_at) < new Date())
      throw importError('NOTE_IMPORT_STATE', 409);
    const [active] = await db.query(
      "SELECT id FROM note_import_tasks WHERE owner_id=? AND id<>? AND status IN ('queued','running','parsing') LIMIT 1",
      [owner, id],
    );
    if (active.length) throw importError('NOTE_IMPORT_ALREADY_RUNNING', 409);
    const parentId = input.parentId === undefined ? task.parent_id : normalizeParentId(input.parentId);
    if (task.status !== 'review' && parentId !== task.parent_id) throw importError('NOTE_IMPORT_TARGET_FROZEN', 409);
    const target = await targetFingerprint(db, owner, parentId);
    if (target.shared && input.shareExposureAcknowledged !== true)
      throw importError('NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED', 409);
    if (task.status === 'review') {
      // 网页端的标题和勾选已经随核对过程保存；智能体一次性提交要导入的条目。
      if (input.items !== undefined) {
        const items = await readyItems(db, id, input.items);
        const titles = items.map((item) => cleanTitle(item.title));
        await db.query('UPDATE note_import_items SET selected=0 WHERE task_id=?', [id]);
        for (const [index, item] of items.entries())
          await db.query('UPDATE note_import_items SET title=?,selected=1 WHERE task_id=? AND id=?', [
            titles[index],
            id,
            item.id,
          ]);
      }
      const [rows] = await db.query(
        'SELECT id,parent_item_id,type,status,selected FROM note_import_items WHERE task_id=? ORDER BY position',
        [id],
      );
      const selected = rows.filter((row) => row.type !== 'folder' && row.status === 'ready' && Number(row.selected));
      if (!selected.length) throw importError('NOTE_IMPORT_SELECTION');
      const keepFolders = input.keepFolders ?? Number(task.keep_folders ?? 1) !== 0;
      const folders = keepFolders
        ? selectedFolderIds(
            rows,
            selected.map((row) => row.id),
          )
        : [];
      await db.query("UPDATE note_import_items SET selected=0 WHERE task_id=? AND type='folder'", [id]);
      if (folders.length)
        await db.query('UPDATE note_import_items SET selected=1 WHERE task_id=? AND id IN (?)', [id, folders]);
      await db.query('UPDATE note_import_tasks SET keep_folders=? WHERE id=?', [keepFolders ? 1 : 0, id]);
    } else {
      await db.query(
        "UPDATE note_import_items SET status='ready',error_code=NULL WHERE task_id=? AND selected=1 AND status='failed' AND error_code<>'NOTE_IMPORT_PARSE_FAILED'",
        [id],
      );
    }
    await db.query(
      "UPDATE note_import_tasks SET progress_json=NULL,finished_at=NULL,status='queued',parent_id=?,share_fingerprint=?,stop_requested=0,error_code=NULL,expires_at=DATE_ADD(NOW(),INTERVAL 7 DAY) WHERE id=?",
      [parentId, target.fingerprint, id],
    );
  });
}
async function parseIsolated(directory, report) {
  return new Promise((resolve, reject) => {
    // No application credentials or unrestricted filesystem/network helpers are supplied to the parser.
    const child = fork(fileURLToPath(new URL('./parseProcess.js', import.meta.url)), [directory], {
      execArgv: ['--max-old-space-size=512'],
      env: { PATH: process.env.PATH || '', NODE_ENV: 'production' },
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    let failure = 'NOTE_IMPORT_PARSE_FAILED';
    const timeout = setTimeout(() => {
      failure = 'NOTE_IMPORT_PARSE_TIMEOUT';
      child.kill('SIGKILL');
    }, 60000);
    child.on('message', (m) => {
      if (m?.errorCode) failure = m.errorCode;
      // 任务被放弃后进度会写不进去，此时立即停止读取，不再占用后台进程。
      if (m?.progress) report(m.progress).catch(() => child.kill('SIGKILL'));
    });
    child.once('error', () => {
      clearTimeout(timeout);
      reject(importError(failure));
    });
    child.once('exit', (code) => {
      clearTimeout(timeout);
      code === 0 ? resolve() : reject(importError(failure));
    });
  });
}
/** 标签按名称复用，`旅行/云南` 这样的写法还原成上下级标签。 */
async function ensureImportTags(owner, names) {
  if (!names?.length) return [];
  return transaction(async (db) => {
    await db.query('SELECT id FROM user WHERE id=? FOR UPDATE', [owner]);
    const ids = new Set();
    for (const name of names) {
      let tag = null;
      for (const part of name.split('/').map((value) => value.trim()).filter(Boolean).slice(0, 8))
        tag = await ensureTag({ userId: owner, name: part, parentId: tag?.id || null, connection: db });
      if (tag) ids.add(tag.id);
    }
    return [...ids];
  });
}
export async function processImportTask() {
  const localIds = await localImportTaskIds({ readyOnly: true });
  if (!localIds.length) return false;
  const claimed = await transaction(async (db) => {
    const [[task]] = await db.query(
      "SELECT * FROM note_import_tasks WHERE id IN (?) AND status IN ('parsing','queued','running') AND (lease_until IS NULL OR lease_until<NOW()) ORDER BY update_time,create_time LIMIT 1 FOR UPDATE",
      [localIds],
    );
    if (!task) return null;
    const token = randomUUID();
    await db.query(
      'UPDATE note_import_tasks SET lease_token=?,lease_until=DATE_ADD(NOW(),INTERVAL 120 SECOND) WHERE id=?',
      [token, task.id],
    );
    return { ...task, lease_token: token };
  });
  if (!claimed) return false;
  const { id, owner_id: owner, lease_token: token } = claimed;
  const directory = taskDirectory(id);
  const report = createProgressReporter(async (progress) => {
    const [result] = await pool.query(
      "UPDATE note_import_tasks SET progress_json=? WHERE id=? AND lease_token=? AND lease_until>NOW() AND status IN ('parsing','running')",
      [JSON.stringify(progress), id, token],
    );
    if (!result.affectedRows) throw importError('NOTE_IMPORT_LEASE_LOST', 409);
  });
  const update = async (status, code = null) =>
    pool.query(
      "UPDATE note_import_tasks SET status=?,error_code=?,progress_json=NULL,finished_at=IF(? IN ('completed','failed'),NOW(),finished_at),lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=?",
      [status, code, status, id, token],
    );
  try {
    if (claimed.status === 'parsing') {
      try {
        await parseIsolated(directory, report);
      } finally {
        await report.flush();
      }
      const { source, items } = await readJson(path.join(directory, 'parsed.json'));
      await transaction(async (db) => {
        const task = await ownedTask(db, owner, id, true);
        if (task.lease_token !== token) throw importError('NOTE_IMPORT_LEASE_LOST', 409);
        for (const item of items)
          await db.query(
            'INSERT IGNORE INTO note_import_items (id,task_id,parent_item_id,title,source_name,type,status,selected,warnings,image_count,error_code,position,warning_details,summary_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            [
              item.id,
              id,
              item.parentId,
              item.title,
              item.sourceName,
              item.type,
              item.errorCode ? 'failed' : 'ready',
              item.errorCode ? 0 : 1,
              JSON.stringify(item.warnings),
              item.images.length,
              item.errorCode || null,
              item.position,
              JSON.stringify(item.warningDetails),
              JSON.stringify({ tags: item.tags, excerpt: item.excerpt, cover: item.cover }),
            ],
          );
        await db.query(
          "UPDATE note_import_tasks SET status='review',source_json=?,progress_json=NULL,lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=?",
          [JSON.stringify(source), id, token],
        );
      });
      return true;
    }
    if (claimed.stop_requested) {
      await update('paused');
      return true;
    }
    const [started] = await pool.query(
      "UPDATE note_import_tasks SET status='running' WHERE id=? AND lease_token=? AND lease_until>NOW()",
      [id, token],
    );
    if (!started.affectedRows) throw importError('NOTE_IMPORT_LEASE_LOST', 409);
    const [[item]] = await pool.query(
      "SELECT * FROM note_import_items WHERE task_id=? AND selected=1 AND status='ready' ORDER BY position LIMIT 1",
      [id],
    );
    if (!item) {
      await pool.query(
        'UPDATE note_import_tasks SET expires_at=DATE_ADD(NOW(),INTERVAL 7 DAY) WHERE id=? AND lease_token=?',
        [id, token],
      );
      await update('completed');
      return true;
    }
    const payload = await readJson(path.join(directory, `${item.id}.json`));
    const [[counts]] = await pool.query(
      "SELECT COUNT(*) AS total,SUM(status IN ('completed','failed')) AS done FROM note_import_items WHERE task_id=? AND selected=1 AND type<>'folder'",
      [id],
    );
    const progress = {
      currentItemId: item.id,
      currentFile: item.source_name,
      filesDone: Number(counts?.done || 0),
      filesTotal: Number(counts?.total || 0),
      imagesDone: 0,
      imagesTotal: payload.images.length,
    };
    await report({ ...progress, stage: 'publishing_images' });
    const assets = [];
    const noteIdOf = (itemId) => actionIdempotencyUuid(`note-import:${owner}:${id}:${itemId}`, 'note');
    const [rows] = await pool.query(
      'SELECT id,parent_item_id,type,status,selected,note_id FROM note_import_items WHERE task_id=? ORDER BY position',
      [id],
    );
    const planned = new Map(rows.map((row) => [row.id, row]));
    let content = finalizeNoteLinks(payload.content, item.type, (itemId) => {
      const target = planned.get(itemId);
      return Number(target?.selected) && target.status !== 'failed' ? `/noteLibrary/${noteIdOf(itemId)}` : null;
    });
    for (const key of payload.images) {
      const filename = `import-${id}-${key}`;
      await publishImportImage(path.join(directory, 'assets', key), path.join(NOTE_IMAGE_DIR, filename));
      const url = managedUploadUrl(filename);
      content = content.replaceAll(`https://note-import.invalid/${key}`, url);
      const size = (await fs.stat(path.join(NOTE_IMAGE_DIR, filename))).size;
      await transaction((db) =>
        registerAsset(db, {
          owner,
          sourceType: 'note_image',
          sourceId: filename,
          locator: filename,
          storage: 'local',
          size,
          reconciled: true,
        }),
      );
      assets.push({ filename, url, size });
      progress.imagesDone++;
      await report({ ...progress, stage: 'publishing_images' });
    }
    await report({ ...progress, stage: 'writing_note' });
    const placement = planPlacement({
      rows,
      item,
      keepFolders: Number(claimed.keep_folders ?? 1) !== 0,
    });
    const parentId = await resolveParentId({
      ancestors: placement.ancestors,
      targetId: claimed.parent_id,
      trailOf: (noteId) => noteTrail(pool, owner, noteId),
    });
    const tagIds = await ensureImportTags(owner, readTaskJson(item.summary_json)?.tags);
    const result = await createNote({
      userId: owner,
      note: {
        title: item.title,
        type: item.type === 'folder' ? 'html' : item.type,
        content,
        parentId,
      },
      initialTagIds: tagIds,
      idempotencyKey: `note-import:${owner}:${id}:${item.id}`,
      placementBatchNoteIds: placement.siblings.map(noteIdOf),
      suppressUserRewards: true,
      shareExposureAcknowledged: true,
      trustedImageUrls: assets.map((a) => a.url),
      managedImportImages: assets,
      beforeCreate: async (db) => {
        const task = await ownedTask(db, owner, id, true);
        if (task.lease_token !== token || task.stop_requested) throw importError('NOTE_IMPORT_PAUSED', 409);
        const [[user]] = await db.query('SELECT role FROM user WHERE id=? AND del_flag=0 FOR UPDATE', [owner]);
        if (!user || !['user', 'test', 'root'].includes(user.role))
          throw importError('NOTE_IMPORT_PERMISSION_CHANGED', 403);
        const target = await shareState(db, owner, task.parent_id);
        if (target.fingerprint !== task.share_fingerprint) throw importError('NOTE_IMPORT_TARGET_CHANGED', 409);
      },
    });
    await transaction(async (db) => {
      const task = await ownedTask(db, owner, id, true);
      if (task.lease_token !== token) return;
      await db.query(
        "UPDATE note_import_items SET status='completed',note_id=?,error_code=NULL WHERE id=? AND task_id=?",
        [result.id, item.id, id],
      );
      await linkNotesToCreatedNote(db, {
        userId: owner,
        noteId: result.id,
        title: item.title,
        sourceNoteIds: (payload.linkedFrom || []).map((itemId) => planned.get(itemId)?.note_id).filter(Boolean),
      });
      await db.query(
        // 两篇之间保留上一篇的进度，界面才不会在空档里退回“没开始”。
        "UPDATE note_import_tasks SET status=IF(stop_requested=1,'paused','running'),progress_json=IF(stop_requested=1,NULL,progress_json),lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=?",
        [id, token],
      );
    });
  } catch (e) {
    const code = e.commitOutcomeUnknown
      ? 'NOTE_IMPORT_COMMIT_OUTCOME_UNKNOWN'
      : String(e.code || 'NOTE_IMPORT_FAILED').slice(0, 80);
    if (claimed.status === 'parsing') await update('failed', code);
    else if (/TARGET|SHARE|TREE|PAUSED|PERMISSION|PARENT|COMMIT_OUTCOME|LEASE/.test(code)) await update('paused', code);
    else {
      await transaction(async (db) => {
        const task = await ownedTask(db, owner, id, true);
        if (task.lease_token !== token) return;
        await db.query(
          "UPDATE note_import_items SET status='failed',error_code=? WHERE task_id=? AND selected=1 AND status='ready' ORDER BY position LIMIT 1",
          [code, id],
        );
        await db.query(
          "UPDATE note_import_tasks SET status='running',error_code=?,lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=?",
          [code, id, token],
        );
      });
    }
  }
  return true;
}
export async function cleanupImports() {
  const localIds = await localImportTaskIds();
  const [tasks] = localIds.length
    ? await pool.query(
        "SELECT id FROM note_import_tasks WHERE id IN (?) AND expires_at<NOW() AND (lease_until IS NULL OR lease_until<NOW()) AND status NOT IN ('queued','running','parsing','expired') LIMIT 20",
        [localIds],
      )
    : [[]];
  for (const t of tasks) {
    await transaction(async (db) => {
      const [[task]] = await db.query('SELECT * FROM note_import_tasks WHERE id=? FOR UPDATE', [t.id]);
      if (!task || new Date(task.expires_at) > new Date() || ['queued', 'running', 'parsing'].includes(task.status))
        return;
      await fs.rm(taskDirectory(t.id), { recursive: true, force: true });
      await db.query("UPDATE note_import_tasks SET status='expired' WHERE id=?", [t.id]);
    });
  }
  await transaction(async (db) => {
    const [old] = await db.query(
      "SELECT id FROM note_import_tasks WHERE status='expired' AND create_time<DATE_SUB(NOW(),INTERVAL 30 DAY) LIMIT 20 FOR UPDATE",
    );
    for (const t of old) {
      await db.query('DELETE FROM note_import_items WHERE task_id=?', [t.id]);
      await db.query('DELETE FROM note_import_tasks WHERE id=?', [t.id]);
    }
  });
}
