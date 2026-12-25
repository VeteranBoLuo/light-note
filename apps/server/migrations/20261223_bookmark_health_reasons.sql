-- 失效检查写明原因：记录上次能打开的时间、域名连续查不到的起点（隔几天再次确认才算疑似失效），
-- 以及最近一次变成打不开或恢复访问的时间。能打开但跳到别的网站时，记录新网址、新标题、用户是否选择不用换，
-- 以及换掉的原网址（供撤销）。
SET @health_reason_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'bookmark_health' AND COLUMN_NAME = 'last_alive_at'),
  'SELECT 1',
  'ALTER TABLE bookmark_health ADD COLUMN last_alive_at DATETIME DEFAULT NULL AFTER override_at'
);
PREPARE health_reason FROM @health_reason_sql;
EXECUTE health_reason;
DEALLOCATE PREPARE health_reason;

SET @health_reason_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'bookmark_health' AND COLUMN_NAME = 'dns_missing_since'),
  'SELECT 1',
  'ALTER TABLE bookmark_health ADD COLUMN dns_missing_since DATETIME DEFAULT NULL AFTER last_alive_at'
);
PREPARE health_reason FROM @health_reason_sql;
EXECUTE health_reason;
DEALLOCATE PREPARE health_reason;

SET @health_reason_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'bookmark_health' AND COLUMN_NAME = 'suspect_changed_at'),
  'SELECT 1',
  'ALTER TABLE bookmark_health ADD COLUMN suspect_changed_at DATETIME DEFAULT NULL AFTER dns_missing_since'
);
PREPARE health_reason FROM @health_reason_sql;
EXECUTE health_reason;
DEALLOCATE PREPARE health_reason;

SET @health_reason_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'bookmark_health' AND COLUMN_NAME = 'redirect_url'),
  'SELECT 1',
  'ALTER TABLE bookmark_health ADD COLUMN redirect_url VARCHAR(255) DEFAULT NULL AFTER suspect_changed_at'
);
PREPARE health_reason FROM @health_reason_sql;
EXECUTE health_reason;
DEALLOCATE PREPARE health_reason;

SET @health_reason_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'bookmark_health' AND COLUMN_NAME = 'redirect_title'),
  'SELECT 1',
  'ALTER TABLE bookmark_health ADD COLUMN redirect_title VARCHAR(255) DEFAULT NULL AFTER redirect_url'
);
PREPARE health_reason FROM @health_reason_sql;
EXECUTE health_reason;
DEALLOCATE PREPARE health_reason;

SET @health_reason_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'bookmark_health' AND COLUMN_NAME = 'redirect_kept'),
  'SELECT 1',
  'ALTER TABLE bookmark_health ADD COLUMN redirect_kept TINYINT NOT NULL DEFAULT 0 AFTER redirect_title'
);
PREPARE health_reason FROM @health_reason_sql;
EXECUTE health_reason;
DEALLOCATE PREPARE health_reason;

SET @health_reason_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'bookmark_health' AND COLUMN_NAME = 'replaced_url'),
  'SELECT 1',
  'ALTER TABLE bookmark_health ADD COLUMN replaced_url VARCHAR(255) DEFAULT NULL AFTER redirect_kept'
);
PREPARE health_reason FROM @health_reason_sql;
EXECUTE health_reason;
DEALLOCATE PREPARE health_reason;

-- 旧规则把网站服务器报错（5xx）记成了正常，改为无法判断；可重复执行。
UPDATE bookmark_health
   SET observed_status = 'unknown', status = 'unknown'
 WHERE observed_status = 'alive' AND observed_code REGEXP '^5[0-9][0-9]$';
