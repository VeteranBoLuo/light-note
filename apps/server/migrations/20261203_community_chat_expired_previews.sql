-- Keep the optional, bounded WebP alongside the image metadata.
SET @migration_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'community_chat_message_images'
      AND COLUMN_NAME = 'expired_preview_webp'
  ),
  'SELECT 1',
  'ALTER TABLE community_chat_message_images ADD COLUMN expired_preview_webp VARBINARY(2048) DEFAULT NULL AFTER expired_at'
);
PREPARE community_chat_preview_migration FROM @migration_sql;
EXECUTE community_chat_preview_migration;
DEALLOCATE PREPARE community_chat_preview_migration;
