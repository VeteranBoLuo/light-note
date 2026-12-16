-- 已有试点仅限查看。写入批次须独立审批，初始化为 paused 后由 Root 复核放行。
SET @writes_ddl := IF(
  EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='ai_assistant_policy_revisions' AND column_name='write_state'),
  'SELECT 1',
  'ALTER TABLE ai_assistant_policy_revisions
    ADD COLUMN write_state VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT ''unavailable'''
);
PREPARE stmt FROM @writes_ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
