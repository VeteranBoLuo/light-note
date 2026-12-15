import pool from '../db/index.js';
import { ensureCommunityDirectSchema } from '../util/communityChatSchema.js';

try {
  await ensureCommunityDirectSchema();
  console.log('[community-direct-schema] ready');
} catch (error) {
  console.error('[community-direct-schema] failed code=%s', error?.code || 'SCHEMA_FAILED');
  process.exitCode = 1;
} finally {
  await pool.end();
}
