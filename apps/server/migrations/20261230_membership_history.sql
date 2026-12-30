-- Existing reservations remain valid and count against the shared daily limit.
SET @history_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE()
 AND table_name='membership_tool_uses' AND column_name='use_source'), 'SELECT 1',
 'ALTER TABLE membership_tool_uses ADD use_source VARCHAR(12) NULL');
PREPARE history_stmt FROM @history_sql;
EXECUTE history_stmt;
DEALLOCATE PREPARE history_stmt;
SET @history_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE()
 AND table_name='membership_tag_jobs' AND column_name='history_id'), 'SELECT 1',
 'ALTER TABLE membership_tag_jobs ADD history_id VARCHAR(36) NULL,
 ADD quota_wait TINYINT UNSIGNED NOT NULL DEFAULT 0,
 ADD INDEX idx_history(user_id,history_id,quota_wait), ADD INDEX idx_priority(history_id,available_at)');
PREPARE history_stmt FROM @history_sql;
EXECUTE history_stmt;
DEALLOCATE PREPARE history_stmt;

CREATE TABLE IF NOT EXISTS membership_history_runs (
 user_id VARCHAR(64) NOT NULL,
 batch_id VARCHAR(36) NOT NULL,
 revision INT UNSIGNED NOT NULL,
 started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 state VARCHAR(16) NOT NULL,
 cursor_id VARCHAR(255) NOT NULL DEFAULT '',
 scan_done TINYINT UNSIGNED NOT NULL DEFAULT 0,
 discovered INT UNSIGNED NOT NULL DEFAULT 0,
 processed INT UNSIGNED NOT NULL DEFAULT 0,
 skipped INT UNSIGNED NOT NULL DEFAULT 0,
 next_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(user_id), UNIQUE KEY uq_run(batch_id),
 KEY idx_run_due(state,next_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
