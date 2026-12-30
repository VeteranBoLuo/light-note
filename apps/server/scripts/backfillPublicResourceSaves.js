import pool from '../db/index.js';
import { backfillPublicResourceSaves } from '../util/publicResources/saveHistory.js';

try {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--apply')) throw new Error('Invalid migration option');
  const apply = args[0] === '--apply';
  const counts = await backfillPublicResourceSaves(pool, { apply });
  console.log('[public-resource-saves]', apply ? 'applied' : 'dry-run', counts);
} catch (error) {
  console.error('[public-resource-saves] failed', error.code || 'CHECK_ARGUMENTS_AND_SCHEMA');
  process.exitCode = 1;
} finally {
  await pool.end();
}
