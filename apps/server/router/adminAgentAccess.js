import express from 'express';
import {
  listAgentAccessCalls,
  listAgentAccessGrants,
  listAgentAccessUsers,
} from '../router_handle/adminAgentAccessHandle.js';

const router = express.Router();

router.post('/users', listAgentAccessUsers);
router.post('/grants', listAgentAccessGrants);
router.post('/calls', listAgentAccessCalls);

export default router;
