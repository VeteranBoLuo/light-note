import { createHash } from 'node:crypto';
import pool from '../../db/index.js';
import { buildAnnualReport } from '../annualReport/build.js';
import { isReportCard, saveReportBundle } from './reportArchive.js';

// 同一账号和统计截止日下，仅复用内容相同且仍在云空间的海报。
export async function saveAnnualReportArchive({ userId, userRole, year, input, card }) {
  const { dataEnd } = input;
  if (Object.keys(input).some((key) => !['year', 'dataEnd'].includes(key)) || !isReportCard(card, 6 * 1024 * 1024)) {
    throw Object.assign(new Error('请检查年度海报后重试'), { code: 'ANNUAL_INVALID', status: 400 });
  }
  const report = await buildAnnualReport(userId, { year, userRole, tierOnly: true });
  if (report.tier === 'empty' || !dataEnd || report.dataEnd !== dataEnd) {
    throw Object.assign(new Error('统计日期或记录已变化，请重新打开年度报告'), { code: 'ANNUAL_CHANGED', status: 409 });
  }
  const hash = createHash('sha256').update(card).digest();
  const readCurrent = async (db) => {
    const [[file]] = await db.query(
      `SELECT CAST(f.id AS CHAR) AS fileId FROM annual_report_archives a
       JOIN files f ON f.id=a.file_id AND f.create_by=a.user_id AND f.del_flag=0
       WHERE a.user_id=? AND a.data_end=? AND a.poster_hash=? ORDER BY a.file_id DESC LIMIT 1`,
      [userId, dataEnd, hash],
    );
    return file;
  };
  const replay = (file) => (file ? { fileId: file.fileId, replayed: true } : null);
  const existing = await readCurrent(pool);
  if (existing) return replay(existing);
  const { fileId, replayed } = await saveReportBundle({
    userId,
    userRole,
    card,
    readCurrent,
    replay,
    folderName: '年度报告',
    filename: `轻笺年度报告-${report.phase === 'preview' ? dataEnd : year}.png`,
    record: (connection, file) =>
      connection.query(
        'INSERT INTO annual_report_archives (file_id,user_id,data_end,poster_hash) VALUES (?,?,?,?)',
        [file.fileId, userId, dataEnd, hash],
      ),
  });
  return { fileId, replayed };
}
