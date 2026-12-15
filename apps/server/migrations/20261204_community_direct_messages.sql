CREATE TABLE IF NOT EXISTS community_direct_threads (
  id bigint unsigned NOT NULL AUTO_INCREMENT,
  low_peer char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  high_peer char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  last_message_id bigint unsigned NOT NULL DEFAULT 0,
  low_read bigint unsigned NOT NULL DEFAULT 0,
  high_read bigint unsigned NOT NULL DEFAULT 0,
  low_unread int unsigned NOT NULL DEFAULT 0,
  high_unread int unsigned NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uk_direct_pair (low_peer, high_peer),
  KEY idx_direct_low_recent (low_peer, last_message_id),
  KEY idx_direct_high_recent (high_peer, last_message_id),
  CONSTRAINT fk_direct_low FOREIGN KEY (low_peer) REFERENCES community_chat_user_identities (public_id) ON DELETE CASCADE,
  CONSTRAINT fk_direct_high FOREIGN KEY (high_peer) REFERENCES community_chat_user_identities (public_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS community_direct_messages (
  id bigint unsigned NOT NULL AUTO_INCREMENT,
  public_id char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  thread_id bigint unsigned NOT NULL,
  sender char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  client_request_id char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  content text NOT NULL,
  create_time datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_direct_message_public (public_id),
  UNIQUE KEY uk_direct_message_request (thread_id, sender, client_request_id),
  KEY idx_direct_message_page (thread_id, id),
  KEY idx_direct_message_unread (thread_id, sender, id),
  CONSTRAINT fk_direct_message_thread FOREIGN KEY (thread_id) REFERENCES community_direct_threads (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS community_direct_files (
  message_id bigint unsigned NOT NULL,
  position_index tinyint unsigned NOT NULL,
  file_public_id char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  file_name varchar(255) NOT NULL,
  content_type varchar(160) NOT NULL,
  file_size bigint unsigned NOT NULL,
  PRIMARY KEY (message_id, position_index),
  UNIQUE KEY uk_direct_file (file_public_id),
  CONSTRAINT fk_direct_file_message FOREIGN KEY (message_id) REFERENCES community_direct_messages (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
