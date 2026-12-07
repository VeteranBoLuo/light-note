import pool from '../db/index.js';
import { ensureSupportAlipaySchema } from '../util/supportAlipaySchema.js';

try {
  await ensureSupportAlipaySchema();
} catch (error) {
  console.error('[support-alipay-schema] failed code=%s', error?.code || 'SCHEMA_FAILED');
  process.exitCode = 1;
} finally {
  await pool.end();
}
