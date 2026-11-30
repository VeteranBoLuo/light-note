-- Record explicit website deletions without exposing them to MCP-only recovery.
SET @web_todo_trash_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'todo_items' AND column_name = 'web_trash_id'
  ),
  'SELECT 1',
  'ALTER TABLE todo_items ADD COLUMN web_trash_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL'
);
PREPARE web_todo_trash_stmt FROM @web_todo_trash_ddl;
EXECUTE web_todo_trash_stmt;
DEALLOCATE PREPARE web_todo_trash_stmt;
