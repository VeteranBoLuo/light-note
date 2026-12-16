-- 短期续答只保留原请求及有效补充，完成、停止或到期后清空。不向旧 Agent 回填。
SET @assistant_context := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema=DATABASE() AND table_name='ai_assistant_tasks' AND column_name='context_json'
);
SET @ddl := IF(@assistant_context = 0,
  'ALTER TABLE ai_assistant_tasks ADD COLUMN context_json JSON DEFAULT NULL', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
