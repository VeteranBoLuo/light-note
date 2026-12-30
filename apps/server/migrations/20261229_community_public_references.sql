-- Existing attachments remain fixed, moderated with their host on future submissions.
SET @community_reference_ddl = IF(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE()
    AND table_name='community_resource_snapshots' AND column_name='publication_id'),
  'SELECT 1',
  'ALTER TABLE community_resource_snapshots ADD COLUMN publication_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL'
);
PREPARE community_reference_stmt FROM @community_reference_ddl;
EXECUTE community_reference_stmt;
DEALLOCATE PREPARE community_reference_stmt;
SET @community_reference_ddl = IF(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE()
    AND table_name='community_resource_snapshots' AND column_name='publication_revision'),
  'SELECT 1',
  'ALTER TABLE community_resource_snapshots ADD COLUMN publication_revision INT UNSIGNED DEFAULT NULL'
);
PREPARE community_reference_stmt FROM @community_reference_ddl;
EXECUTE community_reference_stmt;
DEALLOCATE PREPARE community_reference_stmt;
