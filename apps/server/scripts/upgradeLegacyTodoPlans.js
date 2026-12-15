import pool from '../db/index.js';
import { upgradeLegacyTodoPlans } from '../util/services/legacyTodoUpgradeService.js';

const args = process.argv.slice(2);
try {
  if (args.length > 1 || args.some((arg) => !['--check', '--apply'].includes(arg)))
    throw new Error('TODO_UPGRADE_ARGUMENT_INVALID');
  const result = await upgradeLegacyTodoPlans(pool, { apply: args.includes('--apply') });
  console.log('[todo-upgrade] %s', JSON.stringify(result));
  if (result.scanned !== result.eligible || (args.includes('--check') && result.scanned > 0)) process.exitCode = 1;
} catch (error) {
  console.error('[todo-upgrade] failed code=%s', error.code || 'TODO_UPGRADE_FAILED');
  process.exitCode = 1;
} finally {
  await pool.end();
  process.exit(process.exitCode || 0);
}
