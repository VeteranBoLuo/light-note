CREATE TABLE IF NOT EXISTS weekly_report_archives (
  user_id VARCHAR(255) NOT NULL,
  week_start DATE NOT NULL,
  note_id VARCHAR(64) NOT NULL,
  file_id BIGINT UNSIGNED NOT NULL,
  generated_directory_id VARCHAR(64) DEFAULT NULL,
  PRIMARY KEY (user_id, week_start),
  UNIQUE KEY uq_weekly_archive_note (note_id),
  UNIQUE KEY uq_weekly_archive_file (file_id),
  KEY idx_weekly_archive_directory (generated_directory_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
