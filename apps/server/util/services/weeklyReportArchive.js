import pool from '../../db/index.js';
import { getGrowthCalendarContext } from '../growthPreferences.js';
import { getWeeklyReportPeriod } from '../weeklyReport.js';
import { isReportCard, saveReportBundle } from './reportArchive.js';

function archiveError(code, message, status = 400) {
  return Object.assign(new Error(message), { code, status });
}

async function readArchive(database, userId, start) {
  const [[row]] = await database.query(
    `SELECT n.id AS noteId, n.del_flag AS trashed, w.file_id AS fileId
       FROM weekly_report_archives w
       LEFT JOIN note n ON n.id = w.note_id AND n.create_by = w.user_id
      WHERE w.user_id = ? AND w.week_start = ?`,
    [userId, start],
  );
  return row;
}

export async function archivedWeeklyNote(userId, start) {
  const archive = await readArchive(pool, userId, start);
  return archive?.noteId ? { noteId: archive.noteId, trashed: Boolean(Number(archive.trashed)) } : null;
}

function savedNote(row) {
  if (!row?.noteId) return null;
  if (Number(row.trashed)) throw archiveError('WEEKLY_NOTE_TRASHED', '本周周报笔记在回收站，可恢复后查看', 409);
  return { noteId: row.noteId, replayed: true };
}

export async function saveWeeklyReportArchive({ userId, userRole, input, card }) {
  const { period, start, dataEnd, draft } = input;
  if (!['current', 'last'].includes(period) || typeof draft !== 'string' || !draft.trim() || draft.length > 12000) {
    throw archiveError('WEEKLY_DRAFT_INVALID', '请检查周报草稿后重试');
  }
  const calendar = await getGrowthCalendarContext(userId);
  const week = getWeeklyReportPeriod({ calendar, period });
  if (week.start !== start || week.dataEnd !== dataEnd)
    throw archiveError('WEEKLY_PERIOD_CHANGED', '统计日期已变化，请重新打开周报', 409);
  const existing = await readArchive(pool, userId, start);
  const replay = savedNote(existing);
  if (replay) return replay;
  if (!isReportCard(card, 2 * 1024 * 1024)) {
    throw archiveError('WEEKLY_CARD_INVALID', '周报卡未生成，请重新保存');
  }
  const english = input.locale === 'en-US';
  const title = english
    ? `Weekly report · ${week.weekYear} W${week.week}`
    : `${week.weekYear} 年第 ${week.week} 周周报`;
  const filename = `成长周报-${week.start}.png`;
  return saveReportBundle({
    userId,
    userRole,
    card,
    filename,
    folderName: '周报',
    title,
    draft,
    period: `${start} – ${dataEnd}`,
    linkLabel: english ? 'Weekly report card' : '查看本周周报卡',
    readCurrent: (connection) => readArchive(connection, userId, start),
    replay: savedNote,
    record: async (connection, { noteId, fileId, directoryId }, previous) => {
      // 硬删除笔记后重新归档，保留旧图的生成来源，避免它重新计入用户上传量。
      if (previous?.fileId) {
        await connection.query('INSERT INTO weekly_report_previous_cards (file_id, user_id) VALUES (?, ?)', [
          previous.fileId, userId,
        ]);
      }
      await connection.query(
        `INSERT INTO weekly_report_archives (user_id, week_start, note_id, file_id, generated_directory_id)
       VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE note_id = VALUES(note_id), file_id = VALUES(file_id),
         generated_directory_id = COALESCE(VALUES(generated_directory_id), generated_directory_id)`,
        [userId, start, noteId, fileId, directoryId],
      );
    },
  });
}
