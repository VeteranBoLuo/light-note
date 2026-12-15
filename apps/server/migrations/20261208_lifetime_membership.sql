CREATE TABLE IF NOT EXISTS lifetime_memberships (
  user_id varchar(64) NOT NULL,
  support_order_id varchar(64) NOT NULL,
  activated_at datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  next_card_month char(6) NOT NULL,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_membership_order (support_order_id),
  KEY idx_membership_card (next_card_month, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS membership_tool_uses (
  user_id varchar(64) NOT NULL,
  kind varchar(16) NOT NULL,
  request_id varchar(64) NOT NULL,
  day_key char(8) NOT NULL,
  status varchar(16) NOT NULL,
  created_at datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, kind, request_id),
  KEY idx_member_usage_day (user_id, day_key, kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
