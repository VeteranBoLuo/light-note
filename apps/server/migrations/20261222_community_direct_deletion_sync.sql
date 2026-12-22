SET @direct_deletion_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'community_direct_message_deletions' AND COLUMN_NAME = 'deleted_at'),
  'SELECT 1',
  'ALTER TABLE community_direct_message_deletions ADD COLUMN deleted_at DATETIME(3) DEFAULT NULL,
   ADD INDEX idx_direct_deletion_sync (owner_public_id, deleted_at)'
);
PREPARE direct_deletion_migration FROM @direct_deletion_sql;
EXECUTE direct_deletion_migration;
DEALLOCATE PREPARE direct_deletion_migration;
