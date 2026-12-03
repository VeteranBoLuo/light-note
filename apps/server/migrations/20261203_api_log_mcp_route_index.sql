-- MCP 调用查询先按路径和账号定位，再按时间读取，避免遍历账号的全部 API 日志。
-- MySQL 5.7 在线加索引。短时间内无法取得元数据锁时停止，保留历史日志和原有索引。
SET @mcp_log_previous_lock_wait_timeout := @@SESSION.lock_wait_timeout;
SET SESSION lock_wait_timeout = 5;
SET @mcp_log_route_index_exists := (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'api_logs'
    AND index_name = 'idx_api_logs_route_user_time'
);
SET @mcp_log_route_index_ddl := IF(
  @mcp_log_route_index_exists = 0,
  'ALTER TABLE `api_logs` ADD KEY `idx_api_logs_route_user_time` (`url`, `user_id`, `request_time`), ALGORITHM=INPLACE, LOCK=NONE',
  'SELECT ''idx_api_logs_route_user_time already exists'''
);
PREPARE mcp_log_route_index_stmt FROM @mcp_log_route_index_ddl;
EXECUTE mcp_log_route_index_stmt;
DEALLOCATE PREPARE mcp_log_route_index_stmt;
SET SESSION lock_wait_timeout = @mcp_log_previous_lock_wait_timeout;
