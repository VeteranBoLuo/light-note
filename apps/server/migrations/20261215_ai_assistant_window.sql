-- 单个官方助手。无有效的已审批范围时拒绝启用，不把旧环境白名单自动转成成员。
CREATE TABLE IF NOT EXISTS ai_assistant_pilot_scopes (
  revision INT UNSIGNED NOT NULL,
  member_ids JSON NOT NULL,
  reason VARCHAR(100) NOT NULL,
  valid_until DATETIME(3) NOT NULL,
  PRIMARY KEY (revision),
  CONSTRAINT fk_assistant_pilot_revision FOREIGN KEY (revision) REFERENCES ai_assistant_policy_revisions(revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ai_assistant_preferences (
  user_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  mode VARCHAR(24) NOT NULL DEFAULT 'request_approval',
  mode_version INT UNSIGNED NOT NULL DEFAULT 1,
  memory_text TEXT NULL,
  memory_version INT UNSIGNED NOT NULL DEFAULT 1,
  topic_version INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_assistant_preferences_owner FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC;

-- seq 是服务端受理顺序。只保留本人原话，答案仍取原回执。会话与命令账本分别清理。
CREATE TABLE IF NOT EXISTS ai_assistant_turns (
  seq BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  task_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  thread_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  topic_version INT UNSIGNED NOT NULL,
  mode_version INT UNSIGNED NOT NULL,
  memory_version INT UNSIGNED DEFAULT NULL,
  messages JSON NOT NULL,
  PRIMARY KEY (seq),
  UNIQUE KEY uk_assistant_turn_task (task_id),
  KEY idx_assistant_history (user_id,seq),
  KEY idx_assistant_thread (thread_id,seq),
  CONSTRAINT fk_assistant_turn_task FOREIGN KEY (task_id) REFERENCES ai_assistant_tasks(task_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC;
