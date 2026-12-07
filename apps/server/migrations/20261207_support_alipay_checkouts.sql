-- 固定每笔支付宝订单的网关环境与收款应用，防止测试单和正式账单混用。
CREATE TABLE IF NOT EXISTS support_alipay_checkouts (
  intent_id char(36) NOT NULL PRIMARY KEY,
  environment varchar(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  app_id varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seller_id varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  last_checked_at datetime DEFAULT NULL,
  next_reconcile_at datetime NULL DEFAULT CURRENT_TIMESTAMP,
  paid_notify_at datetime DEFAULT NULL,
  KEY idx_support_alipay_due (environment, app_id, seller_id, next_reconcile_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
