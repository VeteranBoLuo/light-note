import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pool from '../db/index.js';
import { hasUnsupportedPendingAiBilling } from '../util/aiExecution/policy.js';
import { knowledgeManorSchemaReady } from '../util/services/knowledgeManorSchema.js';
import { knowledgeManorAdminSchemaReady } from '../util/services/knowledgeManorAdminSchema.js';
import { assertHuaweiPushInstallationSchema } from '../util/huaweiPushInstallationSchema.js';
import { assertLeaderboardReady } from '../util/services/leaderboardSettlement.js';
import { pendingPinyinTables } from '../util/searchPinyinSchema.js';
import { openOwnerToken, sealOwnerToken } from '../util/noteShareOwnerToken.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const assertionPath = path.resolve(scriptDir, '../migrations/schema-assertions.sql');

function splitStatements(source) {
  return source
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

let failed = false;
try {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--release')) throw new Error('INVALID_CHECK_ARGUMENTS');
  const source = await readFile(assertionPath, 'utf8');
  if (process.env.HUAWEI_PUSH_INSTALLATION_V2_ENABLED === 'true') await assertHuaweiPushInstallationSchema(pool);
  if ((process.env.KNOWLEDGE_MANOR_ENABLED === 'true' || process.env.POINTS_LEADERBOARD_OPEN_WEEK) && (!(await knowledgeManorSchemaReady(pool)) || !(await knowledgeManorAdminSchemaReady(pool)))) {
    throw new Error('KNOWLEDGE_MANOR_SCHEMA_MISSING');
  }
  await assertLeaderboardReady(pool);
  const statements = splitStatements(source);
  for (const statement of statements) {
    if (!/^SELECT\b/i.test(statement)) {
      throw new Error('SCHEMA_ASSERTION_MUST_BE_READ_ONLY');
    }
    let rows;
    try {
      [rows] = await pool.query(statement);
    } catch (error) {
      if (error?.code !== 'ER_NO_SUCH_TABLE') throw error;
      failed = true;
      console.error('[schema-check] missing_table: %s', String(error?.sqlMessage || error?.message || 'unknown'));
      continue;
    }
    if (!Array.isArray(rows) || rows.length === 0) continue;
    failed = true;
    for (const row of rows) {
      console.error('[schema-check] %s: %s', row.check_name || 'failed', row.detail || JSON.stringify(row));
    }
  }
  if (failed) {
    console.error('[schema-check] failed: apply pending migrations before release');
    process.exitCode = 1;
  } else {
    console.log('[schema-check] all assertions passed');
    if (args[0] === '--release') {
      if (process.env.KNOWLEDGE_MANOR_ENABLED === 'true') {
        const { MANOR_VERSION } = await import('@lightnote/shared/manor');
        const [pendingManors] = await pool.query(
          "SELECT 1 FROM knowledge_manors WHERE NOT (BINARY JSON_UNQUOTE(JSON_EXTRACT(state_json, '$.version')) <=> ?) LIMIT 1",
          [MANOR_VERSION],
        );
        if (pendingManors.length) {
          console.error('[release-check] incompatible manor saves, check scripts/migrateManorV8.js before release');
          process.exitCode = 1;
        }
      }
      if (await hasUnsupportedPendingAiBilling(pool)) {
        console.error('[release-check] unsupported pending AI billing, reconcile with the original version first');
        process.exitCode = 1;
      }
      const pending = await pendingPinyinTables(pool);
      if (pending.length) {
        console.error('[release-check] pending search pinyin: %s', pending.join(', '));
        process.exitCode = 1;
      }
      const todo = spawnSync(process.execPath, [path.join(scriptDir, 'upgradeLegacyTodoPlans.js'), '--check'], {
        stdio: 'inherit',
      });
      if (todo.status !== 0) {
        console.error('[release-check] legacy todo check failed');
        process.exitCode = 1;
      }
      const sealed = sealOwnerToken('check', 'probe');
      if (openOwnerToken('check', sealed) !== 'probe') throw new Error('NOTE_SHARE_RECOVERY_CHECK_FAILED');
      if (!process.exitCode) console.log('[release-check] search pinyin, legacy todos and share key verified');
    }
  }
} catch (error) {
  console.error('[schema-check] could not complete code=%s', String(error?.code || error?.message || 'UNKNOWN'));
  process.exitCode = 1;
} finally {
  await pool.end();
}
