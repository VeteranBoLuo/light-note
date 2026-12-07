import pool from '../db/index.js';
import { ensureAfdianCheckoutResumeSchema } from '../util/afdianSupportPackageSchema.js';

try {
  await ensureAfdianCheckoutResumeSchema();
} catch (error) {
  console.error('[afdian-checkout-resume-schema] failed code=%s', error?.code || 'SCHEMA_FAILED');
  process.exitCode = 1;
} finally {
  await pool.end();
}
