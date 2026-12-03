import pool from '../db/index.js';
import { ensureCommunityChatExpiredPreviewSchema } from '../util/communityChatSchema.js';

try {
  await ensureCommunityChatExpiredPreviewSchema();
  console.log('[community-chat-preview-schema] ready');
} catch (error) {
  console.error('[community-chat-preview-schema] failed code=%s', error?.code || 'SCHEMA_FAILED');
  process.exitCode = 1;
} finally {
  await pool.end();
}
