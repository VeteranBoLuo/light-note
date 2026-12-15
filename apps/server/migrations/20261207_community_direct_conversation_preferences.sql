CREATE TABLE IF NOT EXISTS community_direct_conversation_preferences (
  thread_id bigint unsigned NOT NULL,
  owner_public_id char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  pinned tinyint(1) NOT NULL DEFAULT 0,
  hidden_through bigint unsigned NOT NULL DEFAULT 0,
  PRIMARY KEY (thread_id, owner_public_id),
  CONSTRAINT fk_direct_preference_thread FOREIGN KEY (thread_id) REFERENCES community_direct_threads (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
