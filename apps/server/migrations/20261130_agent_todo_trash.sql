-- Agent 回收标识与单条待办同存，历史软删除保持原有归类。
SET @agent_todo_trash_changes = CONCAT_WS(', ',
  IF(EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'todo_items' AND column_name = 'mcp_trash_id'
  ), NULL, 'ADD COLUMN mcp_trash_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL'),
  IF(EXISTS (
    SELECT 1 FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'todo_items' AND index_name = 'idx_todo_mcp_trash'
  ), NULL, 'ADD KEY idx_todo_mcp_trash (user_id, del_flag, mcp_trash_id)')
);
SET @agent_todo_trash_ddl = IF(
  @agent_todo_trash_changes = '', 'SELECT 1', CONCAT('ALTER TABLE todo_items ', @agent_todo_trash_changes)
);
PREPARE agent_todo_trash_stmt FROM @agent_todo_trash_ddl;
EXECUTE agent_todo_trash_stmt;
DEALLOCATE PREPARE agent_todo_trash_stmt;
