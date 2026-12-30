-- AI 工作区迁移 schema 断言（改编自运行手册 §7）。
-- 约定:每个查询"有输出=失败"。全部无输出 = 全部通过。针对当前连接的库(DATABASE())。

-- 1) 缺失表（期望 0 行）
SELECT '[1] missing_table' AS check_name, expected.t AS detail FROM (
  SELECT 'ai_conversations' t UNION ALL SELECT 'ai_messages' UNION ALL SELECT 'ai_message_sources'
  UNION ALL SELECT 'ai_message_evidence' UNION ALL SELECT 'ai_feedback' UNION ALL SELECT 'ai_content_chunks'
  UNION ALL SELECT 'ai_content_generations' UNION ALL SELECT 'ai_change_sets' UNION ALL SELECT 'ai_change_items'
  UNION ALL SELECT 'ai_memories' UNION ALL SELECT 'ai_response_events'
  UNION ALL SELECT 'ai_product_events' UNION ALL SELECT 'ai_token_reservations'
  UNION ALL SELECT 'ai_executions' UNION ALL SELECT 'ai_provider_spans'
  UNION ALL SELECT 'ai_help_daily'
  UNION ALL SELECT 'ai_capability_revisions'
  UNION ALL SELECT 'ai_skill_threads' UNION ALL SELECT 'ai_skill_turns'
  UNION ALL SELECT 'bookmark_create_receipts'
  UNION ALL SELECT 'ai_evaluation_runs'
  UNION ALL SELECT 'ai_agent_conversation_state' UNION ALL SELECT 'ai_agent_run'
  UNION ALL SELECT 'ai_agent_source_set' UNION ALL SELECT 'ai_agent_result_set'
  UNION ALL SELECT 'ai_agent_artifact_version'
) expected
LEFT JOIN information_schema.tables a ON a.table_schema=DATABASE() AND a.table_name=expected.t
WHERE a.table_name IS NULL;

-- 能力修订、帮助统计与书签回执依赖精确的唯一键。仅检查同名索引无法发现漏列或普通索引。
SELECT 'shared_ai_key' AS check_name, CONCAT(required_keys.tn,'.',required_keys.ix) AS detail
FROM (
  SELECT 'bookmark_create_receipts' tn,'PRIMARY' ix,'operation_hash' cols
  UNION ALL SELECT 'ai_help_daily','PRIMARY','stat_day,article_id,version_hash'
  UNION ALL SELECT 'ai_capability_revisions','PRIMARY','revision'
  UNION ALL SELECT 'ai_capability_revisions','uk_capability_operation','operation_id'
) required_keys
LEFT JOIN information_schema.statistics s
  ON s.table_schema=DATABASE() AND s.table_name=required_keys.tn AND s.index_name=required_keys.ix
GROUP BY required_keys.tn,required_keys.ix,required_keys.cols
HAVING COUNT(s.index_name)=0 OR MAX(s.non_unique)<>0 OR COUNT(s.sub_part)>0
    OR GROUP_CONCAT(s.column_name ORDER BY s.seq_in_index)<>required_keys.cols;

SELECT 'shared_ai_columns' AS check_name, expected.tn AS detail
FROM (
  SELECT 'ai_help_daily' tn,'stat_day,article_id,version_hash,questions,hits,citations' cols
  UNION ALL SELECT 'ai_capability_revisions','revision,settings,operation_id,operator_id,request_hash,reason,target,created_at'
  UNION ALL SELECT 'bookmark_create_receipts','operation_hash,user_id,request_hash,bookmark_id,is_duplicate,created_at'
) expected
LEFT JOIN information_schema.columns c ON c.table_schema=DATABASE() AND c.table_name=expected.tn
  AND FIND_IN_SET(c.column_name,expected.cols)>0
GROUP BY expected.tn,expected.cols
HAVING COUNT(c.column_name)<>1+LENGTH(expected.cols)-LENGTH(REPLACE(expected.cols,',',''));

SELECT '[1] capability_initial_revision' AS check_name, 'ai_capability_revisions' AS detail
FROM DUAL WHERE NOT EXISTS (
  SELECT 1 FROM ai_capability_revisions WHERE revision=1 AND JSON_TYPE(settings)='OBJECT'
    AND JSON_LENGTH(settings)=0 AND operation_id IS NULL
);

-- 2) 非 InnoDB / 非 utf8mb4 的 ai_ 表（期望 0 行）
SELECT '[2] engine_or_charset' AS check_name, CONCAT(table_name,':',engine,':',table_collation) AS detail
FROM information_schema.tables
WHERE table_schema=DATABASE() AND table_name LIKE 'ai\_%'
  AND (engine<>'InnoDB' OR table_collation NOT LIKE 'utf8mb4%');

-- 3) 关键列缺失（期望 0 行）
SELECT '[3] missing_column' AS check_name, t.n AS detail FROM (
  SELECT 'ai_document_sources' tab,'coverage_metadata' col,'ai_document_sources.coverage_metadata' n UNION ALL
  SELECT 'ai_conversations','root_conversation_id','ai_conversations.root_conversation_id' UNION ALL
  SELECT 'ai_conversations','parent_conversation_id','ai_conversations.parent_conversation_id' UNION ALL
  SELECT 'ai_conversations','branch_from_message_id','ai_conversations.branch_from_message_id' UNION ALL
  SELECT 'ai_change_sets','preview_revision','ai_change_sets.preview_revision' UNION ALL
  SELECT 'ai_change_sets','retry_json','ai_change_sets.retry_json' UNION ALL
  SELECT 'ai_change_sets','attempt_count','ai_change_sets.attempt_count' UNION ALL
  SELECT 'ai_change_sets','last_attempt_at','ai_change_sets.last_attempt_at' UNION ALL
  SELECT 'ai_change_sets','admin_context_scope','ai_change_sets.admin_context_scope' UNION ALL
  SELECT 'ai_response_events','admin_context_scope','ai_response_events.admin_context_scope' UNION ALL
  SELECT 'ai_content_generations','generation','ai_content_generations.generation' UNION ALL
  SELECT 'ai_skill_threads','admin_context_mode','ai_skill_threads.admin_context_mode' UNION ALL
  SELECT 'ai_skill_threads','admin_context_id','ai_skill_threads.admin_context_id' UNION ALL
  SELECT 'ai_agent_conversation_state','owner_key_hash','ai_agent_conversation_state.owner_key_hash' UNION ALL
  SELECT 'ai_agent_conversation_state','revision','ai_agent_conversation_state.revision' UNION ALL
  SELECT 'ai_agent_run','execution_receipt','ai_agent_run.execution_receipt' UNION ALL
  SELECT 'ai_agent_source_set','source_digest','ai_agent_source_set.source_digest' UNION ALL
  SELECT 'ai_agent_result_set','query_fingerprint','ai_agent_result_set.query_fingerprint' UNION ALL
  SELECT 'ai_agent_result_set','completeness','ai_agent_result_set.completeness' UNION ALL
  SELECT 'ai_agent_artifact_version','content_hash','ai_agent_artifact_version.content_hash' UNION ALL
  SELECT 'ai_agent_artifact_version','source_set_id','ai_agent_artifact_version.source_set_id'
) t
LEFT JOIN information_schema.columns c
  ON c.table_schema=DATABASE() AND c.table_name=t.tab AND c.column_name=t.col
WHERE c.column_name IS NULL;

-- 4) admin_context_scope 必须是 STORED GENERATED（期望 0 行）
SELECT '[4] scope_not_stored' AS check_name, CONCAT(table_name,'.',column_name,' extra=',extra) AS detail
FROM information_schema.columns
WHERE table_schema=DATABASE() AND column_name='admin_context_scope'
  AND extra NOT LIKE '%STORED GENERATED%';

-- 5) ai_content_generations.generation 必须 bigint unsigned NOT NULL DEFAULT 0（期望 0 行）
SELECT '[5] generation_type' AS check_name, CONCAT(column_type,'/',is_nullable,'/',IFNULL(column_default,'NULL')) AS detail
FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='ai_content_generations' AND column_name='generation'
  AND NOT (column_type='bigint(20) unsigned' AND is_nullable='NO' AND column_default='0');

-- 6) 旧三维唯一索引应已移除（期望 0 行）
SELECT '[6] obsolete_unique_index' AS check_name, CONCAT(table_name,'.',index_name) AS detail
FROM information_schema.statistics
WHERE table_schema=DATABASE() AND (
  (table_name='ai_change_sets' AND index_name='uk_ai_change_set_request') OR
  (table_name='ai_response_events' AND index_name='uk_ai_response_event')
);

-- 7) 新四维/预留唯一索引应存在（期望 0 行 = 无缺失）
SELECT '[7] missing_unique_index' AS check_name, CONCAT(x.tn,'.',x.ix) AS detail FROM (
  SELECT 'ai_change_sets' tn,'uk_ai_change_set_request_context' ix UNION ALL
  SELECT 'ai_response_events','uk_ai_response_event_context' UNION ALL
  SELECT 'ai_token_reservations','uk_ai_token_reservation_key' UNION ALL
  SELECT 'ai_executions','uk_ai_execution_request' UNION ALL
  SELECT 'ai_skill_turns','uk_ai_skill_turn_request'
) x
LEFT JOIN information_schema.statistics s
  ON s.table_schema=DATABASE() AND s.table_name=x.tn AND s.index_name=x.ix
WHERE s.index_name IS NULL;

-- 8) 会话谱系索引应存在（期望 0 行）
SELECT '[8] missing_lineage_index' AS check_name, CONCAT(x.tn,'.',x.ix) AS detail FROM (
  SELECT 'ai_conversations' tn,'idx_ai_conversation_lineage_owner' ix UNION ALL
  SELECT 'ai_conversations','idx_ai_conversation_parent'
) x
LEFT JOIN information_schema.statistics s
  ON s.table_schema=DATABASE() AND s.table_name=x.tn AND s.index_name=x.ix
WHERE s.index_name IS NULL;

-- 8A) Agent Runtime Phase 2 的关键 CAS、恢复与生命周期索引应存在（期望 0 行）
SELECT '[8A] missing_agent_runtime_index' AS check_name, CONCAT(x.tn,'.',x.ix) AS detail FROM (
  SELECT 'ai_agent_conversation_state' tn,'idx_ai_agent_state_owner_updated' ix UNION ALL
  SELECT 'ai_agent_run','idx_ai_agent_run_conversation_created' UNION ALL
  SELECT 'ai_agent_source_set','idx_ai_agent_source_digest' UNION ALL
  SELECT 'ai_agent_result_set','uk_ai_agent_result_handle' UNION ALL
  SELECT 'ai_agent_result_set','idx_ai_agent_result_run_goal' UNION ALL
  SELECT 'ai_agent_artifact_version','uk_ai_agent_artifact_chain_version'
) x
LEFT JOIN information_schema.statistics s
  ON s.table_schema=DATABASE() AND s.table_name=x.tn AND s.index_name=x.ix
WHERE s.index_name IS NULL;

-- 9) 笔记内联提及派生表 note_resource_refs 应存在（N0;期望 0 行）
SELECT '[9] missing_note_resource_refs' AS check_name, expected.t AS detail FROM (
  SELECT 'note_resource_refs' t
) expected
LEFT JOIN information_schema.tables a ON a.table_schema=DATABASE() AND a.table_name=expected.t
WHERE a.table_name IS NULL;

-- 10) note_resource_refs 表引擎/默认排序规则(期望 0 行;CREATE IF NOT EXISTS 不会修复历史同名表)
SELECT '[10] note_ref_table_shape' AS check_name,
  CONCAT('实际=', IFNULL(CONCAT(t.engine, '/', t.table_collation), '缺失')) AS detail
FROM (
  SELECT 'InnoDB' expected_engine, 'utf8mb4_unicode_ci' expected_collation
) expected
LEFT JOIN information_schema.tables t
  ON t.table_schema=DATABASE() AND t.table_name='note_resource_refs'
WHERE t.table_name IS NULL
   OR LOWER(t.engine) <> LOWER(expected.expected_engine)
   OR t.table_collation <> expected.expected_collation;

-- 11) note_resource_refs 全部列的顺序、类型/宽度、可空、默认、字符集/排序规则与自动更新时间(期望 0 行)
SELECT '[11] note_ref_column_shape' AS check_name,
  CONCAT(
    expected.col,
    ' 实际=',
    IFNULL(
      CONCAT(
        c.ordinal_position, '/', c.column_type, '/', c.is_nullable, '/', IFNULL(c.column_default, 'NULL'), '/',
        IFNULL(c.character_set_name, 'NULL'), '/', IFNULL(c.collation_name, 'NULL'), '/', IFNULL(c.extra, '')
      ),
      '缺失'
    )
  ) AS detail
FROM (
  SELECT 1 pos, 'source_note_id' col, 'varchar(255)' ct, 'NO' nn, CAST(NULL AS CHAR) dflt,
    'utf8mb4' charset_name, 'utf8mb4_unicode_ci' collation_name, '' extra UNION ALL
  SELECT 2, 'source_user_id', 'varchar(255)', 'NO', CAST(NULL AS CHAR), 'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 3, 'target_type', 'varchar(16)', 'NO', CAST(NULL AS CHAR), 'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 4, 'target_id', 'varchar(255)', 'NO', CAST(NULL AS CHAR), 'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 5, 'target_name_snapshot', 'varchar(255)', 'NO', '', 'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 6, 'create_time', 'datetime', 'NO', 'CURRENT_TIMESTAMP', CAST(NULL AS CHAR), CAST(NULL AS CHAR), '' UNION ALL
  SELECT 7, 'update_time', 'datetime', 'NO', 'CURRENT_TIMESTAMP', CAST(NULL AS CHAR), CAST(NULL AS CHAR), 'on update CURRENT_TIMESTAMP'
) expected
LEFT JOIN information_schema.columns c
  ON c.table_schema=DATABASE() AND c.table_name='note_resource_refs' AND c.column_name=expected.col
WHERE c.column_name IS NULL
   OR c.ordinal_position <> expected.pos
   OR LOWER(c.column_type) <> expected.ct
   OR c.is_nullable <> expected.nn
   OR NOT (c.column_default <=> expected.dflt)
   OR NOT (c.character_set_name <=> expected.charset_name)
   OR NOT (c.collation_name <=> expected.collation_name)
   OR LOWER(COALESCE(c.extra, '')) <> LOWER(expected.extra);

-- 12) note_resource_refs 主键与二级索引的完整列序、唯一性与前缀长度(期望 0 行)
SELECT '[12] note_ref_index_shape' AS check_name,
  CONCAT(
    expected.idx,
    ' 实际=',
    IFNULL(CONCAT(actual.non_unique, '/', actual.cols), '缺失')
  ) AS detail
FROM (
  SELECT 'PRIMARY' idx, 0 non_unique, 'source_note_id,target_type,target_id' cols UNION ALL
  SELECT 'idx_note_resource_refs_target', 1, 'source_user_id,target_type,target_id' UNION ALL
  SELECT 'idx_note_resource_refs_source_user', 1, 'source_user_id,source_note_id'
) expected
LEFT JOIN (
  SELECT
    s.index_name,
    MAX(s.non_unique) AS non_unique,
    GROUP_CONCAT(
      CONCAT(s.column_name, IF(s.sub_part IS NULL, '', CONCAT('(', s.sub_part, ')')))
      ORDER BY s.seq_in_index SEPARATOR ','
    ) AS cols
  FROM information_schema.statistics s
  WHERE s.table_schema=DATABASE() AND s.table_name='note_resource_refs'
  GROUP BY s.index_name
) actual ON actual.index_name=expected.idx
WHERE actual.index_name IS NULL
   OR actual.non_unique <> expected.non_unique
   OR actual.cols <> expected.cols;

-- 13) 核心业务基线表必须存在（P0-7；期望 0 行）
SELECT '[13] missing_core_table' AS check_name, expected.t AS detail FROM (
  SELECT 'note_versions' t UNION ALL
  SELECT 'file_shares' UNION ALL
  SELECT 'file_share_events'
  UNION ALL SELECT 'note_shares'
  UNION ALL SELECT 'note_share_events'
  UNION ALL SELECT 'file_preview_artifacts'
  UNION ALL SELECT 'file_preview_jobs'
  UNION ALL SELECT 'community_chat_message_files'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t
WHERE actual.table_name IS NULL;

-- 14) 核心业务关键列必须存在（P0-7；期望 0 行）
SELECT '[14] missing_core_column' AS check_name, expected.n AS detail FROM (
  SELECT 'files' tab, 'share_token' col, 'files.share_token' n UNION ALL
  SELECT 'note', 'revision', 'note.revision' UNION ALL
  SELECT 'note_versions', 'note_id', 'note_versions.note_id' UNION ALL
  SELECT 'note_versions', 'type', 'note_versions.type' UNION ALL
  SELECT 'note_versions', 'source_revision', 'note_versions.source_revision' UNION ALL
  SELECT 'note_versions', 'reason', 'note_versions.reason' UNION ALL
  SELECT 'file_shares', 'token_hash', 'file_shares.token_hash' UNION ALL
  SELECT 'file_shares', 'access_code_hash', 'file_shares.access_code_hash' UNION ALL
  SELECT 'file_shares', 'expires_at', 'file_shares.expires_at' UNION ALL
  SELECT 'file_shares', 'status', 'file_shares.status' UNION ALL
  SELECT 'file_share_events', 'visitor_hash', 'file_share_events.visitor_hash' UNION ALL
  SELECT 'note_shares', 'root_note_id', 'note_shares.root_note_id' UNION ALL
  SELECT 'note_shares', 'scope_type', 'note_shares.scope_type' UNION ALL
  SELECT 'note_shares', 'token_hash', 'note_shares.token_hash' UNION ALL
  SELECT 'note_shares', 'token_sealed', 'note_shares.token_sealed' UNION ALL
  SELECT 'note_shares', 'access_code_hash', 'note_shares.access_code_hash' UNION ALL
  SELECT 'note_shares', 'expires_at', 'note_shares.expires_at' UNION ALL
  SELECT 'note_shares', 'status', 'note_shares.status' UNION ALL
  SELECT 'note_share_events', 'visitor_hash', 'note_share_events.visitor_hash' UNION ALL
  SELECT 'file_preview_artifacts', 'source_type', 'file_preview_artifacts.source_type' UNION ALL
  SELECT 'file_preview_artifacts', 'file_id', 'file_preview_artifacts.file_id' UNION ALL
  SELECT 'file_preview_artifacts', 'strategy', 'file_preview_artifacts.strategy' UNION ALL
  SELECT 'file_preview_artifacts', 'source_etag', 'file_preview_artifacts.source_etag' UNION ALL
  SELECT 'file_preview_artifacts', 'status', 'file_preview_artifacts.status' UNION ALL
  SELECT 'file_preview_artifacts', 'manifest_json', 'file_preview_artifacts.manifest_json' UNION ALL
  SELECT 'file_preview_jobs', 'artifact_id', 'file_preview_jobs.artifact_id' UNION ALL
  SELECT 'file_preview_jobs', 'locked_at', 'file_preview_jobs.locked_at' UNION ALL
  SELECT 'file_preview_jobs', 'output_object_key', 'file_preview_jobs.output_object_key' UNION ALL
  SELECT 'ai_conversations', 'is_pinned', 'ai_conversations.is_pinned' UNION ALL
  SELECT 'todo_items', 'sort_order', 'todo_items.sort_order' UNION ALL
  SELECT 'todo_items', 'series_id', 'todo_items.series_id' UNION ALL
  SELECT 'todo_items', 'recurrence_rule', 'todo_items.recurrence_rule' UNION ALL
  SELECT 'todo_items', 'recurrence_instance_at', 'todo_items.recurrence_instance_at'
  UNION ALL SELECT 'user_growth', 'ai_bonus_tokens', 'user_growth.ai_bonus_tokens'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

-- 15) 核心业务索引必须存在（P0-7；期望 0 行）
SELECT '[15] missing_core_index' AS check_name, CONCAT(expected.tn, '.', expected.ix) AS detail FROM (
  SELECT 'note_versions' tn, 'idx_note_versions_note_time' ix UNION ALL
  SELECT 'note_versions', 'idx_note_versions_owner' UNION ALL
  SELECT 'file_shares', 'uk_file_shares_token_hash' UNION ALL
  SELECT 'file_shares', 'idx_file_shares_owner_status' UNION ALL
  SELECT 'file_shares', 'idx_file_shares_file_status' UNION ALL
  SELECT 'file_share_events', 'idx_file_share_events_retention' UNION ALL
  SELECT 'note_shares', 'uk_note_shares_token_hash' UNION ALL
  SELECT 'note_shares', 'idx_note_shares_owner_status' UNION ALL
  SELECT 'note_shares', 'idx_note_shares_root_status' UNION ALL
  SELECT 'note_share_events', 'idx_note_share_events_retention' UNION ALL
  SELECT 'file_preview_artifacts', 'uk_file_preview_artifact' UNION ALL
  SELECT 'file_preview_artifacts', 'idx_file_preview_owner_status' UNION ALL
  SELECT 'file_preview_jobs', 'uk_file_preview_job_artifact' UNION ALL
  SELECT 'file_preview_jobs', 'idx_file_preview_job_queue' UNION ALL
  SELECT 'ai_conversations', 'idx_ai_conversation_sidebar' UNION ALL
  SELECT 'todo_items', 'idx_todo_custom_order' UNION ALL
  SELECT 'todo_items', 'uk_todo_series_instance'
) expected
LEFT JOIN information_schema.statistics actual
 ON actual.table_schema=DATABASE()
AND actual.table_name=expected.tn
AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 16) 已下线的表不应再存在（期望 0 行）
-- tag_relations：手工「相关标签」已改为按共同资源自动推导（20260731_drop_tag_relations.sql）
SELECT '[16] retired_table_still_present' AS check_name, retired.t AS detail FROM (
  SELECT 'tag_relations' t
) retired
INNER JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=retired.t;

-- 17) 待办参考资料关系的关键索引与外键（期望 0 行）
SELECT '[17] missing_todo_ref_index' AS check_name, CONCAT(expected.tn, '.', expected.ix) AS detail FROM (
  SELECT 'todo_resource_refs' tn, 'idx_todo_resource_refs_owner_todo' ix UNION ALL
  SELECT 'todo_resource_refs', 'idx_todo_resource_refs_target'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

SELECT '[17] missing_todo_ref_fk' AS check_name, 'fk_todo_resource_refs_todo' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.table_constraints
   WHERE constraint_schema=DATABASE()
     AND table_name='todo_resource_refs'
     AND constraint_name='fk_todo_resource_refs_todo'
     AND constraint_type='FOREIGN KEY'
);

-- 18) 成长任务数据模型必须存在（PR2；期望 0 行）
SELECT '[18] missing_growth_task_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'growth_tasks' t UNION ALL
  SELECT 'user_growth_tasks'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t
WHERE actual.table_name IS NULL;

-- 19) 成长任务关键列与索引必须存在（PR2；期望 0 行）
SELECT '[19] missing_growth_task_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'growth_tasks' tab, 'task_key' col, 'growth_tasks.task_key' n UNION ALL
  SELECT 'growth_tasks', 'reward_exp', 'growth_tasks.reward_exp' UNION ALL
  SELECT 'growth_tasks', 'enabled', 'growth_tasks.enabled' UNION ALL
  SELECT 'user_growth_tasks', 'status', 'user_growth_tasks.status' UNION ALL
  SELECT 'user_growth_tasks', 'completed_at', 'user_growth_tasks.completed_at' UNION ALL
  SELECT 'user_growth_tasks', 'claimed_at', 'user_growth_tasks.claimed_at'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[19] missing_growth_task_index' AS check_name, CONCAT(expected.tn, '.', expected.ix) AS detail
FROM (
  SELECT 'growth_tasks' tn, 'uk_growth_tasks_task_key' ix UNION ALL
  SELECT 'growth_tasks', 'idx_growth_tasks_enabled_order' UNION ALL
  SELECT 'user_growth_tasks', 'idx_user_growth_tasks_status'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 20) 书签用户内容字段必须支持完整 Unicode（期望 0 行）
SELECT '[20] bookmark_content_charset' AS check_name,
  CONCAT(
    expected.col,
    ' 实际=',
    IFNULL(CONCAT(actual.character_set_name, '/', actual.collation_name), '缺失')
  ) AS detail
FROM (
  SELECT 'name' col, 'utf8mb4' charset_name, 'utf8mb4_general_ci' collation_name UNION ALL
  SELECT 'description', 'utf8mb4', 'utf8mb4_general_ci' UNION ALL
  SELECT 'url', 'utf8mb4', 'utf8mb4_general_ci' UNION ALL
  SELECT 'icon_url', 'utf8mb4', 'utf8mb4_general_ci'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='bookmark'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL
   OR NOT (actual.character_set_name <=> expected.charset_name)
   OR NOT (actual.collation_name <=> expected.collation_name);

-- 21) 后台虚拟列表的活跃字段与稳定排序索引必须存在（期望 0 行）
SELECT '[21] invalid_admin_virtual_list_column' AS check_name,
  CONCAT('user.last_active_time=', IFNULL(CONCAT(actual.column_type, '/', actual.is_nullable, '/', actual.column_default), '缺失')) AS detail
FROM (SELECT 1) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='user'
 AND actual.column_name='last_active_time'
WHERE actual.column_name IS NULL
   OR actual.data_type <> 'datetime'
   OR actual.is_nullable <> 'NO'
   OR UPPER(IFNULL(actual.column_default, '')) NOT IN ('CURRENT_TIMESTAMP', 'CURRENT_TIMESTAMP()');

SELECT '[21] missing_admin_virtual_list_index' AS check_name, CONCAT(expected.tn, '.', expected.ix) AS detail
FROM (
  SELECT 'user' tn, 'idx_user_active_list' ix UNION ALL
  SELECT 'user', 'idx_user_created_list' UNION ALL
  SELECT 'api_logs', 'idx_api_logs_admin_list' UNION ALL
  SELECT 'operation_logs', 'idx_operation_logs_admin_list' UNION ALL
  SELECT 'agent_logs', 'idx_agent_logs_admin_list'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 22) AI 监控的结果轮廓与动作链路字段必须存在（期望 0 行）
SELECT '[22] missing_agent_log_outcome_column' AS check_name, CONCAT('agent_logs.', expected.cn) AS detail
FROM (
  SELECT 'correlation_id' cn UNION ALL
  SELECT 'confirmation_id' UNION ALL
  SELECT 'outcome_kind' UNION ALL
  SELECT 'answer_chars' UNION ALL
  SELECT 'answer_digest' UNION ALL
  SELECT 'delivered'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='agent_logs'
 AND actual.column_name=expected.cn
WHERE actual.column_name IS NULL;

SELECT '[22] missing_agent_log_correlation_index' AS check_name, 'agent_logs.idx_agent_logs_correlation' AS detail
FROM (SELECT 1) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='agent_logs'
 AND actual.index_name='idx_agent_logs_correlation'
WHERE actual.index_name IS NULL;

-- 23) 操作日志的环境列必须存在（期望 0 行）
-- 缺列时后台的「操作系统 / 运行环境」两列会整列空白，且写入侧会静默丢掉这个字段。
SELECT '[23] missing_operation_logs_system_column' AS check_name, 'operation_logs.system' AS detail
FROM (SELECT 1) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='operation_logs'
 AND actual.column_name='system'
WHERE actual.column_name IS NULL;

-- 26) 待办任务计划 × 每项提醒 v2 的事实表、关键列与幂等索引必须存在（期望 0 行）
SELECT '[26] missing_todo_plan_v2_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'todo_series' t UNION ALL
  SELECT 'todo_series_resource_refs' UNION ALL
  SELECT 'todo_reminder_rules' UNION ALL
  SELECT 'todo_reminder_jobs' UNION ALL
  SELECT 'todo_reminder_pauses' UNION ALL
  SELECT 'todo_plan_requests' UNION ALL
  SELECT 'todo_plan_mutations' UNION ALL
  SELECT 'todo_plan_runtime_metrics'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t
WHERE actual.table_name IS NULL;

SELECT '[26] missing_todo_plan_v2_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'todo_items' tab, 'start_at' col, 'todo_items.start_at' n UNION ALL
  SELECT 'todo_items', 'plan_version', 'todo_items.plan_version' UNION ALL
  SELECT 'todo_items', 'series_version', 'todo_items.series_version' UNION ALL
  SELECT 'todo_items', 'occurrence_no', 'todo_items.occurrence_no' UNION ALL
  SELECT 'todo_items', 'occurrence_date', 'todo_items.occurrence_date' UNION ALL
  SELECT 'todo_items', 'instance_timezone', 'todo_items.instance_timezone' UNION ALL
  SELECT 'todo_items', 'is_exception', 'todo_items.is_exception' UNION ALL
  SELECT 'todo_items', 'instance_state', 'todo_items.instance_state' UNION ALL
  SELECT 'todo_items', 'generated_by_todo_id', 'todo_items.generated_by_todo_id' UNION ALL
  SELECT 'todo_reminder_pauses', 'paused_until_utc', 'todo_reminder_pauses.paused_until_utc' UNION ALL
  SELECT 'todo_reminder_pauses', 'paused_from_utc', 'todo_reminder_pauses.paused_from_utc' UNION ALL
  SELECT 'notification', 'source_type', 'notification.source_type' UNION ALL
  SELECT 'notification', 'source_id', 'notification.source_id'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

-- 27) 默认单待办的版本化提醒计划必须存放在既有规则事实中（期望 0 行）
SELECT '[27] missing_todo_single_schedule_column' AS check_name, 'todo_reminder_rules.schedule_json' AS detail
FROM (SELECT 1) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='todo_reminder_rules'
 AND actual.column_name='schedule_json'
WHERE actual.column_name IS NULL OR LOWER(actual.data_type) <> 'json';

SELECT '[26] missing_todo_plan_v2_index' AS check_name, CONCAT(expected.tn, '.', expected.ix) AS detail
FROM (
  SELECT 'todo_items' tn, 'uk_todo_series_occurrence' ix UNION ALL
  SELECT 'todo_series', 'uk_todo_series_creation' UNION ALL
  SELECT 'todo_series', 'idx_series_generation' UNION ALL
  SELECT 'todo_series_resource_refs', 'uk_series_resource' UNION ALL
  SELECT 'todo_reminder_rules', 'idx_rule_series' UNION ALL
  SELECT 'todo_reminder_jobs', 'uk_todo_reminder_job_dedupe' UNION ALL
  SELECT 'todo_reminder_jobs', 'idx_reminder_job_due' UNION ALL
  SELECT 'todo_plan_requests', 'uk_todo_plan_request' UNION ALL
  SELECT 'todo_plan_mutations', 'uk_todo_plan_mutation' UNION ALL
  SELECT 'notification', 'uk_notification_source'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 规则必须恰好归属于一个实例或一个系列；MySQL 5.7 无 CHECK 约束，由写入服务保证，门禁查脏数据。
SELECT '[26] invalid_todo_reminder_rule_owner' AS check_name, id AS detail
FROM todo_reminder_rules
WHERE (todo_id IS NULL AND series_id IS NULL) OR (todo_id IS NOT NULL AND series_id IS NOT NULL);

-- 24) 笔记页面树基础列与索引必须存在（页面树 PR1；期望 0 行）
SELECT '[24] missing_note_tree_column' AS check_name, 'note.parent_id' AS detail
FROM (SELECT 1) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='note'
 AND actual.column_name='parent_id'
WHERE actual.column_name IS NULL
   OR LOWER(actual.column_type) <> 'varchar(255)'
   OR actual.is_nullable <> 'YES';

SELECT '[24] invalid_note_tree_index' AS check_name,
  CONCAT(expected.idx, ' 实际=', IFNULL(actual.cols, '缺失')) AS detail
FROM (
  SELECT 'idx_note_owner_parent_order' idx,
    'create_by(64),parent_id(64),del_flag(8),is_top,sort,update_time,id(64)' cols UNION ALL
  SELECT 'idx_note_parent', 'parent_id'
) expected
LEFT JOIN (
  SELECT index_name,
    GROUP_CONCAT(
      CONCAT(column_name, IF(sub_part IS NULL, '', CONCAT('(', sub_part, ')')))
      ORDER BY seq_in_index SEPARATOR ','
    ) AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name='note'
  GROUP BY index_name
) actual ON actual.index_name=expected.idx
WHERE actual.index_name IS NULL OR actual.cols <> expected.cols;

-- 25) 页面树子树删除批次列与恢复索引必须存在（页面树 PR6；期望 0 行）
SELECT '[25] missing_note_tree_delete_batch_column' AS check_name, 'note.tree_delete_batch_id' AS detail
FROM (SELECT 1) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='note'
 AND actual.column_name='tree_delete_batch_id'
WHERE actual.column_name IS NULL
   OR LOWER(actual.column_type) <> 'varchar(255)'
   OR actual.is_nullable <> 'YES';

SELECT '[25] invalid_note_tree_delete_batch_index' AS check_name,
  CONCAT('idx_note_tree_delete_batch 实际=', IFNULL(actual.cols, '缺失')) AS detail
FROM (SELECT 1) expected
LEFT JOIN (
  SELECT index_name,
    GROUP_CONCAT(
      CONCAT(column_name, IF(sub_part IS NULL, '', CONCAT('(', sub_part, ')')))
      ORDER BY seq_in_index SEPARATOR ','
    ) AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name='note'
  GROUP BY index_name
) actual ON actual.index_name='idx_note_tree_delete_batch'
WHERE actual.index_name IS NULL OR actual.cols <> 'create_by(64),tree_delete_batch_id(64),del_flag(8)';

-- 28) 安全中心 V2 策略、复核与访问限制 Schema 必须在应用重启前完整就绪（期望 0 行）
SELECT '[28] missing_security_v2_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'security_rule_overrides' t UNION ALL
  SELECT 'security_exceptions' UNION ALL
  SELECT 'security_account_restrictions' UNION ALL
  SELECT 'security_rule_tuning_suggestions' UNION ALL
  SELECT 'security_policy_audit' UNION ALL
  SELECT 'security_migration_state'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t
WHERE actual.table_name IS NULL;

SELECT '[28] missing_security_v2_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'security_events' tab, 'primary_rule_code' col, 'security_events.primary_rule_code' n UNION ALL
  SELECT 'security_events', 'workflow_status', 'security_events.workflow_status' UNION ALL
  SELECT 'security_events', 'disposition', 'security_events.disposition' UNION ALL
  SELECT 'security_events', 'cluster_key', 'security_events.cluster_key' UNION ALL
  SELECT 'security_events', 'policy_version', 'security_events.policy_version' UNION ALL
  SELECT 'security_events', 'detector_version', 'security_events.detector_version' UNION ALL
  SELECT 'security_events', 'reviewed_by', 'security_events.reviewed_by' UNION ALL
  SELECT 'security_events', 'reviewed_at', 'security_events.reviewed_at' UNION ALL
  SELECT 'security_events', 'review_reason', 'security_events.review_reason' UNION ALL
  SELECT 'security_event_evidence', 'field_context', 'security_event_evidence.field_context' UNION ALL
  SELECT 'security_event_evidence', 'policy_mode', 'security_event_evidence.policy_mode' UNION ALL
  SELECT 'security_event_evidence', 'policy_version', 'security_event_evidence.policy_version' UNION ALL
  SELECT 'security_event_evidence', 'exception_ids', 'security_event_evidence.exception_ids'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[28] missing_security_v2_index' AS check_name, CONCAT(expected.tn, '.', expected.ix) AS detail
FROM (
  SELECT 'security_events' tn, 'idx_security_event_cluster' ix UNION ALL
  SELECT 'security_events', 'idx_security_event_review' UNION ALL
  SELECT 'security_rule_overrides', 'idx_rule_override_active' UNION ALL
  SELECT 'security_rule_overrides', 'idx_rule_override_version' UNION ALL
  SELECT 'security_exceptions', 'idx_security_exception_subject' UNION ALL
  SELECT 'security_exceptions', 'idx_security_exception_rule' UNION ALL
  SELECT 'security_account_restrictions', 'idx_security_restriction_active' UNION ALL
  SELECT 'security_account_restrictions', 'idx_security_restriction_created' UNION ALL
  SELECT 'security_rule_tuning_suggestions', 'idx_tuning_event' UNION ALL
  SELECT 'security_rule_tuning_suggestions', 'idx_tuning_rule_status' UNION ALL
  SELECT 'security_policy_audit', 'idx_security_policy_audit'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

SELECT '[28] missing_security_v2_migration' AS check_name,
  'security-controls-v2-del-flag-separation' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1
  FROM security_migration_state
  WHERE migration_key='security-controls-v2-del-flag-separation'
);

-- 29) 自定义模板管理依赖 revision 乐观锁（期望 0 行）
SELECT '[29] missing_note_template_management_schema' AS check_name, expected.n AS detail
FROM (
  SELECT 'note_template' tab, 'id' col, 'note_template.id' n UNION ALL
  SELECT 'note_template', 'create_by', 'note_template.create_by' UNION ALL
  SELECT 'note_template', 'title_template', 'note_template.title_template' UNION ALL
  SELECT 'note_template', 'content', 'note_template.content' UNION ALL
  SELECT 'note_template', 'revision', 'note_template.revision'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[29] invalid_note_template_revision' AS check_name,
  CONCAT('实际=', IFNULL(CONCAT(actual.column_type, '/', actual.is_nullable, '/', actual.column_default), '缺失')) AS detail
FROM (SELECT 1) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='note_template'
 AND actual.column_name='revision'
WHERE actual.column_name IS NULL
   OR LOWER(actual.column_type) NOT IN ('int(10) unsigned', 'int unsigned')
   OR actual.is_nullable <> 'NO'
   OR actual.column_default <> '1';

-- 30) Root 私有用户备注必须按管理员与目标用户复合隔离（期望 0 行）
SELECT '[30] missing_admin_user_remarks_schema' AS check_name, expected.n AS detail
FROM (
  SELECT 'admin_user_remarks' tab, 'admin_user_id' col, 'admin_user_remarks.admin_user_id' n UNION ALL
  SELECT 'admin_user_remarks', 'target_user_id', 'admin_user_remarks.target_user_id' UNION ALL
  SELECT 'admin_user_remarks', 'remark_name', 'admin_user_remarks.remark_name' UNION ALL
  SELECT 'admin_user_remarks', 'create_time', 'admin_user_remarks.create_time' UNION ALL
  SELECT 'admin_user_remarks', 'update_time', 'admin_user_remarks.update_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[30] invalid_admin_user_remarks_primary_key' AS check_name,
  CONCAT('PRIMARY 实际=', IFNULL(actual.cols, '缺失')) AS detail
FROM (SELECT 1) expected
LEFT JOIN (
  SELECT index_name,
    GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name='admin_user_remarks' AND index_name='PRIMARY'
  GROUP BY index_name
) actual ON actual.index_name='PRIMARY'
WHERE actual.index_name IS NULL OR actual.cols <> 'admin_user_id,target_user_id';

SELECT '[30] missing_admin_user_remarks_target_index' AS check_name,
  'admin_user_remarks.idx_admin_user_remarks_target' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND table_name='admin_user_remarks'
    AND index_name='idx_admin_user_remarks_target'
    AND column_name='target_user_id'
    AND seq_in_index=1
);

-- 31) 社区客厅 Stage 0 必须先具备邀请、规则确认、通知默认开启和访问审计底座（期望 0 行）
SELECT '[31] missing_community_chat_foundation_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'community_chat_rooms' t UNION ALL
  SELECT 'community_chat_access_requests' UNION ALL
  SELECT 'community_chat_members' UNION ALL
  SELECT 'community_chat_user_settings' UNION ALL
  SELECT 'community_chat_access_audit'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t
WHERE actual.table_name IS NULL;

SELECT '[31] invalid_community_chat_table_shape' AS check_name,
  CONCAT(actual.table_name, ':', actual.engine, ':', actual.table_collation) AS detail
FROM information_schema.tables actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name IN (
    'community_chat_rooms',
    'community_chat_access_requests',
    'community_chat_members',
    'community_chat_user_settings',
    'community_chat_access_audit'
  )
  AND (actual.engine <> 'InnoDB' OR actual.table_collation <> 'utf8mb4_unicode_ci');

SELECT '[31] missing_community_chat_foundation_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'community_chat_rooms' tab, 'slug' col, 'community_chat_rooms.slug' n UNION ALL
  SELECT 'community_chat_rooms', 'default_notification_level', 'community_chat_rooms.default_notification_level' UNION ALL
  SELECT 'community_chat_rooms', 'last_message_id', 'community_chat_rooms.last_message_id' UNION ALL
  SELECT 'community_chat_rooms', 'pinned_message_id', 'community_chat_rooms.pinned_message_id' UNION ALL
  SELECT 'community_chat_rooms', 'pinned_by', 'community_chat_rooms.pinned_by' UNION ALL
  SELECT 'community_chat_rooms', 'pinned_at', 'community_chat_rooms.pinned_at' UNION ALL
  SELECT 'community_chat_access_requests', 'user_id', 'community_chat_access_requests.user_id' UNION ALL
  SELECT 'community_chat_access_requests', 'status', 'community_chat_access_requests.status' UNION ALL
  SELECT 'community_chat_members', 'status', 'community_chat_members.status' UNION ALL
  SELECT 'community_chat_members', 'rules_version', 'community_chat_members.rules_version' UNION ALL
  SELECT 'community_chat_members', 'rules_accepted_at', 'community_chat_members.rules_accepted_at' UNION ALL
  SELECT 'community_chat_user_settings', 'root_all_messages_enabled', 'community_chat_user_settings.root_all_messages_enabled' UNION ALL
  SELECT 'community_chat_user_settings', 'global_notification_enabled', 'community_chat_user_settings.global_notification_enabled' UNION ALL
  SELECT 'community_chat_user_settings', 'browser_notification_enabled', 'community_chat_user_settings.browser_notification_enabled' UNION ALL
  SELECT 'community_chat_user_settings', 'android_notification_enabled', 'community_chat_user_settings.android_notification_enabled' UNION ALL
  SELECT 'community_chat_user_settings', 'lock_screen_preview', 'community_chat_user_settings.lock_screen_preview' UNION ALL
  SELECT 'community_chat_access_audit', 'actor_user_id', 'community_chat_access_audit.actor_user_id' UNION ALL
  SELECT 'community_chat_access_audit', 'target_user_id', 'community_chat_access_audit.target_user_id' UNION ALL
  SELECT 'community_chat_access_audit', 'action', 'community_chat_access_audit.action'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[31] invalid_community_chat_notification_default' AS check_name,
  CONCAT(actual.column_name, ' actual=', IFNULL(actual.column_default, 'NULL'), ' expected=', expected.default_value) AS detail
FROM (
  SELECT 'global_notification_enabled' column_name, '1' default_value UNION ALL
  SELECT 'browser_notification_enabled', '0' UNION ALL
  SELECT 'android_notification_enabled', '0'
) expected
JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_user_settings'
 AND actual.column_name=expected.column_name
WHERE NOT (actual.is_nullable='NO' AND actual.column_default=expected.default_value);

SELECT '[31] invalid_community_chat_account_id_collation' AS check_name,
  CONCAT(expected.n, ' actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM (
  SELECT 'community_chat_rooms' tab, 'pinned_by' col, 'community_chat_rooms.pinned_by' n UNION ALL
  SELECT 'community_chat_access_requests', 'user_id', 'community_chat_access_requests.user_id' UNION ALL
  SELECT 'community_chat_access_requests', 'reviewed_by', 'community_chat_access_requests.reviewed_by' UNION ALL
  SELECT 'community_chat_members', 'user_id', 'community_chat_members.user_id' UNION ALL
  SELECT 'community_chat_members', 'invited_by', 'community_chat_members.invited_by' UNION ALL
  SELECT 'community_chat_user_settings', 'user_id', 'community_chat_user_settings.user_id' UNION ALL
  SELECT 'community_chat_access_audit', 'actor_user_id', 'community_chat_access_audit.actor_user_id' UNION ALL
  SELECT 'community_chat_access_audit', 'target_user_id', 'community_chat_access_audit.target_user_id'
) expected
JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.character_set_name <> 'utf8'
   OR actual.collation_name <> 'utf8_general_ci';

SELECT '[31] missing_community_chat_foundation_index' AS check_name,
  CONCAT(expected.tn, '.', expected.ix) AS detail
FROM (
  SELECT 'community_chat_rooms' tn, 'uk_community_chat_room_slug' ix UNION ALL
  SELECT 'community_chat_rooms', 'idx_community_chat_room_status_sort' UNION ALL
  SELECT 'community_chat_access_requests', 'uk_community_chat_access_user' UNION ALL
  SELECT 'community_chat_access_requests', 'idx_community_chat_access_status_time' UNION ALL
  SELECT 'community_chat_members', 'idx_community_chat_member_status_role' UNION ALL
  SELECT 'community_chat_access_audit', 'idx_community_chat_audit_target_time' UNION ALL
  SELECT 'community_chat_access_audit', 'idx_community_chat_audit_actor_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 32) 社区客厅文本 MVP 必须具备消息幂等、回复游标与阅读位置底座（期望 0 行）
SELECT '[32] missing_community_chat_text_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'community_chat_messages' t UNION ALL
  SELECT 'community_chat_reads'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t
WHERE actual.table_name IS NULL;

SELECT '[32] invalid_community_chat_text_table_shape' AS check_name,
  CONCAT(actual.table_name, ':', actual.engine, ':', actual.table_collation) AS detail
FROM information_schema.tables actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name IN ('community_chat_messages', 'community_chat_reads')
  AND (actual.engine <> 'InnoDB' OR actual.table_collation <> 'utf8mb4_unicode_ci');

SELECT '[32] missing_community_chat_text_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'community_chat_messages' tab, 'public_id' col, 'community_chat_messages.public_id' n UNION ALL
  SELECT 'community_chat_messages', 'room_id', 'community_chat_messages.room_id' UNION ALL
  SELECT 'community_chat_messages', 'user_id', 'community_chat_messages.user_id' UNION ALL
  SELECT 'community_chat_messages', 'client_request_id', 'community_chat_messages.client_request_id' UNION ALL
  SELECT 'community_chat_messages', 'reply_to_id', 'community_chat_messages.reply_to_id' UNION ALL
  SELECT 'community_chat_messages', 'content', 'community_chat_messages.content' UNION ALL
  SELECT 'community_chat_messages', 'status', 'community_chat_messages.status' UNION ALL
  SELECT 'community_chat_reads', 'room_id', 'community_chat_reads.room_id' UNION ALL
  SELECT 'community_chat_reads', 'user_id', 'community_chat_reads.user_id' UNION ALL
  SELECT 'community_chat_reads', 'last_read_message_id', 'community_chat_reads.last_read_message_id'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[32] invalid_community_chat_read_default' AS check_name,
  CONCAT(actual.column_name, ' actual=', IFNULL(actual.column_default, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_reads'
  AND actual.column_name='last_read_message_id'
  AND NOT (actual.is_nullable='NO' AND actual.column_default='0');

SELECT '[32] invalid_community_chat_account_id_collation' AS check_name,
  CONCAT(actual.table_name, '.user_id actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name IN ('community_chat_messages', 'community_chat_reads')
  AND actual.column_name='user_id'
  AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci');

SELECT '[32] missing_community_chat_text_index' AS check_name,
  CONCAT(expected.tn, '.', expected.ix) AS detail
FROM (
  SELECT 'community_chat_messages' tn, 'uk_community_chat_message_public' ix UNION ALL
  SELECT 'community_chat_messages', 'uk_community_chat_message_request' UNION ALL
  SELECT 'community_chat_messages', 'idx_community_chat_message_room_status_id' UNION ALL
  SELECT 'community_chat_messages', 'idx_community_chat_message_reply' UNION ALL
  SELECT 'community_chat_messages', 'idx_community_chat_message_user_time' UNION ALL
  SELECT 'community_chat_reads', 'PRIMARY' UNION ALL
  SELECT 'community_chat_reads', 'idx_community_chat_read_user_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 33) 社区客厅邀请制开放前必须具备举报、屏蔽、人工处置与临时禁言底座（期望 0 行）
SELECT '[33] missing_community_chat_governance_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'community_chat_blocks' t UNION ALL
  SELECT 'community_chat_reports' UNION ALL
  SELECT 'community_chat_moderation_actions' UNION ALL
  SELECT 'community_chat_member_sanctions'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t
WHERE actual.table_name IS NULL;

SELECT '[33] invalid_community_chat_governance_table_shape' AS check_name,
  CONCAT(actual.table_name, ':', actual.engine, ':', actual.table_collation) AS detail
FROM information_schema.tables actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name IN (
    'community_chat_blocks',
    'community_chat_reports',
    'community_chat_moderation_actions',
    'community_chat_member_sanctions'
  )
  AND (actual.engine <> 'InnoDB' OR actual.table_collation <> 'utf8mb4_unicode_ci');

SELECT '[33] missing_community_chat_governance_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'community_chat_blocks' tab, 'id' col, 'community_chat_blocks.id' n UNION ALL
  SELECT 'community_chat_blocks', 'user_id', 'community_chat_blocks.user_id' UNION ALL
  SELECT 'community_chat_blocks', 'blocked_user_id', 'community_chat_blocks.blocked_user_id' UNION ALL
  SELECT 'community_chat_reports', 'id', 'community_chat_reports.id' UNION ALL
  SELECT 'community_chat_reports', 'reporter_id', 'community_chat_reports.reporter_id' UNION ALL
  SELECT 'community_chat_reports', 'message_id', 'community_chat_reports.message_id' UNION ALL
  SELECT 'community_chat_reports', 'reason_code', 'community_chat_reports.reason_code' UNION ALL
  SELECT 'community_chat_reports', 'evidence_snapshot', 'community_chat_reports.evidence_snapshot' UNION ALL
  SELECT 'community_chat_reports', 'status', 'community_chat_reports.status' UNION ALL
  SELECT 'community_chat_moderation_actions', 'report_id', 'community_chat_moderation_actions.report_id' UNION ALL
  SELECT 'community_chat_moderation_actions', 'actor_user_id', 'community_chat_moderation_actions.actor_user_id' UNION ALL
  SELECT 'community_chat_moderation_actions', 'target_user_id', 'community_chat_moderation_actions.target_user_id' UNION ALL
  SELECT 'community_chat_moderation_actions', 'action', 'community_chat_moderation_actions.action' UNION ALL
  SELECT 'community_chat_moderation_actions', 'reason', 'community_chat_moderation_actions.reason' UNION ALL
  SELECT 'community_chat_member_sanctions', 'user_id', 'community_chat_member_sanctions.user_id' UNION ALL
  SELECT 'community_chat_member_sanctions', 'type', 'community_chat_member_sanctions.type' UNION ALL
  SELECT 'community_chat_member_sanctions', 'status', 'community_chat_member_sanctions.status' UNION ALL
  SELECT 'community_chat_member_sanctions', 'expires_at', 'community_chat_member_sanctions.expires_at' UNION ALL
  SELECT 'community_chat_member_sanctions', 'created_by', 'community_chat_member_sanctions.created_by'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[33] invalid_community_chat_governance_json' AS check_name,
  CONCAT(actual.table_name, '.', actual.column_name, ' actual=', actual.data_type) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND (
    (actual.table_name='community_chat_reports' AND actual.column_name='evidence_snapshot')
    OR (actual.table_name='community_chat_moderation_actions' AND actual.column_name='metadata')
  )
  AND actual.data_type <> 'json';

SELECT '[33] invalid_community_chat_governance_account_id_collation' AS check_name,
  CONCAT(actual.table_name, '.', actual.column_name, ' actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name IN (
    'community_chat_blocks',
    'community_chat_reports',
    'community_chat_moderation_actions',
    'community_chat_member_sanctions'
  )
  AND actual.column_name IN (
    'user_id',
    'blocked_user_id',
    'reporter_id',
    'reviewed_by',
    'actor_user_id',
    'target_user_id',
    'created_by',
    'revoked_by'
  )
  AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci');

SELECT '[48] missing_or_invalid_support_order_purpose' AS check_name,
       CONCAT(IFNULL(actual.column_name, 'missing'), ' actual=', IFNULL(actual.character_set_name, ''), '/', IFNULL(actual.collation_name, '')) AS detail
FROM (SELECT 1) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='support_orders'
 AND actual.column_name='order_purpose'
WHERE actual.column_name IS NULL
   OR actual.is_nullable <> 'NO'
   OR actual.column_default <> 'unknown'
   OR actual.character_set_name <> 'ascii'
   OR actual.collation_name <> 'ascii_bin';

SELECT '[33] missing_community_chat_governance_index' AS check_name,
  CONCAT(expected.tn, '.', expected.ix) AS detail
FROM (
  SELECT 'community_chat_blocks' tn, 'uk_community_chat_block_pair' ix UNION ALL
  SELECT 'community_chat_blocks', 'idx_community_chat_block_target_time' UNION ALL
  SELECT 'community_chat_reports', 'uk_community_chat_reporter_message' UNION ALL
  SELECT 'community_chat_reports', 'idx_community_chat_report_status_time' UNION ALL
  SELECT 'community_chat_reports', 'idx_community_chat_report_message_time' UNION ALL
  SELECT 'community_chat_moderation_actions', 'uk_community_chat_moderation_report' UNION ALL
  SELECT 'community_chat_moderation_actions', 'idx_community_chat_moderation_target_time' UNION ALL
  SELECT 'community_chat_moderation_actions', 'idx_community_chat_moderation_actor_time' UNION ALL
  SELECT 'community_chat_member_sanctions', 'idx_community_chat_sanction_user_status_expiry' UNION ALL
  SELECT 'community_chat_member_sanctions', 'idx_community_chat_sanction_status_expiry'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 34) 社区客厅公开灰度前必须具备可审计、可即时生效的全站只读策略（期望 0 行）
SELECT '[34] missing_community_chat_runtime_policy_table' AS check_name,
  'community_chat_runtime_policy' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1
  FROM information_schema.tables
  WHERE table_schema=DATABASE()
    AND table_name='community_chat_runtime_policy'
    AND engine='InnoDB'
    AND table_collation='utf8mb4_unicode_ci'
);

SELECT '[34] missing_community_chat_runtime_policy_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'id' col, 'community_chat_runtime_policy.id' n UNION ALL
  SELECT 'posting_enabled', 'community_chat_runtime_policy.posting_enabled' UNION ALL
  SELECT 'updated_by', 'community_chat_runtime_policy.updated_by' UNION ALL
  SELECT 'update_time', 'community_chat_runtime_policy.update_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_runtime_policy'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[34] invalid_community_chat_runtime_policy_default' AS check_name,
  CONCAT('posting_enabled actual=', IFNULL(actual.column_default, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_runtime_policy'
  AND actual.column_name='posting_enabled'
  AND NOT (actual.is_nullable='NO' AND actual.column_default='1');

SELECT '[34] invalid_community_chat_runtime_policy_account_id_collation' AS check_name,
  CONCAT('updated_by actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_runtime_policy'
  AND actual.column_name='updated_by'
  AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci');

-- 35) 后台高风险操作必须具备追加式审计事实表（期望 0 行）
SELECT '[35] missing_admin_operation_audit_table' AS check_name, 'admin_operation_audit' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.tables
  WHERE table_schema=DATABASE()
    AND table_name='admin_operation_audit'
    AND engine='InnoDB'
    AND table_collation='utf8mb4_unicode_ci'
);

SELECT '[35] missing_admin_operation_audit_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'id' col, 'admin_operation_audit.id' n UNION ALL
  SELECT 'actor_user_id', 'admin_operation_audit.actor_user_id' UNION ALL
  SELECT 'action', 'admin_operation_audit.action' UNION ALL
  SELECT 'target_type', 'admin_operation_audit.target_type' UNION ALL
  SELECT 'target_id', 'admin_operation_audit.target_id' UNION ALL
  SELECT 'outcome', 'admin_operation_audit.outcome' UNION ALL
  SELECT 'reason', 'admin_operation_audit.reason' UNION ALL
  SELECT 'request_id', 'admin_operation_audit.request_id' UNION ALL
  SELECT 'ip_masked', 'admin_operation_audit.ip_masked' UNION ALL
  SELECT 'metadata', 'admin_operation_audit.metadata' UNION ALL
  SELECT 'create_time', 'admin_operation_audit.create_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='admin_operation_audit'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[35] invalid_admin_operation_actor_collation' AS check_name,
  CONCAT('actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='admin_operation_audit'
  AND actual.column_name='actor_user_id'
  AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci');

SELECT '[35] missing_admin_operation_audit_index' AS check_name,
  CONCAT('admin_operation_audit.', expected.ix) AS detail
FROM (
  SELECT 'idx_admin_operation_actor_time' ix UNION ALL
  SELECT 'idx_admin_operation_action_time' UNION ALL
  SELECT 'idx_admin_operation_target_time' UNION ALL
  SELECT 'idx_admin_operation_outcome_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='admin_operation_audit'
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 36) AI 反馈必须有独立管理员处理状态，不能复用用户侧 resolved 语义（期望 0 行）
SELECT '[36] missing_admin_ai_feedback_triage_table' AS check_name, 'admin_ai_feedback_triage' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.tables
  WHERE table_schema=DATABASE()
    AND table_name='admin_ai_feedback_triage'
    AND engine='InnoDB'
    AND table_collation='utf8mb4_unicode_ci'
);

SELECT '[36] missing_admin_ai_feedback_triage_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'feedback_id' col, 'admin_ai_feedback_triage.feedback_id' n UNION ALL
  SELECT 'status', 'admin_ai_feedback_triage.status' UNION ALL
  SELECT 'priority', 'admin_ai_feedback_triage.priority' UNION ALL
  SELECT 'note', 'admin_ai_feedback_triage.note' UNION ALL
  SELECT 'updated_by', 'admin_ai_feedback_triage.updated_by' UNION ALL
  SELECT 'create_time', 'admin_ai_feedback_triage.create_time' UNION ALL
  SELECT 'update_time', 'admin_ai_feedback_triage.update_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='admin_ai_feedback_triage'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[36] missing_admin_ai_feedback_triage_index' AS check_name,
  CONCAT('admin_ai_feedback_triage.', expected.ix) AS detail
FROM (
  SELECT 'idx_admin_ai_feedback_triage_status_time' ix UNION ALL
  SELECT 'idx_admin_ai_feedback_triage_priority_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='admin_ai_feedback_triage'
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 37) API 日志需要请求 ID 与耗时，才能从反馈追到服务端调用（期望 0 行）
SELECT '[37] missing_api_log_trace_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'request_id' col, 'api_logs.request_id' n UNION ALL
  SELECT 'duration_ms', 'api_logs.duration_ms'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='api_logs'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[37] missing_api_log_trace_index' AS check_name, CONCAT('api_logs.', expected.ix) AS detail
FROM (
  SELECT 'idx_api_logs_request_id' ix UNION ALL
  SELECT 'idx_api_logs_status_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='api_logs'
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- API 日志最低耗时筛选必须有完整覆盖索引（期望 0 行）。
SELECT '[api-log-duration] invalid_duration_index' AS check_name,
  'api_logs.idx_api_logs_duration_time' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'api_logs'
    AND index_name = 'idx_api_logs_duration_time'
  GROUP BY index_name
  HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index) = 'del_flag,duration_ms,request_time,user_id'
    AND SUM(sub_part IS NOT NULL) = 0
);

-- API 日志按 IP 统计与清理必须有 ip 前缀索引，避免物理清理全表扫描加锁（期望 0 行）。
SELECT '[api-log-ip] invalid_ip_index' AS check_name,
  'api_logs.idx_api_logs_ip_time' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'api_logs'
    AND index_name = 'idx_api_logs_ip_time'
  GROUP BY index_name
  HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index) = 'ip,request_time'
    AND SUM(sub_part IS NOT NULL) = 0
);

-- MCP 调用查询必须按路径和账号定位，避免扫描同账号的全部 API 日志（期望 0 行）。
SELECT '[api-log-mcp] invalid_route_user_time_index' AS check_name,
  'api_logs.idx_api_logs_route_user_time' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'api_logs'
    AND index_name = 'idx_api_logs_route_user_time'
  GROUP BY index_name
  HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index) = 'url,user_id,request_time'
    AND SUM(sub_part IS NOT NULL) = 0
);

-- 38) 产品洞察聚合必须走所有者 + 时间索引，避免后台看板扫描业务主表（期望 0 行）
SELECT '[38] missing_admin_product_insights_index' AS check_name,
  CONCAT(expected.tn, '.', expected.ix) AS detail
FROM (
  SELECT 'api_logs' tn, 'idx_api_logs_user_time' ix UNION ALL
  SELECT 'conversion_events', 'idx_conversion_user_event_time' UNION ALL
  SELECT 'bookmark', 'idx_bookmark_owner_create' UNION ALL
  SELECT 'files', 'idx_files_owner_create' UNION ALL
  SELECT 'ai_product_events', 'idx_ai_product_subject_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 39) 聊天室提及关系必须持久化，通知范围不能依赖正文解析（期望 0 行）
SELECT '[39] missing_community_chat_mention_table' AS check_name,
  'community_chat_message_mentions' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.tables
  WHERE table_schema=DATABASE()
    AND table_name='community_chat_message_mentions'
    AND engine='InnoDB'
    AND table_collation='utf8mb4_unicode_ci'
);

SELECT '[39] missing_community_chat_mention_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'message_id' col, 'community_chat_message_mentions.message_id' n UNION ALL
  SELECT 'mentioned_user_id', 'community_chat_message_mentions.mentioned_user_id' UNION ALL
  SELECT 'create_time', 'community_chat_message_mentions.create_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_message_mentions'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[39] invalid_community_chat_mention_account_id_collation' AS check_name,
  CONCAT('mentioned_user_id actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_message_mentions'
  AND actual.column_name='mentioned_user_id'
  AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci');

SELECT '[39] missing_community_chat_mention_index' AS check_name,
  CONCAT('community_chat_message_mentions.', expected.ix) AS detail
FROM (
  SELECT 'PRIMARY' ix UNION ALL
  SELECT 'idx_community_chat_mention_user_message'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_message_mentions'
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 40) 聊天图片必须具备私有对象映射、归属、状态和过期回收索引（期望 0 行）
SELECT '[40] missing_community_chat_image_table' AS check_name,
  'community_chat_message_images' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.tables
  WHERE table_schema=DATABASE()
    AND table_name='community_chat_message_images'
    AND engine='InnoDB'
    AND table_collation='utf8mb4_unicode_ci'
);

SELECT '[40] missing_community_chat_image_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'id' col, 'community_chat_message_images.id' n UNION ALL
  SELECT 'public_id', 'community_chat_message_images.public_id' UNION ALL
  SELECT 'owner_user_id', 'community_chat_message_images.owner_user_id' UNION ALL
  SELECT 'message_id', 'community_chat_message_images.message_id' UNION ALL
  SELECT 'object_key', 'community_chat_message_images.object_key' UNION ALL
  SELECT 'content_type', 'community_chat_message_images.content_type' UNION ALL
  SELECT 'file_size', 'community_chat_message_images.file_size' UNION ALL
  SELECT 'width', 'community_chat_message_images.width' UNION ALL
  SELECT 'height', 'community_chat_message_images.height' UNION ALL
  SELECT 'status', 'community_chat_message_images.status' UNION ALL
  SELECT 'sort_order', 'community_chat_message_images.sort_order' UNION ALL
  SELECT 'expires_at', 'community_chat_message_images.expires_at' UNION ALL
  SELECT 'create_time', 'community_chat_message_images.create_time' UNION ALL
  SELECT 'update_time', 'community_chat_message_images.update_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_message_images'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[40] invalid_community_chat_expired_preview_column' AS check_name,
  'community_chat_message_images.expired_preview_webp' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'community_chat_message_images'
    AND column_name = 'expired_preview_webp'
    AND data_type = 'varbinary'
    AND character_maximum_length = 2048
    AND is_nullable = 'YES'
);

SELECT '[40] invalid_community_chat_image_account_id_collation' AS check_name,
  CONCAT('owner_user_id actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_message_images'
  AND actual.column_name='owner_user_id'
  AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci');

SELECT '[40] invalid_community_chat_image_defaults' AS check_name,
  CONCAT(actual.column_name, ' actual=', IFNULL(actual.column_default, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_message_images'
  AND (
    (actual.column_name='status' AND NOT (actual.is_nullable='NO' AND actual.column_default='uploading'))
    OR (actual.column_name='sort_order' AND NOT (actual.is_nullable='NO' AND actual.column_default='0'))
  );

SELECT '[40] missing_community_chat_image_index' AS check_name,
  CONCAT('community_chat_message_images.', expected.ix) AS detail
FROM (
  SELECT 'PRIMARY' ix UNION ALL
  SELECT 'uk_community_chat_image_public' UNION ALL
  SELECT 'uk_community_chat_image_object' UNION ALL
  SELECT 'idx_community_chat_image_owner_status_expiry' UNION ALL
  SELECT 'idx_community_chat_image_message_status_sort' UNION ALL
  SELECT 'idx_community_chat_image_status_expiry'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_message_images'
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 41) 聊天消息互动必须具备点赞、个人删除关系与原文保留式撤回字段（期望 0 行）
SELECT '[41] missing_community_chat_interaction_table' AS check_name,
  expected.table_name AS detail
FROM (
  SELECT 'community_chat_message_likes' table_name UNION ALL
  SELECT 'community_chat_message_deletions'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.table_name
 AND actual.engine='InnoDB'
 AND actual.table_collation='utf8mb4_unicode_ci'
WHERE actual.table_name IS NULL;

SELECT '[41] invalid_community_chat_interaction_table' AS check_name,
  CONCAT(actual.table_name, ' actual=', IFNULL(actual.engine, 'NULL'), '/', IFNULL(actual.table_collation, 'NULL')) AS detail
FROM information_schema.tables actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name IN ('community_chat_message_likes', 'community_chat_message_deletions')
  AND (actual.engine <> 'InnoDB' OR actual.table_collation <> 'utf8mb4_unicode_ci');

SELECT '[41] missing_community_chat_recall_column' AS check_name,
  CONCAT('community_chat_messages.', expected.col) AS detail
FROM (
  SELECT 'recalled_at' col UNION ALL
  SELECT 'recalled_by'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_messages'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[41] invalid_community_chat_recalled_by_collation' AS check_name,
  CONCAT('recalled_by actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_messages'
  AND actual.column_name='recalled_by'
  AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci');

SELECT '[41] missing_community_chat_like_column' AS check_name,
  CONCAT('community_chat_message_likes.', expected.col) AS detail
FROM (
  SELECT 'message_id' col UNION ALL
  SELECT 'user_id' UNION ALL
  SELECT 'create_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_message_likes'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[41] invalid_community_chat_like_user_collation' AS check_name,
  CONCAT('user_id actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_message_likes'
  AND actual.column_name='user_id'
  AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci');

SELECT '[41] missing_community_chat_like_index' AS check_name,
  CONCAT('community_chat_message_likes.', expected.ix) AS detail
FROM (
  SELECT 'PRIMARY' ix UNION ALL
  SELECT 'idx_community_chat_like_user_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_message_likes'
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

SELECT '[41] missing_community_chat_deletion_column' AS check_name,
  CONCAT('community_chat_message_deletions.', expected.col) AS detail
FROM (
  SELECT 'message_id' col UNION ALL
  SELECT 'user_id' UNION ALL
  SELECT 'create_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_message_deletions'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[41] invalid_community_chat_deletion_user_collation' AS check_name,
  CONCAT('user_id actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_message_deletions'
  AND actual.column_name='user_id'
  AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci');

SELECT '[41] missing_community_chat_deletion_index' AS check_name,
  CONCAT('community_chat_message_deletions.', expected.ix) AS detail
FROM (
  SELECT 'PRIMARY' ix UNION ALL
  SELECT 'idx_community_chat_deletion_user_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_message_deletions'
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 42) 统一资源治理必须持久化扫描、候选、任务明细与最小审计（期望 0 行）
SELECT '[42] missing_resource_governance_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'resource_governance_scans' t UNION ALL
  SELECT 'resource_governance_findings' UNION ALL
  SELECT 'resource_cleanup_jobs' UNION ALL
  SELECT 'resource_cleanup_job_items' UNION ALL
  SELECT 'resource_governance_audit'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t
WHERE actual.table_name IS NULL;

SELECT '[42] missing_resource_governance_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'resource_governance_scans' tab, 'scope_json' col, 'resource_governance_scans.scope_json' n UNION ALL
  SELECT 'resource_governance_scans', 'lease_expires_at', 'resource_governance_scans.lease_expires_at' UNION ALL
  SELECT 'resource_governance_findings', 'fingerprint', 'resource_governance_findings.fingerprint' UNION ALL
  SELECT 'resource_governance_findings', 'target_locator', 'resource_governance_findings.target_locator' UNION ALL
  SELECT 'resource_governance_findings', 'evidence_json', 'resource_governance_findings.evidence_json' UNION ALL
  SELECT 'resource_governance_findings', 'observation_count', 'resource_governance_findings.observation_count' UNION ALL
  SELECT 'resource_cleanup_jobs', 'confirmation_digest', 'resource_cleanup_jobs.confirmation_digest' UNION ALL
  SELECT 'resource_cleanup_job_items', 'precondition_hash', 'resource_cleanup_job_items.precondition_hash' UNION ALL
  SELECT 'resource_governance_audit', 'summary_json', 'resource_governance_audit.summary_json'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[42] missing_resource_governance_index' AS check_name, CONCAT(expected.tn, '.', expected.ix) AS detail
FROM (
  SELECT 'resource_governance_scans' tn, 'idx_resource_governance_scans_status' ix UNION ALL
  SELECT 'resource_governance_findings', 'uk_resource_governance_finding_fingerprint' UNION ALL
  SELECT 'resource_governance_findings', 'idx_resource_governance_findings_list' UNION ALL
  SELECT 'resource_cleanup_jobs', 'idx_resource_cleanup_jobs_status' UNION ALL
  SELECT 'resource_cleanup_job_items', 'idx_resource_cleanup_job_items_claim' UNION ALL
  SELECT 'resource_governance_audit', 'idx_resource_governance_audit_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 43) 社区名片扩展必须具备隐私设置、精选成就与乐观并发版本（期望 0 行）
SELECT '[43] missing_community_chat_profile_table' AS check_name,
  'community_chat_member_profiles' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.tables
  WHERE table_schema=DATABASE()
    AND table_name='community_chat_member_profiles'
    AND engine='InnoDB'
    AND table_collation='utf8mb4_unicode_ci'
);

SELECT '[43] missing_community_chat_profile_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'user_id' col, 'community_chat_member_profiles.user_id' n UNION ALL
  SELECT 'bio', 'community_chat_member_profiles.bio' UNION ALL
  SELECT 'show_community_tenure', 'community_chat_member_profiles.show_community_tenure' UNION ALL
  SELECT 'featured_achievements', 'community_chat_member_profiles.featured_achievements' UNION ALL
  SELECT 'revision', 'community_chat_member_profiles.revision' UNION ALL
  SELECT 'create_time', 'community_chat_member_profiles.create_time' UNION ALL
  SELECT 'update_time', 'community_chat_member_profiles.update_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_member_profiles'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[43] invalid_community_chat_profile_account_id_collation' AS check_name,
  CONCAT('user_id actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_member_profiles'
  AND actual.column_name='user_id'
  AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci');

SELECT '[43] invalid_community_chat_profile_defaults' AS check_name,
  CONCAT(actual.column_name, ' actual=', IFNULL(actual.column_default, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_member_profiles'
  AND (
    (actual.column_name='bio' AND NOT (actual.is_nullable='NO' AND actual.column_default=''))
    OR (actual.column_name='show_community_tenure' AND NOT (actual.is_nullable='NO' AND actual.column_default='1'))
    OR (actual.column_name='revision' AND NOT (actual.is_nullable='NO' AND actual.column_default='1'))
  );

SELECT '[43] missing_community_chat_profile_primary_key' AS check_name,
  'community_chat_member_profiles.PRIMARY' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND table_name='community_chat_member_profiles'
    AND index_name='PRIMARY'
    AND column_name='user_id'
);

-- 44) 后台通知与知识库归档必须保留业务事实，同时从当前工作列表隐藏（期望 0 行）
SELECT '[44] missing_admin_governance_archive_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'notification' tab, 'admin_archived' col, 'notification.admin_archived' n UNION ALL
  SELECT 'knowledge_base', 'admin_archived', 'knowledge_base.admin_archived'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[44] invalid_admin_governance_archive_default' AS check_name,
  CONCAT(actual.table_name, '.', actual.column_name, ' actual=', IFNULL(actual.column_default, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.column_name='admin_archived'
  AND actual.table_name IN ('notification', 'knowledge_base')
  AND NOT (actual.is_nullable='NO' AND actual.column_default='0');

SELECT '[44] missing_admin_governance_archive_index' AS check_name,
  CONCAT(expected.tab, '.', expected.ix) AS detail
FROM (
  SELECT 'notification' tab, 'idx_notification_admin_history' ix UNION ALL
  SELECT 'knowledge_base', 'idx_knowledge_admin_archive'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 46) 成长中心 V2 的永久状态、偏好与回顾状态必须独立存在（期望 0 行）
SELECT '[46] missing_growth_center_v2_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'user_achievements' t UNION ALL
  SELECT 'user_growth_preferences' UNION ALL
  SELECT 'growth_recap_state'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.t
 AND actual.engine='InnoDB'
WHERE actual.table_name IS NULL;

SELECT '[46] missing_growth_center_v2_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'user_achievements' tab, 'unlocked_at' col, 'user_achievements.unlocked_at' n UNION ALL
  SELECT 'user_achievements', 'claimed_at', 'user_achievements.claimed_at' UNION ALL
  SELECT 'user_growth_preferences', 'weekly_active_target', 'user_growth_preferences.weekly_active_target' UNION ALL
  SELECT 'user_growth_preferences', 'low_pressure_mode', 'user_growth_preferences.low_pressure_mode' UNION ALL
  SELECT 'user_growth_preferences', 'timezone', 'user_growth_preferences.timezone' UNION ALL
  SELECT 'user_growth_preferences', 'utc_offset_minutes', 'user_growth_preferences.utc_offset_minutes' UNION ALL
  SELECT 'user_growth_preferences', 'reward_previous_timezone', 'user_growth_preferences.reward_previous_timezone' UNION ALL
  SELECT 'user_growth_preferences', 'reward_timezone_switch_at_ms', 'user_growth_preferences.reward_timezone_switch_at_ms' UNION ALL
  SELECT 'growth_recap_state', 'snoozed_until', 'growth_recap_state.snoozed_until' UNION ALL
  SELECT 'growth_recap_state', 'dismissed_at', 'growth_recap_state.dismissed_at' UNION ALL
  SELECT 'growth_recap_state', 'last_shown_date', 'growth_recap_state.last_shown_date'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[46] missing_growth_center_v2_index' AS check_name, CONCAT(expected.tab, '.', expected.ix) AS detail
FROM (
  SELECT 'user_achievements' tab, 'PRIMARY' ix UNION ALL
  SELECT 'user_achievements', 'idx_user_achievements_status' UNION ALL
  SELECT 'user_growth_preferences', 'PRIMARY' UNION ALL
  SELECT 'growth_recap_state', 'PRIMARY' UNION ALL
  SELECT 'growth_recap_state', 'idx_growth_recap_available'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 47) 积分经济 C4/C5 的幂等收据、有限次商品事实、迁移状态与付费保底字段必须存在（期望 0 行）
SELECT '[47] missing_points_economy_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'points_economy_operations' t UNION ALL
  SELECT 'points_economy_migration_state' UNION ALL
  SELECT 'points_shop_item_claims'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema = DATABASE() AND actual.table_name = expected.t AND actual.engine = 'InnoDB'
WHERE actual.table_name IS NULL;

SELECT '[47] missing_points_economy_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'points_economy_operations' tab, 'request_id' col, 'points_economy_operations.request_id' n UNION ALL
  SELECT 'points_economy_operations', 'operation_type', 'points_economy_operations.operation_type' UNION ALL
  SELECT 'points_economy_operations', 'economy_version', 'points_economy_operations.economy_version' UNION ALL
  SELECT 'points_economy_operations', 'operation_hash', 'points_economy_operations.operation_hash' UNION ALL
  SELECT 'points_economy_operations', 'status', 'points_economy_operations.status' UNION ALL
  SELECT 'points_economy_operations', 'result_json', 'points_economy_operations.result_json' UNION ALL
  SELECT 'points_economy_operations', 'item_id', 'points_economy_operations.item_id' UNION ALL
  SELECT 'points_economy_operations', 'cost_points', 'points_economy_operations.cost_points' UNION ALL
  SELECT 'points_economy_operations', 'points_rewarded', 'points_economy_operations.points_rewarded' UNION ALL
  SELECT 'points_economy_operations', 'ai_tokens_granted', 'points_economy_operations.ai_tokens_granted' UNION ALL
  SELECT 'points_economy_operations', 'storage_mb_granted', 'points_economy_operations.storage_mb_granted' UNION ALL
  SELECT 'points_economy_operations', 'makeup_cards_granted', 'points_economy_operations.makeup_cards_granted' UNION ALL
  SELECT 'points_economy_operations', 'draw_count', 'points_economy_operations.draw_count' UNION ALL
  SELECT 'points_economy_operations', 'pity_hits', 'points_economy_operations.pity_hits' UNION ALL
  SELECT 'points_economy_operations', 'replay_count', 'points_economy_operations.replay_count' UNION ALL
  SELECT 'points_economy_operations', 'last_replayed_at', 'points_economy_operations.last_replayed_at' UNION ALL
  SELECT 'points_shop_item_claims', 'user_id', 'points_shop_item_claims.user_id' UNION ALL
  SELECT 'points_shop_item_claims', 'item_id', 'points_shop_item_claims.item_id' UNION ALL
  SELECT 'points_shop_item_claims', 'source_economy_version', 'points_shop_item_claims.source_economy_version' UNION ALL
  SELECT 'points_shop_item_claims', 'operation_id', 'points_shop_item_claims.operation_id' UNION ALL
  SELECT 'points_shop_item_claims', 'claim_source', 'points_shop_item_claims.claim_source' UNION ALL
  SELECT 'points_shop_item_claims', 'purchase_count', 'points_shop_item_claims.purchase_count' UNION ALL
  SELECT 'points_shop_item_claims', 'create_time', 'points_shop_item_claims.create_time' UNION ALL
  SELECT 'user_growth', 'lottery_paid_count', 'user_growth.lottery_paid_count' UNION ALL
  SELECT 'user_growth', 'lottery_paid_pity_progress', 'user_growth.lottery_paid_pity_progress'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema = DATABASE()
 AND actual.table_name = expected.tab
 AND actual.column_name = expected.col
WHERE actual.column_name IS NULL;

SELECT '[47] missing_points_economy_index' AS check_name, CONCAT(expected.tab, '.', expected.ix) AS detail
FROM (
  SELECT 'points_economy_operations' tab, 'uk_points_economy_user_request' ix UNION ALL
  SELECT 'points_economy_operations', 'idx_points_economy_version_time' UNION ALL
  SELECT 'points_economy_operations', 'idx_points_economy_status_time' UNION ALL
  SELECT 'points_economy_operations', 'idx_points_economy_metrics' UNION ALL
  SELECT 'points_economy_operations', 'idx_points_economy_user_status_time' UNION ALL
  SELECT 'points_shop_item_claims', 'PRIMARY' UNION ALL
  SELECT 'points_shop_item_claims', 'uk_points_shop_claim_operation' UNION ALL
  SELECT 'points_shop_item_claims', 'idx_points_shop_claim_item_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema = DATABASE()
 AND actual.table_name = expected.tab
 AND actual.index_name = expected.ix
WHERE actual.index_name IS NULL;

SELECT '[47] missing_points_economy_migration_state' AS check_name,
       expected.migration_key AS detail
FROM (
  SELECT 'points-economy-c4-paid-pity-v1' migration_key UNION ALL
  SELECT 'points-economy-c5-storage-limits-v1' UNION ALL
  SELECT 'points-economy-c12-shop-purchase-count-v1'
) expected
LEFT JOIN points_economy_migration_state actual ON actual.migration_key = expected.migration_key
WHERE actual.migration_key IS NULL;

-- 48) 社区公开身份、稳定提及与表情消息契约必须完整（期望 0 行）
SELECT '[48] missing_community_chat_identity_table' AS check_name,
  'community_chat_user_identities' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.tables
   WHERE table_schema=DATABASE()
     AND table_name='community_chat_user_identities'
     AND engine='InnoDB'
);

SELECT '[48] missing_community_chat_identity_column' AS check_name, expected.col AS detail
FROM (
  SELECT 'user_id' col UNION ALL
  SELECT 'public_id' UNION ALL
  SELECT 'community_id' UNION ALL
  SELECT 'create_time' UNION ALL
  SELECT 'update_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_user_identities'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[48] invalid_community_chat_identity_collation' AS check_name,
  CONCAT(actual.column_name, ' actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_user_identities'
  AND (
    (actual.column_name='user_id' AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci'))
    OR (actual.column_name='public_id' AND (actual.character_set_name <> 'ascii' OR actual.collation_name <> 'ascii_bin'))
    OR (actual.column_name='community_id' AND (actual.character_set_name <> 'ascii' OR actual.collation_name <> 'ascii_general_ci'))
  );

SELECT '[48] missing_community_chat_identity_index' AS check_name, expected.ix AS detail
FROM (
  SELECT 'PRIMARY' ix UNION ALL
  SELECT 'uk_community_chat_identity_public' UNION ALL
  SELECT 'uk_community_chat_identity_community'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_user_identities'
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

SELECT '[48] missing_community_chat_message_contract_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'community_chat_messages' tab, 'payload_fingerprint' col, 'community_chat_messages.payload_fingerprint' n UNION ALL
  SELECT 'community_chat_messages', 'message_kind', 'community_chat_messages.message_kind' UNION ALL
  SELECT 'community_chat_messages', 'sticker_source', 'community_chat_messages.sticker_source' UNION ALL
  SELECT 'community_chat_messages', 'sticker_key', 'community_chat_messages.sticker_key' UNION ALL
  SELECT 'community_chat_messages', 'mention_everyone', 'community_chat_messages.mention_everyone' UNION ALL
  SELECT 'community_chat_message_mentions', 'sort_order', 'community_chat_message_mentions.sort_order' UNION ALL
  SELECT 'community_chat_message_mentions', 'display_name_snapshot', 'community_chat_message_mentions.display_name_snapshot' UNION ALL
  SELECT 'community_chat_message_mentions', 'community_id_snapshot', 'community_chat_message_mentions.community_id_snapshot'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[48] invalid_community_chat_message_contract_default' AS check_name,
  CONCAT(actual.table_name, '.', actual.column_name, ' actual=', IFNULL(actual.column_default, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND (
    (actual.table_name='community_chat_messages' AND actual.column_name='message_kind'
      AND NOT (actual.is_nullable='NO' AND actual.column_default='text'))
    OR (actual.table_name='community_chat_messages' AND actual.column_name='mention_everyone'
      AND NOT (actual.is_nullable='NO' AND actual.column_default='0'))
    OR (actual.table_name='community_chat_message_mentions' AND actual.column_name='sort_order'
      AND NOT (actual.is_nullable='NO' AND actual.column_default='0'))
    OR (actual.table_name='community_chat_message_mentions' AND actual.column_name IN ('display_name_snapshot', 'community_id_snapshot')
      AND NOT (actual.is_nullable='NO' AND actual.column_default=''))
  );

SELECT '[48] missing_community_chat_custom_sticker_table' AS check_name,
  'community_chat_custom_stickers' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.tables
   WHERE table_schema=DATABASE()
     AND table_name='community_chat_custom_stickers'
     AND engine='InnoDB'
);

SELECT '[48] missing_community_chat_custom_sticker_column' AS check_name, expected.col AS detail
FROM (
  SELECT 'public_id' col UNION ALL
  SELECT 'user_id' UNION ALL
  SELECT 'object_key' UNION ALL
  SELECT 'content_sha256' UNION ALL
  SELECT 'content_type' UNION ALL
  SELECT 'file_size' UNION ALL
  SELECT 'width' UNION ALL
  SELECT 'height' UNION ALL
  SELECT 'name' UNION ALL
  SELECT 'status' UNION ALL
  SELECT 'sort_order' UNION ALL
  SELECT 'create_time' UNION ALL
  SELECT 'update_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_custom_stickers'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[48] missing_community_chat_custom_sticker_index' AS check_name, expected.ix AS detail
FROM (
  SELECT 'uk_community_chat_custom_sticker_public' ix UNION ALL
  SELECT 'uk_community_chat_custom_sticker_content' UNION ALL
  SELECT 'idx_community_chat_custom_sticker_owner_status' UNION ALL
  SELECT 'idx_community_chat_custom_sticker_status_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_custom_stickers'
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 48) 爱发电接入必须具备唯一订单账本、一次性下单凭证与唯一账号关联（期望 0 行）
SELECT '[48] missing_afdian_support_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'support_checkout_intents' t UNION ALL
  SELECT 'support_account_links' UNION ALL
  SELECT 'support_orders' UNION ALL
  SELECT 'support_public_preferences'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.t
 AND actual.engine='InnoDB'
 AND actual.table_collation='utf8mb4_unicode_ci'
WHERE actual.table_name IS NULL;

SELECT '[48] invalid_afdian_account_id_collation' AS check_name,
  CONCAT(actual.table_name, '.', actual.column_name, ' actual=', actual.character_set_name, '/', actual.collation_name) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND (
    (actual.table_name='support_checkout_intents' AND actual.column_name='user_id') OR
    (actual.table_name='support_account_links' AND actual.column_name='user_id') OR
    (actual.table_name='support_orders' AND actual.column_name='light_note_user_id') OR
    (actual.table_name='support_public_preferences' AND actual.column_name IN ('user_id', 'admin_hidden_by'))
  )
  AND (actual.character_set_name <> 'utf8' OR actual.collation_name <> 'utf8_general_ci');

SELECT '[48] missing_afdian_support_index' AS check_name, CONCAT(expected.tn, '.', expected.ix) AS detail
FROM (
  SELECT 'support_checkout_intents' tn, 'uk_support_checkout_token' ix UNION ALL
  SELECT 'support_account_links', 'uk_support_link_user' UNION ALL
  SELECT 'support_account_links', 'uk_support_link_provider_user' UNION ALL
  SELECT 'support_account_links', 'uk_support_link_provider_private' UNION ALL
  SELECT 'support_orders', 'uk_support_order_provider' UNION ALL
  SELECT 'support_orders', 'idx_support_order_user_status' UNION ALL
  SELECT 'support_orders', 'idx_support_order_retry' UNION ALL
  SELECT 'support_orders', 'idx_support_order_ranking' UNION ALL
  SELECT 'support_orders', 'idx_support_order_purpose_ranking' UNION ALL
  SELECT 'support_public_preferences', 'uk_support_public_id' UNION ALL
  SELECT 'support_public_preferences', 'idx_support_public_visibility'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

-- 49) 积分获取 C5：版本锁、幂等发放、对账基线、Campaign 与迁移标记必须完整（期望 0 行）
SELECT '[49] missing_points_earning_c5_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'points_earning_period_policy' t UNION ALL
  SELECT 'points_grant_operations' UNION ALL
  SELECT 'points_ledger_baselines' UNION ALL
  SELECT 'points_campaigns' UNION ALL
  SELECT 'points_campaign_recipients'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t AND actual.engine='InnoDB'
WHERE actual.table_name IS NULL;

SELECT '[49] missing_points_earning_c5_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'points_log' tab, 'policy_version' col, 'points_log.policy_version' n UNION ALL
  SELECT 'points_log', 'meta', 'points_log.meta' UNION ALL
  SELECT 'user_achievements', 'reward_points_snapshot', 'user_achievements.reward_points_snapshot' UNION ALL
  SELECT 'user_achievements', 'reward_frame_id_snapshot', 'user_achievements.reward_frame_id_snapshot' UNION ALL
  SELECT 'user_achievements', 'policy_version', 'user_achievements.policy_version' UNION ALL
  SELECT 'user_growth_preferences', 'points_goal_item_id', 'user_growth_preferences.points_goal_item_id' UNION ALL
  SELECT 'user_growth_preferences', 'points_goal_enabled', 'user_growth_preferences.points_goal_enabled' UNION ALL
  SELECT 'points_grant_operations', 'operation_hash', 'points_grant_operations.operation_hash' UNION ALL
  SELECT 'points_grant_operations', 'result_json', 'points_grant_operations.result_json' UNION ALL
  SELECT 'points_ledger_baselines', 'baseline_delta', 'points_ledger_baselines.baseline_delta' UNION ALL
  SELECT 'points_campaigns', 'audience_json', 'points_campaigns.audience_json' UNION ALL
  SELECT 'points_campaigns', 'create_request_id', 'points_campaigns.create_request_id' UNION ALL
  SELECT 'points_campaigns', 'create_payload_hash', 'points_campaigns.create_payload_hash' UNION ALL
  SELECT 'points_campaigns', 'confirmed_at', 'points_campaigns.confirmed_at' UNION ALL
  SELECT 'points_campaign_recipients', 'lease_until', 'points_campaign_recipients.lease_until' UNION ALL
  SELECT 'points_campaign_recipients', 'attempts', 'points_campaign_recipients.attempts'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[49] invalid_points_grant_signedness' AS check_name,
  CONCAT(actual.table_name, '.', actual.column_name, ' actual=', actual.column_type) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='points_grant_operations'
  AND actual.column_name='points'
  AND LOWER(actual.column_type) LIKE '%unsigned%';

SELECT '[49] missing_points_earning_c5_index' AS check_name, CONCAT(expected.tab, '.', expected.ix) AS detail
FROM (
  SELECT 'points_log' tab, 'idx_points_log_time_reason' ix UNION ALL
  SELECT 'points_log', 'idx_points_log_user_time' UNION ALL
  SELECT 'points_log', 'idx_points_log_policy_time' UNION ALL
  SELECT 'growth_events', 'idx_growth_events_activity' UNION ALL
  SELECT 'user_growth', 'idx_user_growth_points' UNION ALL
  SELECT 'points_earning_period_policy', 'PRIMARY' UNION ALL
  SELECT 'points_grant_operations', 'uk_points_grant_user_request' UNION ALL
  SELECT 'points_ledger_baselines', 'PRIMARY' UNION ALL
  SELECT 'points_campaigns', 'uk_points_campaign_public' UNION ALL
  SELECT 'points_campaigns', 'uk_points_campaign_create_request' UNION ALL
  SELECT 'points_campaign_recipients', 'uk_points_campaign_request' UNION ALL
  SELECT 'points_campaign_recipients', 'idx_points_campaign_recipient_work'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

SELECT '[49] missing_points_earning_c5_migration_state' AS check_name, expected.migration_key AS detail
FROM (
  SELECT 'points-earning-c5-achievement-snapshots-v1' migration_key UNION ALL
  SELECT 'points-earning-c5-meaningful-activity-v1' UNION ALL
  SELECT 'points-earning-c5-baseline-v1'
) expected
LEFT JOIN points_economy_migration_state actual ON actual.migration_key=expected.migration_key
WHERE actual.migration_key IS NULL;

SELECT '[48] missing_afdian_support_management_column' AS check_name,
  CONCAT(expected.tn, '.', expected.col) AS detail
FROM (
  SELECT 'support_account_links' tn, 'provider_name' col UNION ALL
  SELECT 'support_account_links', 'provider_avatar_url' UNION ALL
  SELECT 'support_account_links', 'identity_refreshed_at' UNION ALL
  SELECT 'support_orders', 'ranking_observed_at' UNION ALL
  SELECT 'support_public_preferences', 'participate_in_ranking' UNION ALL
  SELECT 'support_public_preferences', 'show_identity' UNION ALL
  SELECT 'support_public_preferences', 'admin_hidden'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tn
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[48] invalid_afdian_support_identity_default' AS check_name,
  CONCAT('support_public_preferences.show_identity actual=', IFNULL(actual.column_default, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='support_public_preferences'
  AND actual.column_name='show_identity'
  AND NOT (actual.is_nullable='NO' AND actual.column_default='1');

-- 50) Agent Turn Contract V2 shadow trace 必须可持久化（期望 0 行）
SELECT '[50] missing_agent_turn_contract_trace_column' AS check_name,
  'agent_logs.turn_contract_trace' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1
  FROM information_schema.columns actual
  WHERE actual.table_schema=DATABASE()
    AND actual.table_name='agent_logs'
    AND actual.column_name='turn_contract_trace'
);

-- 51) API 日志文本必须支持 emoji，保留期清理必须按时间索引取数（期望 0 行）
SELECT '[51] invalid_api_log_text_charset' AS check_name,
  CONCAT('api_logs.', expected.col, ' charset=', COALESCE(actual.character_set_name, 'missing')) AS detail
FROM (
  SELECT 'url' col UNION ALL
  SELECT 'req' UNION ALL
  SELECT 'system'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='api_logs'
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL OR actual.character_set_name <> 'utf8mb4';

SELECT '[51] missing_api_log_retention_index' AS check_name,
  'api_logs.idx_api_logs_retention' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1
  FROM information_schema.statistics actual
  WHERE actual.table_schema=DATABASE()
    AND actual.table_name='api_logs'
    AND actual.index_name='idx_api_logs_retention'
);

-- 52) 云空间目录树必须具备父级列、查询索引和有效的同账号层级关系（期望 0 行）
SELECT '[52] missing_cloud_folder_parent_column' AS check_name, 'folders.parent_id' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.columns actual
  WHERE actual.table_schema=DATABASE()
    AND actual.table_name='folders'
    AND actual.column_name='parent_id'
    AND LOWER(actual.column_type)='int(11)'
    AND actual.is_nullable='YES'
);

SELECT '[52] invalid_cloud_folder_tree_index' AS check_name,
  CONCAT('idx_folders_owner_parent_order 实际=', IFNULL(actual.cols, '缺失')) AS detail
FROM (SELECT 1) expected
LEFT JOIN (
  SELECT GROUP_CONCAT(
    CONCAT(column_name, IF(sub_part IS NULL, '', CONCAT('(', sub_part, ')')))
    ORDER BY seq_in_index SEPARATOR ','
  ) AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND table_name='folders'
    AND index_name='idx_folders_owner_parent_order'
) actual ON 1=1
WHERE actual.cols IS NULL OR actual.cols <> 'create_by(64),parent_id,del_flag,sort,create_time,id';

SELECT '[52] invalid_cloud_folder_parent' AS check_name,
  CONCAT(child.id, '->', child.parent_id) AS detail
FROM folders child
LEFT JOIN folders parent ON parent.id=child.parent_id
WHERE child.del_flag=0
  AND child.parent_id IS NOT NULL
  AND (
    child.id=child.parent_id
    OR parent.id IS NULL
    OR parent.del_flag<>0
    OR NOT (parent.create_by <=> child.create_by)
  );

-- 从当前节点连续追溯 8 个父级仍未到顶，说明深度至少为 9；循环关系也会被同一查询捕获。
SELECT '[52] cloud_folder_depth_or_cycle_exceeded' AS check_name, CAST(f0.id AS CHAR) AS detail
FROM folders f0
JOIN folders f1 ON f1.id=f0.parent_id AND f1.create_by <=> f0.create_by AND f1.del_flag=0
JOIN folders f2 ON f2.id=f1.parent_id AND f2.create_by <=> f0.create_by AND f2.del_flag=0
JOIN folders f3 ON f3.id=f2.parent_id AND f3.create_by <=> f0.create_by AND f3.del_flag=0
JOIN folders f4 ON f4.id=f3.parent_id AND f4.create_by <=> f0.create_by AND f4.del_flag=0
JOIN folders f5 ON f5.id=f4.parent_id AND f5.create_by <=> f0.create_by AND f5.del_flag=0
JOIN folders f6 ON f6.id=f5.parent_id AND f6.create_by <=> f0.create_by AND f6.del_flag=0
JOIN folders f7 ON f7.id=f6.parent_id AND f7.create_by <=> f0.create_by AND f7.del_flag=0
JOIN folders f8 ON f8.id=f7.parent_id AND f8.create_by <=> f0.create_by AND f8.del_flag=0
WHERE f0.del_flag=0;

-- 53) 后台总览趋势与最近新增必须按状态、创建时间命中复合索引（期望 0 行）
SELECT '[53] invalid_admin_overview_index' AS check_name,
  CONCAT(expected.tab, '.', expected.ix, ' 实际=', IFNULL(actual.cols, '缺失')) AS detail
FROM (
  SELECT 'note' tab, 'idx_note_admin_created' ix, 'del_flag(8),create_time,create_by(64)' expected_cols UNION ALL
  SELECT 'todo_items', 'idx_todo_admin_created', 'del_flag,create_time,user_id(64)'
) expected
LEFT JOIN (
  SELECT table_name, index_name,
    GROUP_CONCAT(
      CONCAT(column_name, IF(sub_part IS NULL, '', CONCAT('(', sub_part, ')')))
      ORDER BY seq_in_index SEPARATOR ','
    ) AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND (
      (table_name='note' AND index_name='idx_note_admin_created') OR
      (table_name='todo_items' AND index_name='idx_todo_admin_created')
    )
  GROUP BY table_name, index_name
) actual ON actual.table_name=expected.tab AND actual.index_name=expected.ix
WHERE actual.cols IS NULL OR actual.cols <> expected.expected_cols;

-- 54) 用户 AI 用量明细必须按实际支付者与创建时间命中复合索引（期望 0 行）
SELECT '[54] invalid_ai_execution_actor_index' AS check_name,
  CONCAT('idx_ai_execution_actor_created 实际=', IFNULL(actual.cols, '缺失')) AS detail
FROM (SELECT 1) expected
LEFT JOIN (
  SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND table_name='ai_executions'
    AND index_name='idx_ai_execution_actor_created'
) actual ON 1=1
WHERE actual.cols IS NULL OR actual.cols <> 'actor_user_id,created_at';

-- 55) Provider Span 调用详情必须具备顺序、计费归属、修复触发码和保守预算（期望 0 行）
SELECT '[55] missing_ai_provider_span_explainability_column' AS check_name,
  CONCAT('ai_provider_spans.', expected.column_name, ' 缺失') AS detail
FROM (
  SELECT 'billing_scope' AS column_name UNION ALL
  SELECT 'sequence_no' UNION ALL
  SELECT 'trigger_code' UNION ALL
  SELECT 'estimated_tokens'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='ai_provider_spans'
 AND actual.column_name=expected.column_name
WHERE actual.column_name IS NULL;

-- 56) AI Execution 必须保存计费/校验规则版本和执行租约（期望 0 行）
SELECT '[56] missing_ai_execution_policy_column' AS check_name,
  CONCAT('ai_executions.', expected.column_name, ' 缺失') AS detail
FROM (
  SELECT 'billing_rule_version' AS column_name UNION ALL
  SELECT 'validation_rule_version' UNION ALL
  SELECT 'lease_expires_at'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='ai_executions'
 AND actual.column_name=expected.column_name
WHERE actual.column_name IS NULL;

-- 57) 过期 running 执行必须可按 status/lease 有界扫描（期望 0 行）
SELECT '[57] invalid_ai_execution_lease_index' AS check_name,
  CONCAT('idx_ai_execution_lease 实际=', IFNULL(actual.cols, '缺失')) AS detail
FROM (SELECT 1) expected
LEFT JOIN (
  SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND table_name='ai_executions'
    AND index_name='idx_ai_execution_lease'
) actual ON 1=1
WHERE actual.cols IS NULL OR actual.cols <> 'status,lease_expires_at';

-- 58) 永久 AI 额度必须具备可审计来源批次，爱发电赠送必须锁定策略版本与订单幂等（期望 0 行）
SELECT '[58] missing_ai_bonus_or_support_reward_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'ai_bonus_wallet_state' t UNION ALL
  SELECT 'ai_bonus_ledger' UNION ALL
  SELECT 'ai_bonus_lots' UNION ALL
  SELECT 'ai_bonus_lot_allocations' UNION ALL
  SELECT 'support_reward_policy_state' UNION ALL
  SELECT 'support_reward_grants'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t AND actual.engine='InnoDB'
WHERE actual.table_name IS NULL;

SELECT '[58] missing_ai_bonus_or_support_reward_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'ai_bonus_wallet_state' tab, 'baseline_completed_at' col, 'ai_bonus_wallet_state.baseline_completed_at' n UNION ALL
  SELECT 'support_orders', 'provider_created_at', 'support_orders.provider_created_at' UNION ALL
  SELECT 'ai_bonus_ledger', 'idempotency_hash', 'ai_bonus_ledger.idempotency_hash' UNION ALL
  SELECT 'ai_bonus_ledger', 'balance_after', 'ai_bonus_ledger.balance_after' UNION ALL
  SELECT 'ai_bonus_lots', 'remaining_tokens', 'ai_bonus_lots.remaining_tokens' UNION ALL
  SELECT 'ai_bonus_lot_allocations', 'user_id', 'ai_bonus_lot_allocations.user_id' UNION ALL
  SELECT 'support_reward_policy_state', 'activated_at', 'support_reward_policy_state.activated_at' UNION ALL
  SELECT 'support_reward_grants', 'grant_status', 'support_reward_grants.grant_status' UNION ALL
  SELECT 'support_reward_grants', 'ledger_entry_id', 'support_reward_grants.ledger_entry_id'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[58] ai_bonus_baseline_not_completed' AS check_name, policy_version AS detail
FROM ai_bonus_wallet_state
WHERE policy_version='ai-bonus-wallet-v1' AND baseline_completed_at IS NULL
UNION ALL
SELECT '[58] missing_ai_bonus_wallet_state', 'ai-bonus-wallet-v1'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM ai_bonus_wallet_state WHERE policy_version='ai-bonus-wallet-v1'
);

SELECT '[58] root_rank_materialization_not_completed' AS check_name, policy_version AS detail
FROM ai_bonus_wallet_state
WHERE policy_version='root-real-rank-v1' AND baseline_completed_at IS NULL
UNION ALL
SELECT '[58] missing_root_rank_materialization_state', 'root-real-rank-v1'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM ai_bonus_wallet_state WHERE policy_version='root-real-rank-v1'
);

SELECT '[58] invalid_materialized_root_rank' AS check_name, marker.user_id AS detail
FROM growth_events marker
LEFT JOIN user_growth snapshot ON BINARY snapshot.user_id=BINARY marker.user_id
WHERE marker.source='manual'
  AND marker.ref_id='root-level-materialization-v1'
  AND (snapshot.user_id IS NULL OR snapshot.exp < 50000 OR snapshot.level < 15);

SELECT '[58] missing_ai_bonus_or_support_reward_index' AS check_name,
  CONCAT(expected.tab, '.', expected.ix) AS detail
FROM (
  SELECT 'ai_bonus_ledger' tab, 'uk_ai_bonus_ledger_idempotency' ix UNION ALL
  SELECT 'ai_bonus_lots', 'uk_ai_bonus_lot_credit' UNION ALL
  SELECT 'ai_bonus_lot_allocations', 'uk_ai_bonus_allocation_debit_lot' UNION ALL
  SELECT 'support_reward_grants', 'uk_support_reward_order' UNION ALL
  SELECT 'support_reward_grants', 'uk_support_reward_ledger'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

SELECT '[58] invalid_support_reward_policy' AS check_name, policy_version AS detail
FROM support_reward_policy_state
WHERE policy_version='support-ai-v1'
  AND (tokens_per_cny<>100000 OR auto_credit_max_amount<>200.00)
UNION ALL
SELECT '[58] missing_support_reward_policy', 'support-ai-v1'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM support_reward_policy_state WHERE policy_version='support-ai-v1'
);

SELECT '[58] invalid_pure_support_policy' AS check_name, policy_version AS detail
FROM support_reward_policy_state
WHERE policy_version='support-pure-v2'
  AND (tokens_per_cny<>0 OR auto_credit_max_amount<>0.00)
UNION ALL
SELECT '[58] missing_pure_support_policy', 'support-pure-v2'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM support_reward_policy_state WHERE policy_version='support-pure-v2'
);

SELECT '[58] ai_bonus_snapshot_ledger_mismatch' AS check_name, ug.user_id AS detail
FROM user_growth ug
LEFT JOIN (
  SELECT user_id,
         SUM(CASE WHEN entry_type='credit' THEN amount_tokens ELSE -amount_tokens END) AS ledger_balance
    FROM ai_bonus_ledger
   GROUP BY user_id
) ledger ON ledger.user_id=ug.user_id
WHERE ug.ai_bonus_tokens<>COALESCE(ledger.ledger_balance, 0);

SELECT '[58] ai_bonus_snapshot_lot_mismatch' AS check_name, ug.user_id AS detail
FROM user_growth ug
LEFT JOIN (
  SELECT user_id, SUM(remaining_tokens) AS lot_balance
    FROM ai_bonus_lots
   GROUP BY user_id
) lots ON lots.user_id=ug.user_id
WHERE ug.ai_bonus_tokens<>COALESCE(lots.lot_balance, 0);

SELECT '[58] invalid_credited_support_reward_ledger' AS check_name, grant_row.id AS detail
FROM support_reward_grants grant_row
LEFT JOIN ai_bonus_ledger ledger ON ledger.id=grant_row.ledger_entry_id
WHERE grant_row.granted_tokens>0
  AND grant_row.user_id IS NOT NULL
  AND (
    ledger.id IS NULL
    OR ledger.entry_type<>'credit'
    OR ledger.source_type<>'support'
    OR ledger.amount_tokens<>grant_row.granted_tokens
    OR NOT (ledger.user_id <=> grant_row.user_id)
  );

-- 59) 爱发电 v2 套餐必须锁定不可变快照、双重首充唯一性与原子 AI/空间发放（期望 0 行）
SELECT '[59] missing_support_package_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'support_campaigns' t UNION ALL
  SELECT 'support_campaign_skus' UNION ALL
  SELECT 'support_campaign_user_limits' UNION ALL
  SELECT 'support_first_purchase_claims' UNION ALL
  SELECT 'support_checkout_resume_tokens' UNION ALL
  SELECT 'support_alipay_checkouts' UNION ALL
  SELECT 'support_entitlement_grants'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t AND actual.engine='InnoDB'
WHERE actual.table_name IS NULL;

SELECT '[59] missing_support_package_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'support_checkout_intents' tab, 'intent_type' col, 'support_checkout_intents.intent_type' n UNION ALL
  SELECT 'support_checkout_intents', 'intent_status', 'support_checkout_intents.intent_status' UNION ALL
  SELECT 'support_checkout_intents', 'sku_id', 'support_checkout_intents.sku_id' UNION ALL
  SELECT 'support_checkout_intents', 'catalog_version', 'support_checkout_intents.catalog_version' UNION ALL
  SELECT 'support_checkout_intents', 'quoted_amount', 'support_checkout_intents.quoted_amount' UNION ALL
  SELECT 'support_checkout_intents', 'base_ai_tokens', 'support_checkout_intents.base_ai_tokens' UNION ALL
  SELECT 'support_checkout_intents', 'base_storage_mb', 'support_checkout_intents.base_storage_mb' UNION ALL
  SELECT 'support_checkout_intents', 'quoted_ai_tokens', 'support_checkout_intents.quoted_ai_tokens' UNION ALL
  SELECT 'support_checkout_intents', 'quoted_storage_mb', 'support_checkout_intents.quoted_storage_mb' UNION ALL
  SELECT 'support_checkout_intents', 'first_purchase_candidate', 'support_checkout_intents.first_purchase_candidate' UNION ALL
  SELECT 'support_checkout_intents', 'campaign_id', 'support_checkout_intents.campaign_id' UNION ALL
  SELECT 'support_checkout_intents', 'campaign_sku_id', 'support_checkout_intents.campaign_sku_id' UNION ALL
  SELECT 'support_checkout_intents', 'campaign_version', 'support_checkout_intents.campaign_version' UNION ALL
  SELECT 'support_checkout_intents', 'campaign_user_limit', 'support_checkout_intents.campaign_user_limit' UNION ALL
  SELECT 'support_checkout_intents', 'campaign_starts_at', 'support_checkout_intents.campaign_starts_at' UNION ALL
  SELECT 'support_checkout_intents', 'campaign_ends_at', 'support_checkout_intents.campaign_ends_at' UNION ALL
  SELECT 'support_checkout_intents', 'consumed_order_id', 'support_checkout_intents.consumed_order_id' UNION ALL
  SELECT 'support_checkout_intents', 'afdian_plan_id', 'support_checkout_intents.afdian_plan_id' UNION ALL
  SELECT 'support_checkout_intents', 'afdian_sku_id', 'support_checkout_intents.afdian_sku_id' UNION ALL
  SELECT 'support_checkout_resume_tokens', 'token_hash', 'support_checkout_resume_tokens.token_hash' UNION ALL
  SELECT 'support_checkout_resume_tokens', 'intent_id', 'support_checkout_resume_tokens.intent_id' UNION ALL
  SELECT 'support_alipay_checkouts', 'intent_id', 'support_alipay_checkouts.intent_id' UNION ALL
  SELECT 'support_alipay_checkouts', 'environment', 'support_alipay_checkouts.environment' UNION ALL
  SELECT 'support_alipay_checkouts', 'app_id', 'support_alipay_checkouts.app_id' UNION ALL
  SELECT 'support_alipay_checkouts', 'seller_id', 'support_alipay_checkouts.seller_id' UNION ALL
  SELECT 'support_alipay_checkouts', 'next_reconcile_at', 'support_alipay_checkouts.next_reconcile_at' UNION ALL
  SELECT 'support_alipay_checkouts', 'paid_notify_at', 'support_alipay_checkouts.paid_notify_at' UNION ALL
  SELECT 'support_alipay_checkouts', 'last_checked_at', 'support_alipay_checkouts.last_checked_at' UNION ALL
  SELECT 'support_orders', 'product_sku_id', 'support_orders.product_sku_id' UNION ALL
  SELECT 'support_entitlement_grants', 'granted_storage_mb', 'support_entitlement_grants.granted_storage_mb' UNION ALL
  SELECT 'support_entitlement_grants', 'first_purchase_applied', 'support_entitlement_grants.first_purchase_applied' UNION ALL
  SELECT 'support_first_purchase_claims', 'provider_identity_hash', 'support_first_purchase_claims.provider_identity_hash'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[59] missing_support_package_index' AS check_name,
  CONCAT(expected.tab, '.', expected.ix) AS detail
FROM (
  SELECT 'support_checkout_intents' tab, 'idx_support_checkout_package' ix UNION ALL
  SELECT 'support_checkout_intents', 'idx_support_checkout_consumed' UNION ALL
  SELECT 'support_checkout_resume_tokens', 'PRIMARY' UNION ALL
  SELECT 'support_alipay_checkouts', 'PRIMARY' UNION ALL
  SELECT 'support_alipay_checkouts', 'idx_support_alipay_due' UNION ALL
  SELECT 'support_campaigns', 'uk_support_campaign_version' UNION ALL
  SELECT 'support_campaign_skus', 'uk_support_campaign_sku_version' UNION ALL
  SELECT 'support_campaign_user_limits', 'uk_support_campaign_active_intent' UNION ALL
  SELECT 'support_first_purchase_claims', 'uk_support_first_user_sku' UNION ALL
  SELECT 'support_first_purchase_claims', 'uk_support_first_identity_sku' UNION ALL
  SELECT 'support_first_purchase_claims', 'uk_support_first_order' UNION ALL
  SELECT 'support_entitlement_grants', 'uk_support_entitlement_order' UNION ALL
  SELECT 'support_entitlement_grants', 'uk_support_entitlement_ai_ledger'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

SELECT '[59] invalid_support_campaign_sku_index' AS check_name,
  COALESCE(actual.columns_in_order, 'missing') AS detail
FROM (
  SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columns_in_order,
         MIN(NON_UNIQUE) AS non_unique
  FROM information_schema.statistics
  WHERE TABLE_SCHEMA=DATABASE()
    AND TABLE_NAME='support_campaign_skus'
    AND INDEX_NAME='uk_support_campaign_sku_version'
) actual
WHERE actual.columns_in_order IS NULL
   OR actual.columns_in_order<>'campaign_id,sku_id'
   OR actual.non_unique<>0;

SELECT '[59] obsolete_support_campaign_sku_index' AS check_name,
  INDEX_NAME AS detail
FROM information_schema.statistics
WHERE TABLE_SCHEMA=DATABASE()
  AND TABLE_NAME='support_campaign_skus'
  AND INDEX_NAME='uk_support_campaign_sku_public';

SELECT '[59] invalid_support_campaign' AS check_name, id AS detail
FROM support_campaigns
WHERE status NOT IN ('draft','published','suspended') OR ends_at<=starts_at;

SELECT '[59] invalid_support_order_purpose' AS check_name, id AS detail
FROM support_orders
WHERE order_purpose NOT IN ('unknown','legacy_support','donation','entitlement_purchase');

SELECT '[59] package_intent_wrong_order_purpose' AS check_name, o.id AS detail
FROM support_orders o
INNER JOIN support_checkout_intents i ON i.id=o.checkout_intent_id
WHERE i.intent_type IN ('permanent','campaign')
  AND o.order_purpose<>'entitlement_purchase';

SELECT '[59] donation_has_positive_reward' AS check_name, grant_row.id AS detail
FROM support_reward_grants grant_row
INNER JOIN support_orders o ON o.id=grant_row.support_order_id
WHERE o.order_purpose='donation'
  AND (grant_row.calculated_tokens<>0 OR grant_row.granted_tokens<>0);

SELECT '[59] invalid_support_campaign_sku' AS check_name, sku.id AS detail
FROM support_campaign_skus sku
LEFT JOIN support_campaigns campaign ON campaign.id=sku.campaign_id
WHERE campaign.id IS NULL
   OR sku.amount<=0
   OR (sku.ai_tokens=0 AND sku.storage_mb=0)
   OR sku.per_user_limit=0
   OR (campaign.status IN ('published','suspended') AND sku.margin_bps<4000);

SELECT '[59] invalid_support_campaign_limit' AS check_name,
  CONCAT(limits.campaign_sku_id, ':', limits.user_id) AS detail
FROM support_campaign_user_limits limits
LEFT JOIN support_campaign_skus sku ON sku.id=limits.campaign_sku_id
WHERE sku.id IS NULL OR limits.completed_count>sku.per_user_limit;

SELECT '[59] invalid_support_checkout_snapshot' AS check_name, intent.id AS detail
FROM support_checkout_intents intent
WHERE intent.intent_type IN ('permanent','campaign')
  AND (
    intent.intent_status NOT IN ('issued','consumed','expired','cancelled')
    OR intent.sku_id IS NULL
    OR intent.catalog_version IS NULL
    OR intent.quoted_amount IS NULL
    OR intent.quoted_amount<=0
    OR intent.first_purchase_candidate NOT IN (0,1)
    OR (intent.base_ai_tokens=0 AND intent.base_storage_mb=0)
    OR (intent.quoted_ai_tokens=0 AND intent.quoted_storage_mb=0)
    OR intent.quoted_ai_tokens<intent.base_ai_tokens
    OR intent.quoted_storage_mb<intent.base_storage_mb
    OR (
      intent.intent_type='permanent'
      AND intent.first_purchase_candidate=0
      AND (
        intent.quoted_ai_tokens<>intent.base_ai_tokens
        OR intent.quoted_storage_mb<>intent.base_storage_mb
      )
    )
    OR (
      intent.intent_type='permanent'
      AND (
        intent.catalog_version NOT REGEXP '^support-packages-v[0-9]+$'
        OR intent.campaign_id IS NOT NULL
        OR intent.campaign_sku_id IS NOT NULL
        OR intent.campaign_version IS NOT NULL
        OR intent.campaign_user_limit IS NOT NULL
        OR intent.campaign_starts_at IS NOT NULL
        OR intent.campaign_ends_at IS NOT NULL
      )
    )
    OR (
      intent.intent_type='campaign'
      AND (
        intent.first_purchase_candidate<>0
        OR intent.campaign_id IS NULL
        OR intent.campaign_sku_id IS NULL
        OR intent.campaign_version IS NULL
        OR intent.campaign_user_limit IS NULL
        OR intent.campaign_starts_at IS NULL
        OR intent.campaign_ends_at IS NULL
        OR intent.campaign_ends_at<=intent.campaign_starts_at
        OR intent.catalog_version<>CONCAT('campaign:', intent.campaign_id, ':v', intent.campaign_version)
        OR intent.quoted_ai_tokens<>intent.base_ai_tokens
        OR intent.quoted_storage_mb<>intent.base_storage_mb
      )
    )
  );

SELECT '[59] invalid_support_alipay_checkout' AS check_name, i.id AS detail
FROM support_checkout_intents i
LEFT JOIN support_alipay_checkouts a ON a.intent_id=i.id
WHERE i.option_key='alipay' AND (
  a.intent_id IS NULL OR a.environment NOT IN ('sandbox','production')
  OR i.intent_type NOT IN ('permanent','donation') OR i.first_purchase_candidate<>0
  OR a.app_id NOT REGEXP '^[0-9]{16}$' OR a.seller_id NOT REGEXP '^[0-9]{16}$'
);

SELECT '[59] invalid_support_first_purchase_claim' AS check_name, claim.id AS detail
FROM support_first_purchase_claims claim
LEFT JOIN support_entitlement_grants grant_row ON grant_row.support_order_id=claim.support_order_id
WHERE grant_row.id IS NULL
   OR (grant_row.user_id IS NOT NULL AND NOT (grant_row.user_id <=> claim.user_id))
   OR (grant_row.user_id IS NULL AND claim.user_id NOT LIKE 'deleted:%')
   OR NOT (
     grant_row.sku_id <=> claim.sku_id
     OR (
       claim.sku_id='scope-ai-account-v3'
       AND grant_row.calculated_ai_tokens>0
     )
   )
   OR grant_row.entitlement_type<>'permanent'
   OR grant_row.first_purchase_applied<>1;

SELECT '[59] invalid_support_entitlement_snapshot' AS check_name, grant_row.id AS detail
FROM support_entitlement_grants grant_row
LEFT JOIN support_checkout_intents intent ON intent.id=grant_row.checkout_intent_id
WHERE intent.id IS NULL
   OR intent.intent_type NOT IN ('permanent','campaign')
   OR NOT (grant_row.entitlement_type <=> intent.intent_type)
   OR NOT (grant_row.sku_id <=> intent.sku_id)
   OR NOT (grant_row.catalog_version <=> intent.catalog_version)
   OR (
     grant_row.grant_status IN ('credited','reversal_review')
     AND NOT (grant_row.paid_amount <=> intent.quoted_amount)
   )
   OR grant_row.grant_status NOT IN ('pending','manual_review','credited','reversal_review','ineligible')
   OR grant_row.first_purchase_applied NOT IN (0,1)
   OR (
     grant_row.first_purchase_applied=1
     AND (intent.intent_type<>'permanent' OR intent.first_purchase_candidate<>1)
   )
   OR grant_row.granted_ai_tokens>grant_row.calculated_ai_tokens
   OR grant_row.granted_storage_mb>grant_row.calculated_storage_mb
   OR (
     grant_row.grant_status='credited'
     AND (
       grant_row.granted_ai_tokens<>grant_row.calculated_ai_tokens
       OR grant_row.granted_storage_mb<>grant_row.calculated_storage_mb
     )
   )
   OR (
     grant_row.grant_status NOT IN ('credited','reversal_review')
     AND (grant_row.granted_ai_tokens<>0 OR grant_row.granted_storage_mb<>0)
   )
   OR (
     grant_row.grant_status IN ('credited','reversal_review')
     AND (
       grant_row.calculated_ai_tokens<>
         CASE WHEN intent.intent_type='permanent' AND grant_row.first_purchase_applied=0
              THEN intent.base_ai_tokens ELSE intent.quoted_ai_tokens END
       OR grant_row.calculated_storage_mb<>
         CASE WHEN intent.intent_type='permanent' AND grant_row.first_purchase_applied=0
              THEN intent.base_storage_mb ELSE intent.quoted_storage_mb END
     )
   );

SELECT '[59] invalid_credited_support_entitlement_ai' AS check_name, grant_row.id AS detail
FROM support_entitlement_grants grant_row
LEFT JOIN ai_bonus_ledger ledger ON ledger.id=grant_row.ai_ledger_entry_id
WHERE grant_row.grant_status='credited'
  AND grant_row.granted_ai_tokens>0
  AND grant_row.user_id IS NOT NULL
  AND (
    ledger.id IS NULL
    OR ledger.entry_type<>'credit'
    OR ledger.source_type NOT IN ('support_package','support_campaign')
    OR ledger.amount_tokens<>grant_row.granted_ai_tokens
    OR NOT (ledger.user_id <=> grant_row.user_id)
  );

SELECT '[59] invalid_credited_support_entitlement_storage' AS check_name, grant_row.id AS detail
FROM support_entitlement_grants grant_row
LEFT JOIN points_log storage_log
  ON storage_log.user_id=grant_row.user_id
 AND storage_log.ref=grant_row.storage_log_ref
 AND storage_log.reason=CONCAT('storage:',
   CASE WHEN grant_row.entitlement_type='campaign' THEN 'support_campaign' ELSE 'support_package' END)
WHERE grant_row.grant_status='credited'
  AND grant_row.granted_storage_mb>0
  AND grant_row.user_id IS NOT NULL
  AND (grant_row.storage_log_ref IS NULL OR storage_log.id IS NULL);

-- 60) 社区投票与逐消息已读回执结构、归属及隐私边界必须完整（期望 0 行）
SELECT '[60] missing_community_chat_poll_receipt_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'community_chat_polls' t UNION ALL
  SELECT 'community_chat_poll_options' UNION ALL
  SELECT 'community_chat_poll_votes' UNION ALL
  SELECT 'community_chat_poll_multi_votes' UNION ALL
  SELECT 'community_chat_message_read_receipts'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t AND actual.engine='InnoDB'
WHERE actual.table_name IS NULL;

SELECT '[60] missing_community_chat_poll_receipt_column' AS check_name, expected.n AS detail
FROM (
  SELECT 'community_chat_messages' tab, 'read_receipt_enabled' col,
         'community_chat_messages.read_receipt_enabled' n UNION ALL
  SELECT 'community_chat_polls', 'message_id', 'community_chat_polls.message_id' UNION ALL
  SELECT 'community_chat_polls', 'selection_mode', 'community_chat_polls.selection_mode' UNION ALL
  SELECT 'community_chat_polls', 'max_selections', 'community_chat_polls.max_selections' UNION ALL
  SELECT 'community_chat_polls', 'ends_at_utc', 'community_chat_polls.ends_at_utc' UNION ALL
  SELECT 'community_chat_polls', 'closed_at_utc', 'community_chat_polls.closed_at_utc' UNION ALL
  SELECT 'community_chat_poll_options', 'public_id', 'community_chat_poll_options.public_id' UNION ALL
  SELECT 'community_chat_poll_options', 'message_id', 'community_chat_poll_options.message_id' UNION ALL
  SELECT 'community_chat_poll_options', 'sort_order', 'community_chat_poll_options.sort_order' UNION ALL
  SELECT 'community_chat_poll_votes', 'message_id', 'community_chat_poll_votes.message_id' UNION ALL
  SELECT 'community_chat_poll_votes', 'user_id', 'community_chat_poll_votes.user_id' UNION ALL
  SELECT 'community_chat_poll_votes', 'option_id', 'community_chat_poll_votes.option_id' UNION ALL
  SELECT 'community_chat_poll_multi_votes', 'message_id',
         'community_chat_poll_multi_votes.message_id' UNION ALL
  SELECT 'community_chat_poll_multi_votes', 'user_id',
         'community_chat_poll_multi_votes.user_id' UNION ALL
  SELECT 'community_chat_poll_multi_votes', 'option_id',
         'community_chat_poll_multi_votes.option_id' UNION ALL
  SELECT 'community_chat_message_read_receipts', 'message_id',
         'community_chat_message_read_receipts.message_id' UNION ALL
  SELECT 'community_chat_message_read_receipts', 'user_id',
         'community_chat_message_read_receipts.user_id' UNION ALL
  SELECT 'community_chat_message_read_receipts', 'first_seen_at',
         'community_chat_message_read_receipts.first_seen_at'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[60] invalid_community_chat_poll_selection_column' AS check_name,
  CONCAT(actual.table_name, '.', actual.column_name, ' actual=',
         IFNULL(actual.column_type, 'NULL'), '/', IFNULL(actual.column_default, 'NULL'), '/',
         IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_polls'
  AND (
    (actual.column_name='selection_mode' AND NOT (
      actual.is_nullable='NO'
      AND actual.column_default='single'
      AND actual.column_type='varchar(16)'
      AND actual.character_set_name='ascii'
      AND actual.collation_name='ascii_bin'
    ))
    OR
    (actual.column_name='max_selections' AND NOT (
      actual.is_nullable='NO'
      AND actual.column_default='1'
      AND actual.data_type='tinyint'
      AND actual.column_type LIKE 'tinyint%unsigned'
    ))
  );

SELECT '[60] missing_community_chat_poll_receipt_index' AS check_name,
  CONCAT(expected.tab, '.', expected.ix) AS detail
FROM (
  SELECT 'community_chat_polls' tab, 'PRIMARY' ix UNION ALL
  SELECT 'community_chat_polls', 'idx_community_chat_poll_deadline' UNION ALL
  SELECT 'community_chat_poll_options', 'PRIMARY' UNION ALL
  SELECT 'community_chat_poll_options', 'uk_community_chat_poll_option_public' UNION ALL
  SELECT 'community_chat_poll_options', 'uk_community_chat_poll_option_order' UNION ALL
  SELECT 'community_chat_poll_options', 'idx_community_chat_poll_option_message' UNION ALL
  SELECT 'community_chat_poll_votes', 'PRIMARY' UNION ALL
  SELECT 'community_chat_poll_votes', 'idx_community_chat_poll_vote_option' UNION ALL
  SELECT 'community_chat_poll_votes', 'idx_community_chat_poll_vote_user_time' UNION ALL
  SELECT 'community_chat_poll_multi_votes', 'PRIMARY' UNION ALL
  SELECT 'community_chat_poll_multi_votes', 'idx_community_chat_poll_multi_vote_option' UNION ALL
  SELECT 'community_chat_poll_multi_votes', 'idx_community_chat_poll_multi_vote_user_time' UNION ALL
  SELECT 'community_chat_message_read_receipts', 'PRIMARY' UNION ALL
  SELECT 'community_chat_message_read_receipts', 'idx_community_chat_receipt_user_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

SELECT '[60] invalid_community_chat_poll_receipt_index' AS check_name,
  CONCAT(
    expected.tab, '.', expected.ix,
    ' 实际=', IFNULL(CONCAT(actual.non_unique, '/', actual.cols), '缺失')
  ) AS detail
FROM (
  SELECT 'community_chat_polls' tab, 'PRIMARY' ix, 0 non_unique, 'message_id' cols UNION ALL
  SELECT 'community_chat_polls', 'idx_community_chat_poll_deadline', 1, 'ends_at_utc,message_id' UNION ALL
  SELECT 'community_chat_poll_options', 'PRIMARY', 0, 'id' UNION ALL
  SELECT 'community_chat_poll_options', 'uk_community_chat_poll_option_public', 0, 'public_id' UNION ALL
  SELECT 'community_chat_poll_options', 'uk_community_chat_poll_option_order', 0, 'message_id,sort_order' UNION ALL
  SELECT 'community_chat_poll_options', 'idx_community_chat_poll_option_message', 1, 'message_id,id' UNION ALL
  SELECT 'community_chat_poll_votes', 'PRIMARY', 0, 'message_id,user_id' UNION ALL
  SELECT 'community_chat_poll_votes', 'idx_community_chat_poll_vote_option', 1, 'message_id,option_id' UNION ALL
  SELECT 'community_chat_poll_votes', 'idx_community_chat_poll_vote_user_time', 1, 'user_id,update_time,message_id' UNION ALL
  SELECT 'community_chat_poll_multi_votes', 'PRIMARY', 0, 'message_id,user_id,option_id' UNION ALL
  SELECT 'community_chat_poll_multi_votes', 'idx_community_chat_poll_multi_vote_option', 1, 'message_id,option_id' UNION ALL
  SELECT 'community_chat_poll_multi_votes', 'idx_community_chat_poll_multi_vote_user_time', 1, 'user_id,update_time,message_id' UNION ALL
  SELECT 'community_chat_message_read_receipts', 'PRIMARY', 0, 'message_id,user_id' UNION ALL
  SELECT 'community_chat_message_read_receipts', 'idx_community_chat_receipt_user_time', 1, 'user_id,first_seen_at,message_id'
) expected
LEFT JOIN (
  SELECT table_name, index_name, MIN(non_unique) AS non_unique,
         GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND table_name IN (
      'community_chat_polls',
      'community_chat_poll_options',
      'community_chat_poll_votes',
      'community_chat_poll_multi_votes',
      'community_chat_message_read_receipts'
    )
  GROUP BY table_name, index_name
) actual ON actual.table_name=expected.tab AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL
   OR actual.non_unique<>expected.non_unique
   OR actual.cols<>expected.cols;

SELECT '[60] invalid_community_chat_poll' AS check_name, poll.message_id AS detail
FROM community_chat_polls poll
LEFT JOIN community_chat_messages message ON message.id=poll.message_id
WHERE message.id IS NULL
   OR message.message_kind<>'poll'
   OR (poll.closed_at_utc IS NULL)<>(poll.closed_by IS NULL)
   OR (poll.closed_at_utc IS NOT NULL AND poll.closed_at_utc>=poll.ends_at_utc);

-- message.create_time 沿用数据库会话本地时间，不能与 *_utc 字段直接比较；只比较同为 UTC 的截止/关闭字段。
SELECT '[60] invalid_community_chat_poll_message' AS check_name, message.id AS detail
FROM community_chat_messages message
LEFT JOIN community_chat_polls poll ON poll.message_id=message.id
WHERE (message.message_kind='poll' AND poll.message_id IS NULL)
   OR (message.message_kind<>'poll' AND poll.message_id IS NOT NULL);

SELECT '[60] invalid_community_chat_poll_option_count' AS check_name, poll.message_id AS detail
FROM community_chat_polls poll
LEFT JOIN community_chat_poll_options option_row ON option_row.message_id=poll.message_id
GROUP BY poll.message_id
HAVING COUNT(option_row.id)<2 OR COUNT(option_row.id)>10;

SELECT '[60] invalid_community_chat_poll_selection' AS check_name, poll.message_id AS detail
FROM community_chat_polls poll
LEFT JOIN (
  SELECT message_id, COUNT(*) AS option_count
  FROM community_chat_poll_options
  GROUP BY message_id
) option_summary ON option_summary.message_id=poll.message_id
WHERE poll.selection_mode NOT IN ('single','multiple')
   OR (poll.selection_mode='single' AND poll.max_selections<>1)
   OR (poll.selection_mode='multiple' AND (
        poll.max_selections<2 OR poll.max_selections>COALESCE(option_summary.option_count, 0)
      ));

SELECT '[60] invalid_community_chat_poll_option' AS check_name, option_row.id AS detail
FROM community_chat_poll_options option_row
LEFT JOIN community_chat_polls poll ON poll.message_id=option_row.message_id
WHERE poll.message_id IS NULL OR CHAR_LENGTH(TRIM(option_row.label))=0;

SELECT '[60] invalid_community_chat_poll_vote' AS check_name,
  CONCAT(vote.message_id, ':', vote.user_id) AS detail
FROM community_chat_poll_votes vote
LEFT JOIN community_chat_poll_options option_row ON option_row.id=vote.option_id
LEFT JOIN community_chat_polls poll ON poll.message_id=vote.message_id
LEFT JOIN user voter ON voter.id=vote.user_id
WHERE option_row.id IS NULL
   OR option_row.message_id<>vote.message_id
   OR poll.message_id IS NULL
   OR poll.selection_mode<>'single'
   OR voter.id IS NULL
   OR COALESCE(voter.del_flag, '1')<>'0'
   OR COALESCE(voter.role, 'deleted')='deleted';

SELECT '[60] invalid_community_chat_poll_multi_vote' AS check_name,
  CONCAT(vote.message_id, ':', vote.user_id, ':', vote.option_id) AS detail
FROM community_chat_poll_multi_votes vote
LEFT JOIN community_chat_poll_options option_row ON option_row.id=vote.option_id
LEFT JOIN community_chat_polls poll ON poll.message_id=vote.message_id
LEFT JOIN user voter ON voter.id=vote.user_id
WHERE option_row.id IS NULL
   OR option_row.message_id<>vote.message_id
   OR poll.message_id IS NULL
   OR poll.selection_mode<>'multiple'
   OR voter.id IS NULL
   OR COALESCE(voter.del_flag, '1')<>'0'
   OR COALESCE(voter.role, 'deleted')='deleted';

SELECT '[60] invalid_community_chat_poll_multi_vote_count' AS check_name,
  CONCAT(vote.message_id, ':', vote.user_id, ':', COUNT(*), '/', MAX(poll.max_selections)) AS detail
FROM community_chat_poll_multi_votes vote
JOIN community_chat_polls poll ON poll.message_id=vote.message_id
GROUP BY vote.message_id, vote.user_id
HAVING COUNT(*)>MAX(poll.max_selections);

SELECT '[60] invalid_community_chat_read_receipt_flag' AS check_name, message.id AS detail
FROM community_chat_messages message
LEFT JOIN user author ON author.id=message.user_id
WHERE message.read_receipt_enabled NOT IN (0,1)
   OR (message.read_receipt_enabled=1 AND COALESCE(author.role, '')<>'root');

SELECT '[60] invalid_community_chat_read_receipt' AS check_name,
  CONCAT(receipt.message_id, ':', receipt.user_id) AS detail
FROM community_chat_message_read_receipts receipt
LEFT JOIN community_chat_messages message ON message.id=receipt.message_id
LEFT JOIN user author ON author.id=message.user_id
LEFT JOIN user reader ON reader.id=receipt.user_id
WHERE message.id IS NULL
   OR message.read_receipt_enabled<>1
   OR COALESCE(author.role, '')<>'root'
   OR reader.id IS NULL
   OR COALESCE(reader.del_flag, '1')<>'0'
   OR COALESCE(reader.role, 'deleted')='deleted'
   OR receipt.user_id=message.user_id;

-- 61) 标签说明必须与标签元信息同表持久化（期望 0 行）
SELECT '[61] missing_tag_description' AS check_name, 'tag.description' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE()
    AND TABLE_NAME='tag'
    AND COLUMN_NAME='description'
    AND CHARACTER_MAXIMUM_LENGTH=500
);

-- 62) 知识工具箱的任务链路与持续工作区必须完整（期望 0 行）
SELECT '[62] missing_toolbox_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'toolbox_quotes' t UNION ALL
  SELECT 'toolbox_jobs' UNION ALL
  SELECT 'toolbox_job_inputs' UNION ALL
  SELECT 'toolbox_artifacts' UNION ALL
  SELECT 'toolbox_save_receipts' UNION ALL
  SELECT 'toolbox_workspaces' UNION ALL
  SELECT 'toolbox_workspace_resources' UNION ALL
  SELECT 'toolbox_workspace_items' UNION ALL
  SELECT 'toolbox_workspace_sessions'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.t AND actual.engine='InnoDB'
WHERE actual.table_name IS NULL;

SELECT '[62] missing_toolbox_column' AS check_name, CONCAT(expected.tab, '.', expected.col) AS detail
FROM (
  SELECT 'toolbox_quotes' tab, 'input_digest' col UNION ALL
  SELECT 'toolbox_quotes', 'billing_medium' UNION ALL
  SELECT 'toolbox_quotes', 'input_snapshot_json' UNION ALL
  SELECT 'toolbox_quotes', 'quoted_points' UNION ALL
  SELECT 'toolbox_quotes', 'expires_at' UNION ALL
  SELECT 'toolbox_jobs', 'client_request_id' UNION ALL
  SELECT 'toolbox_jobs', 'billing_medium' UNION ALL
  SELECT 'toolbox_jobs', 'input_digest' UNION ALL
  SELECT 'toolbox_jobs', 'status' UNION ALL
  SELECT 'toolbox_jobs', 'billing_status' UNION ALL
  SELECT 'toolbox_jobs', 'save_status' UNION ALL
  SELECT 'toolbox_jobs', 'points_operation_id' UNION ALL
  SELECT 'toolbox_jobs', 'external_cost_committed' UNION ALL
  SELECT 'toolbox_job_inputs', 'input_type' UNION ALL
  SELECT 'toolbox_job_inputs', 'resource_id' UNION ALL
  SELECT 'toolbox_job_inputs', 'document_source_id' UNION ALL
  SELECT 'toolbox_artifacts', 'artifact_version' UNION ALL
  SELECT 'toolbox_artifacts', 'content' UNION ALL
  SELECT 'toolbox_artifacts', 'coverage_json' UNION ALL
  SELECT 'toolbox_save_receipts', 'receipt_key' UNION ALL
  SELECT 'toolbox_save_receipts', 'idempotency_key' UNION ALL
  SELECT 'toolbox_save_receipts', 'status' UNION ALL
  SELECT 'toolbox_save_receipts', 'lease_token' UNION ALL
  SELECT 'toolbox_save_receipts', 'save_generation' UNION ALL
  SELECT 'toolbox_workspaces', 'kind' UNION ALL
  SELECT 'toolbox_workspaces', 'status' UNION ALL
  SELECT 'toolbox_workspaces', 'next_step' UNION ALL
  SELECT 'toolbox_workspace_resources', 'resource_version' UNION ALL
  SELECT 'toolbox_workspace_resources', 'resource_title' UNION ALL
  SELECT 'toolbox_workspace_items', 'lane' UNION ALL
  SELECT 'toolbox_workspace_items', 'status' UNION ALL
  SELECT 'toolbox_workspace_sessions', 'summary' UNION ALL
  SELECT 'toolbox_workspace_sessions', 'next_step'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[62] invalid_toolbox_column_shape' AS check_name,
  CONCAT(expected.tab, '.', expected.col, '=', COALESCE(actual.column_type, 'missing')) AS detail
FROM (
  SELECT 'toolbox_quotes' tab, 'input_digest' col, 'char' data_type, 64 char_len, 'NO' nullable_flag UNION ALL
  SELECT 'toolbox_quotes', 'billing_medium', 'varchar', 16, 'NO' UNION ALL
  SELECT 'toolbox_quotes', 'input_snapshot_json', 'json', NULL, 'NO' UNION ALL
  SELECT 'toolbox_jobs', 'client_request_id', 'varchar', 64, 'NO' UNION ALL
  SELECT 'toolbox_jobs', 'billing_medium', 'varchar', 16, 'NO' UNION ALL
  SELECT 'toolbox_jobs', 'status', 'varchar', 24, 'NO' UNION ALL
  SELECT 'toolbox_jobs', 'billing_status', 'varchar', 24, 'NO' UNION ALL
  SELECT 'toolbox_jobs', 'save_status', 'varchar', 16, 'NO' UNION ALL
  SELECT 'toolbox_jobs', 'locked_by', 'varchar', 128, 'YES' UNION ALL
  SELECT 'toolbox_job_inputs', 'resource_id', 'varchar', 128, 'YES' UNION ALL
  SELECT 'toolbox_artifacts', 'content', 'mediumtext', NULL, 'NO' UNION ALL
  SELECT 'toolbox_artifacts', 'coverage_json', 'json', NULL, 'YES' UNION ALL
  SELECT 'toolbox_save_receipts', 'receipt_key', 'char', 64, 'NO' UNION ALL
  SELECT 'toolbox_save_receipts', 'idempotency_key', 'varchar', 128, 'NO' UNION ALL
  SELECT 'toolbox_save_receipts', 'status', 'varchar', 16, 'NO' UNION ALL
  SELECT 'toolbox_save_receipts', 'lease_token', 'char', 36, 'YES' UNION ALL
  SELECT 'toolbox_save_receipts', 'save_generation', 'int', NULL, 'NO' UNION ALL
  SELECT 'toolbox_workspaces', 'title', 'varchar', 120, 'NO' UNION ALL
  SELECT 'toolbox_workspaces', 'status', 'varchar', 16, 'NO' UNION ALL
  SELECT 'toolbox_workspace_resources', 'resource_version', 'varchar', 128, 'NO' UNION ALL
  SELECT 'toolbox_workspace_items', 'content', 'text', NULL, 'YES' UNION ALL
  SELECT 'toolbox_workspace_sessions', 'summary', 'varchar', 1000, 'YES'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.column_name=expected.col
WHERE actual.column_name IS NULL
   OR LOWER(actual.data_type)<>expected.data_type
   OR (expected.char_len IS NOT NULL AND COALESCE(actual.character_maximum_length, 0)<>expected.char_len)
   OR actual.is_nullable<>expected.nullable_flag;

SELECT '[62] invalid_toolbox_column_default' AS check_name,
  CONCAT(expected.tab, '.', expected.col, '=', COALESCE(actual.column_default, 'NULL')) AS detail
FROM (
  SELECT 'toolbox_quotes' tab, 'billing_medium' col, 'points' expected_default UNION ALL
  SELECT 'toolbox_jobs', 'billing_medium', 'points' UNION ALL
  SELECT 'toolbox_jobs', 'status', 'queued' UNION ALL
  SELECT 'toolbox_jobs', 'billing_status', 'reserved' UNION ALL
  SELECT 'toolbox_jobs', 'save_status', 'unsaved' UNION ALL
  SELECT 'toolbox_save_receipts', 'status', 'saving' UNION ALL
  SELECT 'toolbox_save_receipts', 'save_generation', '1' UNION ALL
  SELECT 'toolbox_workspaces', 'status', 'active' UNION ALL
  SELECT 'toolbox_workspace_items', 'status', 'open'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.column_name=expected.col
WHERE actual.column_name IS NULL OR COALESCE(actual.column_default, '')<>expected.expected_default;

SELECT '[62] invalid_points_operation_status_width' AS check_name,
  CONCAT('points_economy_operations.status=', actual.column_type) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='points_economy_operations'
  AND actual.column_name='status'
  AND COALESCE(actual.character_maximum_length, 0)<24;

SELECT '[62] missing_toolbox_index' AS check_name, CONCAT(expected.tab, '.', expected.ix) AS detail
FROM (
  SELECT 'toolbox_quotes' tab, 'uk_toolbox_quote_request' ix UNION ALL
  SELECT 'toolbox_quotes', 'idx_toolbox_quote_expiry' UNION ALL
  SELECT 'toolbox_jobs', 'uk_toolbox_job_request' UNION ALL
  SELECT 'toolbox_jobs', 'uk_toolbox_job_quote' UNION ALL
  SELECT 'toolbox_jobs', 'idx_toolbox_job_claim' UNION ALL
  SELECT 'toolbox_job_inputs', 'uk_toolbox_job_input_order' UNION ALL
  SELECT 'toolbox_artifacts', 'uk_toolbox_artifact_job' UNION ALL
  SELECT 'toolbox_save_receipts', 'uk_toolbox_save_receipt' UNION ALL
  SELECT 'toolbox_save_receipts', 'uk_toolbox_save_request' UNION ALL
  SELECT 'toolbox_workspaces', 'idx_toolbox_workspace_user_kind' UNION ALL
  SELECT 'toolbox_workspace_resources', 'uk_toolbox_workspace_resource' UNION ALL
  SELECT 'toolbox_workspace_items', 'idx_toolbox_workspace_item_lane' UNION ALL
  SELECT 'toolbox_workspace_sessions', 'idx_toolbox_workspace_session_time'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

SELECT '[62] invalid_toolbox_index_definition' AS check_name,
  CONCAT(
    expected.tab, '.', expected.ix, '=',
    COALESCE(CONCAT(IF(actual.non_unique=0, 'UNIQUE ', ''), actual.index_columns), 'missing')
  ) AS detail
FROM (
  SELECT 'toolbox_quotes' tab, 'uk_toolbox_quote_request' ix, 0 non_unique, 'user_id,request_id' index_columns UNION ALL
  SELECT 'toolbox_quotes', 'idx_toolbox_quote_expiry', 1, 'status,expires_at' UNION ALL
  SELECT 'toolbox_jobs', 'uk_toolbox_job_request', 0, 'user_id,client_request_id' UNION ALL
  SELECT 'toolbox_jobs', 'uk_toolbox_job_quote', 0, 'quote_id' UNION ALL
  SELECT 'toolbox_jobs', 'idx_toolbox_job_claim', 1, 'status,available_at,locked_at' UNION ALL
  SELECT 'toolbox_job_inputs', 'uk_toolbox_job_input_order', 0, 'job_id,input_index' UNION ALL
  SELECT 'toolbox_artifacts', 'uk_toolbox_artifact_job', 0, 'job_id' UNION ALL
  SELECT 'toolbox_save_receipts', 'uk_toolbox_save_receipt', 0, 'receipt_key' UNION ALL
  SELECT 'toolbox_save_receipts', 'uk_toolbox_save_request', 0, 'user_id,idempotency_key' UNION ALL
  SELECT 'toolbox_workspaces', 'idx_toolbox_workspace_user_kind', 1, 'user_id,kind,status,updated_at' UNION ALL
  SELECT 'toolbox_workspace_resources', 'uk_toolbox_workspace_resource', 0, 'workspace_id,resource_type,resource_id' UNION ALL
  SELECT 'toolbox_workspace_items', 'idx_toolbox_workspace_item_lane', 1, 'workspace_id,lane,status,position' UNION ALL
  SELECT 'toolbox_workspace_sessions', 'idx_toolbox_workspace_session_time', 1, 'workspace_id,create_time'
) expected
LEFT JOIN (
  SELECT table_name, index_name, MIN(non_unique) non_unique,
         GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') index_columns
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
  GROUP BY table_name, index_name
) actual ON actual.table_name=expected.tab AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL
   OR actual.non_unique<>expected.non_unique
   OR actual.index_columns<>expected.index_columns;

-- 63) 每日回顾会话、固定条目、枚举状态与抑制事实必须完整（期望 0 行）
SELECT '[63] missing_daily_review_table' AS check_name, expected.t AS detail
FROM (
  SELECT 'daily_content_review_sessions' t UNION ALL
  SELECT 'daily_content_review_items'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.t
 AND actual.engine='InnoDB'
WHERE actual.table_name IS NULL;

SELECT '[63] missing_daily_review_column' AS check_name, CONCAT(expected.tab, '.', expected.col) AS detail
FROM (
  SELECT 'daily_content_review_sessions' tab, 'id' col UNION ALL
  SELECT 'daily_content_review_sessions', 'user_id' UNION ALL
  SELECT 'daily_content_review_sessions', 'review_date' UNION ALL
  SELECT 'daily_content_review_sessions', 'timezone' UNION ALL
  SELECT 'daily_content_review_sessions', 'status' UNION ALL
  SELECT 'daily_content_review_sessions', 'item_count' UNION ALL
  SELECT 'daily_content_review_sessions', 'completed_at' UNION ALL
  SELECT 'daily_content_review_sessions', 'skipped_at' UNION ALL
  SELECT 'daily_content_review_sessions', 'create_time' UNION ALL
  SELECT 'daily_content_review_sessions', 'update_time' UNION ALL
  SELECT 'daily_content_review_items', 'id' UNION ALL
  SELECT 'daily_content_review_items', 'session_id' UNION ALL
  SELECT 'daily_content_review_items', 'user_id' UNION ALL
  SELECT 'daily_content_review_items', 'slot' UNION ALL
  SELECT 'daily_content_review_items', 'resource_type' UNION ALL
  SELECT 'daily_content_review_items', 'resource_id' UNION ALL
  SELECT 'daily_content_review_items', 'resource_date' UNION ALL
  SELECT 'daily_content_review_items', 'reason_code' UNION ALL
  SELECT 'daily_content_review_items', 'reason_tag_id' UNION ALL
  SELECT 'daily_content_review_items', 'action' UNION ALL
  SELECT 'daily_content_review_items', 'acted_at' UNION ALL
  SELECT 'daily_content_review_items', 'create_time' UNION ALL
  SELECT 'daily_content_review_items', 'update_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL;

SELECT '[63] invalid_daily_review_table_shape' AS check_name,
  CONCAT(expected.tab, '=', COALESCE(actual.engine, 'missing'), '/', COALESCE(actual.table_collation, 'missing'), '/',
         COALESCE(actual.row_format, 'missing')) AS detail
FROM (
  SELECT 'daily_content_review_sessions' tab UNION ALL
  SELECT 'daily_content_review_items'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.tab
WHERE actual.table_name IS NULL
   OR actual.engine<>'InnoDB'
   OR actual.table_collation<>'utf8mb4_unicode_ci'
   OR UPPER(actual.row_format)<>'DYNAMIC';

SELECT '[63] invalid_daily_review_column_shape' AS check_name,
  CONCAT(
    expected.tab, '.', expected.col, ' actual=',
    COALESCE(
      CONCAT(
        actual.ordinal_position, '/', actual.column_type, '/', actual.is_nullable, '/',
        COALESCE(actual.column_default, 'NULL'), '/', COALESCE(actual.character_set_name, 'NULL'), '/',
        COALESCE(actual.collation_name, 'NULL'), '/', COALESCE(actual.extra, '')
      ),
      'missing'
    )
  ) AS detail
FROM (
  SELECT 'daily_content_review_sessions' tab, 1 pos, 'id' col, 'char(36)' ct, 'NO' nullable_flag,
    CAST(NULL AS CHAR) dflt, 'ascii' charset_name, 'ascii_bin' collation_name, '' extra UNION ALL
  SELECT 'daily_content_review_sessions', 2, 'user_id', 'varchar(64)', 'NO', CAST(NULL AS CHAR),
    'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 'daily_content_review_sessions', 3, 'review_date', 'date', 'NO', CAST(NULL AS CHAR),
    CAST(NULL AS CHAR), CAST(NULL AS CHAR), '' UNION ALL
  SELECT 'daily_content_review_sessions', 4, 'timezone', 'varchar(64)', 'NO', CAST(NULL AS CHAR),
    'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 'daily_content_review_sessions', 5, 'status', 'varchar(16)', 'NO', 'active',
    'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 'daily_content_review_sessions', 6, 'item_count', 'tinyint(3) unsigned', 'NO', '0',
    CAST(NULL AS CHAR), CAST(NULL AS CHAR), '' UNION ALL
  SELECT 'daily_content_review_sessions', 7, 'completed_at', 'datetime', 'YES', CAST(NULL AS CHAR),
    CAST(NULL AS CHAR), CAST(NULL AS CHAR), '' UNION ALL
  SELECT 'daily_content_review_sessions', 8, 'skipped_at', 'datetime', 'YES', CAST(NULL AS CHAR),
    CAST(NULL AS CHAR), CAST(NULL AS CHAR), '' UNION ALL
  SELECT 'daily_content_review_sessions', 9, 'create_time', 'datetime', 'NO', 'CURRENT_TIMESTAMP',
    CAST(NULL AS CHAR), CAST(NULL AS CHAR), '' UNION ALL
  SELECT 'daily_content_review_sessions', 10, 'update_time', 'datetime', 'NO', 'CURRENT_TIMESTAMP',
    CAST(NULL AS CHAR), CAST(NULL AS CHAR), 'on update CURRENT_TIMESTAMP' UNION ALL
  SELECT 'daily_content_review_items', 1, 'id', 'char(36)', 'NO', CAST(NULL AS CHAR),
    'ascii', 'ascii_bin', '' UNION ALL
  SELECT 'daily_content_review_items', 2, 'session_id', 'char(36)', 'NO', CAST(NULL AS CHAR),
    'ascii', 'ascii_bin', '' UNION ALL
  SELECT 'daily_content_review_items', 3, 'user_id', 'varchar(64)', 'NO', CAST(NULL AS CHAR),
    'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 'daily_content_review_items', 4, 'slot', 'tinyint(3) unsigned', 'NO', CAST(NULL AS CHAR),
    CAST(NULL AS CHAR), CAST(NULL AS CHAR), '' UNION ALL
  SELECT 'daily_content_review_items', 5, 'resource_type', 'varchar(16)', 'NO', CAST(NULL AS CHAR),
    'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 'daily_content_review_items', 6, 'resource_id', 'varchar(255)', 'NO', CAST(NULL AS CHAR),
    'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 'daily_content_review_items', 7, 'resource_date', 'date', 'YES', CAST(NULL AS CHAR),
    CAST(NULL AS CHAR), CAST(NULL AS CHAR), '' UNION ALL
  SELECT 'daily_content_review_items', 8, 'reason_code', 'varchar(24)', 'NO', CAST(NULL AS CHAR),
    'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 'daily_content_review_items', 9, 'reason_tag_id', 'varchar(255)', 'YES', CAST(NULL AS CHAR),
    'utf8', 'utf8_general_ci', '' UNION ALL
  SELECT 'daily_content_review_items', 10, 'action', 'varchar(24)', 'NO', 'pending',
    'utf8mb4', 'utf8mb4_unicode_ci', '' UNION ALL
  SELECT 'daily_content_review_items', 11, 'acted_at', 'datetime', 'YES', CAST(NULL AS CHAR),
    CAST(NULL AS CHAR), CAST(NULL AS CHAR), '' UNION ALL
  SELECT 'daily_content_review_items', 12, 'create_time', 'datetime', 'NO', 'CURRENT_TIMESTAMP',
    CAST(NULL AS CHAR), CAST(NULL AS CHAR), '' UNION ALL
  SELECT 'daily_content_review_items', 13, 'update_time', 'datetime', 'NO', 'CURRENT_TIMESTAMP',
    CAST(NULL AS CHAR), CAST(NULL AS CHAR), 'on update CURRENT_TIMESTAMP'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.column_name=expected.col
WHERE actual.column_name IS NULL
   OR actual.ordinal_position<>expected.pos
   OR LOWER(actual.column_type)<>expected.ct
   OR actual.is_nullable<>expected.nullable_flag
   OR NOT (actual.column_default <=> expected.dflt)
   OR NOT (actual.character_set_name <=> expected.charset_name)
   OR NOT (actual.collation_name <=> expected.collation_name)
   OR LOWER(COALESCE(actual.extra, ''))<>LOWER(expected.extra);

SELECT '[63] invalid_growth_recap_last_shown_date_shape' AS check_name,
  CONCAT('growth_recap_state.last_shown_date=', COALESCE(actual.column_type, 'missing'), '/',
         COALESCE(actual.is_nullable, 'missing'), '/', COALESCE(actual.column_default, 'NULL'), '/',
         COALESCE(actual.extra, '')) AS detail
FROM (SELECT 1) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='growth_recap_state'
 AND actual.column_name='last_shown_date'
WHERE actual.column_name IS NULL
   OR LOWER(actual.column_type)<>'date'
   OR actual.is_nullable<>'YES'
   OR actual.column_default IS NOT NULL
   OR COALESCE(actual.extra, '')<>'';

SELECT '[63] invalid_daily_review_identifier_collation' AS check_name,
  CONCAT(actual.table_name, '.', actual.column_name, '=', actual.character_set_name, '/', actual.collation_name) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND (
    (actual.table_name IN ('daily_content_review_sessions', 'daily_content_review_items')
      AND actual.column_name='user_id'
      AND (actual.character_set_name<>'utf8mb4' OR actual.collation_name<>'utf8mb4_unicode_ci'))
    OR (actual.table_name='daily_content_review_items'
      AND actual.column_name='reason_tag_id'
      AND (actual.character_set_name<>'utf8' OR actual.collation_name<>'utf8_general_ci'))
    OR (actual.table_name IN ('daily_content_review_sessions', 'daily_content_review_items')
      AND actual.column_name IN ('id', 'session_id')
      AND (actual.character_set_name<>'ascii' OR actual.collation_name<>'ascii_bin'))
  );

SELECT '[63] missing_daily_review_index' AS check_name, CONCAT(expected.tab, '.', expected.ix) AS detail
FROM (
  SELECT 'daily_content_review_sessions' tab, 'PRIMARY' ix UNION ALL
  SELECT 'daily_content_review_sessions', 'uk_daily_content_review_session_user_date' UNION ALL
  SELECT 'daily_content_review_sessions', 'idx_daily_content_review_session_user_status' UNION ALL
  SELECT 'daily_content_review_items', 'PRIMARY' UNION ALL
  SELECT 'daily_content_review_items', 'uk_daily_content_review_item_session_slot' UNION ALL
  SELECT 'daily_content_review_items', 'uk_daily_content_review_item_session_resource' UNION ALL
  SELECT 'daily_content_review_items', 'idx_daily_content_review_item_user_resource' UNION ALL
  SELECT 'daily_content_review_items', 'idx_daily_content_review_item_session_action'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.tab
 AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL;

SELECT '[63] invalid_daily_review_index_shape' AS check_name,
  CONCAT(expected.tab, '.', expected.ix, '=', COALESCE(CONCAT(actual.non_unique, '/', actual.cols), 'missing')) AS detail
FROM (
  SELECT 'daily_content_review_sessions' tab, 'PRIMARY' ix, 0 non_unique, 'id' cols UNION ALL
  SELECT 'daily_content_review_sessions', 'uk_daily_content_review_session_user_date', 0, 'user_id,review_date' UNION ALL
  SELECT 'daily_content_review_sessions', 'idx_daily_content_review_session_user_status', 1, 'user_id,status,review_date' UNION ALL
  SELECT 'daily_content_review_items', 'PRIMARY', 0, 'id' UNION ALL
  SELECT 'daily_content_review_items', 'uk_daily_content_review_item_session_slot', 0, 'session_id,slot' UNION ALL
  SELECT 'daily_content_review_items', 'uk_daily_content_review_item_session_resource', 0, 'session_id,resource_type,resource_id' UNION ALL
  SELECT 'daily_content_review_items', 'idx_daily_content_review_item_user_resource', 1,
    'user_id,resource_type,resource_id(128),create_time' UNION ALL
  SELECT 'daily_content_review_items', 'idx_daily_content_review_item_session_action', 1, 'session_id,action,slot'
) expected
LEFT JOIN (
  SELECT table_name, index_name, MAX(non_unique) non_unique,
    GROUP_CONCAT(
      CONCAT(column_name, IF(sub_part IS NULL, '', CONCAT('(', sub_part, ')')))
      ORDER BY seq_in_index SEPARATOR ','
    ) cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name IN ('daily_content_review_sessions', 'daily_content_review_items')
  GROUP BY table_name, index_name
) actual ON actual.table_name=expected.tab AND actual.index_name=expected.ix
WHERE actual.index_name IS NULL
   OR actual.non_unique<>expected.non_unique
   OR actual.cols<>expected.cols;

SELECT '[63] invalid_daily_review_foreign_key' AS check_name,
  'daily_content_review_items.fk_daily_content_review_item_session' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1
  FROM information_schema.referential_constraints constraint_row
  WHERE constraint_row.constraint_schema=DATABASE()
    AND constraint_row.table_name='daily_content_review_items'
    AND constraint_row.constraint_name='fk_daily_content_review_item_session'
    AND constraint_row.referenced_table_name='daily_content_review_sessions'
    AND constraint_row.delete_rule='CASCADE'
);

SELECT '[63] invalid_daily_review_foreign_key_mapping' AS check_name,
  CONCAT('fk_daily_content_review_item_session=', COALESCE(actual.mapping, 'missing'), '/', COALESCE(actual.delete_rule, 'missing')) AS detail
FROM (SELECT 1) expected
LEFT JOIN (
  SELECT mapping_row.constraint_name,
    GROUP_CONCAT(
      CONCAT(mapping_row.column_name, '->', mapping_row.referenced_table_name, '.', mapping_row.referenced_column_name)
      ORDER BY mapping_row.ordinal_position SEPARATOR ','
    ) mapping,
    MAX(constraint_row.delete_rule) delete_rule
  FROM information_schema.key_column_usage mapping_row
  INNER JOIN information_schema.referential_constraints constraint_row
    ON constraint_row.constraint_schema=mapping_row.constraint_schema
   AND constraint_row.table_name=mapping_row.table_name
   AND constraint_row.constraint_name=mapping_row.constraint_name
  WHERE mapping_row.constraint_schema=DATABASE()
    AND mapping_row.table_name='daily_content_review_items'
    AND mapping_row.constraint_name='fk_daily_content_review_item_session'
  GROUP BY mapping_row.constraint_name
) actual ON actual.constraint_name='fk_daily_content_review_item_session'
WHERE actual.constraint_name IS NULL
   OR actual.mapping<>'session_id->daily_content_review_sessions.id'
   OR actual.delete_rule<>'CASCADE';

SELECT '[63] invalid_daily_review_session_state' AS check_name,
  CONCAT(id, ':', status, ':', item_count) AS detail
FROM daily_content_review_sessions
WHERE BINARY status NOT IN ('active', 'completed', 'empty', 'skipped')
   OR item_count>3
   OR (BINARY status='empty' AND item_count<>0)
   OR (BINARY status<>'empty' AND item_count=0)
   OR (status='skipped' AND skipped_at IS NULL)
   OR (status<>'skipped' AND skipped_at IS NOT NULL)
   OR (status='completed' AND completed_at IS NULL)
   OR (status<>'completed' AND completed_at IS NOT NULL);

SELECT '[63] invalid_daily_review_item_state' AS check_name,
  CONCAT(id, ':', slot, ':', resource_type, ':', reason_code, ':', action) AS detail
FROM daily_content_review_items
WHERE slot NOT BETWEEN 1 AND 3
   OR BINARY resource_type NOT IN ('bookmark', 'note', 'file')
   OR BINARY reason_code NOT IN ('on_this_day', 'active_tag', 'buried')
   OR BINARY action NOT IN ('pending', 'opened', 'opened_tag_space', 'snoozed', 'dismissed')
   OR (action='pending' AND acted_at IS NOT NULL)
   OR (action<>'pending' AND acted_at IS NULL)
   OR (BINARY reason_code='active_tag' AND NULLIF(TRIM(reason_tag_id), '') IS NULL)
   OR (BINARY reason_code<>'active_tag' AND NULLIF(TRIM(reason_tag_id), '') IS NOT NULL)
   OR (BINARY action='opened_tag_space' AND BINARY reason_code<>'active_tag');

SELECT '[63] invalid_daily_review_item_owner' AS check_name, item.id AS detail
FROM daily_content_review_items item
LEFT JOIN daily_content_review_sessions session_row ON session_row.id=item.session_id
WHERE session_row.id IS NULL OR session_row.user_id<>item.user_id;

SELECT '[63] invalid_daily_review_item_count' AS check_name,
  CONCAT(session_row.id, ':stored=', session_row.item_count, ':actual=', COUNT(item.id)) AS detail
FROM daily_content_review_sessions session_row
LEFT JOIN daily_content_review_items item ON item.session_id=session_row.id
GROUP BY session_row.id, session_row.item_count
HAVING COUNT(item.id)<>session_row.item_count OR COUNT(item.id)>3;

-- 64) AI 运行中心必须可按创建时间 + 稳定 ID 做倒序游标扫描（期望 0 行）
SELECT '[64] invalid_ai_operations_index' AS check_name,
  CONCAT('idx_ai_execution_admin_created 实际=', IFNULL(actual.cols, '缺失')) AS detail
FROM (SELECT 1) expected
LEFT JOIN (
  SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND table_name='ai_executions'
    AND index_name='idx_ai_execution_admin_created'
) actual ON 1=1
WHERE actual.cols IS NULL OR actual.cols <> 'created_at,id';

SELECT '[64] invalid_ai_operations_provider_index' AS check_name,
  CONCAT('idx_ai_provider_span_provider_execution 实际=', IFNULL(actual.cols, '缺失')) AS detail
FROM (SELECT 1) expected
LEFT JOIN (
  SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND table_name='ai_provider_spans'
    AND index_name='idx_ai_provider_span_provider_execution'
) actual ON 1=1
WHERE actual.cols IS NULL OR actual.cols <> 'provider,execution_id';

-- 65) 整理中心 2.0 的附加事实、精确网址索引和健康观测分层必须完整（期望 0 行）
SELECT '[65] missing_organize_table' AS check_name, expected.table_name AS detail
FROM (
  SELECT 'organize_issue_suppressions' table_name UNION ALL
  SELECT 'organize_action_requests' UNION ALL
  SELECT 'bookmark_health_scan_jobs' UNION ALL
  SELECT 'bookmark_health_scan_items'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.table_name
WHERE actual.table_name IS NULL;

SELECT '[65] missing_organize_column' AS check_name, CONCAT(expected.table_name, '.', expected.column_name) AS detail
FROM (
  SELECT 'bookmark' table_name, 'url_exact_hash' column_name UNION ALL
  SELECT 'bookmark_health', 'observed_status' UNION ALL
  SELECT 'bookmark_health', 'observed_code' UNION ALL
  SELECT 'bookmark_health', 'checked_url_hash' UNION ALL
  SELECT 'bookmark_health', 'user_override' UNION ALL
  SELECT 'bookmark_health', 'override_at' UNION ALL
  SELECT 'bookmark_health', 'last_alive_at' UNION ALL
  SELECT 'bookmark_health', 'dns_missing_since' UNION ALL
  SELECT 'bookmark_health', 'suspect_changed_at' UNION ALL
  SELECT 'bookmark_health', 'redirect_url' UNION ALL
  SELECT 'bookmark_health', 'redirect_title' UNION ALL
  SELECT 'bookmark_health', 'redirect_kept' UNION ALL
  SELECT 'bookmark_health', 'replaced_url' UNION ALL
  SELECT 'bookmark_health_scan_jobs', 'run_id' UNION ALL
  SELECT 'bookmark_health_scan_jobs', 'lease_expires_at' UNION ALL
  SELECT 'bookmark_health_scan_jobs', 'processed' UNION ALL
  SELECT 'bookmark_health_scan_items', 'attempts' UNION ALL
  SELECT 'bookmark_health_scan_items', 'result_status' UNION ALL
  SELECT 'organize_issue_suppressions', 'context_hash' UNION ALL
  SELECT 'organize_action_requests', 'payload_hash' UNION ALL
  SELECT 'organize_action_requests', 'response_json'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.table_name
 AND actual.column_name=expected.column_name
WHERE actual.column_name IS NULL;

SELECT '[65] missing_organize_index' AS check_name, CONCAT(expected.table_name, '.', expected.index_name) AS detail
FROM (
  SELECT 'bookmark' table_name, 'idx_bookmark_exact_url' index_name UNION ALL
  SELECT 'bookmark_health', 'idx_bookmark_health_observed' UNION ALL
  SELECT 'bookmark_health_scan_jobs', 'uk_bookmark_health_scan_run' UNION ALL
  SELECT 'bookmark_health_scan_jobs', 'idx_bookmark_health_scan_claim' UNION ALL
  SELECT 'bookmark_health_scan_items', 'idx_bookmark_health_scan_item_claim' UNION ALL
  SELECT 'organize_issue_suppressions', 'uk_organize_suppression' UNION ALL
  SELECT 'organize_action_requests', 'PRIMARY'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.table_name
 AND actual.index_name=expected.index_name
WHERE actual.index_name IS NULL;

SELECT '[65] missing_bookmark_exact_hash' AS check_name, id AS detail
FROM bookmark
WHERE del_flag=0
  AND url IS NOT NULL
  AND url<>''
  AND (
    url_exact_hash IS NULL
    OR NOT (url_exact_hash <=> UNHEX(SHA2(CONVERT(url USING utf8mb4), 256)))
  )
LIMIT 100;

-- 66) 帮助中心栏目必须是独立元数据，不能由前端根据标题猜测（期望 0 行）
SELECT '[66] missing_help_section_column' AS check_name, 'knowledge_base.help_section' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1
  FROM information_schema.columns
  WHERE table_schema=DATABASE()
    AND table_name='knowledge_base'
    AND column_name='help_section'
);

SELECT '[66] invalid_help_section_column' AS check_name,
  CONCAT(column_type, '/', is_nullable, '/', IFNULL(column_default, 'NULL')) AS detail
FROM information_schema.columns
WHERE table_schema=DATABASE()
  AND table_name='knowledge_base'
  AND column_name='help_section'
  AND NOT (column_type='varchar(50)' AND is_nullable='YES' AND column_default IS NULL);

SELECT '[66] missing_public_help_section' AS check_name, CONCAT(id, ':', title) AS detail
FROM knowledge_base
WHERE category='帮助中心'
  AND status='public'
  AND COALESCE(admin_archived, 0)=0
  AND NULLIF(TRIM(help_section), '') IS NULL
LIMIT 100;

-- 67) 聊天临时附件必须保留元数据、按消息时间过期，并隔离云文件与聊天文件预览缓存（期望 0 行）
SELECT '[67] missing_community_chat_attachment_table' AS check_name,
  'community_chat_message_files' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1
  FROM information_schema.tables
  WHERE table_schema=DATABASE()
    AND table_name='community_chat_message_files'
    AND engine='InnoDB'
    AND table_collation='utf8mb4_unicode_ci'
);

SELECT '[67] missing_community_chat_attachment_column' AS check_name,
  CONCAT('community_chat_message_files.', expected.column_name) AS detail
FROM (
  SELECT 'id' column_name UNION ALL
  SELECT 'public_id' UNION ALL
  SELECT 'owner_user_id' UNION ALL
  SELECT 'room_id' UNION ALL
  SELECT 'message_id' UNION ALL
  SELECT 'object_key' UNION ALL
  SELECT 'file_name' UNION ALL
  SELECT 'content_type' UNION ALL
  SELECT 'file_size' UNION ALL
  SELECT 'status' UNION ALL
  SELECT 'sort_order' UNION ALL
  SELECT 'expires_at' UNION ALL
  SELECT 'expired_at' UNION ALL
  SELECT 'create_time' UNION ALL
  SELECT 'update_time'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_message_files'
 AND actual.column_name=expected.column_name
WHERE actual.column_name IS NULL;

SELECT '[67] invalid_community_chat_attachment_column' AS check_name,
  CONCAT(actual.column_name, ' actual=', actual.column_type, '/', actual.is_nullable, '/', IFNULL(actual.column_default, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_message_files'
  AND (
    (actual.column_name='object_key' AND actual.is_nullable<>'YES')
    OR (actual.column_name='file_name' AND NOT (actual.column_type='varchar(255)' AND actual.is_nullable='NO'))
    OR (actual.column_name='content_type' AND NOT (actual.column_type='varchar(160)' AND actual.is_nullable='NO' AND actual.column_default='application/octet-stream'))
    OR (actual.column_name='file_size' AND NOT (actual.data_type='bigint' AND actual.column_type LIKE '%unsigned' AND actual.is_nullable='NO'))
    OR (actual.column_name='status' AND NOT (actual.is_nullable='NO' AND actual.column_default='uploading'))
    OR (actual.column_name='sort_order' AND NOT (actual.is_nullable='NO' AND actual.column_default='0'))
    OR (actual.column_name='expires_at' AND actual.is_nullable<>'NO')
  );

SELECT '[67] invalid_community_chat_attachment_account_id_collation' AS check_name,
  CONCAT('owner_user_id actual=', IFNULL(actual.character_set_name, 'NULL'), '/', IFNULL(actual.collation_name, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='community_chat_message_files'
  AND actual.column_name='owner_user_id'
  AND (actual.character_set_name<>'utf8' OR actual.collation_name<>'utf8_general_ci');

SELECT '[67] invalid_community_chat_attachment_index' AS check_name,
  CONCAT(expected.index_name, ' actual=', IFNULL(actual.cols, '缺失'), '/', IFNULL(actual.non_unique, -1)) AS detail
FROM (
  SELECT 'PRIMARY' index_name, 0 non_unique, 'id' cols UNION ALL
  SELECT 'uk_community_chat_file_public', 0, 'public_id' UNION ALL
  SELECT 'uk_community_chat_file_object', 0, 'object_key' UNION ALL
  SELECT 'idx_community_chat_file_owner_status_expiry', 1, 'owner_user_id,status,expires_at,id' UNION ALL
  SELECT 'idx_community_chat_file_message_status_sort', 1, 'message_id,status,sort_order,id' UNION ALL
  SELECT 'idx_community_chat_file_status_expiry', 1, 'status,expires_at,id'
) expected
LEFT JOIN (
  SELECT index_name, MIN(non_unique) AS non_unique,
    GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND table_name='community_chat_message_files'
  GROUP BY index_name
) actual ON actual.index_name=expected.index_name
WHERE actual.index_name IS NULL
   OR actual.non_unique<>expected.non_unique
   OR actual.cols<>expected.cols;

SELECT '[67] invalid_community_chat_image_retention_column' AS check_name,
  CONCAT(expected.column_name, ' actual=', IFNULL(actual.column_type, '缺失'), '/', IFNULL(actual.is_nullable, '缺失')) AS detail
FROM (
  SELECT 'file_name' column_name, 'NO' is_nullable UNION ALL
  SELECT 'expired_at', 'YES' UNION ALL
  SELECT 'object_key', 'YES'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='community_chat_message_images'
 AND actual.column_name=expected.column_name
WHERE actual.column_name IS NULL OR actual.is_nullable<>expected.is_nullable;

SELECT '[67] invalid_file_preview_source_column' AS check_name,
  CONCAT(actual.column_name, ' actual=', actual.column_type, '/', actual.is_nullable, '/', IFNULL(actual.column_default, 'NULL')) AS detail
FROM information_schema.columns actual
WHERE actual.table_schema=DATABASE()
  AND actual.table_name='file_preview_artifacts'
  AND (
    (actual.column_name='source_type' AND NOT (
      actual.column_type='varchar(32)'
      AND actual.character_set_name='ascii'
      AND actual.collation_name='ascii_bin'
      AND actual.is_nullable='NO'
      AND actual.column_default='cloud_file'
    ))
    OR (actual.column_name='file_id' AND NOT (
      actual.data_type='bigint'
      AND actual.column_type LIKE '%unsigned'
      AND actual.is_nullable='NO'
    ))
  );

SELECT '[67] invalid_file_preview_source_index' AS check_name,
  CONCAT('uk_file_preview_artifact actual=', IFNULL(actual.cols, '缺失'), '/', IFNULL(actual.non_unique, -1)) AS detail
FROM (SELECT 1) expected
LEFT JOIN (
  SELECT MIN(non_unique) AS non_unique,
    GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') AS cols
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND table_name='file_preview_artifacts'
    AND index_name='uk_file_preview_artifact'
) actual ON 1=1
WHERE actual.cols IS NULL
   OR actual.non_unique<>0
   OR actual.cols<>'source_type,file_id,strategy,strategy_version,source_revision';

SELECT '[67] invalid_community_chat_attachment_expiry' AS check_name,
  CONCAT(attachment_kind, ':', public_id) AS detail
FROM (
  SELECT 'image' attachment_kind, image.public_id, image.expires_at, message.create_time
  FROM community_chat_message_images image
  INNER JOIN community_chat_messages message ON message.id=image.message_id
  UNION ALL
  SELECT 'file', chat_file.public_id, chat_file.expires_at, message.create_time
  FROM community_chat_message_files chat_file
  INNER JOIN community_chat_messages message ON message.id=chat_file.message_id
) attached
WHERE NOT (attached.expires_at <=> DATE_ADD(attached.create_time, INTERVAL 30 DAY))
LIMIT 100;

SELECT '[67] invalid_expired_community_chat_attachment_object' AS check_name,
  CONCAT(attachment_kind, ':', public_id) AS detail
FROM (
  SELECT 'image' attachment_kind, public_id, object_key, status FROM community_chat_message_images
  UNION ALL
  SELECT 'file', public_id, object_key, status FROM community_chat_message_files
) attachment
WHERE attachment.status='expired' AND attachment.object_key IS NOT NULL
LIMIT 100;
-- 68) 每日简报与 AI 标签建议的幂等产物、租约和复审字段必须完整（期望 0 行）
SELECT '[68] missing_daily_brief_or_ai_suggestion_table' AS check_name, expected.table_name AS detail
FROM (
  SELECT 'tag' table_name UNION ALL
  SELECT 'workbench_daily_briefs' UNION ALL
  SELECT 'organize_ai_tag_batches' UNION ALL
  SELECT 'organize_ai_tag_suggestions'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.table_name
WHERE actual.table_name IS NULL;

SELECT '[68] missing_daily_brief_or_ai_suggestion_column' AS check_name,
       CONCAT(expected.table_name, '.', expected.column_name) AS detail
FROM (
  SELECT 'tag' table_name, 'active_name' column_name UNION ALL
  SELECT 'workbench_daily_briefs', 'facts_json' UNION ALL
  SELECT 'workbench_daily_briefs', 'brief_json' UNION ALL
  SELECT 'workbench_daily_briefs', 'lease_expires_at' UNION ALL
  SELECT 'organize_ai_tag_batches', 'group_id' UNION ALL
  SELECT 'organize_ai_tag_batches', 'client_request_id' UNION ALL
  SELECT 'organize_ai_tag_batches', 'payload_hash' UNION ALL
  SELECT 'organize_ai_tag_batches', 'lease_token' UNION ALL
  SELECT 'organize_ai_tag_suggestions', 'source_hash' UNION ALL
  SELECT 'organize_ai_tag_suggestions', 'current_tags_json' UNION ALL
  SELECT 'organize_ai_tag_suggestions', 'recommended_tags_json' UNION ALL
  SELECT 'organize_ai_tag_suggestions', 'accepted_tags_json'
) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.table_name
 AND actual.column_name=expected.column_name
WHERE actual.column_name IS NULL;

SELECT '[68] invalid_tag_active_name_generated_column' AS check_name,
       COALESCE(CONCAT(actual.data_type, ':', actual.extra), 'missing') AS detail
FROM (SELECT 1 AS singleton) expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='tag'
 AND actual.column_name='active_name'
WHERE actual.column_name IS NULL
   OR actual.data_type <> 'varchar'
   OR UPPER(actual.extra) NOT LIKE '%STORED GENERATED%';

SELECT '[68] invalid_tag_name_charset' AS check_name,
       CONCAT(expected.column_name, ':', COALESCE(actual.collation_name, 'missing')) AS detail
FROM (SELECT 'name' AS column_name UNION ALL SELECT 'active_name') expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='tag'
 AND actual.column_name=expected.column_name
WHERE NOT (actual.collation_name <=> 'utf8mb4_unicode_520_ci');

SELECT '[68] missing_daily_brief_or_ai_suggestion_index' AS check_name,
       CONCAT(expected.table_name, '.', expected.index_name) AS detail
FROM (
  SELECT 'tag' table_name, 'uk_tag_active_user_name' index_name UNION ALL
  SELECT 'tag', 'idx_tag_user_parent' UNION ALL
  SELECT 'workbench_daily_briefs', 'uk_workbench_daily_brief_user_date' UNION ALL
  SELECT 'organize_ai_tag_batches', 'uk_organize_ai_tag_request' UNION ALL
  SELECT 'organize_ai_tag_batches', 'idx_organize_ai_tag_claim' UNION ALL
  SELECT 'organize_ai_tag_suggestions', 'uk_organize_ai_tag_batch_resource'
) expected
LEFT JOIN information_schema.statistics actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name=expected.table_name
 AND actual.index_name=expected.index_name
WHERE actual.index_name IS NULL;

SELECT '[68] invalid_tag_active_name_unique_index' AS check_name,
       COALESCE(CONCAT(actual.non_unique, ':', actual.index_columns), 'missing') AS detail
FROM (SELECT 1 AS singleton) expected
LEFT JOIN (
  SELECT MIN(non_unique) AS non_unique,
         GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') AS index_columns
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'tag'
    AND index_name = 'uk_tag_active_user_name'
) actual ON 1 = 1
WHERE actual.non_unique IS NULL OR actual.non_unique <> 0 OR actual.index_columns <> 'user_id,parent_scope,active_name';

SELECT '[68] invalid_tag_parent_scope' AS check_name,
       CONCAT(expected.column_name, ':', COALESCE(actual.extra, 'missing')) AS detail
FROM (SELECT 'parent_id' column_name UNION ALL SELECT 'parent_scope') expected
LEFT JOIN information_schema.columns actual
  ON actual.table_schema=DATABASE()
 AND actual.table_name='tag'
 AND actual.column_name=expected.column_name
WHERE actual.column_name IS NULL
   OR actual.data_type <> 'varchar'
   OR (expected.column_name='parent_scope' AND UPPER(actual.extra) NOT LIKE '%STORED GENERATED%');

SELECT '[68] invalid_daily_brief_or_ai_suggestion_table_format' AS check_name,
       CONCAT(expected.table_name, ':', COALESCE(actual.engine, 'missing'), ':', COALESCE(actual.row_format, 'missing')) AS detail
FROM (
  SELECT 'tag' table_name UNION ALL
  SELECT 'workbench_daily_briefs' UNION ALL
  SELECT 'organize_ai_tag_batches' UNION ALL
  SELECT 'organize_ai_tag_suggestions'
) expected
LEFT JOIN information_schema.tables actual
  ON actual.table_schema=DATABASE() AND actual.table_name=expected.table_name
WHERE actual.table_name IS NULL
   OR UPPER(actual.engine) <> 'INNODB'
   OR UPPER(actual.row_format) <> 'DYNAMIC';

SELECT '[68] invalid_daily_brief_or_ai_suggestion_index_shape' AS check_name,
       CONCAT(expected.table_name, '.', expected.index_name, ':',
              COALESCE(actual.non_unique, 'missing'), ':', COALESCE(actual.index_columns, 'missing')) AS detail
FROM (
  SELECT 'workbench_daily_briefs' table_name, 'uk_workbench_daily_brief_user_date' index_name,
         0 non_unique, 'user_id,brief_date' index_columns UNION ALL
  SELECT 'workbench_daily_briefs', 'idx_workbench_daily_brief_lease', 1, 'status,lease_expires_at' UNION ALL
  SELECT 'organize_ai_tag_batches', 'idx_organize_ai_tag_group', 1, 'user_id,group_id' UNION ALL
  SELECT 'organize_ai_tag_batches', 'uk_organize_ai_tag_request', 0, 'user_id,client_request_id' UNION ALL
  SELECT 'organize_ai_tag_batches', 'idx_organize_ai_tag_claim', 1, 'status,lease_expires_at,create_time' UNION ALL
  SELECT 'organize_ai_tag_batches', 'idx_organize_ai_tag_user', 1, 'user_id,create_time,id' UNION ALL
  SELECT 'organize_ai_tag_suggestions', 'uk_organize_ai_tag_batch_resource', 0,
         'batch_id,resource_type,resource_id' UNION ALL
  SELECT 'organize_ai_tag_suggestions', 'idx_organize_ai_tag_batch_status', 1, 'batch_id,status,id' UNION ALL
  SELECT 'organize_ai_tag_suggestions', 'idx_organize_ai_tag_user_status', 1, 'user_id,status,update_time'
) expected
LEFT JOIN (
  SELECT table_name, index_name, MIN(non_unique) AS non_unique,
         GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') AS index_columns
  FROM information_schema.statistics
  WHERE table_schema=DATABASE()
    AND table_name IN ('workbench_daily_briefs','organize_ai_tag_batches','organize_ai_tag_suggestions')
  GROUP BY table_name, index_name
) actual
  ON actual.table_name=expected.table_name AND actual.index_name=expected.index_name
WHERE actual.index_name IS NULL
   OR actual.non_unique <> expected.non_unique
   OR actual.index_columns <> expected.index_columns;

-- 通用整理任务独立迁移：结构、幂等与队列索引门禁。
SELECT '[organize-workspace] missing_column' AS check_name, CONCAT(e.tab,'.',e.col) AS detail FROM (
  SELECT 'organize_suggestion_runs' tab, 'options_json' col UNION ALL
  SELECT 'organize_suggestion_runs','request_id' UNION ALL
  SELECT 'organize_suggestion_runs','summary_json' UNION ALL
  SELECT 'organize_suggestion_runs','start_request_id' UNION ALL
  SELECT 'organize_suggestion_items','version_hash' UNION ALL
  SELECT 'organize_suggestion_items','snapshot_json' UNION ALL
  SELECT 'organize_suggestion_items','lease_token' UNION ALL
  SELECT 'organize_suggestion_items','ai_kinds_json' UNION ALL
  SELECT 'organize_suggestions','payload_json' UNION ALL
  SELECT 'organize_suggestions','applied_request_id'
) e LEFT JOIN information_schema.columns c ON c.table_schema=DATABASE() AND c.table_name=e.tab AND c.column_name=e.col WHERE c.column_name IS NULL;
SELECT '[organize-workspace] index_contract' AS check_name, CONCAT(e.tab,'.',e.idx) AS detail FROM (
 SELECT 'organize_suggestion_runs' tab,'uk_organize_run_request' idx,0 non_unique,'user_id,request_id' cols UNION ALL
 SELECT 'organize_suggestion_runs','idx_organize_runs_queue',1,'status,created_at,id' UNION ALL
 SELECT 'organize_suggestion_runs','uk_organize_run_start',0,'user_id,start_request_id' UNION ALL
 SELECT 'organize_suggestion_items','uk_organize_run_resource',0,'run_id,resource_type,resource_id' UNION ALL
 SELECT 'organize_suggestion_items','idx_organize_item_queue',1,'ai_status,lease_expires_at,run_id' UNION ALL
 SELECT 'organize_suggestions','uk_organize_item_kind',0,'item_id,kind'
) e LEFT JOIN (SELECT table_name,index_name,non_unique,GROUP_CONCAT(column_name ORDER BY seq_in_index) cols FROM information_schema.statistics WHERE table_schema=DATABASE() GROUP BY table_name,index_name,non_unique) s ON s.table_name=e.tab AND s.index_name=e.idx WHERE s.index_name IS NULL OR s.non_unique<>e.non_unique OR s.cols<>e.cols;

-- 通用整理阶段与暂停续跑：旧任务默认 v1，不回填检查结果。
SELECT '[organize-lifecycle] missing_column' AS check_name, CONCAT(e.tab,'.',e.col) AS detail FROM (
 SELECT 'organize_suggestion_runs' tab,'run_version' col UNION ALL
 SELECT 'organize_suggestion_runs','started_at' UNION ALL
 SELECT 'organize_suggestion_runs','rule_phase' UNION ALL
 SELECT 'organize_suggestion_runs','pause_reason' UNION ALL
 SELECT 'organize_suggestion_runs','rule_lease_token' UNION ALL
 SELECT 'organize_suggestion_runs','rule_lease_expires_at' UNION ALL
 SELECT 'organize_suggestion_items','rule_status'
) e LEFT JOIN information_schema.columns c ON c.table_schema=DATABASE() AND c.table_name=e.tab AND c.column_name=e.col WHERE c.column_name IS NULL;
SELECT '[organize-lifecycle] index_contract' AS check_name, CONCAT(e.tab,'.',e.idx) AS detail FROM (
 SELECT 'organize_suggestion_runs' tab,'idx_organize_rule_queue' idx,'run_version,rule_phase,rule_lease_expires_at' cols UNION ALL
 SELECT 'organize_suggestion_items','idx_organize_rule_items','run_id,rule_status,id'
) e LEFT JOIN (SELECT table_name,index_name,GROUP_CONCAT(column_name ORDER BY seq_in_index) cols FROM information_schema.statistics WHERE table_schema=DATABASE() GROUP BY table_name,index_name) s ON s.table_name=e.tab AND s.index_name=e.idx WHERE s.index_name IS NULL OR s.cols<>e.cols;

-- 整次整理用量关联：旧调用允许 NULL，任务关联与调用计费独立。
SELECT 'missing_organize_usage_column' AS check_name, expected.column_name AS detail
FROM (SELECT 'organize_run_id' AS column_name UNION ALL SELECT 'organize_item_id') expected
LEFT JOIN information_schema.columns actual ON actual.table_schema=DATABASE()
 AND actual.table_name='ai_executions' AND actual.column_name=expected.column_name
WHERE actual.column_name IS NULL;
SELECT 'missing_organize_usage_index' AS check_name
FROM (SELECT 1) expected
WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
 AND table_name='ai_executions' AND index_name='idx_ai_execution_organize');

-- 书签正文存档持久任务
SELECT 'bookmark_archive_missing_column' AS check_name, e.col AS detail FROM (
SELECT 'bookmark_id' col
 UNION ALL SELECT 'user_id'
 UNION ALL SELECT 'url'
 UNION ALL SELECT 'status'
 UNION ALL SELECT 'attempts'
 UNION ALL SELECT 'next_attempt_at'
 UNION ALL SELECT 'lease_token'
 UNION ALL SELECT 'lease_expires_at'
 UNION ALL SELECT 'reason_code'
 UNION ALL SELECT 'source'
 UNION ALL SELECT 'char_count'
 UNION ALL SELECT 'create_time'
 UNION ALL SELECT 'update_time'
) e LEFT JOIN information_schema.columns c ON c.table_schema=DATABASE() AND c.table_name='bookmark_archive_jobs' AND c.column_name=e.col WHERE c.column_name IS NULL;
SELECT 'bookmark_archive_index_contract' AS check_name, e.idx AS detail FROM (
 SELECT 'PRIMARY' idx, 'bookmark_id' cols UNION ALL SELECT 'idx_archive_due','status,next_attempt_at'
 UNION ALL SELECT 'idx_archive_owner','user_id,status' UNION ALL SELECT 'idx_archive_lease','lease_token'
) e LEFT JOIN (SELECT index_name,GROUP_CONCAT(column_name ORDER BY seq_in_index) cols FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='bookmark_archive_jobs' GROUP BY index_name) s ON s.index_name=e.idx WHERE s.index_name IS NULL OR s.cols<>e.cols;

SELECT 'bookmark_snapshot_source_missing' AS check_name FROM (SELECT 1) e WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='bookmark_snapshot' AND column_name='source');

-- Knowledge workshop free OCR.
SELECT 'missing_toolbox_free_ocr_table' AS check_name FROM (SELECT 1) expected
WHERE (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()
  AND table_name IN ('toolbox_ocr_usage','toolbox_ocr_inputs')) <> 2;
SELECT 'missing_toolbox_free_ocr_primary_key' AS check_name FROM (SELECT 1) expected
WHERE (SELECT COUNT(DISTINCT table_name) FROM information_schema.statistics WHERE table_schema = DATABASE()
  AND table_name IN ('toolbox_ocr_usage','toolbox_ocr_inputs') AND index_name = 'PRIMARY') <> 2;

SELECT 'toolbox_free_ocr_quote_must_be_nullable' AS check_name FROM information_schema.columns
WHERE table_schema = DATABASE() AND table_name = 'toolbox_jobs' AND column_name = 'quote_id' AND is_nullable <> 'YES';

SELECT 'toolbox_free_ocr_missing_column' AS check_name, CONCAT(e.tab,'.',e.col) AS detail FROM (
 SELECT 'toolbox_ocr_usage' tab, 'used_pages' col UNION ALL SELECT 'toolbox_ocr_usage','reserved_pages'
 UNION ALL SELECT 'toolbox_ocr_usage','usage_date' UNION ALL SELECT 'toolbox_ocr_inputs','attempted_pages'
 UNION ALL SELECT 'toolbox_ocr_inputs','content_hash' UNION ALL SELECT 'toolbox_ocr_inputs','result_json'
 UNION ALL SELECT 'toolbox_ocr_inputs','source_json' UNION ALL SELECT 'toolbox_ocr_inputs','pages'
) e LEFT JOIN information_schema.columns c ON c.table_schema=DATABASE() AND c.table_name=e.tab AND c.column_name=e.col
WHERE c.column_name IS NULL;

-- Real interaction activity tables and query indexes. Expected 0 rows.
SELECT '[activity] missing_column' AS check_name, CONCAT(e.tn, '.', e.cn) AS detail
FROM (SELECT 'user_activity_daily' tn, 'activity_date' cn UNION ALL SELECT 'user_activity_daily', 'user_id'
UNION ALL SELECT 'user_activity_daily', 'first_active_at' UNION ALL SELECT 'user_activity_daily', 'last_active_at'
UNION ALL SELECT 'user_activity_metadata', 'started_at') e
LEFT JOIN information_schema.COLUMNS c ON c.TABLE_SCHEMA = DATABASE() AND c.TABLE_NAME = e.tn AND c.COLUMN_NAME = e.cn
WHERE c.COLUMN_NAME IS NULL;
SELECT '[activity] missing_index' AS check_name, e.ix AS detail
FROM (SELECT 'idx_activity_date_first_user' ix UNION ALL SELECT 'idx_activity_user_date') e
LEFT JOIN information_schema.STATISTICS s ON s.TABLE_SCHEMA = DATABASE() AND s.TABLE_NAME = 'user_activity_daily' AND s.INDEX_NAME = e.ix
WHERE s.INDEX_NAME IS NULL;
SELECT '[activity] invalid_time_precision' AS check_name, CONCAT(TABLE_NAME, '.', COLUMN_NAME) AS detail
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND ((TABLE_NAME = 'user_activity_daily' AND COLUMN_NAME IN ('first_active_at', 'last_active_at'))
OR (TABLE_NAME = 'user_activity_metadata' AND COLUMN_NAME = 'started_at'))
AND (DATA_TYPE <> 'datetime' OR DATETIME_PRECISION <> 3 OR IS_NULLABLE <> 'NO');
SELECT '[activity] invalid_key' AS check_name, e.ix AS detail
FROM (SELECT 'PRIMARY' ix, 'activity_date,user_id' cols, 0 non_unique UNION ALL
SELECT 'idx_activity_date_first_user', 'activity_date,first_active_at,user_id', 1 UNION ALL
SELECT 'idx_activity_user_date', 'user_id,activity_date', 1) e
LEFT JOIN (SELECT INDEX_NAME, NON_UNIQUE, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) cols FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_activity_daily' GROUP BY INDEX_NAME, NON_UNIQUE) s
ON s.INDEX_NAME = e.ix
WHERE s.INDEX_NAME IS NULL OR s.cols <> e.cols OR s.NON_UNIQUE <> e.non_unique;
SELECT '[activity] missing_start' AS check_name, 'user_activity_metadata.id=1' AS detail
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM user_activity_metadata WHERE id = 1);

-- Cross-day resource reuse is a content-free milestone, independent of activity telemetry.
SELECT '[resource-reuse] missing_column' AS check_name, CONCAT(e.tn, '.', e.cn) AS detail
FROM (SELECT 'resource_reuse_milestones' tn, 'user_id' cn
UNION ALL SELECT 'resource_reuse_milestones', 'resource_type'
UNION ALL SELECT 'resource_reuse_milestones', 'first_opened_at'
UNION ALL SELECT 'resource_reuse_metadata', 'id'
UNION ALL SELECT 'resource_reuse_metadata', 'started_at') e
LEFT JOIN information_schema.COLUMNS c ON c.TABLE_SCHEMA=DATABASE() AND c.TABLE_NAME=e.tn AND c.COLUMN_NAME=e.cn
WHERE c.COLUMN_NAME IS NULL;
SELECT '[resource-reuse] invalid_key' AS check_name, CONCAT(e.tn, '.', e.ix) AS detail
FROM (SELECT 'resource_reuse_milestones' tn, 'PRIMARY' ix, 'user_id,resource_type' cols, 0 non_unique
UNION ALL SELECT 'resource_reuse_milestones', 'idx_reuse_user_time', 'user_id,first_opened_at', 1
UNION ALL SELECT 'resource_reuse_metadata', 'PRIMARY', 'id', 0) e
LEFT JOIN (SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) cols
FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE()
AND TABLE_NAME IN ('resource_reuse_milestones','resource_reuse_metadata') GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE) s
ON s.TABLE_NAME=e.tn AND s.INDEX_NAME=e.ix
WHERE s.INDEX_NAME IS NULL OR s.cols<>e.cols OR s.NON_UNIQUE<>e.non_unique;
SELECT '[resource-reuse] invalid_time' AS check_name, CONCAT(TABLE_NAME, '.', COLUMN_NAME) AS detail
FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
AND ((TABLE_NAME='resource_reuse_milestones' AND COLUMN_NAME='first_opened_at' AND
  (DATA_TYPE<>'datetime' OR DATETIME_PRECISION<>3 OR IS_NULLABLE<>'NO'))
OR (TABLE_NAME='resource_reuse_metadata' AND COLUMN_NAME='started_at' AND
  (DATA_TYPE<>'datetime' OR DATETIME_PRECISION<>3 OR IS_NULLABLE<>'YES')));
SELECT '[resource-reuse] missing_metadata' AS check_name, 'resource_reuse_metadata.id=1' AS detail
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM resource_reuse_metadata WHERE id=1);

-- Browser push: notification row is the transactional outbox; historical rows stay disabled.
SELECT 'browser_push_missing_column' AS check_name, CONCAT(e.tn, '.', e.cn) AS detail FROM (
 SELECT 'notification' tn, 'browser_push_pending' cn UNION ALL
 SELECT 'notification', 'browser_push_created_at' UNION ALL
 SELECT 'browser_push_subscriptions', 'generation' UNION ALL
 SELECT 'browser_push_subscriptions', 'enabled_at' UNION ALL
 SELECT 'browser_push_jobs', 'lease_until' UNION ALL
 SELECT 'browser_push_jobs', 'expires_at'
) e LEFT JOIN information_schema.COLUMNS c ON c.TABLE_SCHEMA = DATABASE() AND c.TABLE_NAME = e.tn AND c.COLUMN_NAME = e.cn
WHERE c.COLUMN_NAME IS NULL;
SELECT 'browser_push_missing_index' AS check_name, CONCAT(e.tn, '.', e.idx) AS detail FROM (
 SELECT 'notification' tn, 'idx_notification_push' idx UNION ALL
 SELECT 'browser_push_subscriptions', 'uk_push_endpoint' UNION ALL
 SELECT 'browser_push_jobs', 'uk_push_delivery' UNION ALL
 SELECT 'browser_push_jobs', 'idx_push_claim'
) e LEFT JOIN information_schema.STATISTICS s ON s.TABLE_SCHEMA = DATABASE() AND s.TABLE_NAME = e.tn AND s.INDEX_NAME = e.idx
WHERE s.INDEX_NAME IS NULL;

-- Huawei delivery evidence contract (begin).
SELECT 'huawei_delivery_table' AS check_name, e.tn AS detail FROM (
 SELECT 'huawei_push_delivery_attempts' tn UNION ALL SELECT 'huawei_push_delivery_receipts'
) e LEFT JOIN information_schema.TABLES t ON t.TABLE_SCHEMA=DATABASE() AND t.TABLE_NAME=e.tn
WHERE t.TABLE_NAME IS NULL OR t.ENGINE<>'InnoDB' OR t.TABLE_COLLATION<>'utf8mb4_general_ci';
SELECT 'huawei_delivery_column' AS check_name, CONCAT(e.tn,'.',e.cn) AS detail FROM (
 SELECT 'huawei_push_delivery_attempts' tn, 'id' cn, 'char' dt, 36 size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'job_id' cn, 'bigint' dt, NULL size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'subscription_id' cn, 'char' dt, 36 size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'generation' cn, 'char' dt, 36 size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'endpoint_hash' cn, 'char' dt, 64 size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'notification_type' cn, 'varchar' dt, 32 size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'category' cn, 'varchar' dt, 32 size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'provider_request_id' cn, 'varchar' dt, 128 size, 'YES' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'send_status' cn, 'varchar' dt, 16 size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'send_code' cn, 'varchar' dt, 64 size, 'YES' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'created_at' cn, 'datetime' dt, 6 size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'accepted_at' cn, 'datetime' dt, 6 size, 'YES' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'receipt_result' cn, 'int' dt, NULL size, 'YES' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'receipt_sub_status' cn, 'int' dt, NULL size, 'YES' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'receipt_at' cn, 'datetime' dt, 6 size, 'YES' nullable
 UNION ALL SELECT 'huawei_push_delivery_attempts' tn, 'delivered_at' cn, 'datetime' dt, 6 size, 'YES' nullable
 UNION ALL SELECT 'huawei_push_delivery_receipts' tn, 'id' cn, 'char' dt, 64 size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_receipts' tn, 'attempt_id' cn, 'char' dt, 36 size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_receipts' tn, 'provider_request_id' cn, 'varchar' dt, 128 size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_receipts' tn, 'result' cn, 'int' dt, NULL size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_receipts' tn, 'sub_status' cn, 'int' dt, NULL size, 'YES' nullable
 UNION ALL SELECT 'huawei_push_delivery_receipts' tn, 'provider_timestamp' cn, 'bigint' dt, NULL size, 'NO' nullable
 UNION ALL SELECT 'huawei_push_delivery_receipts' tn, 'received_at' cn, 'datetime' dt, 6 size, 'NO' nullable
) e LEFT JOIN information_schema.COLUMNS c ON c.TABLE_SCHEMA=DATABASE() AND c.TABLE_NAME=e.tn AND c.COLUMN_NAME=e.cn
WHERE c.COLUMN_NAME IS NULL OR c.DATA_TYPE<>e.dt OR c.IS_NULLABLE<>e.nullable
 OR (e.dt IN ('char','varchar') AND c.CHARACTER_MAXIMUM_LENGTH<>e.size)
 OR (e.dt='datetime' AND c.DATETIME_PRECISION<>e.size)
 OR (e.dt='bigint' AND LOCATE('unsigned',c.COLUMN_TYPE)=0)
 OR (e.cn='send_status' AND COALESCE(c.COLUMN_DEFAULT,'')<>'sending');
SELECT 'huawei_delivery_index' AS check_name, CONCAT(e.tn,'.',e.ix) AS detail FROM (
 SELECT 'huawei_push_delivery_attempts' tn, 'PRIMARY' ix, 'id' cols, 0 non_unique
 UNION ALL SELECT 'huawei_push_delivery_attempts','idx_huawei_attempt_job','job_id',1
 UNION ALL SELECT 'huawei_push_delivery_attempts','idx_huawei_attempt_subscription','subscription_id,created_at',1
 UNION ALL SELECT 'huawei_push_delivery_attempts','idx_huawei_attempt_created','created_at',1
 UNION ALL SELECT 'huawei_push_delivery_receipts','PRIMARY','id',0
 UNION ALL SELECT 'huawei_push_delivery_receipts','idx_huawei_receipt_attempt','attempt_id,provider_timestamp',1
) e LEFT JOIN (
 SELECT TABLE_NAME,INDEX_NAME,NON_UNIQUE,GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) cols,
 SUM(SUB_PART IS NOT NULL) prefixes FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('huawei_push_delivery_attempts','huawei_push_delivery_receipts')
 GROUP BY TABLE_NAME,INDEX_NAME,NON_UNIQUE
) s ON s.TABLE_NAME=e.tn AND s.INDEX_NAME=e.ix
WHERE s.INDEX_NAME IS NULL OR s.cols<>e.cols OR s.NON_UNIQUE<>e.non_unique OR s.prefixes<>0;
SELECT 'huawei_delivery_cascade' AS check_name, CONCAT(e.tn,'.',e.fk) AS detail FROM (
 SELECT 'huawei_push_delivery_attempts' tn,'fk_huawei_attempt_job' fk,'job_id' col,'browser_push_jobs' ref_table
 UNION ALL SELECT 'huawei_push_delivery_receipts','fk_huawei_receipt_attempt','attempt_id','huawei_push_delivery_attempts'
) e LEFT JOIN information_schema.REFERENTIAL_CONSTRAINTS r
 ON r.CONSTRAINT_SCHEMA=DATABASE() AND r.TABLE_NAME=e.tn AND r.CONSTRAINT_NAME=e.fk
LEFT JOIN information_schema.KEY_COLUMN_USAGE k
 ON k.CONSTRAINT_SCHEMA=DATABASE() AND k.TABLE_NAME=e.tn AND k.CONSTRAINT_NAME=e.fk AND k.ORDINAL_POSITION=1
WHERE r.CONSTRAINT_NAME IS NULL OR r.DELETE_RULE<>'CASCADE' OR k.COLUMN_NAME<>e.col
 OR k.REFERENCED_TABLE_SCHEMA<>DATABASE() OR k.REFERENCED_TABLE_NAME<>e.ref_table OR k.REFERENCED_COLUMN_NAME<>'id';
-- Huawei delivery evidence contract (end).

-- Unified image lifecycle contract
SELECT 'image_lifecycle_missing_table' AS check_name, required.t AS detail FROM (SELECT 'image_assets' t UNION ALL SELECT 'image_asset_refs') required LEFT JOIN information_schema.TABLES actual ON actual.TABLE_SCHEMA=DATABASE() AND actual.TABLE_NAME=required.t WHERE actual.TABLE_NAME IS NULL;
SELECT 'image_preview_missing_revision' AS check_name, 'file_preview_artifacts.source_revision' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='file_preview_artifacts' AND COLUMN_NAME='source_revision');

-- Todo workspace additive schema
SELECT 'todo_workspace_table' AS check_name, required.name AS detail FROM (SELECT 'todo_lists' AS name UNION ALL SELECT 'todo_tag_relations') required LEFT JOIN information_schema.TABLES actual ON actual.TABLE_SCHEMA = DATABASE() AND actual.TABLE_NAME = required.name WHERE actual.TABLE_NAME IS NULL;
SELECT 'todo_workspace_column' AS check_name, required.name AS detail FROM (SELECT 'todo_items' AS name UNION ALL SELECT 'todo_series') required LEFT JOIN information_schema.COLUMNS actual ON actual.TABLE_SCHEMA = DATABASE() AND actual.TABLE_NAME = required.name AND actual.COLUMN_NAME = 'list_id' WHERE actual.COLUMN_NAME IS NULL;

SELECT 'todo_workspace_index' AS check_name, CONCAT(required.t, '.', required.i) AS detail
FROM (SELECT 'todo_items' t, 'idx_todo_items_list' i UNION ALL SELECT 'todo_series', 'idx_todo_series_list' UNION ALL SELECT 'todo_tag_relations', 'idx_todo_tags_tag' UNION ALL SELECT 'todo_lists', 'idx_todo_lists_owner') required
LEFT JOIN information_schema.STATISTICS actual ON actual.TABLE_SCHEMA = DATABASE() AND actual.TABLE_NAME = required.t AND actual.INDEX_NAME = required.i
WHERE actual.INDEX_NAME IS NULL;

-- 项目看板版本与来源关系。
SELECT 'toolbox_board_missing_column' AS check_name, CONCAT(required.table_name, '.', required.column_name) AS detail FROM (
 SELECT 'toolbox_workspaces' AS table_name, 'board_version' AS column_name UNION ALL
 SELECT 'toolbox_workspace_items', 'source_item_id' UNION ALL
 SELECT 'toolbox_workspace_items', 'source_title' UNION ALL
 SELECT 'toolbox_workspace_items', 'source_content' UNION ALL
 SELECT 'toolbox_workspace_items', 'details_json' UNION ALL
 SELECT 'toolbox_workspace_items', 'linked_todo_id'
) required LEFT JOIN information_schema.columns actual ON actual.table_schema=DATABASE() AND actual.table_name=required.table_name AND actual.column_name=required.column_name WHERE actual.column_name IS NULL;
SELECT 'toolbox_board_missing_receipts' AS check_name, 'toolbox_board_operations' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='toolbox_board_operations');

-- Explicitly installed visitor examples; runtime must not create or enroll accounts.
SELECT 'visitor_example_maintenance_missing' AS check_name, 'visitor_example_maintenance' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='visitor_example_maintenance');
SELECT 'visitor_example_maintenance_column_missing' AS check_name, expected.col AS detail
FROM (SELECT 'user_id' col UNION ALL SELECT 'version' UNION ALL SELECT 'enabled' UNION ALL SELECT 'manifest_json' UNION ALL SELECT 'last_success_date') expected
LEFT JOIN information_schema.columns c ON c.table_schema=DATABASE() AND c.table_name='visitor_example_maintenance' AND c.column_name=expected.col
WHERE c.column_name IS NULL;

SELECT 'file_preview_artifacts.preview_metadata_json missing' AS assertion_failure FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
  AND TABLE_NAME='file_preview_artifacts' AND COLUMN_NAME='preview_metadata_json');
SELECT 'file_preview_artifacts.strategy missing converted_xlsx' AS assertion_failure FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
  AND TABLE_NAME='file_preview_artifacts' AND COLUMN_NAME='strategy' AND LOCATE('converted_xlsx', COLUMN_TYPE) > 0);

-- AI organize file evidence (additive migration required before Worker startup).
SELECT 'ai_document_sources.visual_evidence_json missing' AS issue FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='ai_document_sources' AND COLUMN_NAME='visual_evidence_json');
SELECT 'ai_document_sources.visual_lease_token missing' AS issue FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='ai_document_sources' AND COLUMN_NAME='visual_lease_token');
SELECT 'ai_document_sources.visual_lease_expires_at missing' AS issue FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='ai_document_sources' AND COLUMN_NAME='visual_lease_expires_at');
SELECT 'organize_suggestion_items.next_check_at missing' AS issue FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='organize_suggestion_items' AND COLUMN_NAME='next_check_at');

-- Note import task schema is installed explicitly before starting its Worker.
SELECT 'note_import_schema_missing' AS check_name, required.name AS detail
FROM (SELECT 'note_import_tasks' AS name UNION ALL SELECT 'note_import_items') required
LEFT JOIN information_schema.TABLES t ON t.TABLE_SCHEMA=DATABASE() AND t.TABLE_NAME=required.name
WHERE t.TABLE_NAME IS NULL;
SELECT 'note_import_tasks_columns' AS check_name, 'missing required columns' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='note_import_tasks'
 AND COLUMN_NAME IN ('id','owner_id','status','parent_id','share_fingerprint','upload_bytes','lease_token','lease_until','stop_requested','error_code','create_time','update_time','expires_at')) <> 13;
SELECT 'note_import_items_columns' AS check_name, 'missing required columns' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='note_import_items'
 AND COLUMN_NAME IN ('id','task_id','title','source_name','type','status','selected','warnings','image_count','error_code','note_id','position')) <> 12;

SELECT 'note_import_progress_columns' AS check_name, 'missing progress or result columns' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='note_import_tasks' AND COLUMN_NAME IN ('progress_json','finished_at')) <> 2
OR (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='note_import_items' AND COLUMN_NAME='warning_details') <> 1;
SELECT 'note_import_library_columns' AS check_name, 'apply 20261226_note_import_library.sql' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='note_import_tasks' AND COLUMN_NAME IN ('source_json','keep_folders')) <> 2
OR (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='note_import_items' AND COLUMN_NAME IN ('parent_item_id','summary_json')) <> 2;

-- 未知模型成本必须能够记为 NULL，而非伪装为零成本。
SELECT 'ai_cost_nullable' AS check_name, 'apply 20260909_ai_cost_unknown.sql' AS detail FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ai_provider_spans'
    AND COLUMN_NAME = 'estimated_cost' AND IS_NULLABLE = 'YES'
);

SELECT 'support_campaign_visibility_columns' AS check_name, 'missing visibility columns' AS detail
FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'support_campaigns' AND COLUMN_NAME IN ('public_enabled','public_updated_by','public_updated_at')) <> 3;
SELECT 'support_campaign_visibility_lock' AS check_name, 'missing serialization row' AS detail
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM support_campaign_visibility_lock WHERE id = 1);
SELECT 'support_campaign_visibility_default' AS check_name, 'new versions must start hidden' AS detail
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'support_campaigns' AND COLUMN_NAME = 'public_enabled'
  AND (IS_NULLABLE <> 'NO' OR IFNULL(COLUMN_DEFAULT, '') <> '0');

-- V3 processing queue is installed by an explicit migration, never by application startup.
SELECT 'organize_processing_columns' AS check_name, required.col AS detail
FROM (
 SELECT 'id' col UNION ALL SELECT 'run_id' UNION ALL SELECT 'item_id' UNION ALL SELECT 'user_id'
 UNION ALL SELECT 'work_key' UNION ALL SELECT 'kind' UNION ALL SELECT 'lane' UNION ALL SELECT 'status'
 UNION ALL SELECT 'prepared_json' UNION ALL SELECT 'lease_token' UNION ALL SELECT 'lease_expires_at'
 UNION ALL SELECT 'next_check_at' UNION ALL SELECT 'attempts' UNION ALL SELECT 'error_code'
) required LEFT JOIN information_schema.COLUMNS c ON c.TABLE_SCHEMA=DATABASE()
 AND c.TABLE_NAME='organize_processing_jobs' AND c.COLUMN_NAME=required.col WHERE c.COLUMN_NAME IS NULL;
SELECT 'organize_processing_indexes' AS check_name, required.idx AS detail
FROM (
 SELECT 'uk_organize_processing_work' idx,0 non_unique,'run_id,work_key' cols
 UNION ALL SELECT 'idx_organize_processing_claim',1,'lane,status,next_check_at,lease_expires_at'
 UNION ALL SELECT 'idx_organize_processing_item',1,'run_id,item_id,lane'
) required LEFT JOIN (
 SELECT INDEX_NAME,MIN(NON_UNIQUE) non_unique,GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) cols
 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='organize_processing_jobs' GROUP BY INDEX_NAME
) actual ON actual.INDEX_NAME=required.idx AND actual.non_unique=required.non_unique AND actual.cols=required.cols
WHERE actual.INDEX_NAME IS NULL;

-- P2 community schema, additive and read-only.
SELECT 'community_feed_column' AS check_name,'community_posts.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='id');
SELECT 'community_feed_column' AS check_name,'community_posts.public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='public_id');
SELECT 'community_feed_column' AS check_name,'community_posts.author_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='author_id');
SELECT 'community_feed_column' AS check_name,'community_posts.status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='status');
SELECT 'community_feed_column' AS check_name,'community_posts.published_revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='published_revision_id');
SELECT 'community_feed_column' AS check_name,'community_posts.pending_revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='pending_revision_id');
SELECT 'community_feed_column' AS check_name,'community_posts.row_revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='row_revision');
SELECT 'community_feed_column' AS check_name,'community_posts.published_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='published_at');
SELECT 'community_feed_column' AS check_name,'community_posts.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='created_at');
SELECT 'community_feed_column' AS check_name,'community_posts.updated_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='updated_at');
SELECT 'community_feed_column' AS check_name,'community_posts.locked' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='locked');
SELECT 'community_feed_column' AS check_name,'community_posts.pinned' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='pinned');
SELECT 'community_feed_column' AS check_name,'community_posts.resolved' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='resolved');
SELECT 'community_feed_column' AS check_name,'community_posts.solution_comment_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_posts' AND column_name='solution_comment_id');
SELECT 'community_feed_index' AS check_name,'community_posts.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_posts' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_posts.uk_public' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_posts' AND index_name='uk_public' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='public_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_posts.idx_feed' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_posts' AND index_name='idx_feed' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='status,published_at,id' AND MAX(non_unique)=1);
SELECT 'community_feed_index' AS check_name,'community_posts.idx_pinned_feed' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_posts' AND index_name='idx_pinned_feed' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='status,pinned,published_at,id' AND MAX(non_unique)=1);
SELECT 'community_feed_index' AS check_name,'community_posts.idx_author' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_posts' AND index_name='idx_author' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='author_id,status,published_at,id' AND MAX(non_unique)=1);
SELECT 'community_feed_column' AS check_name,'community_revision_html.revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_revision_html' AND column_name='revision_id');
SELECT 'community_feed_column' AS check_name,'community_revision_html.chunk_no' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_revision_html' AND column_name='chunk_no');
SELECT 'community_feed_column' AS check_name,'community_revision_html.file_name' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_revision_html' AND column_name='file_name');
SELECT 'community_feed_column' AS check_name,'community_revision_html.document' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_revision_html' AND column_name='document');
SELECT 'community_feed_index' AS check_name,'community_revision_html.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_revision_html' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='revision_id,chunk_no' AND MAX(non_unique)=0);
SELECT 'community_feed_column' AS check_name,'community_post_revisions.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND column_name='id');
SELECT 'community_feed_column' AS check_name,'community_post_revisions.post_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND column_name='post_id');
SELECT 'community_feed_column' AS check_name,'community_post_revisions.revision_no' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND column_name='revision_no');
SELECT 'community_feed_column' AS check_name,'community_post_revisions.kind' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND column_name='kind');
SELECT 'community_feed_column' AS check_name,'community_post_revisions.title' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND column_name='title');
SELECT 'community_feed_column' AS check_name,'community_post_revisions.body' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND column_name='body');
SELECT 'community_feed_column' AS check_name,'community_post_revisions.mentions' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND column_name='mentions');
SELECT 'community_feed_column' AS check_name,'community_post_revisions.status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND column_name='status');
SELECT 'community_feed_column' AS check_name,'community_post_revisions.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND column_name='created_at');
SELECT 'community_feed_index' AS check_name,'community_post_revisions.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_post_revisions.uk_revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND index_name='uk_revision' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='post_id,revision_no' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_post_revisions.idx_review' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_post_revisions' AND index_name='idx_review' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='status,id' AND MAX(non_unique)=1);
SELECT 'community_feed_column' AS check_name,'community_topics.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topics' AND column_name='id');
SELECT 'community_feed_column' AS check_name,'community_topics.slug' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topics' AND column_name='slug');
SELECT 'community_feed_column' AS check_name,'community_topics.name_zh' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topics' AND column_name='name_zh');
SELECT 'community_feed_column' AS check_name,'community_topics.name_en' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topics' AND column_name='name_en');
SELECT 'community_feed_column' AS check_name,'community_topics.enabled' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topics' AND column_name='enabled');
SELECT 'community_feed_column' AS check_name,'community_topics.sort_order' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topics' AND column_name='sort_order');
SELECT 'community_feed_index' AS check_name,'community_topics.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_topics' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_topics.uk_slug' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_topics' AND index_name='uk_slug' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='slug' AND MAX(non_unique)=0);
SELECT 'community_feed_column' AS check_name,'community_revision_topics.revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_revision_topics' AND column_name='revision_id');
SELECT 'community_feed_column' AS check_name,'community_revision_topics.topic_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_revision_topics' AND column_name='topic_id');
SELECT 'community_feed_index' AS check_name,'community_revision_topics.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_revision_topics' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='revision_id,topic_id' AND MAX(non_unique)=0);
SELECT 'community_feed_column' AS check_name,'community_post_topics.post_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_topics' AND column_name='post_id');
SELECT 'community_feed_column' AS check_name,'community_post_topics.topic_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_topics' AND column_name='topic_id');
SELECT 'community_feed_index' AS check_name,'community_post_topics.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_post_topics' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='post_id,topic_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_post_topics.idx_topic' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_post_topics' AND index_name='idx_topic' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='topic_id,post_id' AND MAX(non_unique)=1);
SELECT 'community_feed_column' AS check_name,'community_comments.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comments' AND column_name='id');
SELECT 'community_feed_column' AS check_name,'community_comments.public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comments' AND column_name='public_id');
SELECT 'community_feed_column' AS check_name,'community_comments.post_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comments' AND column_name='post_id');
SELECT 'community_feed_column' AS check_name,'community_comments.author_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comments' AND column_name='author_id');
SELECT 'community_feed_column' AS check_name,'community_comments.root_comment_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comments' AND column_name='root_comment_id');
SELECT 'community_feed_column' AS check_name,'community_comments.reply_to_comment_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comments' AND column_name='reply_to_comment_id');
SELECT 'community_feed_column' AS check_name,'community_comments.body' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comments' AND column_name='body');
SELECT 'community_feed_column' AS check_name,'community_comments.mentions' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comments' AND column_name='mentions');
SELECT 'community_feed_column' AS check_name,'community_comments.status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comments' AND column_name='status');
SELECT 'community_feed_column' AS check_name,'community_comments.row_revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comments' AND column_name='row_revision');
SELECT 'community_feed_column' AS check_name,'community_comments.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comments' AND column_name='created_at');
SELECT 'community_feed_index' AS check_name,'community_comments.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_comments' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_comments.uk_public' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_comments' AND index_name='uk_public' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='public_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_comments.idx_thread' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_comments' AND index_name='idx_thread' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='post_id,root_comment_id,status,id' AND MAX(non_unique)=1);
SELECT 'community_feed_index' AS check_name,'community_comments.idx_author' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_comments' AND index_name='idx_author' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='author_id,id' AND MAX(non_unique)=1);
SELECT 'community_feed_column' AS check_name,'community_post_user_states.user_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_user_states' AND column_name='user_id');
SELECT 'community_feed_column' AS check_name,'community_post_user_states.post_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_user_states' AND column_name='post_id');
SELECT 'community_feed_column' AS check_name,'community_post_user_states.liked' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_user_states' AND column_name='liked');
SELECT 'community_feed_column' AS check_name,'community_post_user_states.subscription' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_user_states' AND column_name='subscription');
SELECT 'community_feed_column' AS check_name,'community_post_user_states.hidden' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_user_states' AND column_name='hidden');
SELECT 'community_feed_index' AS check_name,'community_post_user_states.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_post_user_states' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id,post_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_post_user_states.idx_post' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_post_user_states' AND index_name='idx_post' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='post_id,liked,user_id' AND MAX(non_unique)=1);
SELECT 'community_feed_column' AS check_name,'community_follows.follower_user_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_follows' AND column_name='follower_user_id');
SELECT 'community_feed_column' AS check_name,'community_follows.followee_user_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_follows' AND column_name='followee_user_id');
SELECT 'community_feed_column' AS check_name,'community_follows.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_follows' AND column_name='created_at');
SELECT 'community_feed_index' AS check_name,'community_follows.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_follows' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='follower_user_id,followee_user_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_follows.idx_followee' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_follows' AND index_name='idx_followee' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='followee_user_id,follower_user_id' AND MAX(non_unique)=1);
SELECT 'community_feed_column' AS check_name,'community_user_mutes.user_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_user_mutes' AND column_name='user_id');
SELECT 'community_feed_column' AS check_name,'community_user_mutes.target_user_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_user_mutes' AND column_name='target_user_id');
SELECT 'community_feed_index' AS check_name,'community_user_mutes.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_user_mutes' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id,target_user_id' AND MAX(non_unique)=0);
SELECT 'community_feed_column' AS check_name,'community_profile_options.user_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_profile_options' AND column_name='user_id');
SELECT 'community_feed_column' AS check_name,'community_profile_options.enabled' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_profile_options' AND column_name='enabled');
SELECT 'community_feed_column' AS check_name,'community_profile_options.consent_version' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_profile_options' AND column_name='consent_version');
SELECT 'community_feed_column' AS check_name,'community_profile_options.row_revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_profile_options' AND column_name='row_revision');
SELECT 'community_feed_column' AS check_name,'community_profile_options.interests' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_profile_options' AND column_name='interests');
SELECT 'community_feed_column' AS check_name,'community_profile_options.featured_posts' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_profile_options' AND column_name='featured_posts');
SELECT 'community_feed_column' AS check_name,'community_profile_options.comment_notifications_enabled' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_profile_options' AND column_name='comment_notifications_enabled');
SELECT 'community_feed_column' AS check_name,'community_profile_options.mention_notifications_enabled' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_profile_options' AND column_name='mention_notifications_enabled');
SELECT 'community_feed_column' AS check_name,'community_profile_options.like_notifications_enabled' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_profile_options' AND column_name='like_notifications_enabled');
SELECT 'community_feed_index' AS check_name,'community_profile_options.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_profile_options' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id' AND MAX(non_unique)=0);
SELECT 'community_feed_column' AS check_name,'community_operation_receipts.actor_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_operation_receipts' AND column_name='actor_id');
SELECT 'community_feed_column' AS check_name,'community_operation_receipts.request_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_operation_receipts' AND column_name='request_id');
SELECT 'community_feed_column' AS check_name,'community_operation_receipts.request_hash' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_operation_receipts' AND column_name='request_hash');
SELECT 'community_feed_column' AS check_name,'community_operation_receipts.result' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_operation_receipts' AND column_name='result');
SELECT 'community_feed_column' AS check_name,'community_operation_receipts.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_operation_receipts' AND column_name='created_at');
SELECT 'community_feed_index' AS check_name,'community_operation_receipts.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_operation_receipts' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='actor_id,request_id' AND MAX(non_unique)=0);
SELECT 'community_feed_column' AS check_name,'community_outbox.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='id');
SELECT 'community_feed_column' AS check_name,'community_outbox.event_key' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='event_key');
SELECT 'community_feed_column' AS check_name,'community_outbox.kind' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='kind');
SELECT 'community_feed_column' AS check_name,'community_outbox.actor_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='actor_id');
SELECT 'community_feed_column' AS check_name,'community_outbox.post_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='post_id');
SELECT 'community_feed_column' AS check_name,'community_outbox.comment_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='comment_id');
SELECT 'community_feed_column' AS check_name,'community_outbox.action_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='action_id');
SELECT 'community_feed_column' AS check_name,'community_outbox.revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='revision_id');
SELECT 'community_feed_column' AS check_name,'community_outbox.status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='status');
SELECT 'community_feed_column' AS check_name,'community_outbox.recipient_cursor' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='recipient_cursor');
SELECT 'community_feed_column' AS check_name,'community_outbox.attempts' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='attempts');
SELECT 'community_feed_column' AS check_name,'community_outbox.next_attempt_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='next_attempt_at');
SELECT 'community_feed_column' AS check_name,'community_outbox.lease_until' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='lease_until');
SELECT 'community_feed_column' AS check_name,'community_outbox.lease_token' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='lease_token');
SELECT 'community_feed_column' AS check_name,'community_outbox.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_outbox' AND column_name='created_at');
SELECT 'community_feed_index' AS check_name,'community_outbox.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_outbox' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_outbox.uk_event' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_outbox' AND index_name='uk_event' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='event_key' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_outbox.idx_claim' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_outbox' AND index_name='idx_claim' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='status,next_attempt_at,id' AND MAX(non_unique)=1);
SELECT 'community_feed_column' AS check_name,'community_event_recipients.dedupe_key' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_event_recipients' AND column_name='dedupe_key');
SELECT 'community_feed_column' AS check_name,'community_event_recipients.user_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_event_recipients' AND column_name='user_id');
SELECT 'community_feed_column' AS check_name,'community_event_recipients.outcome' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_event_recipients' AND column_name='outcome');
SELECT 'community_feed_column' AS check_name,'community_event_recipients.notification_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_event_recipients' AND column_name='notification_id');
SELECT 'community_feed_index' AS check_name,'community_event_recipients.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_event_recipients' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='dedupe_key,user_id' AND MAX(non_unique)=0);
SELECT 'community_feed_column' AS check_name,'community_content_reports.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND column_name='id');
SELECT 'community_feed_column' AS check_name,'community_content_reports.public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND column_name='public_id');
SELECT 'community_feed_column' AS check_name,'community_content_reports.reporter_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND column_name='reporter_id');
SELECT 'community_feed_column' AS check_name,'community_content_reports.post_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND column_name='post_id');
SELECT 'community_feed_column' AS check_name,'community_content_reports.comment_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND column_name='comment_id');
SELECT 'community_feed_column' AS check_name,'community_content_reports.reason' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND column_name='reason');
SELECT 'community_feed_column' AS check_name,'community_content_reports.detail' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND column_name='detail');
SELECT 'community_feed_column' AS check_name,'community_content_reports.status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND column_name='status');
SELECT 'community_feed_column' AS check_name,'community_content_reports.action_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND column_name='action_id');
SELECT 'community_feed_column' AS check_name,'community_content_reports.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND column_name='created_at');
SELECT 'community_feed_index' AS check_name,'community_content_reports.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_content_reports.uk_public' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND index_name='uk_public' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='public_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_content_reports.uk_report' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND index_name='uk_report' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='reporter_id,post_id,comment_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_content_reports.idx_pending' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_content_reports' AND index_name='idx_pending' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='status,id' AND MAX(non_unique)=1);
SELECT 'community_feed_column' AS check_name,'community_moderation_actions.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND column_name='id');
SELECT 'community_feed_column' AS check_name,'community_moderation_actions.public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND column_name='public_id');
SELECT 'community_feed_column' AS check_name,'community_moderation_actions.actor_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND column_name='actor_id');
SELECT 'community_feed_column' AS check_name,'community_moderation_actions.subject_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND column_name='subject_id');
SELECT 'community_feed_column' AS check_name,'community_moderation_actions.post_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND column_name='post_id');
SELECT 'community_feed_column' AS check_name,'community_moderation_actions.comment_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND column_name='comment_id');
SELECT 'community_feed_column' AS check_name,'community_moderation_actions.target_revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND column_name='target_revision');
SELECT 'community_feed_column' AS check_name,'community_moderation_actions.action' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND column_name='action');
SELECT 'community_feed_column' AS check_name,'community_moderation_actions.reason' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND column_name='reason');
SELECT 'community_feed_column' AS check_name,'community_moderation_actions.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND column_name='created_at');
SELECT 'community_feed_index' AS check_name,'community_moderation_actions.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_moderation_actions.uk_public' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND index_name='uk_public' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='public_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_moderation_actions.idx_subject' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND index_name='idx_subject' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='subject_id,id' AND MAX(non_unique)=1);
SELECT 'community_feed_index' AS check_name,'community_moderation_actions.idx_post' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_moderation_actions' AND index_name='idx_post' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='post_id,id' AND MAX(non_unique)=1);
SELECT 'community_feed_column' AS check_name,'community_appeals.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_appeals' AND column_name='id');
SELECT 'community_feed_column' AS check_name,'community_appeals.public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_appeals' AND column_name='public_id');
SELECT 'community_feed_column' AS check_name,'community_appeals.action_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_appeals' AND column_name='action_id');
SELECT 'community_feed_column' AS check_name,'community_appeals.author_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_appeals' AND column_name='author_id');
SELECT 'community_feed_column' AS check_name,'community_appeals.body' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_appeals' AND column_name='body');
SELECT 'community_feed_column' AS check_name,'community_appeals.status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_appeals' AND column_name='status');
SELECT 'community_feed_column' AS check_name,'community_appeals.result' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_appeals' AND column_name='result');
SELECT 'community_feed_column' AS check_name,'community_appeals.reviewed_by' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_appeals' AND column_name='reviewed_by');
SELECT 'community_feed_column' AS check_name,'community_appeals.row_revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_appeals' AND column_name='row_revision');
SELECT 'community_feed_column' AS check_name,'community_appeals.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_appeals' AND column_name='created_at');
SELECT 'community_feed_index' AS check_name,'community_appeals.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_appeals' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_appeals.uk_public' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_appeals' AND index_name='uk_public' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='public_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_appeals.uk_action' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_appeals' AND index_name='uk_action' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='action_id,author_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_appeals.idx_pending' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_appeals' AND index_name='idx_pending' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='status,id' AND MAX(non_unique)=1);

-- Community topic presentation and official posting tasks.
SELECT 'community_topic_column' AS check_name,'community_topic_details.topic_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topic_details' AND column_name='topic_id');
SELECT 'community_topic_column' AS check_name,'community_topic_details.description_zh' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topic_details' AND column_name='description_zh');
SELECT 'community_topic_column' AS check_name,'community_topic_details.description_en' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topic_details' AND column_name='description_en');
SELECT 'community_topic_column' AS check_name,'community_topic_details.official_pinned' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topic_details' AND column_name='official_pinned');
SELECT 'community_topic_column' AS check_name,'community_topic_details.post_task' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topic_details' AND column_name='post_task');
SELECT 'community_topic_column' AS check_name,'community_topic_details.row_revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topic_details' AND column_name='row_revision');
SELECT 'community_topic_column' AS check_name,'community_topic_details.updated_by' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topic_details' AND column_name='updated_by');
SELECT 'community_topic_column' AS check_name,'community_topic_details.updated_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_topic_details' AND column_name='updated_at');
SELECT 'community_topic_primary' AS check_name,'community_topic_details.topic_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_topic_details' AND index_name='PRIMARY' AND column_name='topic_id' AND seq_in_index=1);

-- Comment likes
SELECT 'community_feed_column' AS check_name,'community_comment_likes.user_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comment_likes' AND column_name='user_id');
SELECT 'community_feed_column' AS check_name,'community_comment_likes.comment_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comment_likes' AND column_name='comment_id');
SELECT 'community_feed_column' AS check_name,'community_comment_likes.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comment_likes' AND column_name='created_at');
SELECT 'community_feed_index' AS check_name,'community_comment_likes.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_comment_likes' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id,comment_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_comment_likes.idx_comment' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_comment_likes' AND index_name='idx_comment' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='comment_id' AND MAX(non_unique)=1);

-- Community task reward configuration and receipts
SELECT 'community_feed_column' AS check_name,'community_task_rewards.topic_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_rewards' AND column_name='topic_id');
SELECT 'community_feed_column' AS check_name,'community_task_rewards.starts_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_rewards' AND column_name='starts_at');
SELECT 'community_feed_column' AS check_name,'community_task_rewards.ends_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_rewards' AND column_name='ends_at');
SELECT 'community_feed_column' AS check_name,'community_task_rewards.reward_exp' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_rewards' AND column_name='reward_exp');
SELECT 'community_feed_column' AS check_name,'community_task_rewards.reward_points' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_rewards' AND column_name='reward_points');
SELECT 'community_feed_index' AS check_name,'community_task_rewards.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_task_rewards' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='topic_id' AND MAX(non_unique)=0);
SELECT 'community_feed_column' AS check_name,'community_task_awards.topic_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_awards' AND column_name='topic_id');
SELECT 'community_feed_column' AS check_name,'community_task_awards.user_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_awards' AND column_name='user_id');
SELECT 'community_feed_column' AS check_name,'community_task_awards.post_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_awards' AND column_name='post_id');
SELECT 'community_feed_column' AS check_name,'community_task_awards.reward_exp' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_awards' AND column_name='reward_exp');
SELECT 'community_feed_column' AS check_name,'community_task_awards.reward_points' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_awards' AND column_name='reward_points');
SELECT 'community_feed_column' AS check_name,'community_task_awards.earned_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_awards' AND column_name='earned_at');
SELECT 'community_feed_column' AS check_name,'community_task_awards.claimed_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_task_awards' AND column_name='claimed_at');
SELECT 'community_feed_index' AS check_name,'community_task_awards.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_task_awards' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='topic_id,user_id' AND MAX(non_unique)=0);
SELECT 'community_feed_index' AS check_name,'community_task_awards.idx_user_claim' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_task_awards' AND index_name='idx_user_claim' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id,claimed_at,topic_id' AND MAX(non_unique)=1);

-- Community adoption facts
SELECT 'community_growth_column' AS check_name,'community_accepted_answers.comment_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_accepted_answers' AND column_name='comment_id');
SELECT 'community_growth_column' AS check_name,'community_accepted_answers.user_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_accepted_answers' AND column_name='user_id');
SELECT 'community_growth_column' AS check_name,'community_accepted_answers.accepted_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_accepted_answers' AND column_name='accepted_at');
SELECT 'community_growth_index' AS check_name,'community_accepted_answers.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_accepted_answers' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='comment_id' AND MAX(non_unique)=0);
SELECT 'community_growth_index' AS check_name,'community_accepted_answers.idx_user' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_accepted_answers' AND index_name='idx_user' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id,accepted_at' AND MAX(non_unique)=1);

-- Unified data export requires explicit additive migration 20260921_data_export.sql.
SELECT 'data_export_tables' AS check_name, 'missing export columns' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='data_export_tasks' AND COLUMN_NAME IN ('id','owner_id','runtime','host_key','request_id','options_json','status','stage','total','completed','failed','error_code','lease_token','lease_until','create_time','update_time','expires_at')) <> 17
OR (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='data_export_items' AND COLUMN_NAME IN ('id','task_id','kind','resource_id','title','version','path','status','error_code')) <> 9;

SELECT 'data_export_indexes' AS check_name, 'missing export task or item indexes' AS detail FROM DUAL
WHERE (SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='data_export_tasks' AND INDEX_NAME IN ('PRIMARY','export_request','export_owner','export_queue')) <> 4
OR (SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='data_export_items' AND INDEX_NAME IN ('PRIMARY','export_resource','export_items')) <> 3;

-- Cloud file pinning must be installed before API rollout.
SELECT '[file_pin] missing_column' AS check_name, 'files.is_top' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='files' AND column_name='is_top' AND data_type='tinyint' AND is_nullable='NO' AND column_default='0');
SELECT '[file_pin] missing_index' AS check_name, 'idx_files_owner_pin_time' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='files' AND index_name='idx_files_owner_pin_time');

SELECT 'ai_execution_input_diagnostics_missing' AS check_name, 'ai_executions.input_diagnostics_json 缺失' AS detail FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
    AND TABLE_NAME='ai_executions' AND COLUMN_NAME='input_diagnostics_json' AND DATA_TYPE='json'
);

-- Public collections require all typed-answer tables before serving requests.
SELECT 'missing_collection_table' AS assertion, expected.table_name
FROM (SELECT 'collection_forms' table_name UNION ALL SELECT 'collection_submissions' UNION ALL SELECT 'collection_answers' UNION ALL SELECT 'collection_choices' UNION ALL SELECT 'collection_form_tags' UNION ALL SELECT 'collection_submission_requests') expected
LEFT JOIN information_schema.tables actual ON actual.table_schema = DATABASE() AND actual.table_name = expected.table_name
WHERE actual.table_name IS NULL;

SELECT 'missing_collection_unique_key' AS assertion, expected.table_name, expected.index_name
FROM (SELECT 'collection_forms' table_name, 'uq_collection_public' index_name UNION ALL SELECT 'collection_submissions','uq_collection_request' UNION ALL SELECT 'collection_submissions','uq_collection_respondent' UNION ALL SELECT 'collection_submission_requests','uq_collection_receipt') expected
LEFT JOIN information_schema.statistics actual ON actual.table_schema=DATABASE() AND actual.table_name=expected.table_name AND actual.index_name=expected.index_name AND actual.non_unique=0
WHERE actual.index_name IS NULL;

SELECT 'missing_collection_cascade' AS assertion, expected.constraint_name
FROM (SELECT 'fk_collection_submission' constraint_name UNION ALL SELECT 'fk_collection_answer' UNION ALL SELECT 'fk_collection_choice' UNION ALL SELECT 'fk_collection_tag' UNION ALL SELECT 'fk_collection_receipt') expected
LEFT JOIN information_schema.referential_constraints actual ON actual.constraint_schema=DATABASE() AND actual.constraint_name=expected.constraint_name AND actual.delete_rule='CASCADE'
WHERE actual.constraint_name IS NULL;

SELECT 'missing_collection_identity_column' AS assertion, expected.column_name
FROM (SELECT 'respondent_hash' column_name UNION ALL SELECT 'updated_at' UNION ALL SELECT 'respondent_user_id') expected
LEFT JOIN information_schema.columns actual ON actual.table_schema=DATABASE() AND actual.table_name='collection_submissions' AND actual.column_name=expected.column_name
WHERE actual.column_name IS NULL;

SELECT 'collection_member_reward_index' AS assertion, e.table_name, e.index_name
FROM (SELECT 'collection_submissions' table_name,'ix_collection_respondent_user' index_name,'respondent_user_id' columns_list
 UNION ALL SELECT 'points_grant_operations','idx_points_grant_request_status','request_id,status') e
LEFT JOIN (SELECT table_name,index_name,GROUP_CONCAT(column_name ORDER BY seq_in_index) columns_list,
 SUM(sub_part IS NOT NULL) prefix_columns FROM information_schema.statistics WHERE table_schema=DATABASE()
 GROUP BY table_name,index_name) a ON a.table_name=e.table_name AND a.index_name=e.index_name
WHERE a.index_name IS NULL OR a.columns_list<>e.columns_list OR a.prefix_columns<>0;

-- Translation snapshots contain full text; quotes and job inputs contain references/metadata only.
SELECT 'translation_missing_column' AS check_name, e.col AS detail FROM (
 SELECT 'quote_id' col UNION ALL SELECT 'job_id' UNION ALL SELECT 'user_id'
 UNION ALL SELECT 'content' UNION ALL SELECT 'segments_json' UNION ALL SELECT 'expires_at'
) e LEFT JOIN information_schema.columns c ON c.table_schema=DATABASE()
 AND c.table_name='toolbox_translation_inputs' AND c.column_name=e.col WHERE c.column_name IS NULL;
SELECT 'translation_index_contract' AS check_name, e.idx AS detail FROM (
 SELECT 'PRIMARY' idx, 'quote_id' cols, 0 non_unique UNION ALL SELECT 'uk_translation_job','job_id',0
 UNION ALL SELECT 'idx_translation_owner','user_id',1 UNION ALL SELECT 'idx_translation_expiry','expires_at',1
) e LEFT JOIN (SELECT index_name,non_unique,GROUP_CONCAT(column_name ORDER BY seq_in_index) cols
 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_translation_inputs'
 GROUP BY index_name,non_unique) s ON s.index_name=e.idx
 WHERE s.index_name IS NULL OR s.cols<>e.cols OR s.non_unique<>e.non_unique;

-- 独立登录密码状态必须先于账号安全版本部署。
SELECT 'missing_login_password_state' AS check_name, 'user.login_password_set' AS detail
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'user' AND column_name = 'login_password_set'
);

-- Seek needs full owner equality followed by deletion state, time, and exact ID.
SELECT 'search_seek_index_contract' AS check_name, CONCAT(e.tn, '.', e.ix) AS detail
FROM (
  SELECT 'bookmark' tn, 'idx_bookmark_search_time' ix, 'user_id,del_flag,create_time,id' cols
  UNION ALL SELECT 'files', 'idx_files_search_time', 'create_by,del_flag,create_time,id'
) e LEFT JOIN (
  SELECT table_name, index_name, non_unique, index_type,
    GROUP_CONCAT(column_name ORDER BY seq_in_index) cols, SUM(sub_part IS NOT NULL) prefixes
  FROM information_schema.statistics WHERE table_schema=DATABASE()
  GROUP BY table_name,index_name,non_unique,index_type
) s ON s.table_name=e.tn AND s.index_name=e.ix
WHERE s.index_name IS NULL OR s.cols<>e.cols OR s.prefixes<>0 OR s.non_unique<>1 OR s.index_type<>'BTREE';


SELECT 'cloud_legacy_lifecycle_schema' AS check_name, e.col AS detail
FROM (
 SELECT 'object_hash' col UNION ALL SELECT 'upload_key' UNION ALL SELECT 'generation' UNION ALL SELECT 'user_id' UNION ALL SELECT 'object_key'
 UNION ALL SELECT 'state' UNION ALL SELECT 'upload_until' UNION ALL SELECT 'available_at'
 UNION ALL SELECT 'lease_token' UNION ALL SELECT 'attempts'
) e LEFT JOIN information_schema.columns c ON c.table_schema=DATABASE()
 AND c.table_name='cloud_legacy_object_lifecycle' AND c.column_name=e.col
WHERE c.column_name IS NULL;
SELECT 'cloud_legacy_lifecycle_contract' AS check_name, 'state/engine/due-index' AS detail
FROM DUAL WHERE NOT EXISTS (
 SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE()
 AND table_name='cloud_legacy_object_lifecycle' AND column_name='state'
 AND column_type="enum('active','pending','deleting','retired')"
) OR NOT EXISTS (
 SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE()
 AND table_name='cloud_legacy_object_lifecycle' AND engine='InnoDB'
) OR NOT EXISTS (
 SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
 AND table_name='cloud_legacy_object_lifecycle' AND index_name='idx_cloud_legacy_due'
 GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='available_at,object_hash'
 AND SUM(sub_part IS NOT NULL)=0 AND MAX(non_unique)=1
);

SELECT 'cloud_rename_staging_schema' AS check_name, e.col AS detail
FROM (
 SELECT 'id' col UNION ALL SELECT 'user_id' UNION ALL SELECT 'file_id' UNION ALL SELECT 'target_key'
 UNION ALL SELECT 'state' UNION ALL SELECT 'available_at' UNION ALL SELECT 'lease_token'
 UNION ALL SELECT 'attempts' UNION ALL SELECT 'created_at'
) e LEFT JOIN information_schema.columns c ON c.table_schema=DATABASE()
 AND c.table_name='cloud_file_rename_staging' AND c.column_name=e.col
WHERE c.column_name IS NULL;
SELECT 'cloud_rename_staging_contract' AS check_name, 'state/engine/due-index' AS detail
FROM DUAL WHERE NOT EXISTS (
 SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE()
 AND table_name='cloud_file_rename_staging' AND column_name='state'
 AND column_type="enum('pending','adopted','deleting')"
) OR NOT EXISTS (
 SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE()
 AND table_name='cloud_file_rename_staging' AND engine='InnoDB'
) OR NOT EXISTS (
 SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
 AND table_name='cloud_file_rename_staging' AND index_name='idx_cloud_rename_due'
 GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='available_at,id'
 AND SUM(sub_part IS NOT NULL)=0 AND MAX(non_unique)=1
);

-- Community plain-text automatic review (explicit additive migration).
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='id');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.post_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='post_id');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='revision_id');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='status');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.policy_version' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='policy_version');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.request_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='request_id');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.lease_token' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='lease_token');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.lease_until' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='lease_until');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.budget_day' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='budget_day');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.reserved_tokens' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='reserved_tokens');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.result_json' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='result_json');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.reason_code' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='reason_code');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='created_at');
SELECT 'community_review_column' AS check_name,'community_post_review_jobs.finished_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND column_name='finished_at');
SELECT 'community_review_column' AS check_name,'community_review_daily_budget.budget_day' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_review_daily_budget' AND column_name='budget_day');
SELECT 'community_review_column' AS check_name,'community_review_daily_budget.consumed_tokens' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_review_daily_budget' AND column_name='consumed_tokens');
SELECT 'community_review_index' AS check_name,'community_post_review_jobs.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='id' AND MAX(non_unique)=0);
SELECT 'community_review_index' AS check_name,'community_post_review_jobs.uk_revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND index_name='uk_revision' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='revision_id' AND MAX(non_unique)=0);
SELECT 'community_review_index' AS check_name,'community_post_review_jobs.idx_pending' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND index_name='idx_pending' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='status,id' AND MAX(non_unique)=1);
SELECT 'community_review_index' AS check_name,'community_post_review_jobs.idx_post' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_post_review_jobs' AND index_name='idx_post' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='post_id' AND MAX(non_unique)=1);
SELECT 'community_review_index' AS check_name,'community_review_daily_budget.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_review_daily_budget' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='budget_day' AND MAX(non_unique)=0);

-- Extraction workbench: independent persistent data, leases and idempotency.
SELECT 'extraction_column' AS check_name,'toolbox_extractions.id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='id' AND data_type='char' AND character_maximum_length=36 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.user_id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='user_id' AND data_type='varchar' AND character_maximum_length=64 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.request_id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='request_id' AND data_type='char' AND character_maximum_length=36 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.input_digest' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='input_digest' AND data_type='char' AND character_maximum_length=64 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.title' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='title' AND data_type='varchar' AND character_maximum_length=120 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.goal' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='goal' AND data_type='varchar' AND character_maximum_length=1000 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.status' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='status' AND data_type='varchar' AND character_maximum_length=24 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.phase' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='phase' AND data_type='varchar' AND character_maximum_length=16 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.plan_json' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='plan_json' AND data_type='json');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.version' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='version' AND data_type='int' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.data_version' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='data_version' AND data_type='int' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.accept_partial' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='accept_partial' AND data_type='tinyint' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.lease_token' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='lease_token' AND data_type='char' AND character_maximum_length=36);
SELECT 'extraction_column' AS check_name,'toolbox_extractions.lease_until' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='lease_until' AND data_type='datetime');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.dispatched' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='dispatched' AND data_type='tinyint' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.error_code' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='error_code' AND data_type='varchar' AND character_maximum_length=64);
SELECT 'extraction_column' AS check_name,'toolbox_extractions.available_at' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='available_at' AND data_type='datetime' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.created_at' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='created_at' AND data_type='datetime' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extractions.updated_at' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND column_name='updated_at' AND data_type='datetime' AND is_nullable='NO');
SELECT 'extraction_engine' AS check_name,'toolbox_extractions' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND engine='InnoDB');
SELECT 'extraction_index' AS check_name,'toolbox_extractions.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_index' AS check_name,'toolbox_extractions.uk_extraction_request' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND index_name='uk_extraction_request' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id,request_id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_index' AS check_name,'toolbox_extractions.idx_extraction_owner' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND index_name='idx_extraction_owner' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id,updated_at' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_index' AS check_name,'toolbox_extractions.idx_extraction_queue' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extractions' AND index_name='idx_extraction_queue' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='status,available_at,lease_until' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='id' AND data_type='char' AND character_maximum_length=36 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.extraction_id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='extraction_id' AND data_type='char' AND character_maximum_length=36 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.user_id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='user_id' AND data_type='varchar' AND character_maximum_length=64 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.position' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='position' AND data_type='smallint' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.resource_type' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='resource_type' AND data_type='varchar' AND character_maximum_length=16 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.resource_id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='resource_id' AND data_type='varchar' AND character_maximum_length=128 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.resource_version' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='resource_version' AND data_type='varchar' AND character_maximum_length=128 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.title' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='title' AND data_type='varchar' AND character_maximum_length=255 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.status' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='status' AND data_type='varchar' AND character_maximum_length=24 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.source_json' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='source_json' AND data_type='mediumtext');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.coverage_json' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='coverage_json' AND data_type='json');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.window_count' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='window_count' AND data_type='int' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.processed_windows' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='processed_windows' AND data_type='int' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.error_code' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='error_code' AND data_type='varchar' AND character_maximum_length=64);
SELECT 'extraction_column' AS check_name,'toolbox_extraction_sources.expires_at' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND column_name='expires_at' AND data_type='datetime' AND is_nullable='NO');
SELECT 'extraction_engine' AS check_name,'toolbox_extraction_sources' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND engine='InnoDB');
SELECT 'extraction_index' AS check_name,'toolbox_extraction_sources.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_index' AS check_name,'toolbox_extraction_sources.uk_extraction_source' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND index_name='uk_extraction_source' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='extraction_id,resource_type,resource_id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_index' AS check_name,'toolbox_extraction_sources.idx_extraction_sources_owner' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND index_name='idx_extraction_sources_owner' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_index' AS check_name,'toolbox_extraction_sources.idx_extraction_source_expiry' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_sources' AND index_name='idx_extraction_source_expiry' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='expires_at' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_column' AS check_name,'toolbox_extraction_records.id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND column_name='id' AND data_type='char' AND character_maximum_length=24 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_records.extraction_id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND column_name='extraction_id' AND data_type='char' AND character_maximum_length=36 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_records.user_id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND column_name='user_id' AND data_type='varchar' AND character_maximum_length=64 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_records.source_id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND column_name='source_id' AND data_type='char' AND character_maximum_length=36 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_records.payload_json' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND column_name='payload_json' AND data_type='json' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_records.reviews_json' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND column_name='reviews_json' AND data_type='json' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_records.version' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND column_name='version' AND data_type='int' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_records.excluded' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND column_name='excluded' AND data_type='tinyint' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_records.published' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND column_name='published' AND data_type='tinyint' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_records.created_at' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND column_name='created_at' AND data_type='datetime' AND is_nullable='NO');
SELECT 'extraction_engine' AS check_name,'toolbox_extraction_records' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND engine='InnoDB');
SELECT 'extraction_index' AS check_name,'toolbox_extraction_records.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='extraction_id,id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_index' AS check_name,'toolbox_extraction_records.idx_extraction_records_owner' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND index_name='idx_extraction_records_owner' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id,extraction_id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_index' AS check_name,'toolbox_extraction_records.idx_extraction_records_source' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND index_name='idx_extraction_records_source' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='source_id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_column' AS check_name,'toolbox_extraction_receipts.extraction_id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_receipts' AND column_name='extraction_id' AND data_type='char' AND character_maximum_length=36 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_receipts.user_id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_receipts' AND column_name='user_id' AND data_type='varchar' AND character_maximum_length=64 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_receipts.request_id' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_receipts' AND column_name='request_id' AND data_type='char' AND character_maximum_length=36 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_receipts.digest' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_receipts' AND column_name='digest' AND data_type='char' AND character_maximum_length=64 AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_receipts.response_json' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_receipts' AND column_name='response_json' AND data_type='json' AND is_nullable='NO');
SELECT 'extraction_column' AS check_name,'toolbox_extraction_receipts.created_at' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_receipts' AND column_name='created_at' AND data_type='datetime' AND is_nullable='NO');
SELECT 'extraction_engine' AS check_name,'toolbox_extraction_receipts' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_receipts' AND engine='InnoDB');
SELECT 'extraction_index' AS check_name,'toolbox_extraction_receipts.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_receipts' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='extraction_id,request_id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'extraction_index' AS check_name,'toolbox_extraction_receipts.idx_extraction_receipts_owner' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_receipts' AND index_name='idx_extraction_receipts_owner' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);

SELECT 'extraction_column' AS check_name,'toolbox_extraction_records.pending_cells' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='toolbox_extraction_records' AND column_name='pending_cells' AND data_type='smallint' AND is_nullable='NO');

-- C9 个人背景（缺失时必须先迁移，再运行查询新列的服务）。
SELECT 'background_column' AS check_name, 'user_growth.equipped_background' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_growth' AND COLUMN_NAME = 'equipped_background'
    AND DATA_TYPE = 'varchar' AND CHARACTER_MAXIMUM_LENGTH = 64 AND IS_NULLABLE = 'YES' AND COLUMN_DEFAULT IS NULL);

-- 异步任务复核归档为独立事实，不改变任务与邮件终态。
SELECT 'async_job_archive_schema' AS check_name, 'admin_async_job_archives' AS detail
FROM DUAL WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='admin_async_job_archives'
);
SELECT 'async_job_archive_column' AS check_name, required.name AS detail
FROM (
  SELECT 'source' AS name UNION ALL SELECT 'job_id' UNION ALL SELECT 'job_status'
  UNION ALL SELECT 'job_updated_at_epoch' UNION ALL SELECT 'archived_by'
  UNION ALL SELECT 'reason' UNION ALL SELECT 'request_id' UNION ALL SELECT 'archived_at'
) required LEFT JOIN information_schema.columns present
  ON present.table_schema=DATABASE() AND present.table_name='admin_async_job_archives' AND present.column_name=required.name
WHERE present.column_name IS NULL;
SELECT 'async_job_archive_epoch' AS check_name, 'job_updated_at_epoch decimal(20,6)' AS detail
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns
  WHERE table_schema=DATABASE() AND table_name='admin_async_job_archives'
    AND column_name='job_updated_at_epoch' AND data_type='decimal' AND numeric_precision=20 AND numeric_scale=6);
SELECT 'async_job_archive_primary' AS check_name, 'source,job_id' AS detail
FROM DUAL WHERE COALESCE((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index)
  FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='admin_async_job_archives'
    AND index_name='PRIMARY'),'') <> 'source,job_id';

-- Public resources: explicit additive schema, including rollback safety services.
SELECT 'public_resource_engine' AS check_name,'public_resource_publications' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND engine='InnoDB');
SELECT 'public_resource_column' AS check_name,'public_resource_publications.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_publications.public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='public_id' AND data_type='char' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_publications.owner_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='owner_id' AND data_type='varchar' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_publications.kind' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='kind' AND data_type='varchar' AND character_maximum_length=12);
SELECT 'public_resource_column' AS check_name,'public_resource_publications.source_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='source_id' AND data_type='varchar' AND character_maximum_length=64);
SELECT 'public_resource_column' AS check_name,'public_resource_publications.published_revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='published_revision_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_publications.pending_revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='pending_revision_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_publications.latest_revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='latest_revision_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_publications.version' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='version' AND data_type='int');
SELECT 'public_resource_column' AS check_name,'public_resource_publications.withdrawn' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='withdrawn' AND data_type='tinyint');
SELECT 'public_resource_column' AS check_name,'public_resource_publications.removed' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='removed' AND data_type='tinyint');
SELECT 'public_resource_column' AS check_name,'public_resource_publications.reason' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='reason' AND data_type='varchar' AND character_maximum_length=500);
SELECT 'public_resource_column' AS check_name,'public_resource_publications.published_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='published_at' AND data_type='datetime');
SELECT 'public_resource_column' AS check_name,'public_resource_publications.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='created_at' AND data_type='datetime');
SELECT 'public_resource_column' AS check_name,'public_resource_publications.updated_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND column_name='updated_at' AND data_type='datetime');
SELECT 'public_resource_index' AS check_name,'public_resource_publications.uk_public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND index_name='uk_public_id' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='public_id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_index' AS check_name,'public_resource_publications.uk_source' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND index_name='uk_source' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='owner_id,kind,source_id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_index' AS check_name,'public_resource_publications.idx_public' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND index_name='idx_public' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='published_at,id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_index' AS check_name,'public_resource_publications.idx_owner' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_publications' AND index_name='idx_owner' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='owner_id,updated_at,id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_engine' AS check_name,'public_resource_revisions' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND engine='InnoDB');
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.publication_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='publication_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='revision' AND data_type='int');
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.title' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='title' AND data_type='varchar' AND character_maximum_length=255);
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.body' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='body' AND data_type='mediumtext');
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.url' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='url' AND data_type='varchar' AND character_maximum_length=255);
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.description' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='description' AND data_type='varchar' AND character_maximum_length=255);
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.fingerprint' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='fingerprint' AND data_type='char' AND character_maximum_length=64);
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='status' AND data_type='varchar' AND character_maximum_length=20);
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.reason' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='reason' AND data_type='varchar' AND character_maximum_length=500);
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='created_at' AND data_type='datetime');
SELECT 'public_resource_column' AS check_name,'public_resource_revisions.reviewed_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND column_name='reviewed_at' AND data_type='datetime');
SELECT 'public_resource_index' AS check_name,'public_resource_revisions.uk_revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND index_name='uk_revision' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='publication_id,revision' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_index' AS check_name,'public_resource_revisions.idx_publication' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_revisions' AND index_name='idx_publication' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='publication_id,id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_engine' AS check_name,'public_resource_review_jobs' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND engine='InnoDB');
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.publication_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='publication_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='revision_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='status' AND data_type='varchar' AND character_maximum_length=16);
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.policy_version' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='policy_version' AND data_type='int');
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.request_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='request_id' AND data_type='char' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.lease_token' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='lease_token' AND data_type='char' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.lease_until' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='lease_until' AND data_type='datetime');
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.budget_day' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='budget_day' AND data_type='date');
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.reserved_tokens' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='reserved_tokens' AND data_type='int');
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.result_json' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='result_json' AND data_type='json');
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.reason_code' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='reason_code' AND data_type='varchar' AND character_maximum_length=64);
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='created_at' AND data_type='datetime');
SELECT 'public_resource_column' AS check_name,'public_resource_review_jobs.finished_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND column_name='finished_at' AND data_type='datetime');
SELECT 'public_resource_index' AS check_name,'public_resource_review_jobs.uk_revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND index_name='uk_revision' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='revision_id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_index' AS check_name,'public_resource_review_jobs.idx_pending' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND index_name='idx_pending' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='status,id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_index' AS check_name,'public_resource_review_jobs.idx_publication' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_review_jobs' AND index_name='idx_publication' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='publication_id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_engine' AS check_name,'public_resource_review_budget' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='public_resource_review_budget' AND engine='InnoDB');
SELECT 'public_resource_column' AS check_name,'public_resource_review_budget.budget_day' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_review_budget' AND column_name='budget_day' AND data_type='date');
SELECT 'public_resource_engine' AS check_name,'public_resource_actions' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND engine='InnoDB');
SELECT 'public_resource_column' AS check_name,'public_resource_actions.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND column_name='id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_actions.public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND column_name='public_id' AND data_type='char' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_actions.publication_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND column_name='publication_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_actions.revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND column_name='revision_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_actions.actor_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND column_name='actor_id' AND data_type='varchar' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_actions.action' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND column_name='action' AND data_type='varchar' AND character_maximum_length=24);
SELECT 'public_resource_column' AS check_name,'public_resource_actions.reason' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND column_name='reason' AND data_type='varchar' AND character_maximum_length=500);
SELECT 'public_resource_column' AS check_name,'public_resource_actions.version' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND column_name='version' AND data_type='int');
SELECT 'public_resource_column' AS check_name,'public_resource_actions.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND column_name='created_at' AND data_type='datetime');
SELECT 'public_resource_index' AS check_name,'public_resource_actions.uk_public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND index_name='uk_public_id' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='public_id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_index' AS check_name,'public_resource_actions.idx_publication' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_actions' AND index_name='idx_publication' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='publication_id,id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_engine' AS check_name,'public_resource_reports' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND engine='InnoDB');
SELECT 'public_resource_column' AS check_name,'public_resource_reports.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND column_name='id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_reports.public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND column_name='public_id' AND data_type='char' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_reports.reporter_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND column_name='reporter_id' AND data_type='varchar' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_reports.publication_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND column_name='publication_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_reports.revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND column_name='revision_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_reports.reason' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND column_name='reason' AND data_type='varchar' AND character_maximum_length=500);
SELECT 'public_resource_column' AS check_name,'public_resource_reports.status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND column_name='status' AND data_type='varchar' AND character_maximum_length=16);
SELECT 'public_resource_column' AS check_name,'public_resource_reports.version' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND column_name='version' AND data_type='int');
SELECT 'public_resource_column' AS check_name,'public_resource_reports.handled_by' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND column_name='handled_by' AND data_type='varchar' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_reports.handled_reason' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND column_name='handled_reason' AND data_type='varchar' AND character_maximum_length=500);
SELECT 'public_resource_column' AS check_name,'public_resource_reports.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND column_name='created_at' AND data_type='datetime');
SELECT 'public_resource_index' AS check_name,'public_resource_reports.uk_public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND index_name='uk_public_id' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='public_id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_index' AS check_name,'public_resource_reports.uk_report' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND index_name='uk_report' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='reporter_id,revision_id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_index' AS check_name,'public_resource_reports.idx_status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_reports' AND index_name='idx_status' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='status,id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_engine' AS check_name,'public_resource_receipts' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='public_resource_receipts' AND engine='InnoDB');
SELECT 'public_resource_column' AS check_name,'public_resource_receipts.actor_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_receipts' AND column_name='actor_id' AND data_type='varchar' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_receipts.request_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_receipts' AND column_name='request_id' AND data_type='char' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_receipts.request_hash' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_receipts' AND column_name='request_hash' AND data_type='char' AND character_maximum_length=64);
SELECT 'public_resource_column' AS check_name,'public_resource_receipts.result' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_receipts' AND column_name='result' AND data_type='json');
SELECT 'public_resource_column' AS check_name,'public_resource_receipts.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_receipts' AND column_name='created_at' AND data_type='datetime');
SELECT 'public_resource_index' AS check_name,'public_resource_receipts.idx_actor_time' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_receipts' AND index_name='idx_actor_time' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='actor_id,created_at' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_engine' AS check_name,'public_resource_events' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND engine='InnoDB');
SELECT 'public_resource_column' AS check_name,'public_resource_events.id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_events.event_key' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='event_key' AND data_type='varchar' AND character_maximum_length=140);
SELECT 'public_resource_column' AS check_name,'public_resource_events.publication_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='publication_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_events.revision_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='revision_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_events.action_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='action_id' AND data_type='bigint');
SELECT 'public_resource_column' AS check_name,'public_resource_events.kind' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='kind' AND data_type='varchar' AND character_maximum_length=16);
SELECT 'public_resource_column' AS check_name,'public_resource_events.status' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='status' AND data_type='varchar' AND character_maximum_length=16);
SELECT 'public_resource_column' AS check_name,'public_resource_events.recipient_cursor' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='recipient_cursor' AND data_type='varchar' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_events.lease_token' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='lease_token' AND data_type='char' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_events.lease_until' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='lease_until' AND data_type='datetime');
SELECT 'public_resource_column' AS check_name,'public_resource_events.next_attempt_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='next_attempt_at' AND data_type='datetime');
SELECT 'public_resource_column' AS check_name,'public_resource_events.attempts' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='attempts' AND data_type='int');
SELECT 'public_resource_column' AS check_name,'public_resource_events.created_at' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND column_name='created_at' AND data_type='datetime');
SELECT 'public_resource_index' AS check_name,'public_resource_events.uk_event' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND index_name='uk_event' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='event_key' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_index' AS check_name,'public_resource_events.idx_pending' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND index_name='idx_pending' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='status,id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'public_resource_index' AS check_name,'public_resource_events.idx_publication' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_events' AND index_name='idx_publication' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='publication_id' AND MAX(non_unique)=1 AND SUM(sub_part IS NOT NULL)=0);

SELECT 'public_resource_engine' AS check_name,'public_resource_saved_sources' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='public_resource_saved_sources' AND engine='InnoDB');
SELECT 'public_resource_column' AS check_name,'public_resource_saved_sources.recipient_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_saved_sources' AND column_name='recipient_id' AND data_type='varchar' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_saved_sources.kind' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_saved_sources' AND column_name='kind' AND data_type='varchar' AND character_maximum_length=12);
SELECT 'public_resource_column' AS check_name,'public_resource_saved_sources.resource_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_saved_sources' AND column_name='resource_id' AND data_type='varchar' AND character_maximum_length=64);
SELECT 'public_resource_column' AS check_name,'public_resource_saved_sources.author_public_id' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_saved_sources' AND column_name='author_public_id' AND data_type='char' AND character_maximum_length=36);
SELECT 'public_resource_column' AS check_name,'public_resource_saved_sources.author_name' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_saved_sources' AND column_name='author_name' AND data_type='varchar' AND character_maximum_length=255);
SELECT 'public_resource_column' AS check_name,'public_resource_saved_sources.source_url' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_saved_sources' AND column_name='source_url' AND data_type='varchar' AND character_maximum_length=255);
SELECT 'public_resource_column' AS check_name,'public_resource_saved_sources.revision' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='public_resource_saved_sources' AND column_name='revision' AND data_type='int');
SELECT 'public_resource_index' AS check_name,'public_resource_saved_sources.PRIMARY' AS detail FROM DUAL WHERE NOT EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='public_resource_saved_sources' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='recipient_id,kind,resource_id' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);

-- Account email health: persistent monthly cursor and notification-independent deduplication.
SELECT 'account_email_health_column' AS check_name, CONCAT(expected.tab, '.', expected.col) AS detail
FROM (
  SELECT 'account_email_health_runs' tab, 'period' col UNION ALL
  SELECT 'account_email_health_runs', 'after_user_id' UNION ALL
  SELECT 'account_email_health_runs', 'completed' UNION ALL
  SELECT 'account_email_health_notices', 'user_id' UNION ALL
  SELECT 'account_email_health_notices', 'email_hash' UNION ALL
  SELECT 'account_email_health_notices', 'issue_code'
) expected LEFT JOIN information_schema.columns actual
ON actual.table_schema = DATABASE() AND actual.table_name = expected.tab AND actual.column_name = expected.col
WHERE actual.column_name IS NULL;
SELECT 'account_email_health_index' AS check_name, 'account_email_health_notices.PRIMARY' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
 AND table_name='account_email_health_notices' AND index_name='PRIMARY' GROUP BY index_name
 HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id,email_hash,issue_code' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
SELECT 'account_email_health_index' AS check_name, 'email_delivery_logs.idx_email_delivery_recipient_time' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
 AND table_name='email_delivery_logs' AND index_name='idx_email_delivery_recipient_time' GROUP BY index_name
 HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='recipient_email,create_time,id' AND SUM(sub_part IS NOT NULL)=0);

SELECT 'account_email_health_index' AS check_name, 'account_email_health_runs.PRIMARY' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
 AND table_name='account_email_health_runs' AND index_name='PRIMARY' GROUP BY index_name
 HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='period' AND MAX(non_unique)=0 AND SUM(sub_part IS NOT NULL)=0);
-- Community originals and derived images share the same private lifecycle.
SELECT 'community_image_preview_column' AS check_name, expected.col AS detail
FROM (SELECT 'preview_object_key' AS col UNION ALL SELECT 'preview_file_size' UNION ALL SELECT 'preview_width' UNION ALL SELECT 'preview_height') expected
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_post_images' AND column_name=expected.col);

-- New-user source survey is installed explicitly; activation and data preservation are separate.
SELECT 'signup_source_survey_schema' AS check_name, 'missing columns' AS detail
FROM DUAL WHERE (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
  AND table_name='signup_source_survey' AND column_name IN ('id','form_id','eligible_from','after_create_time','after_user_id'))<>5;

-- 服务器告警状态由 API 每分钟评估写入；表缺失时告警静默跳过，发布前必须就绪。
SELECT 'infra_alert_schema' AS check_name, 'infra_alerts' AS detail
FROM DUAL WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='infra_alerts'
);
SELECT 'infra_alert_column' AS check_name, required.name AS detail
FROM (
  SELECT 'alert_key' AS name UNION ALL SELECT 'state' UNION ALL SELECT 'channel'
  UNION ALL SELECT 'fail_streak' UNION ALL SELECT 'pass_streak' UNION ALL SELECT 'title'
  UNION ALL SELECT 'detail' UNION ALL SELECT 'first_failed_at' UNION ALL SELECT 'opened_at'
  UNION ALL SELECT 'resolved_at' UNION ALL SELECT 'updated_at'
) required LEFT JOIN information_schema.columns present
  ON present.table_schema=DATABASE() AND present.table_name='infra_alerts' AND present.column_name=required.name
WHERE present.column_name IS NULL;

-- 风险静默由诊断页写入、告警评估读取并到期清理；与 infra_alerts 同一脚本建表。
SELECT 'infra_alert_silence_schema' AS check_name, 'infra_alert_silences' AS detail
FROM DUAL WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='infra_alert_silences'
);
SELECT 'infra_alert_silence_column' AS check_name, required.name AS detail
FROM (
  SELECT 'check_id' AS name UNION ALL SELECT 'reason' UNION ALL SELECT 'silenced_until'
  UNION ALL SELECT 'pass_streak' UNION ALL SELECT 'created_by' UNION ALL SELECT 'created_at'
) required LEFT JOIN information_schema.columns present
  ON present.table_schema=DATABASE() AND present.table_name='infra_alert_silences' AND present.column_name=required.name
WHERE present.column_name IS NULL;

-- Cloud multipart uploads are an additive capability; never auto-create during requests.
SELECT 'cloud_multipart_schema' AS check_name, 'cloud_multipart_uploads' AS detail
FROM DUAL WHERE NOT EXISTS (
 SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='cloud_multipart_uploads'
);
SELECT 'cloud_multipart_column' AS check_name, required.name AS detail
FROM (
 SELECT 'id' AS name UNION ALL SELECT 'request_id' UNION ALL SELECT 'user_id' UNION ALL SELECT 'object_key'
 UNION ALL SELECT 'upload_id' UNION ALL SELECT 'file_name' UNION ALL SELECT 'file_type' UNION ALL SELECT 'file_size'
 UNION ALL SELECT 'folder_id' UNION ALL SELECT 'state' UNION ALL SELECT 'cancel_requested' UNION ALL SELECT 'final_etag'
 UNION ALL SELECT 'file_id' UNION ALL SELECT 'expires_at' UNION ALL SELECT 'lease_token' UNION ALL SELECT 'lease_until'
 UNION ALL SELECT 'available_at' UNION ALL SELECT 'attempts' UNION ALL SELECT 'created_at' UNION ALL SELECT 'updated_at'
) required LEFT JOIN information_schema.columns actual ON actual.table_schema=DATABASE()
 AND actual.table_name='cloud_multipart_uploads' AND actual.column_name=required.name
WHERE actual.column_name IS NULL OR (actual.column_name='file_size' AND actual.data_type<>'bigint');
SELECT 'cloud_multipart_index' AS check_name, expected.name AS detail
FROM (SELECT 'PRIMARY' AS name UNION ALL SELECT 'uk_cloud_multipart_request'
 UNION ALL SELECT 'idx_cloud_multipart_expiry' UNION ALL SELECT 'idx_cloud_multipart_cleanup') expected
LEFT JOIN information_schema.statistics actual ON actual.table_schema=DATABASE()
 AND actual.table_name='cloud_multipart_uploads' AND actual.index_name=expected.name
WHERE actual.index_name IS NULL;

-- 更新日志表可选；已存在时必须具备产品版本列，避免部署后列表与编辑失败。
SELECT '[update_logs] missing_product_version' AS check_name, 'update_logs.product_version' AS detail
FROM information_schema.tables t
WHERE t.table_schema = DATABASE() AND t.table_name = 'update_logs'
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema = t.table_schema AND c.table_name = t.table_name AND c.column_name = 'product_version'
  );

-- 一次性 AI 赠礼：运行时只初始化控制行，不在启动时补发历史资产。
SELECT 'ai_level_gift_controls' AS check_name, 'missing schema' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='ai_level_gift_controls' AND engine='InnoDB');
SELECT 'ai_level_gift_control_column' AS check_name, required.name AS detail
FROM (SELECT 'id' AS name UNION ALL SELECT 'paused_from' UNION ALL SELECT 'reviewed_at' UNION ALL SELECT 'reason' UNION ALL SELECT 'updated_by' UNION ALL SELECT 'updated_at') required
LEFT JOIN information_schema.columns actual ON actual.table_schema=DATABASE() AND actual.table_name='ai_level_gift_controls' AND actual.column_name=required.name
WHERE actual.column_name IS NULL;
SELECT 'ai_level_gift_control_seed' AS check_name, 'id=1 missing' AS detail FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM ai_level_gift_controls WHERE id=1);
SELECT 'ai_level_gift_hold_type' AS check_name, 'gift_hold missing' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='security_account_restrictions' AND column_name='restriction_type' AND LOCATE("'gift_hold'",column_type)>0);

SELECT 'ai_gift_risk_table' AS check_name, required.name AS detail
FROM (SELECT 'ai_level_gift_registrations' AS name UNION ALL SELECT 'ai_level_gift_risk_usage') required
LEFT JOIN information_schema.tables actual ON actual.table_schema=DATABASE() AND actual.table_name=required.name AND actual.engine='InnoDB'
WHERE actual.table_name IS NULL;
SELECT 'ai_gift_risk_column' AS check_name, CONCAT(required.table_name,'.',required.column_name) AS detail
FROM (
  SELECT 'ai_level_gift_registrations' AS table_name,'id' AS column_name
  UNION ALL SELECT 'ai_level_gift_registrations','user_id'
  UNION ALL SELECT 'ai_level_gift_registrations','network_key'
  UNION ALL SELECT 'ai_level_gift_registrations','registered_at'
  UNION ALL SELECT 'ai_level_gift_registrations','checked_at'
  UNION ALL SELECT 'ai_level_gift_risk_usage','execution_id'
  UNION ALL SELECT 'ai_level_gift_risk_usage','provider_tokens'
  UNION ALL SELECT 'ai_level_gift_risk_usage','known_tokens'
  UNION ALL SELECT 'ai_level_gift_risk_usage','created_at'
) required
LEFT JOIN information_schema.columns actual ON actual.table_schema=DATABASE() AND actual.table_name=required.table_name AND actual.column_name=required.column_name
WHERE actual.column_name IS NULL;
SELECT 'ai_gift_registration_unique' AS check_name,'user_id' AS detail FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='ai_level_gift_registrations'
    AND index_name='uk_gift_registration_user' AND non_unique=0 AND column_name='user_id' AND seq_in_index=1
);
SELECT 'ai_gift_risk_usage_primary' AS check_name,'execution_id' AS detail FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='ai_level_gift_risk_usage'
    AND index_name='PRIMARY' AND non_unique=0 AND column_name='execution_id' AND seq_in_index=1
);
SELECT 'ai_gift_registration_sequence' AS check_name,'id' AS detail FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='ai_level_gift_registrations'
    AND column_name='id' AND data_type='bigint' AND LOCATE('auto_increment',extra)>0
);

-- Public references are never copied into community title/body/url.
SELECT 'community_public_reference_column' AS check_name, expected.col AS detail
FROM (SELECT 'publication_id' AS col UNION ALL SELECT 'publication_revision') expected
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_resource_snapshots' AND column_name=expected.col);

-- Community comment resources.
SELECT 'community_comment_resource_column' AS check_name, expected.col AS detail
FROM (SELECT 'resource_id' AS col UNION ALL SELECT 'comment_id' UNION ALL SELECT 'sort_order') expected
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_comment_resources' AND column_name=expected.col);
SELECT 'community_comment_resource_index' AS check_name,'PRIMARY' AS detail
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_comment_resources' AND index_name='PRIMARY' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='resource_id' AND MAX(non_unique)=0);
SELECT 'community_comment_resource_index' AS check_name,'uk_order' AS detail
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_comment_resources' AND index_name='uk_order' GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='comment_id,sort_order' AND MAX(non_unique)=0);

-- External Agent grants are additive and keep both credential digests separate from login sessions.
SELECT 'agent_access_grants' AS check_name, 'missing InnoDB table' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='agent_access_grants' AND engine='InnoDB');
SELECT 'agent_access_grant_column' AS check_name, expected.col AS detail
FROM (
  SELECT 'id' AS col UNION ALL SELECT 'user_id' UNION ALL SELECT 'code_hash' UNION ALL SELECT 'token_hash'
  UNION ALL SELECT 'tools' UNION ALL SELECT 'created_at' UNION ALL SELECT 'expires_at'
  UNION ALL SELECT 'redeemed_at' UNION ALL SELECT 'revoked_at' UNION ALL SELECT 'last_used_at'
) expected
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='agent_access_grants' AND column_name=expected.col);
SELECT 'agent_access_grant_expiry' AS check_name, 'expires_at must accept NULL for permanent authorizations' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='agent_access_grants' AND column_name='expires_at' AND column_type LIKE 'bigint%unsigned' AND is_nullable='YES');
SELECT 'agent_access_grant_legacy_code' AS check_name, 'code_hash must accept NULL for token-only authorizations' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='agent_access_grants' AND column_name='code_hash' AND column_type='binary(32)' AND is_nullable='YES');
SELECT 'agent_access_grant_display_name' AS check_name, 'missing nullable UTF-8 display name' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='agent_access_grants' AND column_name='display_name' AND data_type='varchar' AND character_maximum_length=60 AND character_set_name='utf8mb4' AND is_nullable='YES');
SELECT 'agent_access_grant_index' AS check_name, expected.idx AS detail
FROM (SELECT 'uk_agent_access_code' AS idx UNION ALL SELECT 'uk_agent_access_token' UNION ALL SELECT 'idx_agent_access_owner' UNION ALL SELECT 'idx_agent_access_expiry') expected
WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='agent_access_grants' AND index_name=expected.idx AND (LEFT(expected.idx, 3) <> 'uk_' OR non_unique=0));

SELECT 'agent_folder_creations' AS check_name, 'missing request key or owner index' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='agent_folder_creations' AND column_name='request_key' AND column_key='PRI')
   OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='agent_folder_creations' AND column_name='folder_id' AND data_type='bigint')
   OR NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='agent_folder_creations' AND index_name='idx_agent_folder_owner' AND column_name='user_id');

SELECT 'agent_todo_trash' AS check_name, 'missing trash id or owner index on todo_items' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='todo_items'
  AND column_name='mcp_trash_id' AND data_type='char' AND character_maximum_length=36 AND is_nullable='YES'
  AND collation_name='ascii_bin')
OR NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='todo_items'
  AND index_name='idx_todo_mcp_trash'
  GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='user_id,del_flag,mcp_trash_id');

SELECT 'community_direct' AS check_name, 'missing conversation, send or attachment uniqueness' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_direct_threads' AND index_name='uk_direct_pair' AND non_unique=0 GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='low_peer,high_peer')
   OR NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_direct_messages' AND index_name='uk_direct_message_request' AND non_unique=0 GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='thread_id,sender,client_request_id')
   OR NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_direct_files' AND index_name='uk_direct_file' AND non_unique=0 AND column_name='file_public_id');

SELECT 'community_direct_stickers' AS check_name, 'missing nullable sticker fields or lookup index' AS detail FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema=DATABASE() AND table_name='community_direct_messages'
    AND column_name='sticker_source' AND data_type='enum'
    AND column_type='enum(''official'',''custom'')' AND is_nullable='YES'
)
OR NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema=DATABASE() AND table_name='community_direct_messages'
    AND column_name='sticker_key' AND data_type='varchar' AND character_maximum_length=64
    AND collation_name='ascii_bin' AND is_nullable='YES'
)
OR NOT EXISTS (
  SELECT 1 FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name='community_direct_messages' AND index_name='idx_direct_message_sticker'
  GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='sticker_source,sticker_key'
);

SELECT 'community_direct_conversation_preferences' AS check_name, 'missing participant preferences or thread cascade' AS detail FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name='community_direct_conversation_preferences' AND index_name='PRIMARY'
  GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='thread_id,owner_public_id'
)
OR (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema=DATABASE() AND table_name='community_direct_conversation_preferences'
    AND column_name IN ('pinned','hidden_through') AND is_nullable='NO') <> 2
OR NOT EXISTS (SELECT 1 FROM information_schema.referential_constraints
  WHERE constraint_schema=DATABASE() AND table_name='community_direct_conversation_preferences'
    AND referenced_table_name='community_direct_threads' AND delete_rule='CASCADE');

SELECT 'community_direct_recall' AS check_name, 'missing recall timestamp or thread index' AS detail FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='community_direct_messages'
    AND column_name='recalled_at' AND data_type='datetime' AND datetime_precision=3 AND is_nullable='YES'
) OR NOT EXISTS (
  SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_direct_messages'
    AND index_name='idx_direct_recalled' GROUP BY index_name
    HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='thread_id,recalled_at'
);

SELECT 'community_direct_message_actions' AS check_name, 'missing reply or scoped deletion structure' AS detail FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema=DATABASE() AND table_name='community_direct_messages'
    AND column_name='reply_to_public_id' AND data_type='char' AND character_maximum_length=36
    AND collation_name='ascii_bin' AND is_nullable='YES'
)
OR NOT EXISTS (
  SELECT 1 FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name='community_direct_message_deletions' AND index_name='PRIMARY'
  GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='message_id,owner_public_id'
)
OR NOT EXISTS (
  SELECT 1 FROM information_schema.referential_constraints
  WHERE constraint_schema=DATABASE() AND table_name='community_direct_message_deletions'
    AND referenced_table_name='community_direct_messages' AND delete_rule='CASCADE'
);

SELECT 'community_chat_message_batch' AS check_name, expected.tab AS detail
FROM (
  SELECT 'community_chat_messages' AS tab, 'idx_community_chat_message_batch' AS idx
  UNION ALL
  SELECT 'community_direct_messages', 'idx_direct_message_batch'
) expected
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema=DATABASE() AND table_name=expected.tab
    AND column_name='batch_id' AND data_type='char' AND character_maximum_length=36
    AND collation_name='ascii_bin' AND is_nullable='YES'
)
OR NOT EXISTS (
  SELECT 1 FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name=expected.tab AND index_name=expected.idx
  GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)='batch_id,id'
);

SELECT 'web_todo_trash' AS check_name, 'missing website trash id on todo_items' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='todo_items'
  AND column_name='web_trash_id' AND data_type='char' AND character_maximum_length=36 AND is_nullable='YES'
  AND collation_name='ascii_bin');

SELECT 'membership_monthly_card' AS check_name, 'missing account, order or monthly delivery cursor' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='lifetime_memberships'
  AND column_name IN ('user_id','support_order_id','activated_at','next_card_month')) <> 4;
SELECT 'membership_auto_check' AS check_name, 'missing bookmark auto check switch or schedule' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='lifetime_memberships'
  AND ((column_name='auto_check_enabled' AND is_nullable='NO' AND column_default='1')
    OR (column_name='auto_check_next_at' AND is_nullable='NO') OR column_name='auto_check_first_done_at')) <> 3;
SELECT 'membership_services' AS check_name, 'missing membership settings, events or queue' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='lifetime_memberships'
 AND column_name IN ('auto_archive_enabled','auto_archive_since','auto_tag_enabled','auto_tag_create','auto_tag_config','service_revision','tag_revision','setup_pending','recorded_since')) <> 9
 OR (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('membership_service_events','membership_tag_jobs','membership_tag_consents')) <> 3;
SELECT 'membership_tool_usage' AS check_name, 'missing usage receipt primary key' AS detail FROM DUAL
WHERE COALESCE((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name='membership_tool_uses' AND index_name='PRIMARY'),'') <> 'user_id,kind,request_id';
SELECT 'membership_todo_recovery' AS check_name, 'missing pending workshop use index' AS detail FROM DUAL
WHERE COALESCE((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name='membership_tool_uses' AND index_name='idx_member_use_recovery'),'') <> 'status,kind,request_id';
SELECT 'membership_chat_bubble' AS check_name, 'missing lifetime_memberships.equipped_chat_bubble' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='lifetime_memberships'
  AND column_name='equipped_chat_bubble' AND data_type='varchar' AND character_maximum_length=64
  AND is_nullable='YES' AND collation_name='ascii_bin');

SELECT 'note_share_owner_copy' AS check_name, 'missing nullable note_shares.token_sealed VARBINARY(160)' AS detail FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE()
  AND table_name='note_shares' AND column_name='token_sealed' AND data_type='varbinary'
  AND character_maximum_length=160 AND is_nullable='YES');

SELECT 'resource_search_pinyin' AS check_name, 'missing resource name search columns' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
  AND table_name IN ('bookmark','note','files','tag','todo_items','public_resource_revisions')
  AND column_name IN ('search_pinyin','search_initials') AND collation_name='ascii_bin'
  AND character_maximum_length=200) <> 12;

SELECT 'weekly_report_archive' AS check_name, 'missing weekly archive identity' AS detail FROM DUAL
WHERE COALESCE((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name='weekly_report_archives' AND index_name='PRIMARY'),'') <> 'user_id,week_start';

SELECT 'annual_report_archive' AS check_name, 'missing annual archive snapshot index' AS detail FROM DUAL
WHERE COALESCE((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index)
  FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='annual_report_archives'
    AND index_name='idx_annual_snapshot'),'') <> 'user_id,data_end,poster_hash'
OR (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
  AND table_name='annual_report_archives' AND column_name='file_id') <> 1;

SELECT 'weekly_report_previous_cards' AS check_name, 'missing previous card ownership' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
  AND table_name='weekly_report_previous_cards' AND column_name IN ('file_id','user_id')) <> 2
OR NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
  AND table_name='weekly_report_previous_cards' AND index_name='PRIMARY' AND column_name='file_id');

SELECT 'community_direct_deletion_sync' AS check_name, 'missing owner deletion timeline' AS detail FROM DUAL
WHERE COALESCE((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index)
  FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='community_direct_message_deletions'
    AND index_name='idx_direct_deletion_sync'),'') <> 'owner_public_id,deleted_at';

SELECT 'chat_bubble_selection' AS check_name, 'missing user_chat_bubbles or invalid selection columns' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='user_chat_bubbles'
  AND data_type='varchar' AND character_maximum_length=64 AND is_nullable='NO'
  AND ((column_name='user_id' AND column_key='PRI') OR (column_name='bubble_id' AND collation_name='ascii_bin'))) <> 2;

SELECT 'membership_history' AS check_name, 'missing history queue or usage source' AS detail FROM DUAL
 WHERE (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND
 ((table_name='membership_tag_jobs' AND column_name IN ('history_id','quota_wait')) OR
 (table_name='membership_tool_uses' AND column_name='use_source') OR
 (table_name='membership_history_runs' AND column_name IN ('user_id','batch_id','revision','state','cursor_id','started_at','scan_done','discovered','processed','skipped','next_at'))))<>14;

SELECT 'membership_budget' AS check_name, 'missing automatic AI budget' AS detail FROM DUAL
WHERE (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='lifetime_memberships'
 AND column_name IN ('auto_ai_remaining','auto_ai_spent','auto_ai_held','auto_ai_revision')
 AND is_nullable='NO' AND column_default='0')<>4;
