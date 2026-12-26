import { runManorV8 } from './manorV8Transaction.js';
import { createReadOnlyPool } from '../util/readOnlyDatabase.js';

const args = process.argv.slice(2);
const confirm = /^--apply=([a-f0-9]{64})$/.exec(args[0])?.[1];
if (args.length > 1 || (args.length && !confirm && args[0] !== '--check')) {
  throw new Error('Usage: node scripts/migrateManorV8.js [--check | --apply=<fingerprint>]');
}
// 本机隔离环境禁止开启远程访问。预检在所有环境都使用只读连接。
if (!confirm && process.env.LIGHTNOTE_LOCAL_TEST !== '1' && process.env.LIGHTNOTE_DATABASE_SCOPE !== 'local') {
  process.env.ALLOW_REMOTE_DATABASE_READS = 'true';
}
const { default: db } = await import('../db/index.js');
try {
  console.log(await runManorV8(confirm ? db : createReadOnlyPool(db), { confirm }));
} catch (error) {
  // SQL 错误可能带整份存档，禁止原样输出。
  console.error(/^MANOR_V8_[A-Z_]+$/.test(error.message) ? error.message : error.code || 'MANOR_V8_FAILED');
  process.exitCode = 1;
} finally {
  await db.end();
}
