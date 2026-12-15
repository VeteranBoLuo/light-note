import { withSearchName } from '@lightnote/shared/search-pinyin';
import { isLifetimeMember } from '../lifetimeMembership.js';
import pool from '../../db/index.js';
import { normalizeNoteType } from '@lightnote/shared';
import { DrawingSceneValidationError, serializeDrawingScene } from '@lightnote/shared/drawing-note';
import { insertData } from '../agent/data.js';
import { insertNoteVersion, NOTE_VERSION_OLDEST_FIRST } from '../insertNoteVersion.js';
import { syncNoteImageReferences, syncContentReferences, removeImageReferences } from '../imagePreview/references.js';
import { invalidatePersonalKnowledgeCache } from '../personalKnowledgeSearch.js';
import { sanitizePersistedNoteContent } from '../noteHtmlSanitizer.js';
import {
  normalizeCanonicalNoteContent as normalizeCanonicalMarkdownContent,
  normalizeCanonicalNoteRecord as normalizeCanonicalMarkdownRecord,
} from '../noteReadModel.js';
import { extractOwnedResourceRefs, syncNoteResourceRefs } from './noteReferenceService.js';
import { NoteTreeError } from './noteTreeService.js';

export const NOTE_VERSION_KEEP = 20;
export const DRAWING_VERSION_KEEP = 10;

export async function noteVersionLimit(db, userId, baseLimit = NOTE_VERSION_KEEP) {
  return baseLimit === NOTE_VERSION_KEEP && await isLifetimeMember(db, userId) ? 100 : baseLimit;
}

export async function pruneNoteVersions(connection, noteId, keep = NOTE_VERSION_KEEP, userId) {
  const [cntRows] = await connection.query('SELECT COUNT(*) AS n FROM note_versions WHERE note_id=?', [noteId]);
  if (cntRows[0].n <= keep) return;
  const overflow = cntRows[0].n - await noteVersionLimit(connection, userId, keep);
  if (overflow <= 0) return;
  const [oldRows] = await connection.query(
    `SELECT id FROM note_versions WHERE note_id=? ORDER BY ${NOTE_VERSION_OLDEST_FIRST} LIMIT ?`,
    [noteId, overflow],
  );
  if (oldRows.length === 0) return;
  const ids = oldRows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  await removeImageReferences(connection, 'note_version', ids);
  await connection.query(`DELETE FROM note_versions WHERE id IN (${placeholders})`, ids);
}

export function drawingSceneOrTreeError(value) {
  try {
    return serializeDrawingScene(value);
  } catch (error) {
    if (error instanceof DrawingSceneValidationError) {
      throw new NoteTreeError('INVALID_DRAWING_SCENE', error.message, 400);
    }
    throw error;
  }
}

export async function restoreOwnedNoteVersion({ userId, versionId, expectedRevision = null, expectedNoteId }) {
  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const [verRows] = await connection.query('SELECT note_id, title, content, type FROM note_versions WHERE id=?', [
      versionId,
    ]);
    if (!verRows.length || (expectedNoteId != null && String(verRows[0].note_id) !== expectedNoteId)) {
      throw new NoteTreeError('NOTE_VERSION_NOT_FOUND', '版本不存在', 404);
    }
    const noteId = verRows[0].note_id;
    const verTitle = verRows[0].title;
    const rawVerContent = verRows[0].content ?? '';
    const verType = normalizeNoteType(verRows[0].type || 'html');
    const verContent =
      verType === 'drawing'
        ? drawingSceneOrTreeError(rawVerContent)
        : verType === 'markdown'
          ? normalizeCanonicalMarkdownContent(rawVerContent, verType)
          : sanitizePersistedNoteContent(rawVerContent, verType, 'restore-note-version');
    // 归属校验 + 锁定当前值，恢复也必须遵守与普通保存相同的 revision 边界。
    const [curRows] = await connection.query(
      'SELECT title, content, type, revision, update_time FROM note WHERE id=? AND create_by=? AND del_flag=? FOR UPDATE',
      [noteId, userId, '0'],
    );
    if (curRows.length === 0) throw new NoteTreeError('NOTE_TREE_NODE_NOT_FOUND', '笔记不存在', 404);
    const currentRevision = Math.max(1, Number(curRows[0].revision || 1));
    if (expectedRevision !== null && currentRevision !== expectedRevision) {
      const safeCurrent = normalizeCanonicalMarkdownRecord(curRows[0]);
      throw new NoteTreeError('NOTE_VERSION_CONFLICT', '笔记版本冲突', 409, {
        current: {
          id: noteId,
          title: String(curRows[0].title || ''),
          content: String(safeCurrent.content || ''),
          type: normalizeNoteType(curRows[0].type),
          revision: currentRevision,
          updateTime: curRows[0].update_time || null,
        },
      });
    }
    const nextRevision = currentRevision + 1;
    // 后悔药:恢复前把当前内容强制存为一版(不受时间合并限制),恢复错了还能回来。
    const curSnap = insertData({
      id: null,
      noteId,
      title: curRows[0].title,
      content:
        normalizeNoteType(curRows[0].type) === 'drawing'
          ? drawingSceneOrTreeError(curRows[0].content ?? '')
          : normalizeNoteType(curRows[0].type) === 'markdown'
            ? normalizeCanonicalMarkdownContent(curRows[0].content ?? '', curRows[0].type)
            : sanitizePersistedNoteContent(curRows[0].content ?? '', 'html', 'snapshot-before-restore'),
      type: curRows[0].type,
      sourceRevision: currentRevision,
      reason: 'restore',
      createBy: userId,
    });
    const snapshotId = await insertNoteVersion(connection, curSnap);
    await syncContentReferences(connection, {
      owner: userId,
      refType: 'note_version',
      refId: snapshotId,
      content: curSnap.content,
      type: curRows[0].type,
    });
    // 覆盖为目标版本(含 type:恢复时 md/html 模式一并回到该版本)。
    await connection.query('UPDATE note SET ?, content=?, type=?, update_by=?, revision=? WHERE id=? AND create_by=?', [
      withSearchName({ title: verTitle }, 'title'),
      verContent,
      verType,
      userId,
      nextRevision,
      noteId,
      userId,
    ]);
    await pruneNoteVersions(
      connection,
      noteId,
      verType === 'drawing' || normalizeNoteType(curRows[0].type) === 'drawing'
        ? DRAWING_VERSION_KEEP
        : NOTE_VERSION_KEEP,
      userId,
    );
    // 笔记内联提及(N0):恢复版本会用目标版本正文覆盖当前正文,必须同步引用(§4.6 恢复不能漏)。
    const restoredRefs = extractOwnedResourceRefs({ content: String(verContent), type: verType });
    await syncNoteResourceRefs(connection, { userId, noteId, refs: restoredRefs });
    await syncNoteImageReferences(connection, noteId);
    await connection.commit();
    transactionStarted = false;
    await invalidatePersonalKnowledgeCache(userId);
    return { id: noteId, title: verTitle, content: verContent, type: verType, revision: nextRevision };
  } catch (error) {
    if (transactionStarted) await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection?.release();
  }
}
