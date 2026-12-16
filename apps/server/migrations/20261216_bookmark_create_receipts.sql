-- 创建收据与书签同事务写入。只保留摘要和结果定位，不从现有可编辑字段回填历史请求。
CREATE TABLE IF NOT EXISTS bookmark_create_receipts (
  operation_hash BINARY(32) NOT NULL COMMENT '账号、创建书签和操作号的 SHA-256',
  user_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  request_hash BINARY(32) NOT NULL,
  bookmark_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  is_duplicate TINYINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (operation_hash),
  KEY idx_bookmark_receipt_owner (user_id),
  CONSTRAINT fk_bookmark_receipt_owner FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;
