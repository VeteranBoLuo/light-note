CREATE TABLE IF NOT EXISTS agent_folder_creations (
  request_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  folder_id BIGINT UNSIGNED NOT NULL,
  KEY idx_agent_folder_owner (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
