-- Existing tags remain at the root. The generated scope gives root siblings the
-- same uniqueness guarantee as nested siblings on MySQL 5.7.
SET @bookmark_tag_hierarchy_ddl := IF(
  EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='tag' AND column_name='parent_id'),
  'SELECT 1',
  'ALTER TABLE tag
    ADD COLUMN parent_id VARCHAR(255) DEFAULT NULL,
    ADD COLUMN parent_scope VARCHAR(255) GENERATED ALWAYS AS (IFNULL(parent_id, '''')) STORED,
    DROP INDEX uk_tag_active_user_name,
    ADD UNIQUE KEY uk_tag_active_user_name (user_id, parent_scope, active_name),
    ADD KEY idx_tag_user_parent (user_id, parent_id)'
);
PREPARE bookmark_tag_hierarchy FROM @bookmark_tag_hierarchy_ddl;
EXECUTE bookmark_tag_hierarchy;
DEALLOCATE PREPARE bookmark_tag_hierarchy;
