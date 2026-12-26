import express from 'express';
import path from 'node:path';
import pool from '../db/index.js';
import { ensureNotVisitor } from '../util/auth.js';
import { resultData, L } from '../util/common.js';
import {
  createImportTask,
  clearImportHistory,
  dismissImport,
  getImportProgress,
  getImportTask,
  listImportTasks,
  requestNoteImportParse,
  saveImportDraft,
  startImport,
  ownedTask,
  transaction,
} from '../util/noteImport/service.js';
import { taskDirectory, importError, readJson } from '../util/noteImport/storage.js';
import { stageNoteImportUpload } from '../util/noteImport/stageUpload.js';
const router = express.Router();
const handler = (fn) => async (req, res) => {
  try {
    return res.send(resultData(await fn(req, res)));
  } catch (e) {
    const code = /^(NOTE_IMPORT_|NOTE_SHARE_|NOTE_TREE_)/.test(e.code) ? e.code : 'NOTE_IMPORT_FAILED';
    return res.send(
      resultData(
        { errorCode: code },
        Number(e.status) || 400,
        L(
          req,
          '导入操作未完成，请检查文件、目标位置或任务状态',
          'Import could not complete. Check the files, destination or task status',
        ),
      ),
    );
  }
};
const owner = (req) => req.user.id;
const writeGuard = (req, res, next) => {
  if (ensureNotVisitor(req, res)) next();
};
router.post('/list', handler((req) => listImportTasks(owner(req))));
router.post('/detail', handler((req) => getImportTask(owner(req), req.body.id)));
router.post('/progress', handler((req) => getImportProgress(owner(req), req.body.id)));
router.post(
  '/preview',
  handler(async (req) => {
    const task = await ownedTask(pool, owner(req), req.body.id);
    if (!['review', 'paused', 'completed'].includes(task.status)) throw importError('NOTE_IMPORT_STATE', 409);
    const [[item]] = await pool.query('SELECT id,type FROM note_import_items WHERE task_id=? AND id=?', [
      task.id,
      req.body.itemId,
    ]);
    if (!item) throw importError('NOTE_IMPORT_NOT_FOUND', 404);
    const payload = await readJson(path.join(taskDirectory(task.id), `${item.id}.json`));
    return {
      content: payload.content.replace(
        /https:\/\/note-import\.invalid\/(?!note\/)/g,
        `/api/note/imports/image?id=${task.id}&key=`,
      ),
      type: item.type,
    };
  }),
);
router.get('/image', async (req, res) => {
  try {
    const task = await ownedTask(pool, owner(req), String(req.query.id || ''));
    if (!['review', 'paused', 'completed'].includes(task.status)) throw importError('NOTE_IMPORT_STATE');
    const key = String(req.query.key || '');
    if (!/^[a-f0-9]{64}\.(png|jpg|webp|gif)$/.test(key)) throw importError('NOTE_IMPORT_NOT_FOUND');
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    // 线上存放目录是 .runtime/note-imports，send 默认忽略点开头的路径段并回 404，必须显式允许。
    res.sendFile(path.join(taskDirectory(task.id), 'assets', key), { dotfiles: 'allow' });
  } catch {
    res.sendStatus(404);
  }
});
router.post(
  '/create',
  writeGuard,
  handler((req) => createImportTask(owner(req), { parentId: req.body.parentId })),
);
// All upload payloads stay in private staging, with both per-file and total budget checks.
router.post('/upload', writeGuard, handler((req, res) =>
  stageNoteImportUpload(req, res, owner(req), String(req.query.id || '')),
));
router.post('/draft', writeGuard, handler((req) => saveImportDraft(owner(req), req.body.id, req.body)));
router.post('/parse', writeGuard, handler((req) => requestNoteImportParse(owner(req), req.body.id)));
router.post(
  '/start',
  writeGuard,
  handler(async (req) => {
    await startImport(owner(req), req.body.id, req.body);
    return getImportTask(owner(req), req.body.id);
  }),
);
router.post(
  '/stop',
  writeGuard,
  handler(async (req) =>
    transaction(async (db) => {
      const task = await ownedTask(db, owner(req), req.body.id, true);
      if (['queued', 'running'].includes(task.status))
        await db.query('UPDATE note_import_tasks SET stop_requested=1 WHERE id=?', [task.id]);
      return { id: task.id };
    }),
  ),
);
router.post('/clear-history', writeGuard, handler((req) => clearImportHistory(owner(req))));
router.post('/dismiss', writeGuard, handler(async (req) => {
  await dismissImport(owner(req), req.body.id);
  return { id: req.body.id };
}));
export default router;
