-- 导入说明集中到「从 Obsidian、Notion、Word 导入笔记」，「笔记管理」里三段旧说明收成一句指引，导出部分不动。
-- 先同步新文章再执行；需单独授权，可重复执行。
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET @import_from = '<h2>批量导入笔记</h2>', @import_to = '<h2>导出页面与子页面</h2>';
UPDATE knowledge_base
SET content = CONCAT(
      LEFT(content, LOCATE(@import_from, content) - 1),
      '<h2>导入笔记</h2><p>在笔记库右上角的菜单里选“导入笔记”，可以把 Obsidian、Notion、Word 或轻笺导出的内容带进来。怎么选文件、能还原什么，见「从 Obsidian、Notion、Word 导入笔记」。</p>',
      SUBSTRING(content, LOCATE(@import_to, content)))
WHERE title = '笔记管理' AND LOCATE(@import_from, content) > 0 AND LOCATE(@import_to, content) > LOCATE(@import_from, content);

SET @import_from = '<section data-help-note-import-progress-v1="true">', @import_to = '</section>';
UPDATE knowledge_base
SET content = INSERT(content, LOCATE(@import_from, content),
      LOCATE(@import_to, content, LOCATE(@import_from, content)) + CHAR_LENGTH(@import_to) - LOCATE(@import_from, content), '')
WHERE title = '笔记管理' AND LOCATE(@import_from, content) > 0 AND LOCATE(@import_to, content, LOCATE(@import_from, content)) > 0;

SET @import_from = '<section data-help-note-import-cleanup-v1="true">';
UPDATE knowledge_base
SET content = INSERT(content, LOCATE(@import_from, content),
      LOCATE(@import_to, content, LOCATE(@import_from, content)) + CHAR_LENGTH(@import_to) - LOCATE(@import_from, content), '')
WHERE title = '笔记管理' AND LOCATE(@import_from, content) > 0 AND LOCATE(@import_to, content, LOCATE(@import_from, content)) > 0;

-- 保留旧脚本的识别标记，否则重跑它们会把上面删掉的说明补回来。
SET @import_from = '<section data-help-note-transfer-v1="true">';
UPDATE knowledge_base
SET content = REPLACE(content, @import_from,
      '<section data-help-note-transfer-v1="true" data-help-note-import-progress-v1="true" data-help-note-import-cleanup-v1="true">')
WHERE title = '笔记管理' AND LOCATE(@import_from, content) > 0;
