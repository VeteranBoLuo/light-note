import { readFile } from 'node:fs/promises';
import pool from '../db/index.js';

export async function ensureSupportAlipaySchema({ db = pool } = {}) {
  const sql = await readFile(new URL('../migrations/20261207_support_alipay_checkouts.sql', import.meta.url), 'utf8');
  await db.query(sql);
  // Upgrade existing sandbox/merchant installations as well as fresh databases.
  const [columns] = await db.query('SHOW COLUMNS FROM support_alipay_checkouts');
  const additions = [];
  if (!columns.some((column) => column.Field === 'next_reconcile_at')) {
    additions.push('ADD next_reconcile_at datetime NULL DEFAULT CURRENT_TIMESTAMP');
  }
  if (!columns.some((column) => column.Field === 'paid_notify_at')) {
    additions.push('ADD paid_notify_at datetime DEFAULT NULL');
  }
  const [indexes] = await db.query("SHOW INDEX FROM support_alipay_checkouts WHERE Key_name = 'idx_support_alipay_due'");
  if (!indexes.length) additions.push('ADD INDEX idx_support_alipay_due (environment, app_id, seller_id, next_reconcile_at)');
  if (additions.length) {
    try {
      await db.query('ALTER TABLE support_alipay_checkouts ' + additions.join(', '));
    } catch (error) {
      if (!['ER_DUP_FIELDNAME', 'ER_DUP_KEYNAME'].includes(error.code)) throw error;
      await ensureSupportAlipaySchema({ db });
    }
  }
}
