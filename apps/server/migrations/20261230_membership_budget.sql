-- No automatic spending consent is granted to existing memberships.
SET @budget_sql = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE()
 AND table_name='lifetime_memberships' AND column_name='auto_ai_remaining'), 'SELECT 1',
 'ALTER TABLE lifetime_memberships
 ADD auto_ai_remaining BIGINT UNSIGNED NOT NULL DEFAULT 0,
 ADD auto_ai_held BIGINT UNSIGNED NOT NULL DEFAULT 0,
 ADD auto_ai_spent BIGINT UNSIGNED NOT NULL DEFAULT 0,
 ADD auto_ai_revision INT UNSIGNED NOT NULL DEFAULT 0');
PREPARE budget_stmt FROM @budget_sql;
EXECUTE budget_stmt;
DEALLOCATE PREPARE budget_stmt;
