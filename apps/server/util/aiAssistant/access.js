import { getActiveSecurityRestrictions } from '../security/services/securityRestrictionService.js';
import { isAssistantOwner } from './permissionPolicy.js';

// 仅接受认证中间件提供的原会话。账号权限取当前用户表，忽略会话签发时的旧角色。
// 事务内按账号、会话、限制、任务的顺序取当前读，不跨模型调用持锁。
export async function hasAssistantAccess(database, req, userId, { stopping = false, lock = false } = {}) {
  if (!isAssistantOwner(req, userId)) return false;
  const blocked = (item) =>
    ['ai_lock', 'full_lock', 'login_lock'].includes(item?.restriction_type) ||
    (!stopping && item?.restriction_type === 'write_lock');
  if (req.securityRestrictions?.some(blocked)) return false;
  if (!(await hasCurrentSession(database, req, userId, lock))) return false;
  const restrictions = await getActiveSecurityRestrictions(userId, {
    database,
    useCache: false,
    failClosed: true,
    lock,
  });
  return !restrictions.some(blocked);
}

async function hasCurrentSession(database, req, userId, lock) {
  const [[current]] = await database.query(
    `SELECT u.role,u.del_flag FROM user u JOIN user_sessions s ON s.user_id=? AND s.sid=BINARY ? AND s.expires_at>NOW()
      WHERE u.id=BINARY ?${lock ? ' LOCK IN SHARE MODE' : ''}`,
    [userId, req.user.sessionId, userId],
  );
  if (!current || current.role !== req.user.role || Number(current.del_flag) !== 0) return false;
  return true;
}

// 技术详情不检查助手试点资格。只信本人网站会话，长查询返回前再读一次，不能复用登录时角色。
export async function canReadAiTechnicalDetails(database, req) {
  const userId = String(req?.user?.id || '');
  return req?.user?.role === 'root' && isAssistantOwner(req, userId) && hasCurrentSession(database, req, userId, false);
}
