-- Existing and new members start with the default bubble. No message rows are changed.
SET @member_bubble_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lifetime_memberships'
      AND COLUMN_NAME = 'equipped_chat_bubble'
  ),
  'SELECT 1',
  'ALTER TABLE lifetime_memberships ADD COLUMN equipped_chat_bubble VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL'
);
PREPARE member_bubble_migration FROM @member_bubble_sql;
EXECUTE member_bubble_migration;
DEALLOCATE PREPARE member_bubble_migration;
