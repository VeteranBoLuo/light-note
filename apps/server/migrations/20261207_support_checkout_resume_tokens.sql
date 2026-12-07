-- 支付链接只持久化摘要。已发出的原链接继续使用意图上的原摘要。
CREATE TABLE IF NOT EXISTS support_checkout_resume_tokens (
  token_hash char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  intent_id char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL
) ENGINE=InnoDB;
