import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import pool from '../../db/index.js';
import { NOTE_IMPORT_LIMITS as LIMIT } from '@lightnote/shared/note-transfer';
import { ownedTask, transaction } from './service.js';
import { taskDirectory, importError, writeJson } from './storage.js';
import { receiveImportUpload } from './upload.js';

export async function stageNoteImportUpload(req, res, owner, id, { singleBatch = false, authorize } = {}) {
  let temporary;
  try {
    const task = await ownedTask(pool, owner, id);
    if (task.status !== 'uploading' || new Date(task.expires_at) < new Date())
      throw importError('NOTE_IMPORT_STATE', 409);
    if (singleBatch && Number(task.upload_bytes) > 0) throw importError('NOTE_IMPORT_ALREADY_UPLOADED', 409);
    temporary = path.join(taskDirectory(id), `incoming-${randomUUID()}`);
    await receiveImportUpload(req, res, temporary);
    await transaction(async (db) => {
      const current = await ownedTask(db, owner, id, true);
      await authorize?.(db);
      const files = req.files || [];
      const size = files.reduce((n, f) => n + f.size, 0);
      if (current.status !== 'uploading' || new Date(current.expires_at) < new Date())
        throw importError('NOTE_IMPORT_STATE', 409);
      if (singleBatch && Number(current.upload_bytes) > 0) throw importError('NOTE_IMPORT_ALREADY_UPLOADED', 409);
      if (!files.length || !size || Number(current.upload_bytes) + size > LIMIT.uploadBytes)
        throw importError('NOTE_IMPORT_UPLOAD_LIMIT', 413);
      const destination = path.join(taskDirectory(id), 'uploads');
      await fs.mkdir(destination, { recursive: true, mode: 0o700 });
      const existing = await fs.readdir(destination);
      if (existing.filter((f) => f.endsWith('.json')).length + files.length > LIMIT.documents)
        throw importError('NOTE_IMPORT_DOCUMENT_LIMIT');
      const additions = [];
      try {
        for (const file of files) {
          const key = randomUUID();
          const body = path.join(destination, key);
          const metadata = path.join(destination, `${key}.json`);
          additions.push(body, metadata, `${metadata}.tmp`);
          let name = file.originalname; // Multipart browser filenames use UTF-8 bytes represented as latin1.
          if (!/[^\u0000-\u00ff]/.test(name)) {
            const decoded = Buffer.from(name, 'latin1').toString('utf8');
            if (!decoded.includes('\ufffd')) name = decoded;
          }
          await fs.rename(file.path, body);
          await writeJson(metadata, { key, name: path.basename(name) });
        }
        await db.query('UPDATE note_import_tasks SET upload_bytes=upload_bytes+? WHERE id=?', [size, id]);
      } catch (error) {
        await Promise.allSettled(additions.map((file) => fs.rm(file, { force: true })));
        throw error;
      }
    });
    return { id };
  } finally {
    if (temporary) await fs.rm(temporary, { recursive: true, force: true });
  }
}
