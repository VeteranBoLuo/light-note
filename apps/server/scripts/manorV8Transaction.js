import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { migrateManorV8 } from '@lightnote/shared/manor-v8-migration';
import { assertLocalTestEnvironment } from '../util/localTestEnvironment.js';

const parse = value => typeof value === 'string' ? JSON.parse(value) : value;

// 本机仅在隔离环境启动、API 尚未监听时自动执行。其他环境须先预检、备份并进入维护。
export async function runManorV8(db, { confirm, bootstrap = false } = {}) {
  if (bootstrap) assertLocalTestEnvironment(process.env);
  const write = bootstrap || Boolean(confirm);
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const lock = write ? ' FOR UPDATE' : '';
    // 与玩法事务的运行模式共享锁互斥，包括维护期间仍可完成的收竿。
    const [[runtime]] = await conn.query('SELECT mode FROM knowledge_manor_runtime WHERE id=1' + lock);
    if (!runtime || (write && !bootstrap && runtime.mode !== 'maintenance')) throw new Error('MANOR_V8_MAINTENANCE_REQUIRED');
    const [rows] = await conn.query('SELECT user_id,revision,state_json FROM knowledge_manors ORDER BY user_id' + lock);
    const [[clock]] = await conn.query('SELECT ROUND(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000) AS ms');
    const at = Number(clock.ms);
    const snapshot = createHash('sha256');
    const changes = [];
    const report = { total: rows.length, pending: 0, water: 0, waterReserve: 0, accelerated: 0, newlyRipe: 0, applied: 0 };
    for (const row of rows) {
      const state = parse(row.state_json);
      const next = migrateManorV8(state, at);
      if (next === state) continue;
      const revision = Number(row.revision);
      if (!Number.isSafeInteger(revision + 1) || revision < 0 || Object.hasOwn(state, 'wallet')) throw new Error('MANOR_V8_INVALID_SAVE');
      snapshot.update(JSON.stringify([row.user_id, revision, state]));
      report.pending++;
      report.water += next.water - state.water + (next.waterReserve ?? 0);
      report.waterReserve += next.waterReserve ?? 0;
      const now = Math.max(state.now, (at - state.clockOrigin) / 3600000);
      for (const [i, p] of next.plots.entries()) {
        if (p.next < state.plots[i].next) {
          report.accelerated++;
          if (p.next <= now) report.newlyRipe++;
        }
      }
      changes.push({ user: row.user_id, revision, next });
    }
    const fingerprint = snapshot.digest('hex');
    if (!write || !changes.length) {
      await conn.rollback();
      return { ...report, fingerprint };
    }
    if (!bootstrap && confirm !== fingerprint) throw new Error('MANOR_V8_SNAPSHOT_CHANGED');
    for (const { user, revision, next } of changes) {
      // 保留最后游玩时间，避免迁移触发活跃统计和晚间提醒。
      const [result] = await conn.query(`UPDATE knowledge_manors SET state_json=?,revision=revision+1,updated_at=updated_at
        WHERE user_id=? AND revision=?`, [JSON.stringify(next), user, revision]);
      if (result.affectedRows !== 1) throw new Error('MANOR_V8_REVISION_CONFLICT');
      const [[saved]] = await conn.query('SELECT revision,state_json FROM knowledge_manors WHERE user_id=?', [user]);
      if (Number(saved?.revision) !== revision + 1 || !isDeepStrictEqual(parse(saved.state_json), next)) {
        throw new Error('MANOR_V8_VERIFY_FAILED');
      }
      report.applied++;
    }
    await conn.commit();
    return report;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
