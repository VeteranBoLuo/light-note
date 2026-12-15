import pool from '../db/index.js';
import { ensureMembershipSchema } from '../util/lifetimeMembership.js';
import { ensureGrowthTimezoneSchema } from '../util/growthCenterSchema.js';

try {
  await ensureMembershipSchema();
  await ensureGrowthTimezoneSchema();
} catch (error) {
  console.error('[membership-schema] failed code=%s', error?.code || 'SCHEMA_FAILED');
  process.exitCode = 1;
} finally {
  await pool.end();
}
