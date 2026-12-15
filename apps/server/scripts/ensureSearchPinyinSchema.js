import pool from '../db/index.js';
import { migrateSearchPinyin } from '../util/searchPinyinSchema.js';

try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--rebuild')) {
    throw new Error('Invalid migration option. Use check:release for read-only verification.');
  }
  await migrateSearchPinyin(pool, { rebuild: args[0] === '--rebuild' });
} finally {
  await pool.end();
}
