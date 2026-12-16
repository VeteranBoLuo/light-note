-- Recovery reads pending workshop uses only. Preserve historical uses and daily limits.
SET @todo_member_index_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.statistics
    WHERE table_schema=DATABASE() AND table_name='membership_tool_uses'
      AND index_name='idx_member_use_recovery'),
  'SELECT 1',
  'ALTER TABLE membership_tool_uses ADD INDEX idx_member_use_recovery (status,kind,request_id)'
);
PREPARE todo_member_index FROM @todo_member_index_sql;
EXECUTE todo_member_index;
DEALLOCATE PREPARE todo_member_index;
