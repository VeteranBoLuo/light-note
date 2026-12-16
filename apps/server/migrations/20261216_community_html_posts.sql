-- Only published on a Root write. Keep large documents out of normal revision reads.
CREATE TABLE IF NOT EXISTS community_revision_html (
  revision_id bigint unsigned NOT NULL,
  chunk_no tinyint unsigned NOT NULL,
  file_name varchar(255) NOT NULL,
  document mediumblob NOT NULL,
  PRIMARY KEY (revision_id,chunk_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;
