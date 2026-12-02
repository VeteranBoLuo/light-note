-- Existing periods remain points-only. The scheduler records the version for the trial month.
SET @leaderboard_storage_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'leaderboard_periods' AND column_name = 'storage_reward_version'
  ),
  'SELECT 1',
  'ALTER TABLE leaderboard_periods ADD COLUMN storage_reward_version TINYINT UNSIGNED NOT NULL DEFAULT 0'
);
PREPARE leaderboard_storage_stmt FROM @leaderboard_storage_ddl;
EXECUTE leaderboard_storage_stmt;
DEALLOCATE PREPARE leaderboard_storage_stmt;
