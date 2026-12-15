CREATE TABLE IF NOT EXISTS annual_report_archives (
  file_id BIGINT UNSIGNED NOT NULL,
  user_id VARCHAR(255) NOT NULL,
  data_end DATE NOT NULL,
  poster_hash BINARY(32) NOT NULL,
  PRIMARY KEY (file_id),
  KEY idx_annual_snapshot (user_id, data_end, poster_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
