-- 开通批次、历史修订没有前端操作号，保持 NULL。新发布的防重键与内容指纹随修订一起落库。
SET @publish_ddl := IF(
  EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='ai_assistant_policy_revisions' AND column_name='operation_id'),
  'SELECT 1',
  'ALTER TABLE ai_assistant_policy_revisions
    ADD COLUMN operation_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD COLUMN request_hash BINARY(32) NULL,
    ADD UNIQUE KEY uk_assistant_publication(operation_id)'
);
PREPARE stmt FROM @publish_ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
