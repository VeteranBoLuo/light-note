import { readFile } from 'node:fs/promises';
import { ensureAiLevelGiftSchema } from '../util/aiLevelGiftSchema.js';
import { AI_BONUS_WALLET_TABLE_SQL } from '../util/aiBonusWalletSchema.js';

// 仅供隔离 MySQL 测试。复用等级赠礼、日额度、钱包与统一执行账本的同一组迁移。
export async function installAiAccountingSchema(db) {
  await db.query(`CREATE TABLE user (
      id varchar(64) CHARACTER SET utf8 COLLATE utf8_general_ci PRIMARY KEY,
      alias varchar(64) DEFAULT NULL,role varchar(16) NOT NULL DEFAULT 'user', del_flag varchar(1) NOT NULL DEFAULT '0',
      create_time datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, preferences JSON
    ) ENGINE=InnoDB`);
  for (const name of [
    '20260508_user_sessions.sql',
    '20260708_growth.sql',
    '20260708_ai_token_usage.sql',
    '20260719_ai_quota_hardening.sql',
    '20260823_ai_execution_ledger.sql',
    '20260825_ai_execution_rule_versions_and_lease.sql',
    '20260909_ai_cost_unknown.sql',
  ]) {
    await db.query(await readFile(new URL('../migrations/' + name, import.meta.url), 'utf8'));
  }
  await db.query('ALTER TABLE user_growth ADD ai_bonus_tokens bigint unsigned NOT NULL DEFAULT 0');
  await db.query(
    'ALTER TABLE ai_executions ADD input_diagnostics_json JSON NULL, ADD organize_run_id char(36) CHARACTER SET ascii COLLATE ascii_bin NULL, ADD organize_item_id char(36) CHARACTER SET ascii COLLATE ascii_bin NULL',
  );
  await db.query(
    'CREATE TABLE organize_suggestion_runs (id char(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY, user_id varchar(128), status varchar(32)) ENGINE=InnoDB',
  );
  await db.query(
    "ALTER TABLE ai_provider_spans ADD billing_scope varchar(16) NOT NULL DEFAULT 'user', ADD trigger_code varchar(64) NULL, ADD sequence_no int DEFAULT 0, ADD estimated_tokens bigint DEFAULT 0",
  );
  await db.query(`CREATE TABLE security_account_restrictions (
      id bigint AUTO_INCREMENT PRIMARY KEY, user_id varchar(64), restriction_type varchar(32),
      status varchar(16), expires_at datetime NULL, scope_json JSON, reason varchar(500), created_by varchar(64),
      created_at datetime DEFAULT CURRENT_TIMESTAMP, KEY idx_active(user_id,status)
    ) ENGINE=InnoDB`);
  await db.query(
    `CREATE TABLE security_policy_audit (id bigint AUTO_INCREMENT PRIMARY KEY, policy_type varchar(40), policy_id bigint, action varchar(32), policy_version int, operator_id varchar(64), reason varchar(500), snapshot_json JSON)`,
  );
  await db.query(
    `CREATE TABLE api_logs (id varchar(64) PRIMARY KEY, user_id varchar(64), url varchar(255), method varchar(16), ip varchar(255), del_flag int DEFAULT 0, request_time datetime DEFAULT CURRENT_TIMESTAMP)`,
  );
  for (const sql of AI_BONUS_WALLET_TABLE_SQL) await db.query(sql);
  await ensureAiLevelGiftSchema(db);
}
