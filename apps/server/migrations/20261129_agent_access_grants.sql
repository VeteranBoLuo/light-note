CREATE TABLE IF NOT EXISTS agent_access_grants (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  code_hash BINARY(32) NOT NULL,
  token_hash BINARY(32) NULL,
  tools JSON NOT NULL,
  created_at BIGINT UNSIGNED NOT NULL,
  expires_at BIGINT UNSIGNED NOT NULL,
  redeemed_at BIGINT UNSIGNED NULL,
  revoked_at BIGINT UNSIGNED NULL,
  last_used_at BIGINT UNSIGNED NULL,
  UNIQUE KEY uk_agent_access_code (code_hash),
  UNIQUE KEY uk_agent_access_token (token_hash),
  KEY idx_agent_access_owner (user_id, created_at, id),
  KEY idx_agent_access_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
