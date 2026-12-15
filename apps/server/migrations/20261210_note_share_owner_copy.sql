SET @note_share_copy_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'note_shares' AND COLUMN_NAME = 'token_sealed'),
  'SELECT 1',
  'ALTER TABLE note_shares ADD COLUMN token_sealed VARBINARY(160) DEFAULT NULL'
);
PREPARE note_share_copy FROM @note_share_copy_sql;
EXECUTE note_share_copy;
DEALLOCATE PREPARE note_share_copy;
