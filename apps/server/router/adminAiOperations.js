import { changeCapability, readChangeReceipt } from '../util/aiAssistant/capabilityManagement.js';
import { readModelUsage, readModelBalance } from '../util/services/adminModelUsage.js';
import { readCatalog } from '../util/aiAssistant/capabilityCatalog.js';
import { readEvaluations } from '../util/aiAssistant/evaluation/reports.js';
import { ensureRootRole } from '../util/rootRole.js';
import { manageAssistant, requireRoot } from '../util/aiAssistant/management.js';
import pool from '../db/index.js';
import { resultData } from '../util/agent/data.js';
import { z } from 'zod';
import express from 'express';
import {
  getAdminAiExecutionDetailHandle,
  getAdminAiOperationsOverviewHandle,
  queryAdminAiExecutionsHandle,
} from '../router_handle/adminAiOperationsHandle.js';
import { aiUsageReadRateLimiter, aiActionRateLimiter } from '../util/requestRateLimit.js';

const router = express.Router();

router.post('/overview', aiUsageReadRateLimiter, getAdminAiOperationsOverviewHandle);
router.post('/executions/query', aiUsageReadRateLimiter, queryAdminAiExecutionsHandle);
router.post('/executions/detail', aiUsageReadRateLimiter, getAdminAiExecutionDetailHandle);

const manage =
  (operation, empty = true) =>
  async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!(await ensureRootRole(req, res))) return;
    try {
      if (empty) z.strictObject({}).parse(req.body ?? {});
      await requireRoot(pool, req, false);
      const result = await operation(pool, req);
      await requireRoot(pool, req, false);
      res.send(resultData(result));
    } catch (error) {
      const status =
        error instanceof z.ZodError || error?.status === 400
          ? 400
          : [403, 409].includes(error?.status)
            ? error.status
            : 503;
      res
        .status(status)
        .send(resultData(null, status, status === 409 ? '状态已变化，请刷新后重新核对' : '当前无法完成操作'));
    }
  };
router.post('/assistant', aiUsageReadRateLimiter, manage(manageAssistant));
router.post(
  '/assistant/change',
  aiActionRateLimiter,
  manage((db, req) => manageAssistant(db, req, req.body ?? null), false),
);
router.post('/assistant/capabilities', aiUsageReadRateLimiter, manage(readCatalog));
router.post('/assistant/capabilities/change', aiActionRateLimiter, manage(changeCapability, false));
router.post('/assistant/capabilities/receipt', aiUsageReadRateLimiter, manage(readChangeReceipt, false));
router.post('/assistant/evaluations', aiUsageReadRateLimiter, manage(readEvaluations));
router.post('/assistant/usage', aiUsageReadRateLimiter, manage(readModelUsage, false));
router.post('/assistant/usage/balance', aiUsageReadRateLimiter, manage(readModelBalance));
export default router;
