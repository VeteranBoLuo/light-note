/*
 Navicat Premium Dump SQL

 Source Server         : light-note
 Source Server Type    : MySQL
 Source Server Version : 50743 (5.7.43-log)
 Source Host           : 139.9.83.16:3306
 Source Schema         : tag_db

 Target Server Type    : MySQL
 Target Server Version : 50743 (5.7.43-log)
 File Encoding         : 65001

 Date: 26/05/2026 11:24:13
*/

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------
-- Table structure for api_logs
-- ----------------------------
DROP TABLE IF EXISTS `api_logs`;
CREATE TABLE `api_logs` (
  `id` varchar(255) NOT NULL,
  `user_id` varchar(255) NOT NULL COMMENT '用户ID',
  `url` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT '调用的接口路径',
  `method` varchar(255) DEFAULT NULL COMMENT '请求方法（如GET, POST等）',
  `req` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci,
  `ip` varchar(255) NOT NULL COMMENT 'ip地址',
  `system` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT '系统信息',
  `request_time` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '用户调用接口的时间',
  `del_flag` varchar(255) NOT NULL DEFAULT '0',
  `status_code` varchar(255) DEFAULT NULL COMMENT '状态码',
  `request_id` varchar(64) DEFAULT NULL COMMENT '服务端链路请求 ID',
  `duration_ms` int unsigned DEFAULT NULL COMMENT '服务端处理耗时毫秒',
  PRIMARY KEY (`id`) USING BTREE,
  KEY `idx_api_logs_admin_list` (`del_flag`,`request_time`,`id`),
  KEY `idx_api_logs_request_id` (`request_id`),
  KEY `idx_api_logs_status_time` (`del_flag`,`status_code`,`request_time`,`id`),
  KEY `idx_api_logs_duration_time` (`del_flag`,`duration_ms`,`request_time`,`user_id`),
  KEY `idx_api_logs_user_time` (`user_id`,`request_time`),
  KEY `idx_api_logs_route_user_time` (`url`,`user_id`,`request_time`),
  KEY `idx_api_logs_retention` (`request_time`,`id`),
  KEY `idx_api_logs_ip_time` (`ip`,`request_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8 ROW_FORMAT=DYNAMIC COMMENT='api日志';

-- ----------------------------
-- Table structure for bookmark
-- ----------------------------
DROP TABLE IF EXISTS `bookmark`;
CREATE TABLE `bookmark` (
  `id` varchar(255) NOT NULL DEFAULT '0',
  `name` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL,
  `user_id` varchar(255) NOT NULL,
  `url` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci DEFAULT NULL,
  `description` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci DEFAULT NULL,
  `create_time` datetime DEFAULT CURRENT_TIMESTAMP,
  `del_flag` int(11) DEFAULT '0' COMMENT '1删除 0存在',
  `icon_url` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci COMMENT '图标地址',
  `sort` int(11) NOT NULL DEFAULT '0',
  `deleted_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`) USING BTREE,
  KEY `fk_bookmark_user_id` (`user_id`),
  KEY `idx_bookmark_owner_create` (`create_time`,`del_flag`,`user_id`),
  KEY `idx_bookmark_search_time` (`user_id`,`del_flag`,`create_time`,`id`),
  CONSTRAINT `fk_bookmark_user_id` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8 ROW_FORMAT=DYNAMIC;

-- ----------------------------
-- Table structure for config_json
-- ----------------------------
DROP TABLE IF EXISTS `config_json`;
CREATE TABLE `config_json` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `name` varchar(255) NOT NULL COMMENT '数据名称，唯一标识，如 update_log_2025',
  `json_content` longtext NOT NULL COMMENT 'JSON 格式的内容',
  `del_flag` tinyint(4) DEFAULT '0' COMMENT '删除标记：0-未删除，1-已删除',
  `created_time` datetime DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_time` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '最后更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`),
  KEY `idx_name` (`name`),
  KEY `idx_del_flag` (`del_flag`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COMMENT='通用JSON配置数据表';

-- ----------------------------
-- Table structure for update_logs
-- ----------------------------
DROP TABLE IF EXISTS `update_logs`;
CREATE TABLE `update_logs` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `publish_date` date NOT NULL,
  `summary` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `highlights` longtext COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'JSON 字符串数组，供列表与工作台摘要使用',
  `tags` longtext COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'JSON 字符串数组',
  `content_markdown` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `image_keys` longtext COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '该日志拥有的 OBS object key JSON 数组',
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'draft',
  `sort` int(11) NOT NULL DEFAULT '0',
  `created_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_update_logs_public` (`status`, `publish_date`, `sort`),
  KEY `idx_update_logs_updated` (`updated_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='更新日志';

-- ----------------------------
-- Table structure for files
-- ----------------------------
DROP TABLE IF EXISTS `files`;
CREATE TABLE `files` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `create_by` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '上传用户ID',
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '上传时间',
  `file_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '文件原名',
  `file_type` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '文件类型（MIME类型）',
  `file_size` bigint(20) NOT NULL COMMENT '文件大小（字节）',
  `directory` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '文件访问目录',
  `folder_id` int(11) DEFAULT NULL,
  `is_top` tinyint(1) NOT NULL DEFAULT 0,
  `del_flag` int(1) NOT NULL DEFAULT '0',
  `obs_key` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `deleted_at` datetime DEFAULT NULL,
  `share_token` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '旧版分享令牌（仅迁移兼容，禁止新写入）',
  PRIMARY KEY (`id`),
  KEY `idx_files_owner_pin_time` (`create_by`(64),`del_flag`,`is_top`,`create_time`,`id`),
  KEY `fk_folder_id` (`folder_id`),
  KEY `idx_files_owner_create` (`create_time`,`del_flag`,`create_by`),
  KEY `idx_files_search_time` (`create_by`,`del_flag`,`create_time`,`id`),
  CONSTRAINT `fk_folder_id` FOREIGN KEY (`folder_id`) REFERENCES `folders` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=298 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='文件信息表';

-- ----------------------------
-- Table structure for folders
-- ----------------------------
DROP TABLE IF EXISTS `folders`;
CREATE TABLE `folders` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `create_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `create_time` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `parent_id` int(11) DEFAULT NULL,
  `del_flag` int(1) NOT NULL DEFAULT '0',
  `sort` int(10) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_folders_owner_parent_order` (`create_by`(64),`parent_id`,`del_flag`,`sort`,`create_time`,`id`)
) ENGINE=InnoDB AUTO_INCREMENT=28 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for file_shares
-- ----------------------------
DROP TABLE IF EXISTS `file_share_events`;
DROP TABLE IF EXISTS `file_shares`;
CREATE TABLE `file_shares` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `file_id` int(11) NOT NULL,
  `owner_user_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `token_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `token_hint` varchar(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `description` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `access_code_hash` varchar(255) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `expires_at` datetime NOT NULL,
  `max_access_count` int(10) unsigned DEFAULT NULL,
  `max_download_count` int(10) unsigned DEFAULT NULL,
  `access_count` int(10) unsigned NOT NULL DEFAULT '0',
  `download_count` int(10) unsigned NOT NULL DEFAULT '0',
  `status` varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'active',
  `last_access_at` datetime DEFAULT NULL,
  `last_download_at` datetime DEFAULT NULL,
  `revoked_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_file_shares_token_hash` (`token_hash`),
  KEY `idx_file_shares_owner_status` (`owner_user_id`,`status`,`create_time`),
  KEY `idx_file_shares_file_status` (`file_id`,`status`),
  KEY `idx_file_shares_expiry` (`status`,`expires_at`),
  CONSTRAINT `fk_file_shares_file` FOREIGN KEY (`file_id`) REFERENCES `files` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='可撤销文件分享';

CREATE TABLE `file_share_events` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `share_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `event_type` varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `outcome` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `visitor_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_file_share_events_share_time` (`share_id`,`create_time`),
  KEY `idx_file_share_events_retention` (`create_time`),
  CONSTRAINT `fk_file_share_events_share` FOREIGN KEY (`share_id`) REFERENCES `file_shares` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='文件分享隐私化访问事件';

-- ----------------------------
-- Table structure for file_preview_artifacts / file_preview_jobs
-- ----------------------------
DROP TABLE IF EXISTS `file_preview_jobs`;
DROP TABLE IF EXISTS `file_preview_artifacts`;
CREATE TABLE `file_preview_artifacts` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `source_type` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'cloud_file',
  `file_id` bigint(20) unsigned NOT NULL,
  `owner_user_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `strategy` enum('archive_manifest','converted_pdf','image_thumbnail','image_display','converted_xlsx') COLLATE utf8mb4_unicode_ci NOT NULL,
  `strategy_version` smallint(5) unsigned NOT NULL,
  `format_id` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `source_etag` varchar(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `source_size` bigint(20) unsigned NOT NULL,
  `source_revision` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
  `image_width` int unsigned NOT NULL DEFAULT 0,
  `image_height` int unsigned NOT NULL DEFAULT 0,
  `status` enum('queued','processing','ready','failed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'queued',
  `artifact_object_key` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `artifact_size` bigint(20) unsigned NOT NULL DEFAULT '0',
  `manifest_json` mediumtext COLLATE utf8mb4_unicode_ci,
  `entry_count` int(10) unsigned NOT NULL DEFAULT '0',
  `total_uncompressed_size` bigint(20) unsigned NOT NULL DEFAULT '0',
  `contains_encrypted` tinyint(1) NOT NULL DEFAULT '0',
  `suspicious_expansion` tinyint(1) NOT NULL DEFAULT '0',
  `error_code` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `last_access_at` datetime DEFAULT NULL,
  `create_time` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_file_preview_artifact` (`source_type`,`file_id`,`strategy`,`strategy_version`,`source_revision`),
  KEY `idx_file_preview_owner_status` (`owner_user_id`,`status`,`update_time`),
  KEY `idx_file_preview_cleanup` (`last_access_at`,`update_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='文件派生预览缓存';

CREATE TABLE `file_preview_jobs` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `artifact_id` bigint(20) unsigned NOT NULL,
  `status` enum('queued','processing','completed','failed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'queued',
  `attempts` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `available_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `locked_at` datetime DEFAULT NULL,
  `locked_by` varchar(96) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `error_code` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `output_object_key` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `output_keys_json` mediumtext COLLATE utf8mb4_unicode_ci,
  `create_time` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_file_preview_job_artifact` (`artifact_id`),
  KEY `idx_file_preview_job_queue` (`status`,`available_at`,`id`),
  CONSTRAINT `fk_file_preview_job_artifact` FOREIGN KEY (`artifact_id`) REFERENCES `file_preview_artifacts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='云文件预览任务队列';

-- ----------------------------
-- Table structure for help_config
-- ----------------------------
DROP TABLE IF EXISTS `help_config`;
CREATE TABLE `help_config` (
  `id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `content` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `sort` int(11) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for help_config_draft
-- ----------------------------
DROP TABLE IF EXISTS `help_config_draft`;
CREATE TABLE `help_config_draft` (
  `id` varchar(128) NOT NULL,
  `title` varchar(255) NOT NULL,
  `content` mediumtext NOT NULL,
  `updated_by` varchar(64) DEFAULT NULL,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `sort` int(11) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------
-- Table structure for note
-- ----------------------------
DROP TABLE IF EXISTS `note`;
CREATE TABLE `note` (
  `id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `content` longtext COLLATE utf8mb4_unicode_ci,
  `create_by` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `update_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `del_flag` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '0',
  `sort` int(11) NOT NULL DEFAULT '0',
  `is_top` tinyint(1) NOT NULL DEFAULT '0',
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at` datetime DEFAULT NULL,
  `type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'html',
  `revision` bigint(20) unsigned NOT NULL DEFAULT '1' COMMENT '正文/标题乐观并发版本号',
  `parent_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '页面树父笔记 ID，NULL 表示我的知识库根层',
  `tree_delete_batch_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT '同一次页面子树软删除的恢复批次',
  PRIMARY KEY (`id`) USING BTREE,
  KEY `idx_note_owner_top_sort` (`create_by`,`del_flag`,`is_top`,`sort`,`update_time`),
  KEY `idx_note_owner` (`create_by`,`del_flag`,`update_time`),
  KEY `idx_note_owner_parent_order` (`create_by`(64),`parent_id`(64),`del_flag`(8),`is_top`,`sort`,`update_time`,`id`(64)),
  KEY `idx_note_admin_created` (`del_flag`(8),`create_time`,`create_by`(64)),
  KEY `idx_note_parent` (`parent_id`),
  KEY `idx_note_tree_delete_batch` (`create_by`(64),`tree_delete_batch_id`(64),`del_flag`(8))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

-- ----------------------------
-- Table structure for note_shares / note_share_events
-- ----------------------------
DROP TABLE IF EXISTS `note_share_events`;
DROP TABLE IF EXISTS `note_shares`;
CREATE TABLE `note_shares` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `root_note_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `owner_user_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `scope_type` varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `token_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `token_hint` varchar(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `token_sealed` varbinary(160) DEFAULT NULL,
  `description` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `access_code_hash` varchar(255) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `expires_at` datetime NOT NULL,
  `max_access_count` int(10) unsigned DEFAULT NULL,
  `access_count` int(10) unsigned NOT NULL DEFAULT '0',
  `status` varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'active',
  `last_access_at` datetime DEFAULT NULL,
  `revoked_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_note_shares_token_hash` (`token_hash`),
  KEY `idx_note_shares_owner_status` (`owner_user_id`,`status`,`create_time`),
  KEY `idx_note_shares_root_status` (`root_note_id`,`status`),
  KEY `idx_note_shares_expiry` (`status`,`expires_at`),
  CONSTRAINT `fk_note_shares_root` FOREIGN KEY (`root_note_id`) REFERENCES `note` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='可撤销笔记与目录分享';

CREATE TABLE `note_share_events` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `share_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `event_type` varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `outcome` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `visitor_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_note_share_events_share_time` (`share_id`,`create_time`),
  KEY `idx_note_share_events_retention` (`create_time`),
  CONSTRAINT `fk_note_share_events_share` FOREIGN KEY (`share_id`) REFERENCES `note_shares` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='笔记分享隐私化访问事件';

-- ----------------------------
-- Table structure for note_versions
-- ----------------------------
DROP TABLE IF EXISTS `note_versions`;
CREATE TABLE `note_versions` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `note_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `content` longtext COLLATE utf8mb4_unicode_ci,
  `type` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'html',
  `source_revision` bigint(20) unsigned DEFAULT NULL COMMENT '快照对应的原笔记 revision',
  `reason` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'autosave' COMMENT '快照来源',
  `create_by` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_note_versions_note_time` (`note_id`,`create_time`,`id`),
  KEY `idx_note_versions_owner` (`create_by`,`create_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='笔记历史版本';

-- ----------------------------
-- Table structure for note_images
-- ----------------------------
DROP TABLE IF EXISTS `note_images`;
CREATE TABLE `note_images` (
  `id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `note_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `url` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`) USING BTREE,
  KEY `fk_note_images_note` (`note_id`),
  CONSTRAINT `fk_note_images_note` FOREIGN KEY (`note_id`) REFERENCES `note` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC COMMENT='笔记图片';

-- ----------------------------
-- Table structure for note_tag_relations
-- ----------------------------
DROP TABLE IF EXISTS `note_tag_relations`;
CREATE TABLE `note_tag_relations` (
  `note_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `tag_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`note_id`,`tag_id`),
  KEY `tag_id` (`tag_id`),
  CONSTRAINT `note_tag_relations_ibfk_1` FOREIGN KEY (`note_id`) REFERENCES `note` (`id`) ON DELETE CASCADE,
  CONSTRAINT `note_tag_relations_ibfk_2` FOREIGN KEY (`tag_id`) REFERENCES `note_tags` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for note_tags
-- ----------------------------
DROP TABLE IF EXISTS `note_tags`;
CREATE TABLE `note_tags` (
  `id` varchar(222) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `id` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for operation_logs
-- ----------------------------
DROP TABLE IF EXISTS `operation_logs`;
CREATE TABLE `operation_logs` (
  `id` varchar(255) CHARACTER SET utf8 NOT NULL,
  `module` varchar(255) CHARACTER SET utf8 DEFAULT NULL,
  `operation` varchar(255) CHARACTER SET utf8 DEFAULT NULL,
  `create_by` varchar(255) CHARACTER SET utf8 DEFAULT NULL COMMENT '创建人员',
  `ip` varchar(255) CHARACTER SET utf8 DEFAULT NULL COMMENT 'ip地址',
  `create_time` timestamp NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `del_flag` varchar(255) CHARACTER SET utf8 NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`) USING BTREE,
  KEY `idx_operation_logs_admin_list` (`del_flag`,`create_time`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 ROW_FORMAT=DYNAMIC COMMENT='操作日志';

-- ----------------------------
-- Table structure for admin_operation_audit
-- ----------------------------
DROP TABLE IF EXISTS `admin_operation_audit`;
CREATE TABLE `admin_operation_audit` (
  `id` char(36) NOT NULL,
  `actor_user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `action` varchar(64) NOT NULL,
  `target_type` varchar(64) DEFAULT NULL,
  `target_id` varchar(255) DEFAULT NULL,
  `outcome` varchar(16) NOT NULL COMMENT 'intent/succeeded/failed/denied',
  `reason` varchar(500) NOT NULL DEFAULT '',
  `request_id` varchar(64) DEFAULT NULL,
  `ip_masked` varchar(64) DEFAULT NULL,
  `metadata` json DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_admin_operation_actor_time` (`actor_user_id`,`create_time`,`id`),
  KEY `idx_admin_operation_action_time` (`action`,`create_time`,`id`),
  KEY `idx_admin_operation_target_time` (`target_type`,`target_id`,`create_time`,`id`),
  KEY `idx_admin_operation_outcome_time` (`outcome`,`create_time`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='后台高风险操作追加式审计';

-- ----------------------------
-- Table structure for opinion
-- ----------------------------
DROP TABLE IF EXISTS `opinion`;
CREATE TABLE `opinion` (
  `id` varchar(255) NOT NULL,
  `type` varchar(255) DEFAULT NULL,
  `content` varchar(255) DEFAULT NULL,
  `img_array` longtext,
  `phone` varchar(255) DEFAULT NULL,
  `reply_content` text COMMENT '管理员回复',
  `reply_time` datetime DEFAULT NULL COMMENT '回复时间',
  `status` varchar(32) NOT NULL DEFAULT 'pending' COMMENT 'pending/replied/viewed',
  `reply_viewed` tinyint(1) NOT NULL DEFAULT '1' COMMENT '用户是否已查看回复',
  `viewed_time` datetime DEFAULT NULL COMMENT '用户查看回复时间',
  `del_flag` varchar(255) NOT NULL DEFAULT '0',
  `user_id` varchar(255) NOT NULL,
  `create_time` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='意见反馈';

-- ----------------------------
-- Table structure for resource_tag_relations
-- ----------------------------
DROP TABLE IF EXISTS `resource_tag_relations`;
CREATE TABLE `resource_tag_relations` (
  `tag_id` varchar(255) NOT NULL,
  `resource_type` varchar(32) NOT NULL,
  `resource_id` varchar(255) NOT NULL,
  `user_id` varchar(255) NOT NULL,
  `create_time` datetime DEFAULT CURRENT_TIMESTAMP,
  `source` varchar(32) DEFAULT 'manual',
  `confidence` decimal(5,4) DEFAULT NULL,
  PRIMARY KEY (`tag_id`,`resource_type`,`resource_id`) USING BTREE,
  KEY `idx_resource` (`resource_type`,`resource_id`) USING BTREE,
  KEY `idx_user_tag` (`user_id`,`tag_id`) USING BTREE,
  CONSTRAINT `fk_resource_tag_tag_id` FOREIGN KEY (`tag_id`) REFERENCES `tag` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_resource_tag_user_id` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8 ROW_FORMAT=DYNAMIC;

-- ----------------------------
-- Table structure for onboarding_seed_resources
-- ----------------------------
DROP TABLE IF EXISTS `onboarding_seed_resources`;
CREATE TABLE `onboarding_seed_resources` (
  `user_id` varbinary(255) NOT NULL,
  `resource_type` varchar(32) NOT NULL,
  `resource_id` varbinary(255) NOT NULL,
  `seed_version` varchar(32) NOT NULL DEFAULT 'v1',
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`,`resource_type`,`resource_id`),
  KEY `idx_onboarding_resource` (`resource_type`,`resource_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='注册时系统自动生成的示例资源，不计入成长和运营统计';

-- ----------------------------
-- Table structure for security_account_bans
-- ----------------------------
DROP TABLE IF EXISTS `security_account_bans`;
CREATE TABLE `security_account_bans` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `user_id` varchar(64) NOT NULL COMMENT '被封禁账号的用户ID',
  `banned_by` varchar(64) DEFAULT NULL COMMENT '执行封禁的管理员用户ID',
  `ban_reason` varchar(255) DEFAULT NULL COMMENT '账号封禁原因',
  `is_active` tinyint(1) DEFAULT '1' COMMENT '封禁记录是否仍有效',
  `banned_at` datetime DEFAULT CURRENT_TIMESTAMP COMMENT '账号封禁时间',
  `unbanned_by` varchar(64) DEFAULT NULL COMMENT '执行解封的管理员用户ID',
  `unbanned_at` datetime DEFAULT NULL COMMENT '账号解封时间',
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '记录更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_user_id` (`user_id`),
  KEY `idx_active_time` (`is_active`,`banned_at`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COMMENT='账号封禁记录表：记录安全中心对账号的封禁、解封、原因和操作人';

-- ----------------------------
-- Table structure for security_account_reputation
-- ----------------------------
DROP TABLE IF EXISTS `security_account_reputation`;
CREATE TABLE `security_account_reputation` (
  `user_id` varchar(64) NOT NULL,
  `total_events` int(11) DEFAULT '0',
  `high_risk_count` int(11) DEFAULT '0',
  `critical_count` int(11) DEFAULT '0',
  `risk_score` int(11) DEFAULT '0',
  `attack_type_breakdown` json DEFAULT NULL,
  `first_event_at` datetime DEFAULT NULL,
  `last_event_at` datetime DEFAULT NULL,
  `last_attack_time` datetime DEFAULT NULL,
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  KEY `idx_risk_score` (`risk_score`),
  KEY `idx_last_event_at` (`last_event_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------
-- Table structure for security_event_evidence
-- ----------------------------
DROP TABLE IF EXISTS `security_event_evidence`;
CREATE TABLE `security_event_evidence` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `event_id` varchar(64) NOT NULL COMMENT '关联security_events.event_id',
  `rule_code` varchar(100) DEFAULT NULL COMMENT '命中的规则编码',
  `rule_name` varchar(100) DEFAULT NULL COMMENT '命中的规则名称',
  `detector` varchar(50) DEFAULT NULL COMMENT '检测器类型，如signature、behavior、reputation',
  `attack_type` varchar(50) DEFAULT NULL COMMENT '该证据对应的攻击类型',
  `severity` varchar(20) DEFAULT NULL COMMENT '该证据对应的威胁等级',
  `matched_field` varchar(200) DEFAULT NULL COMMENT '命中的请求字段路径，如body.id、query.url、sourceIp',
  `matched_value_preview` text COMMENT '命中值预览，已截断或脱敏',
  `evidence_message` text COMMENT '证据说明',
  `score_delta` int(11) DEFAULT '0' COMMENT '该证据贡献的威胁分',
  `confidence` int(11) DEFAULT '0' COMMENT '该证据置信度，范围0-100',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP COMMENT '证据创建时间',
  PRIMARY KEY (`id`),
  KEY `idx_event_id` (`event_id`),
  KEY `idx_rule_code` (`rule_code`)
) ENGINE=InnoDB AUTO_INCREMENT=3062 DEFAULT CHARSET=utf8mb4 COMMENT='安全事件证据明细表：一条安全事件可对应多条规则命中证据，用于解释为什么被判定为威胁';

-- ----------------------------
-- Table structure for security_events
-- ----------------------------
DROP TABLE IF EXISTS `security_events`;
CREATE TABLE `security_events` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `event_id` varchar(64) NOT NULL COMMENT '安全事件唯一ID，业务侧展示和关联证据使用',
  `attack_type` varchar(50) NOT NULL COMMENT '攻击类型，如SQL_INJECTION、XSS、SCANNER、BRUTE_FORCE、IP_REPUTATION等',
  `severity` enum('low','medium','high','critical') NOT NULL COMMENT '威胁等级：low低、medium中、high高、critical严重',
  `threat_score` int(11) DEFAULT '0' COMMENT '综合威胁分，范围0-100',
  `confidence` int(11) DEFAULT '0' COMMENT '检测置信度，范围0-100',
  `action_taken` enum('log','allow','rate_limit','block','ban') DEFAULT 'log' COMMENT '系统处置动作：记录、放行、限流、拦截、封禁',
  `blocked` tinyint(1) DEFAULT '0' COMMENT '本次请求是否已被拦截',
  `request_method` varchar(10) DEFAULT NULL COMMENT 'HTTP请求方法',
  `request_path` varchar(500) DEFAULT NULL COMMENT '请求路径，不含域名',
  `request_url` text COMMENT '原始请求URL',
  `status_code` int(11) DEFAULT NULL COMMENT '响应状态码',
  `response_time_ms` int(11) DEFAULT NULL COMMENT '请求处理耗时，单位毫秒',
  `source_ip` varchar(45) DEFAULT NULL COMMENT '来源IP，兼容IPv4和IPv6',
  `x_forwarded_for` varchar(500) DEFAULT NULL COMMENT '代理转发链路中的X-Forwarded-For',
  `user_agent` varchar(500) DEFAULT NULL COMMENT '客户端User-Agent',
  `user_id` varchar(64) DEFAULT NULL COMMENT '请求关联用户ID，未识别则为空',
  `role` varchar(50) DEFAULT NULL COMMENT '请求关联用户角色',
  `matched_rule` varchar(100) DEFAULT NULL COMMENT '最终命中的主要规则名称',
  `matched_payload` text COMMENT '最终命中的主要载荷预览，已截断或脱敏',
  `payload_summary` json DEFAULT NULL COMMENT '脱敏后的body/query/params请求快照',
  `headers_summary` json DEFAULT NULL COMMENT '脱敏后的关键请求头快照',
  `ip_attack_count_5m` int(11) DEFAULT '0' COMMENT '该IP过去5分钟安全事件数',
  `ip_attack_count_24h` int(11) DEFAULT '0' COMMENT '该IP过去24小时安全事件数',
  `ip_risk_delta` int(11) DEFAULT '0',
  `ip_risk_reverted` tinyint(1) DEFAULT '0',
  `ip_risk_reverted_at` datetime DEFAULT NULL,
  `user_risk_delta` int(11) DEFAULT '0',
  `user_risk_reverted` tinyint(1) DEFAULT '0',
  `user_risk_reverted_at` datetime DEFAULT NULL,
  `decision_reason` varchar(255) DEFAULT NULL COMMENT '系统做出处置动作的原因说明',
  `handled_status` enum('unhandled','processed','false_positive','authorized_test') DEFAULT 'unhandled',
  `handled_by` varchar(64) DEFAULT NULL COMMENT '处理人用户ID',
  `handled_at` datetime DEFAULT NULL COMMENT '人工处理时间',
  `remark` text COMMENT '人工处理备注',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP COMMENT '事件创建时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `event_id` (`event_id`),
  KEY `idx_created_at` (`created_at`),
  KEY `idx_type_time` (`attack_type`,`created_at`),
  KEY `idx_ip_time` (`source_ip`,`created_at`),
  KEY `idx_severity_time` (`severity`,`created_at`),
  KEY `idx_score` (`threat_score`),
  KEY `idx_user_time` (`user_id`,`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=1700 DEFAULT CHARSET=utf8mb4 COMMENT='安全事件主表：记录每次被安全模块判定为可疑或攻击的请求快照、威胁评分、处置动作和人工处理状态';

-- ----------------------------
-- Table structure for security_ip_reputation
-- ----------------------------
DROP TABLE IF EXISTS `security_ip_reputation`;
CREATE TABLE `security_ip_reputation` (
  `ip` varchar(45) NOT NULL COMMENT 'IP地址，主键，兼容IPv4和IPv6',
  `total_requests` bigint(20) DEFAULT '0' COMMENT '累计请求次数',
  `total_attacks` int(11) DEFAULT '0' COMMENT '累计安全事件次数',
  `high_risk_count` int(11) DEFAULT '0' COMMENT '累计高危事件次数',
  `critical_count` int(11) DEFAULT '0' COMMENT '累计严重事件次数',
  `risk_score` int(11) DEFAULT '0' COMMENT 'IP风险分，范围0-100',
  `attack_type_breakdown` json DEFAULT NULL COMMENT '攻击类型统计JSON，如{"SQL_INJECTION":3}',
  `is_banned` tinyint(1) DEFAULT '0' COMMENT 'IP是否处于封禁状态',
  `banned_until` datetime DEFAULT NULL COMMENT 'IP封禁截止时间，过期后视为未封禁',
  `ban_reason` varchar(255) DEFAULT NULL COMMENT 'IP封禁原因',
  `first_seen_at` datetime DEFAULT NULL COMMENT '首次看到该IP时间',
  `last_seen_at` datetime DEFAULT NULL COMMENT '最近一次请求时间',
  `last_attack_time` datetime DEFAULT NULL COMMENT '最近一次安全事件时间',
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '记录更新时间',
  `location` json DEFAULT NULL COMMENT '地理位置 {city, province}',
  PRIMARY KEY (`ip`),
  KEY `idx_risk_score` (`risk_score`),
  KEY `idx_banned_until` (`banned_until`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='IP信誉画像表：累计每个IP的请求量、攻击次数、风险分、攻击类型分布和封禁状态';

-- ----------------------------
-- Table structure for security_rules
-- ----------------------------
DROP TABLE IF EXISTS `security_rules`;
CREATE TABLE `security_rules` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `rule_code` varchar(100) NOT NULL COMMENT '规则唯一编码',
  `rule_name` varchar(100) NOT NULL COMMENT '规则展示名称',
  `attack_type` varchar(50) NOT NULL COMMENT '规则所属攻击类型',
  `severity` enum('low','medium','high','critical') NOT NULL COMMENT '规则默认威胁等级',
  `base_score` int(11) DEFAULT '0' COMMENT '规则基础威胁分',
  `confidence` int(11) DEFAULT '0' COMMENT '规则默认置信度，范围0-100',
  `action` enum('log','allow','rate_limit','block','ban') DEFAULT 'log' COMMENT '规则默认处置动作',
  `enabled` tinyint(1) DEFAULT '1' COMMENT '规则是否启用',
  `description` text COMMENT '规则说明',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP COMMENT '规则创建时间',
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '规则更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `rule_code` (`rule_code`)
) ENGINE=InnoDB AUTO_INCREMENT=167 DEFAULT CHARSET=utf8mb4 COMMENT='安全规则库表：保存内置检测规则的编码、分类、等级、基础分、置信度和默认动作';

-- ----------------------------
-- Table structure for security_whitelist
-- ----------------------------
DROP TABLE IF EXISTS `security_whitelist`;
CREATE TABLE `security_whitelist` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `target_type` enum('ip','user') NOT NULL,
  `target_value` varchar(128) NOT NULL,
  `label` varchar(255) DEFAULT NULL,
  `reason` varchar(255) DEFAULT NULL,
  `enabled` tinyint(1) DEFAULT '1',
  `created_by` varchar(64) DEFAULT NULL,
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_security_whitelist_target` (`target_type`,`target_value`),
  KEY `idx_enabled_type` (`enabled`,`target_type`),
  KEY `idx_created_at` (`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4;

-- ----------------------------
-- Table structure for tag
-- ----------------------------
DROP TABLE IF EXISTS `tag`;
CREATE TABLE `tag` (
  `id` varchar(255) NOT NULL,
  `name` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_520_ci DEFAULT NULL,
  `description` varchar(500) DEFAULT NULL COMMENT '标签说明',
  `user_id` varchar(255) NOT NULL,
  `icon_url` longtext COMMENT '图标地址',
  `create_time` datetime DEFAULT CURRENT_TIMESTAMP,
  `sort` int(10) NOT NULL DEFAULT '0',
  `del_flag` int(11) NOT NULL DEFAULT '0',
  `parent_id` varchar(255) DEFAULT NULL,
  `parent_scope` varchar(255) GENERATED ALWAYS AS (ifnull(`parent_id`,'')) STORED,
  `active_name` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_520_ci GENERATED ALWAYS AS ((case when (`del_flag` = 0) then `name` else NULL end)) STORED,
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE KEY `uk_tag_active_user_name` (`user_id`,`parent_scope`,`active_name`),
  KEY `idx_tag_user_parent` (`user_id`,`parent_id`),
  KEY `fk_tag_user_id` (`user_id`),
  CONSTRAINT `fk_tag_user_id` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8 ROW_FORMAT=DYNAMIC;

-- ----------------------------
-- Table structure for tag_relations
-- ----------------------------
DROP TABLE IF EXISTS `tag_relations`;
CREATE TABLE `tag_relations` (
  `tag_id` varchar(255) NOT NULL,
  `related_tag_id` varchar(255) NOT NULL,
  PRIMARY KEY (`tag_id`,`related_tag_id`) USING BTREE,
  KEY `fk_tag_relations_related_tag` (`related_tag_id`) USING BTREE,
  CONSTRAINT `fk_tag_relations_related_tag_id` FOREIGN KEY (`related_tag_id`) REFERENCES `tag` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tag_relations_tag_id` FOREIGN KEY (`tag_id`) REFERENCES `tag` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8 ROW_FORMAT=DYNAMIC;

-- ----------------------------
-- Table structure for community_chat_rooms
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_rooms`;
CREATE TABLE `community_chat_rooms` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `slug` varchar(64) NOT NULL,
  `name_zh` varchar(80) NOT NULL,
  `name_en` varchar(80) NOT NULL,
  `description_zh` varchar(280) NOT NULL DEFAULT '',
  `description_en` varchar(280) NOT NULL DEFAULT '',
  `type` varchar(24) NOT NULL DEFAULT 'text',
  `status` varchar(24) NOT NULL DEFAULT 'active',
  `default_notification_level` varchar(16) NOT NULL DEFAULT 'mentions',
  `slow_mode_seconds` smallint unsigned NOT NULL DEFAULT 0,
  `last_message_id` bigint unsigned DEFAULT NULL,
  `pinned_message_id` bigint unsigned DEFAULT NULL,
  `pinned_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `pinned_at` datetime DEFAULT NULL,
  `sort_order` int unsigned NOT NULL DEFAULT 0,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_community_chat_room_slug` (`slug`),
  KEY `idx_community_chat_room_status_sort` (`status`,`sort_order`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `community_chat_rooms`
  (`slug`,`name_zh`,`name_en`,`description_zh`,`description_en`,`type`,`default_notification_level`,`sort_order`)
VALUES
  ('general','轻笺聊天室','Light Note Chat','聊使用问题、实用技巧、功能想法和日常见闻。','Discuss product questions, useful workflows, ideas, and everyday topics.','text','mentions',10);

-- ----------------------------
-- Table structure for community_chat_runtime_policy
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_runtime_policy`;
CREATE TABLE `community_chat_runtime_policy` (
  `id` tinyint unsigned NOT NULL,
  `posting_enabled` tinyint unsigned NOT NULL DEFAULT 1,
  `updated_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `community_chat_runtime_policy` (`id`,`posting_enabled`) VALUES (1,1);

-- ----------------------------
-- Table structure for community_chat_access_requests
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_access_requests`;
CREATE TABLE `community_chat_access_requests` (
  `id` char(36) NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `status` varchar(16) NOT NULL DEFAULT 'pending',
  `request_message` varchar(500) NOT NULL DEFAULT '',
  `reviewed_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `review_note` varchar(500) NOT NULL DEFAULT '',
  `reviewed_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_community_chat_access_user` (`user_id`),
  KEY `idx_community_chat_access_status_time` (`status`,`create_time`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_members
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_members`;
CREATE TABLE `community_chat_members` (
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `role` varchar(16) NOT NULL DEFAULT 'member',
  `status` varchar(16) NOT NULL DEFAULT 'invited',
  `invited_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `rules_version` varchar(32) DEFAULT NULL,
  `rules_accepted_at` datetime DEFAULT NULL,
  `joined_at` datetime DEFAULT NULL,
  `revoked_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  KEY `idx_community_chat_member_status_role` (`status`,`role`,`update_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_user_identities
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_user_identities`;
CREATE TABLE `community_chat_user_identities` (
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `public_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `community_id` varchar(11) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `uk_community_chat_identity_public` (`public_id`),
  UNIQUE KEY `uk_community_chat_identity_community` (`community_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_member_profiles
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_member_profiles`;
CREATE TABLE `community_chat_member_profiles` (
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `bio` varchar(255) NOT NULL DEFAULT '',
  `show_community_tenure` tinyint unsigned NOT NULL DEFAULT 1,
  `featured_achievements` json DEFAULT NULL,
  `revision` bigint unsigned NOT NULL DEFAULT 1,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_user_settings
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_user_settings`;
CREATE TABLE `community_chat_user_settings` (
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `global_notification_enabled` tinyint unsigned NOT NULL DEFAULT 1,
  `root_all_messages_enabled` tinyint unsigned NOT NULL DEFAULT 1,
  `browser_notification_enabled` tinyint unsigned NOT NULL DEFAULT 0,
  `android_notification_enabled` tinyint unsigned NOT NULL DEFAULT 0,
  `lock_screen_preview` varchar(16) NOT NULL DEFAULT 'hidden',
  `default_room_level` varchar(16) NOT NULL DEFAULT 'mentions',
  `dnd_enabled` tinyint unsigned NOT NULL DEFAULT 0,
  `dnd_start` time NOT NULL DEFAULT '22:00:00',
  `dnd_end` time NOT NULL DEFAULT '08:00:00',
  `timezone_offset_minutes` smallint NOT NULL DEFAULT 0,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_access_audit
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_access_audit`;
CREATE TABLE `community_chat_access_audit` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `actor_user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `target_user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `action` varchar(32) NOT NULL,
  `reason` varchar(500) NOT NULL DEFAULT '',
  `metadata` json DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_community_chat_audit_target_time` (`target_user_id`,`create_time`,`id`),
  KEY `idx_community_chat_audit_actor_time` (`actor_user_id`,`create_time`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_messages
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_messages`;
CREATE TABLE `community_chat_messages` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `public_id` char(36) NOT NULL,
  `room_id` bigint unsigned NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `client_request_id` varchar(64) NOT NULL,
  `payload_fingerprint` char(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `batch_id` char(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `reply_to_id` bigint unsigned DEFAULT NULL,
  `message_kind` varchar(16) NOT NULL DEFAULT 'text',
  `sticker_source` varchar(16) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `sticker_key` varchar(80) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `mention_everyone` tinyint unsigned NOT NULL DEFAULT '0',
  `read_receipt_enabled` tinyint unsigned NOT NULL DEFAULT '0',
  `content` text NOT NULL,
  `status` varchar(16) NOT NULL DEFAULT 'active',
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `edited_at` datetime DEFAULT NULL,
  `recalled_at` datetime DEFAULT NULL,
  `recalled_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `deleted_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_community_chat_message_public` (`public_id`),
  UNIQUE KEY `uk_community_chat_message_request` (`user_id`,`client_request_id`),
  KEY `idx_community_chat_message_room_status_id` (`room_id`,`status`,`id`),
  KEY `idx_community_chat_message_reply` (`reply_to_id`),
  KEY `idx_community_chat_message_batch` (`batch_id`,`id`),
  KEY `idx_community_chat_message_user_time` (`user_id`,`create_time`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_polls
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_polls`;
CREATE TABLE `community_chat_polls` (
  `message_id` bigint unsigned NOT NULL,
  `selection_mode` varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'single',
  `max_selections` tinyint unsigned NOT NULL DEFAULT '1',
  `ends_at_utc` datetime(3) NOT NULL,
  `closed_at_utc` datetime(3) DEFAULT NULL,
  `closed_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`message_id`),
  KEY `idx_community_chat_poll_deadline` (`ends_at_utc`,`message_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_poll_options
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_poll_options`;
CREATE TABLE `community_chat_poll_options` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `public_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `message_id` bigint unsigned NOT NULL,
  `label` varchar(80) NOT NULL,
  `sort_order` tinyint unsigned NOT NULL DEFAULT '0',
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_community_chat_poll_option_public` (`public_id`),
  UNIQUE KEY `uk_community_chat_poll_option_order` (`message_id`,`sort_order`),
  KEY `idx_community_chat_poll_option_message` (`message_id`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_poll_votes
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_poll_votes`;
CREATE TABLE `community_chat_poll_votes` (
  `message_id` bigint unsigned NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `option_id` bigint unsigned NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`message_id`,`user_id`),
  KEY `idx_community_chat_poll_vote_option` (`message_id`,`option_id`),
  KEY `idx_community_chat_poll_vote_user_time` (`user_id`,`update_time`,`message_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_poll_multi_votes
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_poll_multi_votes`;
CREATE TABLE `community_chat_poll_multi_votes` (
  `message_id` bigint unsigned NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `option_id` bigint unsigned NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`message_id`,`user_id`,`option_id`),
  KEY `idx_community_chat_poll_multi_vote_option` (`message_id`,`option_id`),
  KEY `idx_community_chat_poll_multi_vote_user_time` (`user_id`,`update_time`,`message_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_message_read_receipts
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_message_read_receipts`;
CREATE TABLE `community_chat_message_read_receipts` (
  `message_id` bigint unsigned NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `first_seen_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`message_id`,`user_id`),
  KEY `idx_community_chat_receipt_user_time` (`user_id`,`first_seen_at`,`message_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_message_likes
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_message_likes`;
CREATE TABLE `community_chat_message_likes` (
  `message_id` bigint unsigned NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`message_id`,`user_id`),
  KEY `idx_community_chat_like_user_time` (`user_id`,`create_time`,`message_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_message_deletions
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_message_deletions`;
CREATE TABLE `community_chat_message_deletions` (
  `message_id` bigint unsigned NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`message_id`,`user_id`),
  KEY `idx_community_chat_deletion_user_time` (`user_id`,`create_time`,`message_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_message_mentions
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_message_mentions`;
CREATE TABLE `community_chat_message_mentions` (
  `message_id` bigint unsigned NOT NULL,
  `mentioned_user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `sort_order` tinyint unsigned NOT NULL DEFAULT 0,
  `display_name_snapshot` varchar(80) NOT NULL DEFAULT '',
  `community_id_snapshot` varchar(11) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT '',
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`message_id`,`mentioned_user_id`),
  KEY `idx_community_chat_mention_user_message` (`mentioned_user_id`,`message_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_message_images
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_message_images`;
CREATE TABLE `community_chat_message_images` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `public_id` char(36) NOT NULL,
  `owner_user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `message_id` bigint unsigned DEFAULT NULL,
  `object_key` varchar(512) DEFAULT NULL,
  `file_name` varchar(255) NOT NULL DEFAULT '',
  `content_type` varchar(64) NOT NULL,
  `file_size` int unsigned NOT NULL,
  `width` int unsigned NOT NULL,
  `height` int unsigned NOT NULL,
  `status` varchar(24) NOT NULL DEFAULT 'uploading',
  `sort_order` tinyint unsigned NOT NULL DEFAULT 0,
  `expires_at` datetime DEFAULT NULL,
  `expired_at` datetime DEFAULT NULL,
  `expired_preview_webp` varbinary(2048) DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_community_chat_image_public` (`public_id`),
  UNIQUE KEY `uk_community_chat_image_object` (`object_key`),
  KEY `idx_community_chat_image_owner_status_expiry` (`owner_user_id`,`status`,`expires_at`),
  KEY `idx_community_chat_image_message_status_sort` (`message_id`,`status`,`sort_order`,`id`),
  KEY `idx_community_chat_image_status_expiry` (`status`,`expires_at`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_message_files
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_message_files`;
CREATE TABLE `community_chat_message_files` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `public_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `owner_user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `room_id` bigint unsigned NOT NULL,
  `message_id` bigint unsigned DEFAULT NULL,
  `object_key` varchar(512) DEFAULT NULL,
  `file_name` varchar(255) NOT NULL,
  `content_type` varchar(160) NOT NULL DEFAULT 'application/octet-stream',
  `file_size` bigint unsigned NOT NULL,
  `status` varchar(24) NOT NULL DEFAULT 'uploading',
  `sort_order` tinyint unsigned NOT NULL DEFAULT 0,
  `expires_at` datetime NOT NULL,
  `expired_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_community_chat_file_public` (`public_id`),
  UNIQUE KEY `uk_community_chat_file_object` (`object_key`),
  KEY `idx_community_chat_file_owner_status_expiry` (`owner_user_id`,`status`,`expires_at`,`id`),
  KEY `idx_community_chat_file_message_status_sort` (`message_id`,`status`,`sort_order`,`id`),
  KEY `idx_community_chat_file_status_expiry` (`status`,`expires_at`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_custom_stickers
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_custom_stickers`;
CREATE TABLE `community_chat_custom_stickers` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `public_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `object_key` varchar(512) NOT NULL,
  `content_sha256` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `content_type` varchar(64) NOT NULL,
  `file_size` int unsigned NOT NULL,
  `width` int unsigned NOT NULL,
  `height` int unsigned NOT NULL,
  `name` varchar(40) NOT NULL DEFAULT '',
  `status` varchar(24) NOT NULL DEFAULT 'uploading',
  `sort_order` int unsigned NOT NULL DEFAULT 0,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_community_chat_custom_sticker_public` (`public_id`),
  UNIQUE KEY `uk_community_chat_custom_sticker_content` (`user_id`,`content_sha256`),
  KEY `idx_community_chat_custom_sticker_owner_status` (`user_id`,`status`,`sort_order`,`id`),
  KEY `idx_community_chat_custom_sticker_status_time` (`status`,`update_time`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_reads
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_reads`;
CREATE TABLE `community_chat_reads` (
  `room_id` bigint unsigned NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `last_read_message_id` bigint unsigned NOT NULL DEFAULT 0,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`room_id`,`user_id`),
  KEY `idx_community_chat_read_user_time` (`user_id`,`update_time`,`room_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_blocks
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_blocks`;
CREATE TABLE `community_chat_blocks` (
  `id` char(36) NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `blocked_user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_community_chat_block_pair` (`user_id`,`blocked_user_id`),
  KEY `idx_community_chat_block_target_time` (`blocked_user_id`,`create_time`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_reports
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_reports`;
CREATE TABLE `community_chat_reports` (
  `id` char(36) NOT NULL,
  `reporter_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `message_id` bigint unsigned NOT NULL,
  `reason_code` varchar(32) NOT NULL,
  `detail` varchar(500) NOT NULL DEFAULT '',
  `evidence_snapshot` json NOT NULL,
  `status` varchar(16) NOT NULL DEFAULT 'pending',
  `reviewed_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `review_note` varchar(500) NOT NULL DEFAULT '',
  `reviewed_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_community_chat_reporter_message` (`reporter_id`,`message_id`),
  KEY `idx_community_chat_report_status_time` (`status`,`create_time`,`id`),
  KEY `idx_community_chat_report_message_time` (`message_id`,`create_time`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_moderation_actions
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_moderation_actions`;
CREATE TABLE `community_chat_moderation_actions` (
  `id` char(36) NOT NULL,
  `report_id` char(36) DEFAULT NULL,
  `actor_user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `target_user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `message_id` bigint unsigned DEFAULT NULL,
  `action` varchar(32) NOT NULL,
  `reason` varchar(500) NOT NULL,
  `expires_at` datetime DEFAULT NULL,
  `metadata` json DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_community_chat_moderation_report` (`report_id`),
  KEY `idx_community_chat_moderation_target_time` (`target_user_id`,`create_time`,`id`),
  KEY `idx_community_chat_moderation_actor_time` (`actor_user_id`,`create_time`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for community_chat_member_sanctions
-- ----------------------------
DROP TABLE IF EXISTS `community_chat_member_sanctions`;
CREATE TABLE `community_chat_member_sanctions` (
  `id` char(36) NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `type` varchar(16) NOT NULL,
  `status` varchar(16) NOT NULL DEFAULT 'active',
  `expires_at` datetime DEFAULT NULL,
  `reason` varchar(500) NOT NULL,
  `created_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `revoked_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `revoked_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_community_chat_sanction_user_status_expiry` (`user_id`,`status`,`expires_at`,`id`),
  KEY `idx_community_chat_sanction_status_expiry` (`status`,`expires_at`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------
-- Table structure for user
-- ----------------------------
DROP TABLE IF EXISTS `user`;
CREATE TABLE `user` (
  `id` varchar(255) NOT NULL,
  `alias` varchar(255) NOT NULL DEFAULT '默认昵称' COMMENT '别名，昵称',
  `password` varchar(255) DEFAULT NULL,
  `password_method` varchar(20) NOT NULL DEFAULT 'plain' COMMENT '密码存储方式: plain(明文待升级)/scrypt',
  `login_password_set` tinyint(1) DEFAULT NULL COMMENT '独立登录密码: 1已设置/0未设置/NULL历史未知',
  `email` varchar(255) DEFAULT NULL,
  `phone_number` int(11) DEFAULT NULL,
  `role` varchar(255) DEFAULT NULL,
  `head_picture` longtext COMMENT '头像',
  `del_flag` varchar(255) NOT NULL DEFAULT '0',
  `create_time` timestamp NULL DEFAULT CURRENT_TIMESTAMP COMMENT '注册时间',
  `last_active_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '最近一次认证活跃时间',
  `location` varchar(255) DEFAULT NULL,
  `ip` varchar(255) DEFAULT NULL,
  `github_id` varchar(40) DEFAULT NULL,
  `github_access_token` varchar(100) DEFAULT NULL,
  `login_type` enum('local','github') DEFAULT 'local',
  `preferences` json DEFAULT NULL,
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE KEY `github_id` (`github_id`),
  KEY `idx_user_active_list` (`del_flag`,`last_active_time`,`id`),
  KEY `idx_user_created_list` (`del_flag`,`create_time`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8 ROW_FORMAT=DYNAMIC;

-- ----------------------------
-- Table structure for user_sessions
-- ----------------------------
DROP TABLE IF EXISTS `user_sessions`;
CREATE TABLE `user_sessions` (
  `sid` varchar(128) NOT NULL,
  `user_id` varchar(255) NOT NULL,
  `role` varchar(32) NOT NULL,
  `expires_at` datetime NOT NULL,
  `create_time` datetime DEFAULT CURRENT_TIMESTAMP,
  `last_active_time` datetime DEFAULT CURRENT_TIMESTAMP,
  `ip` varchar(100) DEFAULT NULL,
  `user_agent` varchar(500) DEFAULT NULL,
  `device_key` char(64) DEFAULT NULL,
  PRIMARY KEY (`sid`),
  KEY `idx_user_sessions_user_id` (`user_id`),
  KEY `idx_user_sessions_user_device_key` (`user_id`,`device_key`),
  KEY `idx_user_sessions_expires_at` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------
-- Procedure structure for quick_uuid_triggers
-- ----------------------------
DROP PROCEDURE IF EXISTS `quick_uuid_triggers`;
delimiter ;;
CREATE PROCEDURE `quick_uuid_triggers`()

;;
delimiter ;

-- ----------------------------
-- Table structure for conversion_events (游客转化漏斗事件)
-- ----------------------------
CREATE TABLE IF NOT EXISTS `conversion_events` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `fingerprint` varchar(128) DEFAULT NULL,
  `user_id` varchar(64) DEFAULT NULL,
  `visitor_type` varchar(20) DEFAULT NULL,
  `event` varchar(64) NOT NULL,
  `context` varchar(255) DEFAULT NULL,
  `ip` varchar(64) DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_event_time` (`event`, `create_time`),
  KEY `idx_fingerprint` (`fingerprint`),
  KEY `idx_conversion_user_event_time` (`user_id`,`event`,`create_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='游客转化漏斗事件';

-- ----------------------------
-- Unified resource governance (scan-only by default; cleanup requires an explicit feature flag)
-- ----------------------------
CREATE TABLE IF NOT EXISTS `resource_governance_scans` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_by` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pending',
  `scope_json` json NOT NULL,
  `summary_json` json DEFAULT NULL,
  `cursor_json` json DEFAULT NULL,
  `lease_owner` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `lease_expires_at` datetime DEFAULT NULL,
  `started_at` datetime DEFAULT NULL,
  `heartbeat_at` datetime DEFAULT NULL,
  `finished_at` datetime DEFAULT NULL,
  `last_error_code` varchar(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_resource_governance_scans_status` (`status`,`lease_expires_at`,`create_time`),
  KEY `idx_resource_governance_scans_created` (`created_by`,`create_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `resource_governance_findings` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `scan_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fingerprint` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `issue_code` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `resource_type` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `target_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `target_locator` text COLLATE utf8mb4_unicode_ci,
  `owner_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `risk_level` varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `state` varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'open',
  `estimated_bytes` bigint(20) unsigned NOT NULL DEFAULT '0',
  `evidence_json` json NOT NULL,
  `observation_count` int(10) unsigned NOT NULL DEFAULT '1',
  `first_seen_at` datetime NOT NULL,
  `last_seen_at` datetime NOT NULL,
  `last_verified_at` datetime DEFAULT NULL,
  `resolution_code` varchar(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `resolved_by` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `resolved_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_resource_governance_finding_fingerprint` (`fingerprint`),
  KEY `idx_resource_governance_findings_list` (`state`,`risk_level`,`resource_type`,`last_seen_at`,`id`),
  KEY `idx_resource_governance_findings_scan` (`scan_id`,`last_seen_at`),
  KEY `idx_resource_governance_findings_owner` (`owner_id`,`resource_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `resource_cleanup_jobs` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_by` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `risk_level` varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `status` varchar(28) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pending',
  `total` int(10) unsigned NOT NULL DEFAULT '0',
  `succeeded` int(10) unsigned NOT NULL DEFAULT '0',
  `skipped` int(10) unsigned NOT NULL DEFAULT '0',
  `failed` int(10) unsigned NOT NULL DEFAULT '0',
  `estimated_bytes` bigint(20) unsigned NOT NULL DEFAULT '0',
  `released_bytes` bigint(20) unsigned NOT NULL DEFAULT '0',
  `confirmation_digest` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `lease_owner` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `lease_expires_at` datetime DEFAULT NULL,
  `started_at` datetime DEFAULT NULL,
  `heartbeat_at` datetime DEFAULT NULL,
  `finished_at` datetime DEFAULT NULL,
  `last_error_code` varchar(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_resource_cleanup_jobs_status` (`status`,`lease_expires_at`,`create_time`),
  KEY `idx_resource_cleanup_jobs_created` (`created_by`,`create_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `resource_cleanup_job_items` (
  `job_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `finding_id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` varchar(28) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pending',
  `attempts` int(10) unsigned NOT NULL DEFAULT '0',
  `precondition_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `result_code` varchar(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `claimed_at` datetime DEFAULT NULL,
  `finished_at` datetime DEFAULT NULL,
  `released_bytes` bigint(20) unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`job_id`,`finding_id`),
  KEY `idx_resource_cleanup_job_items_claim` (`job_id`,`status`,`claimed_at`),
  KEY `idx_resource_cleanup_job_items_finding` (`finding_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `resource_governance_audit` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `actor_user_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `action` varchar(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `target_type` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `target_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `outcome` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `summary_json` json DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_resource_governance_audit_time` (`create_time`,`id`),
  KEY `idx_resource_governance_audit_target` (`target_type`,`target_id`,`create_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_bonus_wallet_state` (
  `policy_version` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `baseline_completed_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`policy_version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_bonus_ledger` (
  `id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `entry_type` varchar(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `amount_tokens` bigint unsigned NOT NULL,
  `balance_after` bigint unsigned NOT NULL,
  `source_type` varchar(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `source_ref` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `idempotency_key` varchar(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `idempotency_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `policy_version` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ai_bonus_ledger_idempotency` (`idempotency_hash`),
  KEY `idx_ai_bonus_ledger_user_time` (`user_id`,`create_time`,`id`),
  KEY `idx_ai_bonus_ledger_source` (`source_type`,`source_ref`,`create_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_bonus_lots` (
  `id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `credit_ledger_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `source_type` varchar(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `source_ref` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `policy_version` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `original_tokens` bigint unsigned NOT NULL,
  `remaining_tokens` bigint unsigned NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ai_bonus_lot_credit` (`credit_ledger_id`),
  KEY `idx_ai_bonus_lots_user_remaining` (`user_id`,`remaining_tokens`,`create_time`,`id`),
  KEY `idx_ai_bonus_lots_source` (`source_type`,`source_ref`,`create_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_bonus_lot_allocations` (
  `id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `debit_ledger_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `lot_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `amount_tokens` bigint unsigned NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ai_bonus_allocation_debit_lot` (`debit_ledger_id`,`lot_id`),
  KEY `idx_ai_bonus_allocation_user_time` (`user_id`,`create_time`,`id`),
  KEY `idx_ai_bonus_allocation_lot` (`lot_id`,`create_time`),
  KEY `idx_ai_bonus_allocation_debit` (`debit_ledger_id`,`create_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_checkout_intents` (
  `id` char(36) NOT NULL,
  `token_hash` char(64) NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `option_key` varchar(32) NOT NULL,
  `intent_type` varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'legacy',
  `intent_status` varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'issued',
  `sku_id` varchar(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `catalog_version` varchar(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `quoted_amount` decimal(12,2) unsigned DEFAULT NULL,
  `base_ai_tokens` bigint unsigned NOT NULL DEFAULT 0,
  `base_storage_mb` int unsigned NOT NULL DEFAULT 0,
  `quoted_ai_tokens` bigint unsigned NOT NULL DEFAULT 0,
  `quoted_storage_mb` int unsigned NOT NULL DEFAULT 0,
  `first_purchase_candidate` tinyint unsigned NOT NULL DEFAULT 0,
  `campaign_id` char(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `campaign_sku_id` char(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `campaign_version` int unsigned DEFAULT NULL,
  `campaign_user_limit` smallint unsigned DEFAULT NULL,
  `campaign_starts_at` datetime DEFAULT NULL,
  `campaign_ends_at` datetime DEFAULT NULL,
  `afdian_plan_id` char(32) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `afdian_sku_id` char(32) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `provider_user_id` varchar(128) DEFAULT NULL,
  `provider_private_id` varchar(128) DEFAULT NULL,
  `expires_at` datetime NOT NULL,
  `first_used_at` datetime DEFAULT NULL,
  `consumed_order_id` char(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_support_checkout_token` (`token_hash`),
  KEY `idx_support_checkout_user_time` (`user_id`,`create_time`,`id`),
  KEY `idx_support_checkout_expiry` (`expires_at`,`first_used_at`),
  KEY `idx_support_checkout_package` (`intent_type`,`sku_id`,`user_id`,`create_time`),
  KEY `idx_support_checkout_consumed` (`consumed_order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_account_links` (
  `id` char(36) NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `provider_user_id` varchar(128) NOT NULL,
  `provider_private_id` varchar(128) DEFAULT NULL,
  `provider_name` varchar(100) DEFAULT NULL,
  `provider_avatar_url` varchar(1024) DEFAULT NULL,
  `identity_refreshed_at` datetime DEFAULT NULL,
  `linked_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_support_link_user` (`user_id`),
  UNIQUE KEY `uk_support_link_provider_user` (`provider_user_id`),
  UNIQUE KEY `uk_support_link_provider_private` (`provider_private_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_orders` (
  `id` char(36) NOT NULL,
  `provider_order_no` varchar(128) NOT NULL,
  `provider_user_id` varchar(128) DEFAULT NULL,
  `provider_private_id` varchar(128) DEFAULT NULL,
  `checkout_intent_id` char(36) DEFAULT NULL,
  `light_note_user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `ownership_source` varchar(24) NOT NULL DEFAULT 'unlinked',
  `order_purpose` varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'unknown',
  `plan_id` varchar(128) DEFAULT NULL,
  `product_type` tinyint unsigned NOT NULL DEFAULT 0,
  `product_sku_id` char(32) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `month` int unsigned NOT NULL DEFAULT 1,
  `total_amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `show_amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `provider_status` smallint NOT NULL DEFAULT 0,
  `provider_created_at` datetime DEFAULT NULL,
  `verification_state` varchar(24) NOT NULL DEFAULT 'pending',
  `webhook_signature_valid` tinyint unsigned NOT NULL DEFAULT 0,
  `webhook_received_at` datetime DEFAULT NULL,
  `verified_at` datetime DEFAULT NULL,
  `ranking_observed_at` datetime DEFAULT NULL,
  `retry_count` int unsigned NOT NULL DEFAULT 0,
  `next_retry_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_support_order_provider` (`provider_order_no`),
  KEY `idx_support_order_user_status` (`light_note_user_id`,`verification_state`,`provider_status`,`create_time`),
  KEY `idx_support_order_provider_user` (`provider_user_id`,`provider_private_id`,`create_time`),
  KEY `idx_support_order_checkout` (`checkout_intent_id`),
  KEY `idx_support_order_retry` (`verification_state`,`next_retry_at`,`retry_count`),
  KEY `idx_support_order_ranking` (`verification_state`,`provider_status`,`ranking_observed_at`,`light_note_user_id`),
  KEY `idx_support_order_purpose_ranking` (`order_purpose`,`verification_state`,`provider_status`,`ranking_observed_at`,`light_note_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_reward_policy_state` (
  `policy_version` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `tokens_per_cny` bigint unsigned NOT NULL,
  `auto_credit_max_amount` decimal(12,2) unsigned NOT NULL,
  `activated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`policy_version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_reward_grants` (
  `id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `support_order_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `policy_version` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `paid_amount` decimal(12,2) unsigned NOT NULL,
  `calculated_tokens` bigint unsigned NOT NULL,
  `granted_tokens` bigint unsigned NOT NULL DEFAULT 0,
  `grant_status` varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `reason_code` varchar(48) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `ledger_entry_id` char(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `reviewed_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `credited_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_support_reward_order` (`support_order_id`),
  UNIQUE KEY `uk_support_reward_ledger` (`ledger_entry_id`),
  KEY `idx_support_reward_user_time` (`user_id`,`create_time`,`id`),
  KEY `idx_support_reward_status_time` (`grant_status`,`update_time`,`id`),
  KEY `idx_support_reward_policy` (`policy_version`,`create_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_campaigns` (
  `id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `campaign_key` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `version` int unsigned NOT NULL,
  `title` varchar(120) NOT NULL,
  `description` varchar(500) NOT NULL DEFAULT '',
  `status` varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'draft',
  `starts_at` datetime NOT NULL,
  `ends_at` datetime NOT NULL,
  `cost_policy_version` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `published_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `published_at` datetime DEFAULT NULL,
  `suspended_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `suspended_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_support_campaign_version` (`campaign_key`,`version`),
  KEY `idx_support_campaign_public` (`status`,`starts_at`,`ends_at`,`version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_campaign_skus` (
  `id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `campaign_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `sku_id` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `title` varchar(80) NOT NULL,
  `category` varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `amount` decimal(12,2) unsigned NOT NULL,
  `ai_tokens` bigint unsigned NOT NULL DEFAULT 0,
  `storage_mb` int unsigned NOT NULL DEFAULT 0,
  `per_user_limit` smallint unsigned NOT NULL DEFAULT 1,
  `margin_bps` int NOT NULL,
  `sort_order` int NOT NULL DEFAULT 0,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_support_campaign_sku_version` (`campaign_id`,`sku_id`),
  KEY `idx_support_campaign_sku_campaign` (`campaign_id`,`sort_order`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_campaign_user_limits` (
  `campaign_sku_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `completed_count` smallint unsigned NOT NULL DEFAULT 0,
  `active_intent_id` char(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `active_until` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`campaign_sku_id`,`user_id`),
  UNIQUE KEY `uk_support_campaign_active_intent` (`active_intent_id`),
  KEY `idx_support_campaign_limit_user` (`user_id`,`update_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_first_purchase_claims` (
  `id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `provider_identity_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `sku_id` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `support_order_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_support_first_user_sku` (`user_id`,`sku_id`),
  UNIQUE KEY `uk_support_first_identity_sku` (`provider_identity_hash`,`sku_id`),
  UNIQUE KEY `uk_support_first_order` (`support_order_id`),
  KEY `idx_support_first_sku_time` (`sku_id`,`create_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_alipay_checkouts` (
  `intent_id` char(36) NOT NULL PRIMARY KEY,
  `environment` varchar(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `app_id` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `seller_id` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `last_checked_at` datetime DEFAULT NULL,
  `next_reconcile_at` datetime NULL DEFAULT CURRENT_TIMESTAMP,
  `paid_notify_at` datetime DEFAULT NULL,
  KEY idx_support_alipay_due (environment, app_id, seller_id, next_reconcile_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_checkout_resume_tokens` (
  `token_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  `intent_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `support_entitlement_grants` (
  `id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `support_order_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `checkout_intent_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `entitlement_type` varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `sku_id` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `catalog_version` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `campaign_id` char(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `campaign_sku_id` char(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `campaign_version` int unsigned DEFAULT NULL,
  `paid_amount` decimal(12,2) unsigned NOT NULL,
  `calculated_ai_tokens` bigint unsigned NOT NULL DEFAULT 0,
  `calculated_storage_mb` int unsigned NOT NULL DEFAULT 0,
  `granted_ai_tokens` bigint unsigned NOT NULL DEFAULT 0,
  `granted_storage_mb` int unsigned NOT NULL DEFAULT 0,
  `first_purchase_applied` tinyint unsigned NOT NULL DEFAULT 0,
  `grant_status` varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `reason_code` varchar(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `ai_ledger_entry_id` char(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `storage_log_ref` varchar(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `reviewed_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `credited_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_support_entitlement_order` (`support_order_id`),
  UNIQUE KEY `uk_support_entitlement_ai_ledger` (`ai_ledger_entry_id`),
  KEY `idx_support_entitlement_intent` (`checkout_intent_id`,`create_time`),
  KEY `idx_support_entitlement_user_time` (`user_id`,`create_time`,`id`),
  KEY `idx_support_entitlement_status_time` (`grant_status`,`update_time`,`id`),
  KEY `idx_support_entitlement_sku_time` (`entitlement_type`,`sku_id`,`create_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `support_public_preferences` (
  `user_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  `public_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `participate_in_ranking` tinyint unsigned NOT NULL DEFAULT 1,
  `show_identity` tinyint unsigned NOT NULL DEFAULT 1,
  `identity_consented_at` datetime DEFAULT NULL,
  `admin_hidden` tinyint unsigned NOT NULL DEFAULT 0,
  `admin_hidden_reason` varchar(255) DEFAULT NULL,
  `admin_hidden_by` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `admin_hidden_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `uk_support_public_id` (`public_id`),
  KEY `idx_support_public_visibility` (`participate_in_ranking`,`admin_hidden`,`show_identity`,`update_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 历史奖励型回顾使用旧版会话 / 条目表名；内容回顾独立存储。
CREATE TABLE IF NOT EXISTS `daily_content_review_sessions` (
  `id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `review_date` date NOT NULL,
  `timezone` varchar(64) NOT NULL,
  `status` varchar(16) NOT NULL DEFAULT 'active',
  `item_count` tinyint unsigned NOT NULL DEFAULT 0,
  `completed_at` datetime DEFAULT NULL,
  `skipped_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_daily_content_review_session_user_date` (`user_id`,`review_date`),
  KEY `idx_daily_content_review_session_user_status` (`user_id`,`status`,`review_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC
  COMMENT='账号时区下的每日回顾固定会话';

CREATE TABLE IF NOT EXISTS `daily_content_review_items` (
  `id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `session_id` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `slot` tinyint unsigned NOT NULL,
  `resource_type` varchar(16) NOT NULL,
  `resource_id` varchar(255) NOT NULL,
  `resource_date` date DEFAULT NULL,
  `reason_code` varchar(24) NOT NULL,
  `reason_tag_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci DEFAULT NULL,
  `action` varchar(24) NOT NULL DEFAULT 'pending',
  `acted_at` datetime DEFAULT NULL,
  `create_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `update_time` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_daily_content_review_item_session_slot` (`session_id`,`slot`),
  UNIQUE KEY `uk_daily_content_review_item_session_resource` (`session_id`,`resource_type`,`resource_id`),
  KEY `idx_daily_content_review_item_user_resource` (`user_id`,`resource_type`,`resource_id`(128),`create_time`),
  KEY `idx_daily_content_review_item_session_action` (`session_id`,`action`,`slot`),
  CONSTRAINT `fk_daily_content_review_item_session`
    FOREIGN KEY (`session_id`) REFERENCES `daily_content_review_sessions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC
  COMMENT='每日回顾会话中的稳定资源条目';

SET FOREIGN_KEY_CHECKS = 1;

-- Real interaction activity, Beijing wall-clock DATETIME, no historical API-log backfill.
CREATE TABLE IF NOT EXISTS user_activity_daily (
  activity_date DATE NOT NULL,
  user_id VARCHAR(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL,
  first_active_at DATETIME(3) NOT NULL,
  last_active_at DATETIME(3) NOT NULL,
  PRIMARY KEY (activity_date, user_id),
  KEY idx_activity_date_first_user (activity_date, first_active_at, user_id),
  KEY idx_activity_user_date (user_id, activity_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS user_activity_metadata (
  id TINYINT UNSIGNED NOT NULL,
  started_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO user_activity_metadata (id, started_at)
VALUES (1, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 8 HOUR));

CREATE TABLE IF NOT EXISTS browser_push_subscriptions (
 id char(36) NOT NULL PRIMARY KEY, user_id char(36) NOT NULL,
 endpoint_hash char(64) NOT NULL, endpoint varchar(2048) NOT NULL,
 p256dh varchar(128) NOT NULL, auth varchar(64) NOT NULL,
 generation char(36) NOT NULL, locale varchar(16) NOT NULL DEFAULT 'zh-CN',
 active tinyint NOT NULL DEFAULT 2 COMMENT '0 disabled, 1 enabled, 2 awaiting client binding, 3 provider invalid', enabled_at datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 UNIQUE KEY uk_push_endpoint(endpoint_hash), KEY idx_push_user(user_id, active, enabled_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS browser_push_jobs (
 id bigint unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
 notification_id char(36) NOT NULL, subscription_id char(36) NOT NULL, generation char(36) NOT NULL,
 status varchar(16) NOT NULL DEFAULT 'pending', attempts int NOT NULL DEFAULT 0,
 available_at datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), expires_at datetime(6) NOT NULL,
 lease_token char(36) DEFAULT NULL, lease_until datetime(6) DEFAULT NULL,
 last_code varchar(32) DEFAULT NULL, created_at datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 UNIQUE KEY uk_push_delivery(notification_id, subscription_id),
 KEY idx_push_claim(status, available_at, id), KEY idx_push_subscription(subscription_id, status),
 KEY idx_push_lease(lease_token), KEY idx_push_expiry(status, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Common managed image assets and authoritative usage references.
CREATE TABLE IF NOT EXISTS image_assets (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 owner_user_id VARCHAR(255) NOT NULL,
 source_type VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 source_id VARCHAR(255) NOT NULL,
 identity_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 storage_kind ENUM('local','obs') NOT NULL,
 source_locator VARCHAR(1024) NOT NULL,
 source_version CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 source_size BIGINT UNSIGNED NOT NULL DEFAULT 0,
 status ENUM('active','pending_delete','deleting') NOT NULL DEFAULT 'active',
 reconciled TINYINT NOT NULL DEFAULT 0,
 cleanup_after DATETIME NULL,
 delete_started_at DATETIME NULL,
 cleanup_attempts INT UNSIGNED NOT NULL DEFAULT 0,
 cleanup_error VARCHAR(64) NULL,
 create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 update_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uk_image_identity(identity_hash),
 KEY idx_image_cleanup(status,cleanup_after),
 KEY idx_image_owner(owner_user_id(191))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS image_asset_refs (
 asset_id BIGINT UNSIGNED NOT NULL,
 ref_type VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 ref_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 create_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(asset_id,ref_type,ref_id),
 KEY idx_image_ref(ref_type,ref_id),
 CONSTRAINT fk_image_ref_asset FOREIGN KEY(asset_id) REFERENCES image_assets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Durable, private cleanup identities for uncommitted rename copies. No business backfill.
CREATE TABLE IF NOT EXISTS cloud_file_rename_staging (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(255) NOT NULL,
  file_id BIGINT NOT NULL,
  target_key VARCHAR(500) NOT NULL,
  state ENUM('pending','adopted','deleting') NOT NULL DEFAULT 'pending',
  available_at DATETIME NOT NULL,
  lease_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_cloud_rename_due (available_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Coordinate legacy filename PUT signatures, confirmations and retirement.
CREATE TABLE IF NOT EXISTS cloud_legacy_object_lifecycle (
  object_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  generation CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(255) NOT NULL,
  object_key VARCHAR(500) NOT NULL,
  upload_key VARCHAR(500) DEFAULT NULL,
  state ENUM('active','pending','deleting','retired') NOT NULL DEFAULT 'active',
  upload_until DATETIME NOT NULL DEFAULT '1970-01-01 00:00:00',
  available_at DATETIME DEFAULT NULL,
  lease_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (object_hash),
  KEY idx_cloud_legacy_owner (user_id),
  KEY idx_cloud_legacy_due (available_at,object_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Explicit additive migration. No file backfill or changes to legacy PUT uploads.
CREATE TABLE IF NOT EXISTS cloud_multipart_uploads (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id VARCHAR(255) NOT NULL,
  object_key VARCHAR(500) NOT NULL,
  upload_id VARCHAR(256) DEFAULT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_type VARCHAR(255) NOT NULL,
  file_size BIGINT UNSIGNED NOT NULL,
  folder_id BIGINT DEFAULT NULL,
  state ENUM('creating','uploading','completing','ready','confirmed','aborting','aborted') NOT NULL,
  cancel_requested TINYINT UNSIGNED NOT NULL DEFAULT 0,
  final_etag VARCHAR(255) DEFAULT NULL,
  file_id BIGINT DEFAULT NULL,
  expires_at DATETIME DEFAULT NULL,
  lease_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  lease_until DATETIME DEFAULT NULL,
  available_at DATETIME DEFAULT NULL,
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_cloud_multipart_request (user_id, request_id),
  KEY idx_cloud_multipart_expiry (expires_at, id),
  KEY idx_cloud_multipart_cleanup (available_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
