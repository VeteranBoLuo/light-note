-- Preserve existing text messages and link new sticker messages to the shared library.
SET @direct_sticker_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'community_direct_messages'
      AND COLUMN_NAME = 'sticker_source'
  ),
  'SELECT 1',
  'ALTER TABLE community_direct_messages ADD COLUMN sticker_source ENUM(''official'',''custom'') DEFAULT NULL'
);
PREPARE direct_sticker_migration FROM @direct_sticker_sql;
EXECUTE direct_sticker_migration;
DEALLOCATE PREPARE direct_sticker_migration;

SET @direct_sticker_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'community_direct_messages'
      AND COLUMN_NAME = 'sticker_key'
  ),
  'SELECT 1',
  'ALTER TABLE community_direct_messages ADD COLUMN sticker_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL'
);
PREPARE direct_sticker_migration FROM @direct_sticker_sql;
EXECUTE direct_sticker_migration;
DEALLOCATE PREPARE direct_sticker_migration;

SET @direct_sticker_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'community_direct_messages'
      AND INDEX_NAME = 'idx_direct_message_sticker'
  ),
  'SELECT 1',
  'ALTER TABLE community_direct_messages ADD INDEX idx_direct_message_sticker (sticker_source, sticker_key)'
);
PREPARE direct_sticker_migration FROM @direct_sticker_sql;
EXECUTE direct_sticker_migration;
DEALLOCATE PREPARE direct_sticker_migration;
