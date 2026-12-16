-- 只追加试点修订，空表即关闭。记录受控变更和原因，不从请求体或用户偏好读取放行范围。
CREATE TABLE IF NOT EXISTS ai_assistant_policy_revisions (
  revision INT UNSIGNED NOT NULL AUTO_INCREMENT,
  enabled TINYINT UNSIGNED NOT NULL DEFAULT 0,
  token_limit INT UNSIGNED NOT NULL DEFAULT 0,
  reason_code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  operator_id VARCHAR(255) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC;

SET @assistant_revision := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema=DATABASE() AND table_name='ai_assistant_tasks' AND column_name='policy_revision'
);
SET @ddl := IF(@assistant_revision = 0,
  'ALTER TABLE ai_assistant_tasks ADD COLUMN policy_revision INT UNSIGNED NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
