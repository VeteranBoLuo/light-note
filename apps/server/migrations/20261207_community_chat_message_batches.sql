SET @chat_batch_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'community_chat_messages' AND COLUMN_NAME = 'batch_id'
  ),
  'SELECT 1',
  'ALTER TABLE community_chat_messages ADD COLUMN batch_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL'
);
PREPARE chat_batch_migration FROM @chat_batch_sql;
EXECUTE chat_batch_migration;
DEALLOCATE PREPARE chat_batch_migration;

SET @chat_batch_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'community_chat_messages' AND INDEX_NAME = 'idx_community_chat_message_batch'
  ),
  'SELECT 1',
  'ALTER TABLE community_chat_messages ADD INDEX idx_community_chat_message_batch (batch_id, id)'
);
PREPARE chat_batch_migration FROM @chat_batch_sql;
EXECUTE chat_batch_migration;
DEALLOCATE PREPARE chat_batch_migration;

SET @chat_batch_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'community_direct_messages' AND COLUMN_NAME = 'batch_id'
  ),
  'SELECT 1',
  'ALTER TABLE community_direct_messages ADD COLUMN batch_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL'
);
PREPARE chat_batch_migration FROM @chat_batch_sql;
EXECUTE chat_batch_migration;
DEALLOCATE PREPARE chat_batch_migration;

SET @chat_batch_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'community_direct_messages' AND INDEX_NAME = 'idx_direct_message_batch'
  ),
  'SELECT 1',
  'ALTER TABLE community_direct_messages ADD INDEX idx_direct_message_batch (batch_id, id)'
);
PREPARE chat_batch_migration FROM @chat_batch_sql;
EXECUTE chat_batch_migration;
DEALLOCATE PREPARE chat_batch_migration;
