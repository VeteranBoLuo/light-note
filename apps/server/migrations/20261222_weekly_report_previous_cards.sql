CREATE TABLE IF NOT EXISTS weekly_report_previous_cards (
  file_id BIGINT UNSIGNED NOT NULL,
  user_id VARCHAR(255) NOT NULL,
  PRIMARY KEY (file_id),
  KEY idx_previous_cards_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
