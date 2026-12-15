import pool from '../../db/index.js';
import { AGENT_TOOL_NAMES } from './tools.js';

// Retired names remain valid historical audit records, but are never registered for calls.
const retiredToolNames = [
  'get_website_confirmation_link', 'get_cloud_storage_usage', 'append_note', 'delete_cloud_folder', 'list_untagged_resources',
  'get_todo', 'list_todos', 'get_todo_overview', 'get_daily_brief', 'get_daily_review',
  'read_cloud_text', 'read_cloud_document_text',
  'prepare_cloud_upload', 'complete_cloud_upload', 'cancel_cloud_upload',
  'snooze_todo_reminder', 'set_todo_reminder_pause',
  'list_note_export_scope',
  'search_files', 'list_cloud_files',
  'trash_note', 'trash_bookmark', 'trash_cloud_file', 'trash_todo', 'search_trashed_todos', 'restore_trashed_todo',
  'organize_todo', 'set_todo_checklist', 'set_todos_status', 'list_note_children', 'get_note_breadcrumb',
  'list_collection_forms', 'get_collection_form_statistics',
  'search_notes', 'search_bookmarks', 'search_todos',
  'create_note_in_parent', 'create_note_from_template', 'list_note_templates', 'list_builtin_note_templates',
  'get_note_template', 'list_note_versions', 'get_note_version', 'rename_cloud_file', 'move_cloud_file',
  'rename_cloud_folder', 'move_cloud_folder', 'list_tags', 'get_tag', 'list_tag_resources', 'find_bookmark_by_url',
  'get_bookmark_archive_status', 'read_bookmark_archive', 'list_duplicate_bookmarks', 'preview_duplicate_bookmark_group',
  'list_projects', 'get_project', 'list_workshop_tasks', 'get_workshop_task',
];
const CALL_REJECTIONS = ['UNKNOWN_TOOL', 'INVALID_ARGUMENTS'];
const LOG_JSON = "IF(JSON_VALID(a.req), a.req, '{}')";
const logField = (name) => `JSON_UNQUOTE(JSON_EXTRACT(${LOG_JSON}, '$.${name}'))`;
export const CALL_NAME = logField('name');
export const CALL_OUTCOME = logField('outcome');
export const CALL_GRANT = logField('grantId');
// MySQL 5.7 可能为账号列表的相关子查询选择全站时间范围，显式限定 MCP 路径和账号的索引。
export const CALL_LOG_SOURCE = 'api_logs a FORCE INDEX (idx_api_logs_route_user_time)';
export const CALL_FILTER = [
  "a.del_flag = '0'", "a.url = '/agent/v1/mcp'", "a.method = 'POST'",
  'a.request_time <= ?',
  `(${CALL_NAME} IN (?) OR (${CALL_NAME} = 'tools/call' AND ${CALL_OUTCOME} IN (?)))`,
  `${CALL_OUTCOME} IS NOT NULL AND ${CALL_OUTCOME} <> 'protocol'`,
].join(' AND ');
export const callFilterParams = (now) => [new Date(now), [...AGENT_TOOL_NAMES, ...retiredToolNames], CALL_REJECTIONS];

export async function readLatestAgentCallsByGrant(userId, grantIds, { db = pool, now = Date.now() } = {}) {
  if (!grantIds.length) return new Map();
  const [rows] = await db.query(
    `SELECT ${CALL_GRANT} AS grant_id, MAX(a.request_time) AS last_call_at
       FROM ${CALL_LOG_SOURCE}
      WHERE a.user_id = ? AND ${CALL_FILTER} AND ${CALL_GRANT} IN (?)
      GROUP BY grant_id`,
    [userId, ...callFilterParams(now), grantIds],
  );
  return new Map(rows.map(({ grant_id, last_call_at }) => [grant_id, new Date(last_call_at).toISOString()]));
}
