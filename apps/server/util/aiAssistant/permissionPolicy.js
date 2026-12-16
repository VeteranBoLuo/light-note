import { z } from 'zod';
import { resolveAiIdentity } from '../aiIdentity.js';
import { AI_SKILL_AUTHENTICATED_ROLES } from '../aiSkill/accessPolicy.js';

// 只供新账号初始化。当前设置缺失、读取失败或版本变化时不能用默认值代替。
export const DEFAULT_ASSISTANT_MODE = 'request_approval';

// 个人偏好、试点资格和当前开关取交集。旧策略或开关缺失时最多允许确认。
export function effectiveAssistantMode(current, preferences) {
  if (current?.mode === 'auto_execute' && current.autoEnabled === true && preferences?.mode === 'auto_execute')
    return 'auto_execute';
  const enabled = ['request_approval', 'auto_execute'];
  return enabled.includes(current?.mode) && enabled.includes(preferences?.mode) ? 'request_approval' : 'view_only';
}

// 服务端核实后的整轮事实。禁止从请求体、模型参数或其他入口的批准构造权限。
// items 保留原请求的数量和影响，不能传入去重后、选中后或单次工具调用的子集。
const operation = z.union([
  z.strictObject({
    kind: z.enum(['read', 'answer', 'remember', 'update', 'delete', 'share', 'permanent_delete', 'conditional_create']),
  }),
  z.strictObject({
    kind: z.literal('create'),
    items: z.array(z.enum(['todo', 'todo_with_requested_in_app_reminder', 'bookmark'])).min(1),
    intent: z.enum(['explicit', 'inferred', 'supplement', 'preview', 'missing_fields']),
  }),
]);

const verifiedRequest = z.strictObject({
  userId: z.string().min(1),
  modeVersion: z.int().positive(),
  allowed: z.literal(true), // 当前入口、能力、操作与资料范围均通过复核
  cost: z.enum(['covered', 'needs_consent']),
  operation,
});

export function isAssistantOwner(req, userId) {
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
    AI_SKILL_AUTHENTICATED_ROLES.includes(user.role) &&
    userId === String(user.id) &&
    userId !== 'visitor' &&
    actorUserId === userId &&
    subjectUserId === userId &&
    actorRole === user.role &&
    subjectRole === user.role
  );
}

/**
 * 只判断内置助手的下一步。auto_candidate 仍须走站内提交服务，逐项做事务内复核。
 * 本函数不读取聊天文字、不签发批准、不扣费、不写业务数据。
 */
export function decideAssistantStep(req, current, facts) {
  const parsed = verifiedRequest.safeParse(facts);
  if (!parsed.success) return 'deny';
  const { userId, modeVersion, cost, operation: op } = parsed.data;
  if (!isAssistantOwner(req, userId) || current?.userId !== userId || current.version !== modeVersion) return 'deny';
  // 推进请求与本人停止分开。已知限制优先于本轮更早拿到的允许结果。
  if (req.securityRestrictions?.some((item) => ['ai_lock', 'write_lock'].includes(item?.restriction_type)))
    return 'deny';
  const { mode, autoEnabled } = current;
  if (!['view_only', 'request_approval', 'auto_execute'].includes(mode)) return 'deny';
  if (op.kind === 'permanent_delete') return 'forbidden';
  if (['update', 'delete', 'share', 'conditional_create'].includes(op.kind)) return 'unsupported';
  if (cost === 'needs_consent') return 'ask_cost';
  if (op.kind === 'read') return 'query';
  if (op.kind === 'answer') return 'answer';
  const viewOnly = mode === 'view_only';
  if (op.kind === 'remember') return viewOnly ? 'answer' : 'save_by_owner';
  if (op.kind !== 'create') return 'deny';
  if (op.intent === 'preview') return viewOnly ? 'answer' : 'preview';
  if (viewOnly) return op.intent === 'inferred' ? 'answer' : 'no_write';
  if (op.intent === 'missing_fields') return 'clarify';
  if (op.items.length > 1) return 'select_and_confirm';
  if (mode === 'auto_execute' && autoEnabled === true && op.intent === 'explicit') return 'auto_candidate';
  return 'confirm';
}

export const assistantId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/u);
export const stopCommand = z.strictObject({
  requestId: assistantId,
  commandId: assistantId,
  taskId: assistantId.optional(),
  taskVersion: z.int().positive().optional(),
});

// 只判断停止目标。事务内先查重复命令，再对新命令调用本判断。不能用于继续、提交或读内容。
export function canStopAssistantTask(req, task, command) {
  const parsed = stopCommand.safeParse(command);
  if (!parsed.success || !task || !isAssistantOwner(req, task.userId)) return false;
  const { requestId, taskId, taskVersion } = parsed.data;
  if (task.requestId !== requestId) return false;
  if (taskId === undefined) return taskVersion === undefined && task.taskVersion === 1;
  return taskVersion !== undefined && taskId === task.taskId && taskVersion === task.taskVersion;
}
