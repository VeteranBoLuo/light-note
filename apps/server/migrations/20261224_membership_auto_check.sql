-- 永久会员的书签自动检测：开关默认开启，已有会员在下一轮直接开始；first_done_at 是第一次查完全部书签的时间。
SET @member_auto_check_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'lifetime_memberships' AND COLUMN_NAME = 'auto_check_enabled'),
  'SELECT 1',
  'ALTER TABLE lifetime_memberships
     ADD COLUMN auto_check_enabled TINYINT UNSIGNED NOT NULL DEFAULT 1,
     ADD COLUMN auto_check_next_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     ADD COLUMN auto_check_first_done_at DATETIME DEFAULT NULL'
);
PREPARE member_auto_check FROM @member_auto_check_sql;
EXECUTE member_auto_check;
DEALLOCATE PREPARE member_auto_check;
