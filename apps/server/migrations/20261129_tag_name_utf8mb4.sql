-- 标签名称和活跃标签唯一键必须使用同一排序规则。
-- utf8mb4_unicode_520_ci 能区分 utf8mb4_general_ci 会判为相同的不同 emoji。
-- 线上应用前执行以下只读预检，期望 collision_groups 为 0。
-- SELECT COUNT(*) AS collision_groups
-- FROM (
--   SELECT user_id, CONVERT(active_name USING utf8mb4) COLLATE utf8mb4_unicode_520_ci AS new_name
--   FROM tag
--   WHERE active_name IS NOT NULL
--   GROUP BY user_id, new_name
--   HAVING COUNT(*) > 1
-- ) conflicts;
-- 单条 ALTER 保留原唯一键。若出现冲突，由数据库拒绝整次修改。

SET @tag_name_unicode_ddl := IF(
  (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tag'
      AND COLUMN_NAME IN ('name', 'active_name')
      AND COLLATION_NAME = 'utf8mb4_unicode_520_ci'
  ) = 2,
  'SELECT 1',
  'ALTER TABLE tag
     MODIFY COLUMN name VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_520_ci DEFAULT NULL,
     MODIFY COLUMN active_name VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_520_ci
       GENERATED ALWAYS AS (CASE WHEN del_flag = 0 THEN name ELSE NULL END) STORED'
);

PREPARE upgrade_tag_names_unicode FROM @tag_name_unicode_ddl;
EXECUTE upgrade_tag_names_unicode;
DEALLOCATE PREPARE upgrade_tag_names_unicode;
