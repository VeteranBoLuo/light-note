import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import pool from '../db/index.js';
import { assertLocalTestEnvironment } from '../util/localTestEnvironment.js';
import { hashPassword } from '../util/password.js';
import { localSqlStatements } from '../util/localSqlStatements.js';

assertLocalTestEnvironment(process.env);
const stateDir = process.env.LIGHTNOTE_LOCAL_TEST_DIR;
// 仅补齐仓库空库基线与本机结构快照之间的历史差异。快照和已有库不重放这些历史回填。
const baselineMigrations = [
  '20260715_todo_action_center.sql', '20260715_todo_reminder_schedule.sql',
  '20260730_todo_productivity.sql', '20260731_todo_resource_refs.sql',
  '20260806_todo_plan_v2.sql', '20260807_todo_single_task_schedule.sql',
  '20260715_bookmark_icon_refresh.sql', '20260724_bookmark_icon_jobs.sql', '20260724_bookmark_icon_jobs_finished_at.sql',
  '20260717_note_templates.sql', '20260717_note_template_title_and_image_refs.sql',
  '20260722_note_resource_refs.sql', '20260808_note_template_management.sql',
  '20260719_ai_assistant_workspace.sql', '20260719_ai_change_set_retry.sql',
  '20260719_ai_content_generation_hardening.sql', '20260719_ai_document_coverage_metadata.sql',
  '20260719_ai_owner_retention_lineage.sql', '20260719_ai_owner_retention_hardening.sql',
  '20260719_ai_product_events.sql', '20260730_ai_conversation_sidebar.sql', '20260803_ai_evaluation_runs.sql',
  '20260806_operation_logs_system.sql', '20260808_admin_user_remarks.sql',
  '20260809_admin_product_insights_indexes.sql', '20260809_ai_feedback_triage_and_api_log_trace.sql',
  '20260821_agent_runtime_state.sql', '20260921_data_export.sql',
  '20260923_collection_forms.sql', '20260924_collection_submission_identity.sql',
  '20261012_extraction_workbench.sql', '20261015_admin_async_job_archives.sql',
  '20260726_email_delivery_logs.sql', '20261028_signup_source_survey.sql',
];
const migrations = [
  '20260708_growth.sql', '20260708_ai_token_usage.sql', '20260719_ai_quota_hardening.sql',
  '20260823_ai_execution_ledger.sql', '20260824_ai_usage_actor_index.sql',
  '20260825_ai_execution_rule_versions_and_lease.sql', '20260825_ai_provider_span_explainability.sql',
  '20260923_ai_execution_input_diagnostics.sql',
  '20261030_infra_alerts.sql', '20261030_infra_alert_silences.sql',
  '20261106_ai_level_gifts.sql',
  '20261106_ai_gift_risk_facts.sql',
  '20260715_resource_inbox.sql', '20260831_organize_center_v2.sql',
  '20260905_organize_suggestion_runs.sql', '20260905_organize_ai_group.sql',
  '20260906_organize_usage_groups.sql', '20260906_organize_run_lifecycle.sql',
  '20260911_organize_processing_jobs.sql',
  '20261223_bookmark_health_reasons.sql',
  '20261102_cloud_multipart_uploads.sql',
  '20260909_image_preview_metadata.sql', '20260909_organize_file_evidence.sql',
  '20260909_note_import_tasks.sql', '20260909_note_import_progress.sql', '20260909_visitor_examples.sql',
  '20261226_note_import_library.sql',
  '20260821_cloud_folder_tree.sql', '20260908_user_activity.sql', '20260914_resource_reuse.sql',
  '20260813_points_economy_c4.sql', '20260826_points_economy_c5_storage_limits.sql',
  '20261125_points_economy_c12_shop_purchase_count.sql',
  '20260814_points_earning_c5.sql', '20260825_ai_bonus_wallet_and_afdian_rewards.sql',
  '20261105_update_logs_product_version.sql',
  '20261107_afdian_fixed_products.sql',
  '20261207_support_checkout_resume_tokens.sql',
  '20261207_support_alipay_checkouts.sql',
  '20261113_todo_reminder_pauses.sql',
  '20261116_points_leaderboard.sql',
  '20261116_points_leaderboard_freeze_lock.sql',
  '20261202_leaderboard_monthly_storage_reward.sql',
  '20261124_community_comment_resources.sql',
  '20261229_community_public_references.sql',
  '20261129_xls_workbook_preview.sql',
  '20261129_agent_access_grants.sql',
  '20261129_agent_folder_creations.sql',
  '20261129_tag_name_utf8mb4.sql',
  '20261203_bookmark_tag_hierarchy.sql',
  '20261130_agent_todo_trash.sql',
  '20261130_web_todo_trash.sql',
  '20261130_agent_permanent_grants.sql',
  '20261130_agent_grant_display_name.sql',
  '20261130_agent_reusable_setup.sql',
  '20261203_api_log_mcp_route_index.sql',
  '20261130_community_post_pinning.sql',
  '20261216_community_html_posts.sql',
  '20261203_community_chat_expired_previews.sql',
  '20261204_community_direct_messages.sql',
  '20261207_community_direct_conversation_preferences.sql',
  '20261207_community_direct_stickers.sql',
  '20261207_community_direct_message_actions.sql',
  '20261207_community_chat_message_batches.sql',
  '20261215_community_direct_recall.sql',
  '20261222_community_direct_deletion_sync.sql',
  '20261208_lifetime_membership.sql',
  '20261210_membership_chat_bubble.sql',
  '20261228_chat_bubble_selection.sql',
  '20261215_todo_member_recovery.sql',
  '20261224_membership_auto_check.sql',
  '20261230_membership_services.sql',
  '20261230_membership_history.sql',
  '20261230_membership_budget.sql',
  '20261210_note_share_owner_copy.sql',
  '20261211_weekly_report_archives.sql',
  '20261222_weekly_report_previous_cards.sql',
  '20261215_annual_report_archives.sql',
  '20261216_ai_capability_controls.sql',
  '20261216_ai_help_daily.sql',
  '20261216_bookmark_create_receipts.sql',
  '20261211_weekly_report_archive_help.sql',
];
const ensureModules = [
  ['security/index.js', 'ensureSecurityTables'], ['notification.js', 'ensureNotificationTable'],
  ['points.js', 'ensurePointsSchema'], ['aiBonusWalletSchema.js', 'ensureAiBonusWalletSchema'], ['aiLevelGiftSchema.js', 'ensureAiLevelGiftSchema'],
  ['growthTaskSchema.js', 'ensureGrowthTaskSchema'], ['growthCenterSchema.js', 'ensureGrowthCenterSchema'],
  ['dailyReviewSchema.js', 'ensureDailyReviewSchema'], ['aiDocumentSchema.js', 'ensureAiDocumentSchema'],
  ['toolboxSchema.js', 'ensureToolboxSchema'], ['dailyBriefSchema.js', 'ensureDailyBriefSchema'],
  ['noteTreeSchema.js', 'ensureNoteTreeSchema'], ['bookmarkArchiveJobs.js', 'ensureBookmarkArchiveSchema'],
  ['organizeSchema.js', 'ensureOrganizeSchema'], ['featureRequestSchema.js', 'ensureFeatureRequestTables'],
  ['filePreviewSchema.js', 'ensureFilePreviewSchema'], ['resourceGovernanceSchema.js', 'ensureResourceGovernanceSchema'],
  ['communityChatSchema.js', 'ensureCommunityChatSchema'], ['communityFeed/schema.js', 'ensureCommunityFeedSchema'],
  ['afdianSupportSchema.js', 'ensureAfdianSupportSchema'], ['afdianSupportRewardSchema.js', 'ensureAfdianSupportRewardSchema'],
  ['afdianSupportPackageSchema.js', 'ensureAfdianSupportPackageSchema'],
  ['lifetimeMembership.js', 'ensureMembershipSchema'],
  ['supportAlipaySchema.js', 'ensureSupportAlipaySchema'],
  ['todoWorkspaceSchema.js', 'ensureTodoWorkspaceSchema'],
];
async function applySql(source) {
  const connection = await pool.getConnection();
  try {
    for (const statement of localSqlStatements(source)) await connection.query(statement);
  } finally { connection.release(); }
}
try {
  let fromBaseline = false;
  const [tables] = await pool.query('SHOW TABLES');
  if (!tables.length) {
    let source;
    try { source = await fs.readFile(path.join(stateDir, 'schema.sql'), 'utf8'); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      fromBaseline = true;
      source = await fs.readFile(new URL('../tag_db.sql', import.meta.url), 'utf8');
      // 仓库基线只取结构，排除已退役的旧标签关系表和历史种子数据。
      source = source.split(/;\s*(?:\r?\n|$)/)
        .filter(sql => /^\s*(?:--[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*(?:SET\b|CREATE TABLE\b)/i.test(sql))
        .filter(sql => !/CREATE TABLE (?:IF NOT EXISTS )?`?tag_relations\b/i.test(sql))
        .join(';\n') + ';\n';
    }
    await applySql(source);
    console.log('[local-bootstrap] installed empty schema; no production rows imported');
  }
  await (await import('../util/aiDocumentSchema.js')).ensureAiDocumentSchema();
  await pool.query('CREATE TABLE IF NOT EXISTS local_test_migrations (name VARCHAR(191) NOT NULL PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
  // 标记保留到所有前置迁移完成，意外中断后可按原顺序续跑。
  const baselineKey = 'bootstrap_from_tag_db';
  if (fromBaseline) await pool.query('INSERT INTO local_test_migrations (name) VALUES (?)', [baselineKey]);
  const [baseline] = await pool.query('SELECT name FROM local_test_migrations WHERE name=?', [baselineKey]);
  if (baseline.length) {
    await applySql(await fs.readFile(new URL('./localTestBaseline.sql', import.meta.url), 'utf8'));
    await (await import('../util/notification.js')).ensureNotificationTable();
  }
  // 成本与采集奖励索引依赖常规迁移中的供应商用量表和 C5 积分流水。
  const files = baseline.length
    ? [...baselineMigrations, ...migrations, '20260901_ai_operations_center.sql', '20260909_ai_cost_unknown.sql', '20261019_collection_member_rewards.sql']
    : migrations;
  for (const file of files) {
    const [applied] = await pool.query('SELECT name FROM local_test_migrations WHERE name=?', [file]);
    if (applied.length) continue;
    console.log('[local-bootstrap] applying %s', file);
    if (file === '20260814_points_earning_c5.sql') await (await import('../util/growthCenterSchema.js')).ensureGrowthCenterSchema();
    if (file === '20260905_organize_ai_group.sql') await (await import('../util/organizeSchema.js')).ensureOrganizeSchema();
    if (file === '20261107_afdian_fixed_products.sql') await (await import('../util/afdianSupportSchema.js')).ensureAfdianSupportSchema();
    if (file === '20261229_community_public_references.sql') await applySql(await fs.readFile(new URL('../migrations/20260915_community_resources.sql', import.meta.url), 'utf8'));
    if (file === '20261130_community_post_pinning.sql') await applySql(await fs.readFile(new URL('../migrations/20260914_community_feed.sql', import.meta.url), 'utf8'));
    if (file === '20261204_community_direct_messages.sql') await (await import('../util/communityChatSchema.js')).ensureCommunityChatSchema();
    await applySql(await fs.readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
    await pool.query('INSERT INTO local_test_migrations (name) VALUES (?)', [file]);
    if (file === '20260708_growth.sql') {
      await (await import('../util/points.js')).ensurePointsSchema();
      const [[notice]] = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='user_growth' AND column_name='last_notified_level'");
      if (!notice) await applySql(await fs.readFile(new URL('../migrations/20260708_growth_notice.sql', import.meta.url), 'utf8'));
    }
  }
  if (baseline.length) {
    await (await import('../util/services/accountEmailHealthSchema.js')).migrateAccountEmailHealthSchema(pool);
    await pool.query('UPDATE local_test_migrations SET name=? WHERE name=?', ['tag_db_baseline_ready', baselineKey]);
  }
  for (const [file, name] of ensureModules) {
    const module = await import(`../util/${file}`);
    await module[name]();
  }
  // C8 积分获取要求先固化既有成就的奖励快照（线上在维护窗口显式执行）。本机缺标记时补做一次：
  // 准备函数要求「C8 尚未配置」，因此在本进程内临时移除 C8 开关后执行，结束后恢复。
  const { POINTS_EARNING_C8_SNAPSHOT_MARKER } = await import('../util/pointsEarningPolicy.js');
  const c8Keys = ['POINTS_EARNING_C8_ENABLED', 'POINTS_EARNING_C8_EFFECTIVE_DAY', 'POINTS_EARNING_C8_EFFECTIVE_WEEK'];
  const [c8Snapshot] = await pool.query('SELECT 1 FROM points_economy_migration_state WHERE migration_key=? LIMIT 1', [POINTS_EARNING_C8_SNAPSHOT_MARKER]);
  if (!c8Snapshot.length && c8Keys.some(key => process.env[key])) {
    const saved = Object.fromEntries(c8Keys.map(key => [key, process.env[key]]));
    for (const key of c8Keys) delete process.env[key];
    try {
      const { preparePointsEarningC8 } = await import('../util/pointsEarningC8Preparation.js');
      console.log('[local-bootstrap] points C8 snapshot %s', JSON.stringify(await preparePointsEarningC8({ apply: true })));
    } finally {
      for (const [key, value] of Object.entries(saved)) if (value !== undefined) process.env[key] = value;
    }
  }
  await (await import('../util/services/knowledgeManorSchema.js')).migrateKnowledgeManorSchema(pool);
  await (await import('../util/services/knowledgeManorAdminSchema.js')).migrateKnowledgeManorAdminSchema(pool);
  const { runManorV8 } = await import('./manorV8Transaction.js');
  const manor = await runManorV8(pool, { bootstrap: true });
  console.log('[manor-v8] 本地升级', manor.applied, '份，补水', manor.water, '滴');
  await (await import('../util/huaweiPushDeliverySchema.js')).ensureHuaweiPushDeliverySchema(pool);
  await (await import('../util/publicResources/schema.js')).migratePublicResourceSchema(pool);
  const saveHistory = '20261228_public_resource_save_history';
  const [saveHistoryApplied] = await pool.query('SELECT name FROM local_test_migrations WHERE name=?', [saveHistory]);
  if (!saveHistoryApplied.length) {
    const { backfillPublicResourceSaves } = await import('../util/publicResources/saveHistory.js');
    const result = await backfillPublicResourceSaves(pool, { apply: true });
    await pool.query('INSERT INTO local_test_migrations (name) VALUES (?)', [saveHistory]);
    console.log('[local-bootstrap] public resource save history %s', JSON.stringify(result));
  }
  const dailySaves = '20261229_daily_public_resource_notifications';
  const [dailySavesApplied] = await pool.query('SELECT name FROM local_test_migrations WHERE name=?', [dailySaves]);
  if (!dailySavesApplied.length) {
    const { mergeLegacySaveNotifications } = await import('../util/publicResources/saveHistory.js');
    const result = await mergeLegacySaveNotifications(pool);
    await pool.query('INSERT INTO local_test_migrations (name) VALUES (?)', [dailySaves]);
    console.log('[local-bootstrap] daily save notifications %s', JSON.stringify(result));
  }
  await (await import('../util/bookmarkIconRuntimeCheck.js')).assertBookmarkIconWorkerRuntime();
  await (await import('../util/searchPinyinSchema.js')).migrateSearchPinyin(pool);
  const accountsFile = path.join(stateDir, 'accounts.json');
  let accounts;
  try { accounts = JSON.parse(await fs.readFile(accountsFile, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    accounts = ['root', 'test', 'user', 'visitor'].map(role => ({ id: randomUUID(), role, email: `${role}@lightnote.test`, password: randomBytes(12).toString('base64url') }));
    await fs.writeFile(accountsFile, JSON.stringify(accounts, null, 2), { mode: 0o600, flag: 'wx' });
  }
  const { seedNewUserWorkspaceData, seedNewUserCloudFile } = await import('../util/services/newUserSeedService.js');
  const { ensureCommunityChatIdentity } = await import('../util/services/communityChatIdentityService.js');
  for (const account of accounts) {
    const [rows] = await pool.query('SELECT id FROM user WHERE email=?', [account.email]);
    if (rows.length) continue;
    await pool.query('INSERT INTO user (id,email,password,password_method,login_password_set,role,alias,preferences) VALUES (?,?,?,\'scrypt\',1,?,?,?)', [account.id, account.email, await hashPassword(account.password), account.role, `本地${account.role}`, JSON.stringify({ lang: 'zh-CN' })]);
    await ensureCommunityChatIdentity({ userId: account.id });
    const seed = await seedNewUserWorkspaceData({ userId: account.id, siteUrl: process.env.SITE_URL });
    await seedNewUserCloudFile({ userId: account.id, folderId: seed.folderId, siteUrl: process.env.SITE_URL });
    console.log('[local-bootstrap] seeded role=%s', account.role);
  }
  const todoPlanUpgrade = '20261215_legacy_todo_plans_v2';
  const [todoPlanUpgradeApplied] = await pool.query('SELECT name FROM local_test_migrations WHERE name=?', [todoPlanUpgrade]);
  if (!todoPlanUpgradeApplied.length) {
    const { upgradeLegacyTodoPlans } = await import('../util/services/legacyTodoUpgradeService.js');
    const result = await upgradeLegacyTodoPlans(pool, { apply: true });
    await pool.query('INSERT INTO local_test_migrations (name) VALUES (?)', [todoPlanUpgrade]);
    console.log('[local-bootstrap] todo plan upgrade %s', JSON.stringify(result));
  }
  try {
    const { localHelpEntries, syncLocalHelpKnowledge } = await import('./localTestKnowledge.js');
    console.log('[local-bootstrap] help articles %s', JSON.stringify(await syncLocalHelpKnowledge(await localHelpEntries(process.env.SITE_URL))));
  } catch (error) {
    // 帮助没更新不影响其他功能验收，留下原因后继续启动。
    console.error('[local-bootstrap] help articles failed code=%s', error?.code || error?.message);
  }
  console.log('[local-bootstrap] ready; credentials remain in .local-test/accounts.json');
} catch (error) {
  console.error('[local-bootstrap] failed code=%s', error?.code || 'BOOTSTRAP_FAILED');
  process.exitCode = 1;
} finally {
  await pool.end();
  // 导入的领域服务可能持有 Redis；一次性脚本必须明确结束。
  process.exit(process.exitCode || 0);
}
