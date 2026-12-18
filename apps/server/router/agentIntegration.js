import { capabilityPolicy, mcpControl, mcpEnabled } from '../util/aiCapabilities/capabilityPolicy.js';
import pool from '../db/index.js';
import { Router } from 'express';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { z } from 'zod';
import { resultData } from '../util/agent/data.js';
import { stableAgentErrorCode } from '../util/agent/logSafety.js';
import { canReadAiTechnicalDetails } from '../util/aiCapabilities/access.js';
import { recordServerOperation } from '../util/operationLog.js';
import { uploadOrigin } from '../util/uploadOrigin.js';
import { readLatestAgentCallsByGrant } from '../util/agentIntegration/callLogs.js';
import {
  AgentAccessError,
  clearInactiveAgentGrants,
  issueAgentGrant,
  issueManualAgentGrant,
  listAgentGrants,
  recordAgentUse,
  redeemAgentGrant,
  renameAgentGrant,
  requireAgentGrant,
  revokeAgentGrant,
} from '../util/agentIntegration/grants.js';
import {
  AGENT_ERRORS,
  AGENT_TOOL_NAMES,
  AGENT_TOOLS,
  agentCatalog,
  toolContract,
} from '../util/agentIntegration/tools.js';
import { connectionGuide, connectionInstruction } from '../util/agentIntegration/connectionGuide.js';
import { serveCloudFile } from '../util/agentIntegration/cloud.js';
import { stageNoteImportUpload } from '../util/noteImport/stageUpload.js';
import {
  agentToolEventBus,
  isLegacyToolStream,
  serveLegacyToolStream,
  signalAgentGrantChange,
  withAgentToolStream,
} from '../util/agentIntegration/toolListEvents.js';

const router = Router();
const grantId = z.uuid();
const grantLanguage = z.enum(['zh', 'en']).optional();
const grantDisplayName = z.string().trim().max(60).nullable();
const grantInput = z.strictObject({
  durationMinutes: z.number().int().optional(),
  expiresAt: z.string().nullable().optional(),
  displayName: grantDisplayName.optional(),
  language: grantLanguage,
});
const codeInput = z.strictObject({ code: z.string().max(60) });
const instructionInput = z.strictObject({ code: codeInput.shape.code.optional(), language: grantLanguage });
const manualGrantInput = z.union([
  z.strictObject({ id: grantId, code: codeInput.shape.code.optional(), replaceLegacy: z.boolean().optional() }),
  grantInput,
]);
const protocolOperations = new Set([
  'initialize', 'notifications/initialized', 'ping', 'tools/list', 'tools/call', 'subscriptions/listen',
]);
const fileContent = /^\/files\/([1-9]\d{0,14})\/content\/?$/iu;
const noteImportUpload = /^\/note-imports\/[^/]+\/upload\/?$/iu;
const openWorldTools = new Set(['archive_bookmark', 'recheck_bookmark_link', 'start_quoted_workshop_job']);

function fail(res, error) {
  if (res.headersSent) return res.destroy();
  if (error instanceof AgentAccessError) {
    return res.status(error.status).json(resultData({ code: error.code }, error.status, error.message));
  }
  console.error('[lightnote-mcp] request code=%s', stableAgentErrorCode(error));
  return res.status(500).json(resultData({ code: 'AGENT_UNAVAILABLE' }, 500, '智能体接入暂时不可用，请稍后重试。'));
}

function validate(schema, input) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new AgentAccessError('INVALID_ARGUMENTS', 400, AGENT_ERRORS.INVALID_ARGUMENTS);
  return parsed.data;
}

function trustedOrigin(req) {
  return req.get('Origin') === undefined || req.get('Origin') === uploadOrigin();
}

function websiteAccess(req) {
  if (
    !req.user?.isAuthenticated ||
    !req.user.id ||
    !req.user.sessionId ||
    req.user.isDeletedOrDisabled ||
    req.user.isBanned ||
    req.adminContext ||
    req.adminActor ||
    req.isAdminPreview ||
    req.isVisitorWorkspace ||
    (req.resourceUser && req.resourceUser.id !== req.user.id) ||
    req.user.role === 'visitor' ||
    req.agentAuthorization
  ) {
    throw new AgentAccessError('WEBSITE_SESSION_REQUIRED', 403, '请通过轻笺网站登录后操作。');
  }
  if (!trustedOrigin(req)) throw new AgentAccessError('ORIGIN_FORBIDDEN', 403, '请求来源不受支持。');
}

function safeEndpoint(operation) {
  return async (req, res) => {
    try {
      return await operation(req, res);
    } catch (error) {
      return fail(res, error);
    }
  };
}

function recordGrantOperation(req, operation, id) {
  return recordServerOperation(req, {
    module: '智能体接入',
    operation: id ? `${operation}（授权 ID ${id}）` : operation,
  }).catch((error) => console.warn('[lightnote-mcp] operation log code=%s', stableAgentErrorCode(error)));
}

// 目录和 whoami 只披露能核实的工具。策略失效时受控入口关闭，不影响其他工具。
async function readMcpPolicy() {
  try {
    return await capabilityPolicy(pool);
  } catch (error) {
    console.warn('[lightnote-mcp] policy unavailable code=%s', stableAgentErrorCode(error));
    return null;
  }
}

export async function authenticateAgentRequest(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  const isMcp = /^\/mcp\/?$/iu.test(req.path);
  const upload = noteImportUpload.test(req.path);
  if (!isMcp && !upload && !fileContent.test(req.path)) return next();
  try {
    if (!trustedOrigin(req)) throw new AgentAccessError('ORIGIN_FORBIDDEN', 403, '请求来源不受支持。');
    const identity = await requireAgentGrant(req.get('Authorization'));
    const method = isMcp ? req.body?.method : null;
    const call = method === 'tools/call' ? req.body.params : null;
    const needsPolicy = method === 'tools/list' || call?.name === 'whoami' ||
      (typeof call?.name === 'string' && mcpControl(call.name, call.arguments));
    const policy = needsPolicy ? await readMcpPolicy() : null;
    const grant = {
      ...identity,
      // 在写入事务结束前按原凭证复核，授权撤销或换发时不得提交。
      async verifyWrite(connection) {
        const current = await requireAgentGrant(req.get('Authorization'), connection, true);
        if (current.userId !== identity.userId || current.id !== identity.id)
          throw new AgentAccessError('TOOL_UNAVAILABLE', 403, AGENT_ERRORS.TOOL_UNAVAILABLE);
      },
      capabilityRevision: policy?.revision,
      tools: AGENT_TOOL_NAMES.filter((name) => mcpEnabled(policy, name)),
    };
    const requiredTool = upload ? 'prepare_note_import' : 'get_cloud_file';
    if (!isMcp && !Object.hasOwn(AGENT_TOOLS, requiredTool)) {
      throw new AgentAccessError('AGENT_SCOPE_REQUIRED', 403, '此授权未开放对应的文件传输操作。');
    }
    req.agentAuthorization = grant;
    req.agentOperation = {};
    req.auth = {
      token: 'lightnote-grant',
      clientId: grant.id,
      scopes: grant.tools,
      extra: { grant, audit: req.agentOperation },
    };
    req.user = { id: grant.userId, alias: grant.name, role: grant.role, isAuthenticated: true };
    return next();
  } catch (error) {
    if (error.status === 401) res.set('WWW-Authenticate', 'Bearer realm="LightNote"');
    return fail(res, error);
  }
}

const domainErrorAliases = {
  SEARCH_CURSOR_INVALID: 'PAGE_CURSOR_INVALID',
  ORGANIZE_CURSOR_INVALID: 'PAGE_CURSOR_INVALID',
  DUPLICATE_URL: 'DUPLICATE_BOOKMARK_URL',
  DUPLICATE_NAME: 'BOOKMARK_NAME_EXISTS',
  BOOKMARK_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  TODO_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  FILE_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  FOLDER_NAME_CONFLICT: 'FOLDER_NAME_EXISTS',
  FOLDER_CYCLE: 'FOLDER_MOVE_CYCLE',
  UPLOAD_OBJECT_RETIRED: 'UPLOAD_NOT_READY',
  UPLOAD_RECEIPT_EXPIRED: 'UPLOAD_RECEIPT_EXPIRED',
  CLOUD_TEXT_EDIT_QUOTA: 'STORAGE_QUOTA_EXCEEDED',
  CLOUD_TEXT_EDIT_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  TODO_LIST_FORBIDDEN: 'TODO_LIST_NOT_FOUND',
  TODO_TAG_FORBIDDEN: 'INVALID_TAGS',
  TODO_TAG_INVALID: 'INVALID_TAGS',
  INBOX_RESOURCE_FORBIDDEN: 'RESOURCE_NOT_FOUND',
};

function publicToolError(error, tool, input) {
  const code = error.code || String(error.message || '').split(':', 1)[0];
  const mapped = error.message === '包含无效标签' ? 'INVALID_TAGS' : domainErrorAliases[code] || code;
  if (tool.errors.includes(mapped) || mapped === 'INVALID_ARGUMENTS') return mapped;
  if (tool.name === 'upload_cloud_file' && input.action === 'complete' && (error.status === 404 || error.obsStatus === 404)) {
    return 'UPLOAD_NOT_READY';
  }
  if (error.status === 404) return 'RESOURCE_NOT_FOUND';
  if (error.status === 400) return 'INVALID_ARGUMENTS';
  console.error('[lightnote-mcp] tool=%s code=%s', tool.name, stableAgentErrorCode(error));
  return 'TOOL_UNAVAILABLE';
}

function auditToolInput(schema, audit) {
  // The MCP SDK validates input before invoking the registered tool handler.
  const standard = schema['~standard'];
  return {
    '~standard': {
      ...standard,
      async validate(input) {
        const result = await standard.validate(input);
        if (result.issues?.length) audit.outcome = 'INVALID_ARGUMENTS';
        return result;
      },
    },
  };
}

function makeMcpServer({ authInfo }) {
  const { grant, audit } = authInfo.extra;
  const server = new McpServer(
    { name: 'lightnote', title: '轻笺 LightNote', version: '1.0.0' },
    { instructions: '用户查询轻笺数据或要求执行操作时，使用当前可用的对应业务工具。用户询问功能位置或索要页面链接时，使用 get_website_link。如果只有网页能完成用户要求的操作，给出对应链接并说明下一步。如果工具和网页都无法完成，如实告知用户。' },
  );
  for (const tool of Object.values(AGENT_TOOLS)) {
    const { name } = tool;
    if (!grant.tools.includes(name)) continue;
    server.registerTool(
      name,
      {
        description: tool.description,
        title: tool.title,
        inputSchema: audit.name === name ? auditToolInput(tool.input, audit) : tool.input,
        outputSchema: tool.output,
        annotations: {
          readOnlyHint: tool.action === 'read',
          destructiveHint: tool.action === 'delete',
          openWorldHint: openWorldTools.has(name),
        },
      },
      async (input) => {
        const emptyPatch =
          ['update_note', 'update_bookmark', 'update_todo'].includes(name) &&
          !Object.keys(input).some((field) => field !== 'id' && field !== 'revision');
        try {
          if (emptyPatch) throw new AgentAccessError('INVALID_ARGUMENTS', 400, AGENT_ERRORS.INVALID_ARGUMENTS);
          // 按 SDK 校验后的参数复核，不能靠原始请求或目录状态授予权限。
          const managed = mcpControl(name, input);
          const check = async () => {
            if (!grant.capabilityRevision || !mcpEnabled(await capabilityPolicy(pool), name, grant.capabilityRevision, input)) {
              throw new AgentAccessError('TOOL_UNAVAILABLE', 503, AGENT_ERRORS.TOOL_UNAVAILABLE);
            }
          };
          if (managed) await check();
          const value = tool.output.parse(await tool.run(input, grant));
          if (managed && tool.action === 'read') await check();
          Object.assign(audit, { name, outcome: 'ok' });
          return { structuredContent: value, content: [{ type: 'text', text: JSON.stringify(value) }] };
        } catch (error) {
          const requestConflict = name === 'create_bookmark' && error.code === 'BOOKMARK_IDEMPOTENCY_CONFLICT';
          const code = requestConflict ? 'INVALID_ARGUMENTS' : publicToolError(error, tool, input);
          const message = requestConflict
            ? 'requestId 与原请求冲突或原结果无法核实，请先核对书签，勿自动重试。'
            : AGENT_ERRORS[code];
          Object.assign(audit, { name, outcome: code });
          return {
            isError: true,
            content: [{ type: 'text', text: JSON.stringify({ code, message }) }],
          };
        }
      },
    );
  }
  return server;
}

const handleMcp = toNodeHandler(createMcpHandler(makeMcpServer, {
  legacy: 'stateless',
  responseMode: 'json',
  bus: agentToolEventBus,
}));

router.all(
  '/mcp',
  safeEndpoint(async (req, res) => {
    const legacyStream = isLegacyToolStream(req);
    const method = legacyStream ? 'subscriptions/listen' : req.body?.method;
    if (typeof method === 'string' && protocolOperations.has(method))
      Object.assign(req.agentOperation, { name: method, outcome: 'protocol' });
    if (method === 'tools/call') {
      const name = req.body?.params?.name;
      const knownTool = typeof name === 'string' && Object.hasOwn(AGENT_TOOLS, name);
      Object.assign(req.agentOperation, {
        grantId: req.agentAuthorization.id,
        name: knownTool ? name : method,
        outcome: knownTool ? 'TOOL_CALL_REJECTED' : typeof name === 'string' && name ? 'UNKNOWN_TOOL' : 'INVALID_ARGUMENTS',
      });
    }
    await recordAgentUse(req.agentAuthorization.id);
    if (legacyStream) return withAgentToolStream(req, res, (subscribe) => serveLegacyToolStream(res, subscribe));
    if (req.method === 'POST' && method === 'subscriptions/listen')
      return withAgentToolStream(req, res, () => handleMcp(req, res, req.body));
    return handleMcp(req, res, req.body);
  }),
);

router.get('/guide', (_req, res) => res.json(connectionGuide()));
router.post(
  '/redeem',
  safeEndpoint(async (req, res) => {
    if (!trustedOrigin(req)) throw new AgentAccessError('ORIGIN_FORBIDDEN', 403, '请求来源不受支持。');
    const { code } = validate(codeInput, req.body);
    const issued = await redeemAgentGrant(code);
    res.json({ ...issued, tokenType: 'Bearer' });
  }),
);

router.get(
  '/grants',
  safeEndpoint(async (req, res) => {
    websiteAccess(req);
    const page = validate(z.coerce.number().int().min(1).max(10_000), req.query.page ?? '1');
    const userId = req.user.id;
    const grants = await listAgentGrants(userId, page);
    const lastCallByGrant = await readLatestAgentCallsByGrant(userId, grants.items.map(({ id }) => id));
    const items = grants.items.map((grant) => ({ ...grant, lastCallAt: lastCallByGrant.get(grant.id) ?? null }));
    res.json(resultData({ ...grants, items }));
  }),
);
router.post(
  '/grants',
  safeEndpoint(async (req, res) => {
    websiteAccess(req);
    const record = await issueAgentGrant(req.user.id, validate(grantInput, req.body), AGENT_TOOL_NAMES);
    await recordGrantOperation(req, '新增授权', record.id);
    res.status(201).json(resultData({ record }));
  }),
);
router.post(
  '/grants/manual',
  safeEndpoint(async (req, res) => {
    websiteAccess(req);
    const input = validate(manualGrantInput, req.body);
    const grant = await issueManualAgentGrant(req.user.id, input, AGENT_TOOL_NAMES);
    if (!('id' in input)) await recordGrantOperation(req, '新增授权', grant.id);
    else if (grant.replacedLegacy) await recordGrantOperation(req, '更新旧版授权令牌', grant.id);
    res.status(201).json(resultData(grant));
  }),
);
router.post(
  '/grants/clear-inactive',
  safeEndpoint(async (req, res) => {
    websiteAccess(req);
    const count = await clearInactiveAgentGrants(req.user.id);
    await recordGrantOperation(req, `清理失效授权（${count} 条）`);
    res.json(resultData({ count }));
  }),
);
router.post(
  '/grants/:id/instruction',
  safeEndpoint(async (req, res) => {
    websiteAccess(req);
    const { code, language } = validate(instructionInput, req.body);
    const id = validate(grantId, req.params.id);
    const grant = await issueManualAgentGrant(req.user.id, { id, code }, AGENT_TOOL_NAMES);
    res.json(resultData({ instruction: connectionInstruction(grant, language) }));
  }),
);
router.post(
  '/grants/:id/name',
  safeEndpoint(async (req, res) => {
    websiteAccess(req);
    const id = validate(grantId, req.params.id);
    const { displayName } = validate(z.strictObject({ displayName: grantDisplayName }), req.body);
    const updated = await renameAgentGrant(req.user.id, id, displayName);
    await recordGrantOperation(req, '编辑授权备注', id);
    res.json(resultData(updated));
  }),
);
router.post(
  '/grants/:id/revoke',
  safeEndpoint(async (req, res) => {
    websiteAccess(req);
    const id = validate(grantId, req.params.id);
    await revokeAgentGrant(req.user.id, id);
    signalAgentGrantChange(id);
    await recordGrantOperation(req, '撤销授权', id);
    res.json(resultData({ revoked: true }));
  }),
);
router.get(
  '/catalog',
  safeEndpoint(async (req, res) => {
    if (!trustedOrigin(req)) throw new AgentAccessError('ORIGIN_FORBIDDEN', 403, '请求来源不受支持。');
    const policy = await readMcpPolicy();
    res.json(resultData({ items: agentCatalog().filter(({ name }) => mcpEnabled(policy, name)) }));
  }),
);
router.get(
  '/catalog/:name/contract',
  safeEndpoint(async (req, res) => {
    websiteAccess(req);
    if (req.user.role !== 'root') throw new AgentAccessError('ROOT_REQUIRED', 403, '仅 Root 可查看此接口说明。');
    if (!(await canReadAiTechnicalDetails(pool, req))) return res.status(403).json(resultData(null, 403, '仅 Root 本人可查看此接口说明。'));
    const name = req.params.name;
    const contract = (!mcpControl(name) || mcpEnabled(await readMcpPolicy(), name)) && toolContract(name);
    if (!contract) throw new AgentAccessError('TOOL_NOT_FOUND', 404, '工具不存在。');
    res.json(resultData(contract));
  }),
);
router.get(
  '/files/:id/content',
  safeEndpoint(async (req, res) => {
    if (!req.agentAuthorization) throw new AgentAccessError('AGENT_AUTH_INVALID', 401, '需要轻笺智能体授权。');
    await recordAgentUse(req.agentAuthorization.id);
    await serveCloudFile(req, res);
  }),
);
router.post('/note-imports/:id/upload', safeEndpoint(async (req, res) => {
  if (!req.agentAuthorization) throw new AgentAccessError('AGENT_AUTH_INVALID', 401, '需要轻笺智能体授权。');
  const id = validate(grantId, req.params.id);
  await recordAgentUse(req.agentAuthorization.id);
  try {
    const { userId, id: authorizationId } = req.agentAuthorization;
    const result = await stageNoteImportUpload(req, res, userId, id, {
      singleBatch: true,
      authorize: async (db) => {
        const current = await requireAgentGrant(req.get('Authorization'), db);
        if (current.id !== authorizationId || current.userId !== userId) {
          throw new AgentAccessError('AGENT_AUTH_INVALID', 401, '轻笺智能体授权已失效。');
        }
      },
    });
    res.json(resultData(result));
  } catch (error) {
    if (error instanceof AgentAccessError) throw error;
    const code = /^NOTE_IMPORT_[A-Z_]+$/u.test(error.code || '') ? error.code : 'NOTE_IMPORT_UPLOAD_FAILED';
    throw new AgentAccessError(code, Number(error.status) || 400, '上传失败，请检查任务状态和文件限制。');
  }
}));

export default router;
