-- NULL 表示沿用旧开关，仅在升级时复制。新购买显式写入两项选择。
SET @services_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns
 WHERE table_schema=DATABASE() AND table_name='lifetime_memberships' AND column_name='auto_archive_enabled'),
 'SELECT 1', 'ALTER TABLE lifetime_memberships
 ADD auto_archive_enabled TINYINT UNSIGNED NULL,
 ADD auto_archive_since DATETIME NULL,
 ADD auto_tag_enabled TINYINT UNSIGNED NOT NULL DEFAULT 0,
 ADD auto_tag_create TINYINT UNSIGNED NOT NULL DEFAULT 0,
 ADD auto_tag_config JSON NULL,
 ADD service_revision INT UNSIGNED NOT NULL DEFAULT 0,
 ADD tag_revision INT UNSIGNED NOT NULL DEFAULT 0,
 ADD setup_pending TINYINT UNSIGNED NOT NULL DEFAULT 0,
 ADD recorded_since DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 ADD INDEX idx_service_poll(auto_check_next_at)');
PREPARE services_stmt FROM @services_sql;
EXECUTE services_stmt;
DEALLOCATE PREPARE services_stmt;
UPDATE lifetime_memberships SET auto_archive_enabled=auto_check_enabled WHERE auto_archive_enabled IS NULL;

CREATE TABLE IF NOT EXISTS membership_service_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id VARCHAR(64) NOT NULL,
 service VARCHAR(16) NOT NULL,
 batch_id VARCHAR(36) NOT NULL,
 bookmark_id VARCHAR(255) NOT NULL,
 outcome VARCHAR(32) NOT NULL,
 details JSON NULL,
 happened_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 undone_at DATETIME(3) NULL,
 UNIQUE KEY uq_effect(user_id,service,batch_id,bookmark_id),
 KEY idx_owner_date(user_id,happened_at),
 KEY idx_owner_item(user_id,service,bookmark_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 记录开启、撤回与创建范围，不写网址、标签或网页材料。
CREATE TABLE IF NOT EXISTS membership_tag_consents (
 user_id VARCHAR(64) NOT NULL,
 revision INT UNSIGNED NOT NULL,
 enabled TINYINT UNSIGNED NOT NULL,
 allow_create TINYINT UNSIGNED NOT NULL,
 policy_version VARCHAR(32) NOT NULL,
 changed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(user_id,revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS membership_tag_jobs (
 bookmark_id VARCHAR(255) NOT NULL PRIMARY KEY,
 user_id VARCHAR(64) NOT NULL,
 url_hash BINARY(32) NOT NULL,
 revision INT UNSIGNED NOT NULL,
 available_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 lease VARCHAR(36) DEFAULT NULL,
 attempts INT UNSIGNED NOT NULL DEFAULT 0,
 KEY idx_due(available_at), KEY idx_owner(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
