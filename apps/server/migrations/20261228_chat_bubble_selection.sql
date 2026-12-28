-- Missing row inherits the old VIP selection. Empty string explicitly restores the default.
CREATE TABLE IF NOT EXISTS user_chat_bubbles (
  user_id VARCHAR(64) NOT NULL,
  bubble_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
