import { resolveAiIdentity } from '../aiIdentity.js';
import { getActiveSecurityRestrictions } from '../security/services/securityRestrictionService.js';

function isRootSession(req, userId) {
  const user = req?.user;
  if (user?.isAuthenticated !== true || !user.id || !user.sessionId || user.isBanned || user.isDeletedOrDisabled)
    return false;
  if (req.agentAuthorization || req.adminContext || req.adminActor || req.isAdminPreview || req.isVisitorWorkspace)
    return false;
  if (req.securityRestrictions !== undefined && !Array.isArray(req.securityRestrictions)) return false;
  if (req.securityRestrictions?.some((item) => ['full_lock', 'login_lock'].includes(item?.restriction_type)))
    return false;
  if (req.resourceUser && !req.resourceUser.id) return false;
  const { actorUserId, actorRole, subjectUserId, subjectRole } = resolveAiIdentity(req);
  return (
    user.role === 'root' &&
    userId === String(user.id) &&
    userId !== 'visitor' &&
    actorUserId === userId &&
    subjectUserId === userId &&
    actorRole === user.role &&
    subjectRole === user.role
  );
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

// 详情只读也要核验本人当前网站会话；策略管理额外复核实时限制与事务锁。
export async function canReadAiTechnicalDetails(db, req) {
  const id = String(req?.user?.id || '');
  return isRootSession(req, id) && hasCurrentSession(db, req, id, false);
}

export async function requireRoot(db, req, lock) {
  const id = String(req?.user?.id || '');
  const denied = () => Object.assign(new Error('AI_ADMIN_FORBIDDEN'), { status: 403 });
  const blocked = (item) => ['ai_lock', 'full_lock', 'login_lock', 'write_lock'].includes(item?.restriction_type);
  if (
    !isRootSession(req, id) ||
    req.securityRestrictions?.some(blocked) ||
    !(await hasCurrentSession(db, req, id, lock))
  )
    throw denied();
  const restrictions = await getActiveSecurityRestrictions(id, {
    database: db,
    useCache: false,
    failClosed: true,
    lock,
  });
  if (restrictions.some(blocked)) throw denied();
  return id;
}
