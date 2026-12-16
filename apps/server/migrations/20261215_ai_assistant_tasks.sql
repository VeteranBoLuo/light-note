-- 内置助手的原请求与命令回执。额度与实付只读原 Execution / 预留账本，输入只保留摘要。
CREATE TABLE IF NOT EXISTS ai_assistant_tasks (
  task_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  request_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  token_limit INT UNSIGNED NOT NULL,
  recovery_open TINYINT(1) NOT NULL DEFAULT 1,
  task_version INT UNSIGNED NOT NULL DEFAULT 1,
  state_version INT UNSIGNED NOT NULL DEFAULT 1,
  state VARCHAR(16) NOT NULL,
  run_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (task_id),
  KEY idx_assistant_expiry (recovery_open, created_at, task_id),
  UNIQUE KEY uk_assistant_owner_request (user_id, request_id),
  CONSTRAINT fk_assistant_owner FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC;

CREATE TABLE IF NOT EXISTS ai_assistant_commands (
  task_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  command_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '首发使用空串，后续命令必须非空',
  action VARCHAR(16) NOT NULL,
  input_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  run_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  execution_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  outcome VARCHAR(16) DEFAULT NULL,
  ended_at DATETIME(3) DEFAULT NULL,
  delivery_json JSON DEFAULT NULL COMMENT '受控交付或待答项，随恢复窗口清理，禁止复制到日志',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (task_id, command_id),
  UNIQUE KEY uk_assistant_run (run_id),
  UNIQUE KEY uk_assistant_execution (execution_id),
  CONSTRAINT fk_assistant_task FOREIGN KEY (task_id) REFERENCES ai_assistant_tasks(task_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 ROW_FORMAT=DYNAMIC;
