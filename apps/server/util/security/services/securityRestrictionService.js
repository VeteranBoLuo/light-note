import pool from '../../../db/index.js';
import { isAssistantOwner, stopCommand } from '../../aiAssistant/permissionPolicy.js';

const CACHE_TTL_MS = 15_000;
const cache = new Map();
export const SECURITY_RESTRICTION_TYPES = new Set(['login_lock', 'write_lock', 'upload_lock', 'ai_lock', 'full_lock', 'gift_hold']);

export const clearSecurityRestrictionCache = (userId = '') => {
  if (userId) cache.delete(String(userId));
  else cache.clear();
};

export const getActiveSecurityRestrictions = async (
  userId,
  { database = pool, useCache = true, failClosed = false, lock = false } = {},
) => {
  if (!userId) return [];
  const key = String(userId);
  const cached = cache.get(key);
  if (!lock && useCache && cached && cached.expiresAt > Date.now()) return cached.value;
  try {
    const [rows] = await database.query(
      `SELECT id, restriction_type, scope_json, reason, expires_at, created_at
       FROM security_account_restrictions
       WHERE user_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at > NOW())
       ORDER BY created_at DESC${lock ? ' LOCK IN SHARE MODE' : ''}`,
      [key],
    );
    const value = rows.map((row) => {
      let scope = {};
      try {
        scope = typeof row.scope_json === 'object' ? row.scope_json || {} : JSON.parse(row.scope_json || '{}');
      } catch {
        scope = {};
      }
      return { ...row, scope };
    });
    if (!lock && useCache) cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
    return value;
  } catch (error) {
    if (failClosed || lock) throw error;
    // 安全限制表不可用时不把普通账号误锁死；初始化错误会由启动日志单独暴露。
    return [];
  }
};

const isUploadPath = (path) => /\/file(?:\/|$)/i.test(path);

export const restrictionBlocksRequest = (restrictions, req) => {
  const path = String(req.path || req.originalUrl || '');
  const method = String(req.method || 'GET').toUpperCase();
  const types = new Set((restrictions || []).map((item) => item.restriction_type));
  if (types.has('full_lock') || types.has('login_lock')) return true;
  if (types.has('write_lock') && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    // 仅允许进入本人停止处理器。目标、版本、是否已停止仍由原请求事务核实。
    const ownStop = method === 'POST' && path === '/assistant/stop' && !types.has('ai_lock') &&
      isAssistantOwner(req, req.user?.id) && stopCommand.safeParse(req.body).success;
    if (!ownStop) return true;
  }
  const agentUpload = req.agentAuthorization && method === 'POST' && req.body?.method === 'tools/call' &&
    req.body?.params?.name === 'upload_cloud_file' && req.body.params.arguments?.action !== 'cancel';
  if (types.has('upload_lock') && (isUploadPath(path) || agentUpload)) return true;
  // AI 已嵌入多个业务模块，无法由请求路径完整识别。ai_lock 在统一 AI Execution
  // 根执行中按身份失败关闭；这里不能误拦只读的旧会话档案和额度查询。
  return false;
};
