-- 北京时间自然日。空文章键只汇总提问和有命中的提问，不保留问题、回答、账号或请求标识。
CREATE TABLE IF NOT EXISTS ai_help_daily (
  stat_day DATE NOT NULL,
  article_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  version_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  questions BIGINT UNSIGNED NOT NULL DEFAULT 0,
  hits BIGINT UNSIGNED NOT NULL DEFAULT 0,
  citations BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (stat_day, article_id, version_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
