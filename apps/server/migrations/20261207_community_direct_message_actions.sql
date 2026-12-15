SET @direct_reply_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'community_direct_messages'
      AND COLUMN_NAME = 'reply_to_public_id'
  ),
  'SELECT 1',
  'ALTER TABLE community_direct_messages ADD COLUMN reply_to_public_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL'
);
PREPARE direct_reply_migration FROM @direct_reply_sql;
EXECUTE direct_reply_migration;
DEALLOCATE PREPARE direct_reply_migration;

CREATE TABLE IF NOT EXISTS community_direct_message_deletions (
  message_id bigint unsigned NOT NULL,
  owner_public_id char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (message_id, owner_public_id),
  CONSTRAINT fk_direct_deleted_message FOREIGN KEY (message_id) REFERENCES community_direct_messages (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
