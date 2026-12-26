-- 笔记导入保留来源和文件夹层级：任务记录来源与是否保留层级，条目记录上级、标签、摘要和封面。只新增可空列，不改历史数据。
SET @note_import_library_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'note_import_tasks' AND COLUMN_NAME = 'source_json'),
  'SELECT 1',
  'ALTER TABLE note_import_tasks
     ADD COLUMN source_json TEXT NULL,
     ADD COLUMN keep_folders TINYINT NOT NULL DEFAULT 1'
);
PREPARE note_import_library FROM @note_import_library_sql;
EXECUTE note_import_library;
DEALLOCATE PREPARE note_import_library;
SET @note_import_library_sql = IF(
  EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'note_import_items' AND COLUMN_NAME = 'parent_item_id'),
  'SELECT 1',
  'ALTER TABLE note_import_items
     ADD COLUMN parent_item_id CHAR(36) NULL,
     ADD COLUMN summary_json TEXT NULL'
);
PREPARE note_import_library FROM @note_import_library_sql;
EXECUTE note_import_library;
DEALLOCATE PREPARE note_import_library;
