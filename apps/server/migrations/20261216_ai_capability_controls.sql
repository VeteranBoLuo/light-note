-- 只追加。修订 1 是初始空限制，不能在升级或重启时覆盖已发布的限制。
CREATE TABLE IF NOT EXISTS ai_capability_revisions (
  revision INT UNSIGNED NOT NULL,
  settings JSON NOT NULL,
  operation_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  operator_id VARCHAR(64) NOT NULL,
  request_hash BINARY(32) NULL,
  reason VARCHAR(100) NOT NULL,
  target VARCHAR(96) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (revision),
  UNIQUE KEY uk_capability_operation (operation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO ai_capability_revisions (revision,settings,operator_id,reason,target)
SELECT 1,JSON_OBJECT(),'system','INITIAL','' FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM ai_capability_revisions);
SET @cap_ddl := IF(
  EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='ai_assistant_tasks' AND column_name='capability_revision'),
  'SELECT 1',
  'ALTER TABLE ai_assistant_tasks ADD COLUMN capability_revision INT UNSIGNED NOT NULL DEFAULT 0'
);
PREPARE stmt FROM @cap_ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
