import { z } from 'zod';
import { resultData } from '../util/agent/data.js';
import { stableAgentErrorCode } from '../util/agent/logSafety.js';
import { ensureRootRole } from '../util/rootRole.js';
import {
  readAgentAccessQuality,
  readAgentAccessCalls,
  readAgentAccessGrants,
  readAgentAccessUsers,
} from '../util/services/adminAgentAccessService.js';

const cursor = z.string().max(1024).optional();
const userId = z.string().trim().min(1).max(255);
const userFilters = z.strictObject({
  keyword: z.string().trim().max(128).optional(),
  state: z.enum(['all', 'connected', 'pending', 'inactive']).optional(),
  cursor,
});
const grantFilters = z.strictObject({ userId, cursor });
const callFilters = z.strictObject({
  userId,
  grantId: z.uuid().optional(),
  days: z.union([z.literal(7), z.literal(30), z.literal('all')]).optional(),
  result: z.enum(['all', 'ok', 'error']).optional(),
  cursor,
});

function rootRead(schema, read) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.user?.role !== 'root' || !req.user.id || req.adminContext) {
      return res.status(403).send(resultData(null, 403, '仅 Root 可查看智能体接入记录'));
    }
    if (!(await ensureRootRole(req, res))) return;
    const input = schema.safeParse(req.body ?? {});
    if (!input.success) return res.status(400).send(resultData(null, 400, '查询条件无效'));
    try {
      return res.send(resultData(await read(input.data)));
    } catch (error) {
      if (error.code === 'ADMIN_LIST_CURSOR_INVALID') {
        return res.status(400).send(resultData(null, 400, '筛选条件已变化，请重新加载'));
      }
      console.error('[admin-agent-access] read failed code=%s', stableAgentErrorCode(error));
      return res.status(503).send(resultData(null, 503, '智能体接入记录暂不可用'));
    }
  };
}

export const listAgentAccessUsers = rootRead(userFilters, readAgentAccessUsers);
export const listAgentAccessGrants = rootRead(grantFilters, readAgentAccessGrants);
export const listAgentAccessCalls = rootRead(callFilters, readAgentAccessCalls);

export const agentAccessQuality = rootRead(
  z.strictObject({ days: z.union([z.literal(7), z.literal(30)]) }),
  readAgentAccessQuality,
);
