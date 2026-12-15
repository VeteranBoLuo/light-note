SET @direct_recall_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='community_direct_messages' AND column_name='recalled_at'),
  'SELECT 1',
  'ALTER TABLE community_direct_messages ADD COLUMN recalled_at DATETIME(3) DEFAULT NULL, ADD INDEX idx_direct_recalled (thread_id,recalled_at)'
);
PREPARE direct_recall_migration FROM @direct_recall_sql;
EXECUTE direct_recall_migration;
DEALLOCATE PREPARE direct_recall_migration;
