import { readFile } from 'node:fs/promises';
import pool from '../db/index.js';
import { localSqlStatements } from '../util/localSqlStatements.js';

try {
  const conn = await pool.getConnection();
  try {
    for (const filename of [
      '20261116_points_leaderboard.sql',
      '20261116_points_leaderboard_freeze_lock.sql',
      '20261202_leaderboard_monthly_storage_reward.sql',
    ]) {
      const sql = await readFile(new URL('../migrations/' + filename, import.meta.url), 'utf8');
      for (const statement of localSqlStatements(sql)) await conn.query(statement);
    }
  } finally {
    conn.release();
  }
  console.log('Points leaderboard schema installed.');
} catch (error) {
  console.error('LEADERBOARD_MIGRATION_FAILED code=%s', error?.code || 'UNKNOWN');
  process.exitCode = 1;
} finally {
  await pool.end();
}
