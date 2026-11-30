SET @community_post_pinned_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'community_posts' AND column_name = 'pinned'
  ),
  'SELECT 1',
  'ALTER TABLE community_posts ADD COLUMN pinned TINYINT NOT NULL DEFAULT 0'
);
PREPARE community_post_pinned_stmt FROM @community_post_pinned_ddl;
EXECUTE community_post_pinned_stmt;
DEALLOCATE PREPARE community_post_pinned_stmt;

SET @community_post_pinned_index_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'community_posts' AND index_name = 'idx_pinned_feed'
  ),
  'SELECT 1',
  'ALTER TABLE community_posts ADD INDEX idx_pinned_feed (status,pinned,published_at,id)'
);
PREPARE community_post_pinned_index_stmt FROM @community_post_pinned_index_ddl;
EXECUTE community_post_pinned_index_stmt;
DEALLOCATE PREPARE community_post_pinned_index_stmt;
