import { resultData } from '../util/agent/data.js';
import pool from '../db/index.js';
import { canReadAiTechnicalDetails } from '../util/aiCapabilities/access.js';
import { stableAgentErrorCode } from '../util/agent/logSafety.js';
import {
  getAdminAiExecutionDetail,
  getAdminAiOperationsOverview,
  queryAdminAiExecutions,
} from '../util/services/adminAiOperationsService.js';

async function ensureRootActor(req, res) {
  if (await canReadAiTechnicalDetails(pool, req)) return true;
  res.status(403).send(resultData({ code: 'AI_OPERATIONS_ADMIN_REQUIRED' }, 403, '仅管理员本人可查看 AI 运行数据'));
  return false;
}

function sendServiceError(res, error, scene) {
  const requestedStatus = Number(error?.status);
  const status = Number.isInteger(requestedStatus) ? Math.min(599, Math.max(400, requestedStatus)) : 503;
  const code = String(error?.code || 'AI_OPERATIONS_STORE_UNAVAILABLE');
  if (status >= 500) console.error('[admin-ai-operations] scene=%s failed code=%s', scene, stableAgentErrorCode(error));
  const messages = {
    ADMIN_LIST_CURSOR_INVALID: '筛选条件已变化，请重新加载列表',
    AI_OPERATIONS_EXECUTION_ID_INVALID: 'AI 执行标识无效',
    AI_OPERATIONS_EXECUTION_NOT_FOUND: 'AI 执行记录不存在',
    AI_OPERATIONS_SCHEMA_MISSING: 'AI 运行账本尚未迁移',
    AI_OPERATIONS_STORE_UNAVAILABLE: 'AI 运行账本暂不可用',
  };
  return res.status(status).send(resultData({ code }, status, messages[code] || 'AI 运行数据暂不可用'));
}

async function readOperations(req, res, scene, read) {
  res.set('Cache-Control', 'private, no-store');
  try {
    if (!(await ensureRootActor(req, res))) return;
    const data = await read();
    if (!(await ensureRootActor(req, res))) return;
    return res.send(resultData(data));
  } catch (error) {
    return sendServiceError(res, error, scene);
  }
}

export const getAdminAiOperationsOverviewHandle = (req, res) =>
  readOperations(req, res, 'overview', () => getAdminAiOperationsOverview(req.body || {}));
export const queryAdminAiExecutionsHandle = (req, res) =>
  readOperations(req, res, 'executions', () => queryAdminAiExecutions(req.body || {}));
export const getAdminAiExecutionDetailHandle = (req, res) =>
  readOperations(req, res, 'detail', () => getAdminAiExecutionDetail(req.body?.executionId));

export const adminAiOperationsHandleInternals = Object.freeze({ ensureRootActor, sendServiceError });
