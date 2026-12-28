import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { ensureNotVisitor } from '../util/auth.js';
import { resultData, L } from '../util/common.js';
import { readRestoreInventory, readRestoreNoteContents } from '../util/dataRestore/compare.js';
import { publishRestoreImages, receiveRestoreImages, resolveRestoreImages } from '../util/dataRestore/images.js';
import { restoreFailureCode } from '../util/dataRestore/shared.js';
import {
  restoreBookmarks,
  restoreFile,
  restoreNotes,
  restoreStructure,
  trashExtras,
} from '../util/dataRestore/write.js';

const router = express.Router();
router.use((req, res, next) => {
  if (req.adminContext) return res.sendStatus(403);
  if (ensureNotVisitor(req, res)) next();
});
const handler = (fn) => async (req, res) => {
  try {
    res.send(resultData(await fn(req)));
  } catch (error) {
    const code = restoreFailureCode(error);
    if (code === 'RESTORE_FAILED') console.error('[data-restore] %s failed code=%s', req.path, error?.code || error?.name);
    res.send(
      resultData(
        { errorCode: code },
        error?.status || error?.httpStatus || 503,
        L(req, '恢复没有完成，请稍后再试', 'Restore could not complete. Please try again later'),
      ),
    );
  }
};
const post = (route, work) =>
  router.post(
    route,
    handler((req) => work({ ...req.body, userId: req.user.id, userRole: req.user.role })),
  );

post('/compare', readRestoreInventory);
post('/note-contents', readRestoreNoteContents);
post('/images/check', resolveRestoreImages);
post('/structure', restoreStructure);
post('/bookmarks', restoreBookmarks);
post('/notes', restoreNotes);
post('/file', restoreFile);
post('/trash', trashExtras);
router.post('/images/upload', async (req, res) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ln-restore-'));
  try {
    await new Promise((resolve, reject) =>
      receiveRestoreImages(directory)(req, res, (error) =>
        error ? reject(Object.assign(error, { code: 'RESTORE_IMAGE_INVALID', status: 400 })) : resolve(),
      ),
    );
    await handler(() =>
      publishRestoreImages({ userId: req.user.id, account: req.query.account, files: req.files }),
    )(req, res);
  } catch (error) {
    await handler(() => Promise.reject(error))(req, res);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
export default router;
