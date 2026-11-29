-- Workbook previews use a separate strategy so existing PDF artifacts remain readable by older clients.
SET @workbook_preview_ddl = IF(
  EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'file_preview_artifacts' AND COLUMN_NAME = 'strategy'
    AND LOCATE('converted_xlsx', COLUMN_TYPE) = 0),
  'ALTER TABLE file_preview_artifacts MODIFY COLUMN strategy ENUM(''archive_manifest'',''converted_pdf'',''image_thumbnail'',''image_display'',''converted_xlsx'') NOT NULL',
  'SELECT 1'
);
PREPARE workbook_preview_stmt FROM @workbook_preview_ddl;
EXECUTE workbook_preview_stmt;
DEALLOCATE PREPARE workbook_preview_stmt;
