// 隔离 MySQL 专用子进程。在两个断点直接退出，跳过执行器 finally 和正常关库路径。
import { mock } from 'node:test';
import mysql from 'mysql2/promise';

const [database, point] = process.argv.slice(2);
const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
if (
  process.env.NODE_ENV !== 'test' ||
  !/^ai_level_gifts_[0-9a-f]{32}$/.test(database) ||
  !/^\/(?:private\/)?tmp\//.test(socketPath) ||
  !['beforeLink', 'afterCommit'].includes(point)
) {
  throw Error('Isolated fixture required');
}
const { default: pool } = await import('../db/index.js');
const { defaultAiExecutionPersistence: persistence } = await import('../util/aiExecution/persistence.js');
const { runAiExecution, ensureAiExecutionQuotaReservation } = await import('../util/aiExecution/service.js');
const now = Date.now() - 2 * 86400000;
mock.timers.enable({ apis: ['Date'], now });
const db = mysql.createPool({ socketPath, database, user: 'root', timezone: 'Z' });
const [[server]] = await db.query('SELECT @@global.skip_networking AS isolated');
if (Number(server.isolated) !== 1) throw Error('Isolated server required');
pool.query = db.query.bind(db);
pool.getConnection = async () => {
  const conn = await db.getConnection();
  await conn.query("SET SESSION time_zone = '+00:00', timestamp = ?", [Math.floor(now / 1000)]);
  return conn;
};
const request = { user: { role: 'user', id: 'gift-user' } };
await runAiExecution(
  {
    request,
    reservationTokens: 5000,
    persistence: {
      ...persistence,
      async updateAiExecutionReservation(execution, conn, key) {
        if (point === 'beforeLink') {
          const [[row]] = await conn.query('SELECT status FROM ai_token_reservations WHERE reservation_key=?', [key]);
          if (row?.status === 'reserved') process.exit(71);
          throw Error('Missing pre-commit reservation');
        }
        return persistence.updateAiExecutionReservation(execution, conn, key);
      },
    },
  },
  async () => {
    const handle = await ensureAiExecutionQuotaReservation();
    if (point === 'afterCommit' && handle.reserved === 5000) process.exit(72);
    throw Error('Unexpected checkpoint');
  },
);
