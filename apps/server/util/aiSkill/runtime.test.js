import { mockReservation } from '../../test-utils/aiReservation.js';
import crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createAiGateway } from '../agent/aiGateway.js';
import { executeAiSkill } from './runtime.js';
import helpAnswer from './skills/helpAnswer.js';
import bookmarkParse from './skills/bookmarkParseSkill.js';
import { DOCUMENT_SUMMARY_MEMBER_FREE_CHARS } from './skills/documentSummarySkill.js';

function createExecutionPersistence() {
  return {
    insertAiExecution: vi.fn(),
    updateAiExecutionReservation: vi.fn(),
    renewAiExecutionLease: vi.fn(),
    insertAiProviderSpan: vi.fn(),
    settleAiExecution: vi.fn(),
  };
}

function request() {
  return {
    protocolVersion: 1,
    requestId: crypto.randomUUID(),
    skillId: 'help.answer',
    skillVersion: 1,
    threadId: null,
    input: { question: '问题' },
    scope: { resourceRefs: [] },
    client: { locale: 'zh-CN', timezone: 'Asia/Singapore', surface: 'test' },
  };
}

function resolvedContext(scopeDigest) {
  return {
    identity: {
      actorUserId: 'u-1',
      actorRole: 'user',
      subjectUserId: 'u-1',
      subjectRole: 'user',
      adminContextId: null,
      adminContextMode: 'normal',
    },
    resourceRefs: [],
    scopeDigest,
  };
}

describe('executeAiSkill', () => {
  it('自动识别必须取得会员次数，次数不可用时不启动收费执行', async () => {
    const payload = { ...request(), skillId: 'bookmark.parse_url', input: { url: 'https://example.com/' } };
    const user = { id: 'u-1', role: 'user', isAuthenticated: true };
    const runExecution = vi.fn();
    const reserveMemberSkill = vi.fn().mockResolvedValueOnce(false).mockRejectedValueOnce(
      Object.assign(new Error(), { code: 'MEMBERSHIP_DAILY_LIMIT' }),
    );
    const deps = { assertDomainEnabled: vi.fn(), runExecution, reserveMemberSkill, requireMemberUse: true };
    for (const code of ['MEMBERSHIP_REQUIRED', 'MEMBERSHIP_DAILY_LIMIT']) {
      await expect(executeAiSkill(payload, { user }, deps)).rejects.toMatchObject({ code });
    }
    expect(reserveMemberSkill).toHaveBeenCalledWith('u-1', 'bookmark', payload.requestId);
    expect(runExecution).not.toHaveBeenCalled();
  });
  it('页面 Skill 不接受助手模式、助手批准或 MCP 授权，执行和计费前拒绝', async () => {
    const user = { id: 'u-1', role: 'user', isAuthenticated: true };
    const runExecution = vi.fn();
    for (const extra of [{ mode: 'auto_execute' }, { approved: true }, { agentAuthorization: { id: 'other' } }]) {
      await expect(executeAiSkill({ ...request(), ...extra }, { user }, { runExecution })).rejects.toMatchObject({
        code: 'AI_SKILL_REQUEST_UNKNOWN_FIELD',
      });
    }
    expect(runExecution).not.toHaveBeenCalled();
  });

  it.each(['search.summarize_selected', 'search.compare_selected', 'tag.analyze', 'tag.ask', 'note.batch_summarize', 'note.batch_compare'])('%s uses ordinary billing when daily member uses are exhausted', async (skillId) => {
    const payload = { ...request(), skillId };
    const user = { id: 'u-1', role: 'user', isAuthenticated: true };
    const runExecution = vi.fn();
    const reserveMemberSkill = vi.fn().mockRejectedValue(Object.assign(new Error(), { code: 'MEMBERSHIP_DAILY_LIMIT' }));
    const deps = { assertDomainEnabled: vi.fn(), runExecution, reserveMemberSkill };
    await executeAiSkill(payload, { user }, deps);
    expect(reserveMemberSkill).toHaveBeenCalledWith('u-1', 'resource', payload.requestId);
    expect(runExecution).toHaveBeenCalledOnce();
    expect(runExecution.mock.calls[0][0].billingPolicy).toBe('user');
  });

  it.each(['page', 'assistant', 'restored', 'delivery'])(
    '笔记提取入口按来源复核，不能在重新开放后补发旧结果 %s',
    async (stage) => {
      let current = {
        revision: 2,
        settings: { ['skill:note.extract_todos/' + (stage === 'page' ? 'page' : 'assistant')]: -2 },
      };
      const database = { query: async () => [[current]] };
      const user = { id: 'u-1', role: 'user', isAuthenticated: true };
      const reserveMemberSkill = vi.fn().mockResolvedValue(false);
      const commitValidatedResult = vi.fn();
      const ref = { type: 'note', id: 'memo', version: 'v1' };
      const model = vi.fn(async ({ beforeRequest, validateArguments }) => {
        if (stage === 'restored') current = { revision: 4, settings: { 'skill:note.extract_todos/page': 4 } };
        await beforeRequest();
        if (stage === 'delivery') current = { revision: 3, settings: { 'skill:note.extract_todos/page': -3 } };
        return validateArguments({ candidates: [] });
      });
      const run = executeAiSkill(
        { ...request(), skillId: 'note.extract_todos', input: {}, scope: { resourceRefs: [ref] } },
        { user, headers: {} },
        {
          database,
          reserveMemberSkill,
          commitValidatedResult,
          assertDomainEnabled: () => {},
          runExecution: async (_, execute) => execute(),
          configureExecution: () => {},
          resolveContext: async () => ({ ...resolvedContext('a'.repeat(64)), resourceRefs: [ref] }),
          skillDependencies: {
            loadExplicitResourceEvidence: async () => ({
              evidence: '[1] 纪要',
              sources: [{ id: 'memo', type: 'note', title: '纪要' }],
              sourceTexts: { memo: '纪要' },
              coverage: { complete: true, warnings: [] },
            }),
            callStructuredSkillModel: model,
          },
        },
      );
      if (stage === 'assistant') {
        await expect(run).resolves.toMatchObject({ status: 'preview_ready' });
        expect(commitValidatedResult).toHaveBeenCalledOnce();
      } else {
        await expect(run).rejects.toMatchObject({ code: 'AI_SKILL_DOMAIN_DISABLED' });
        expect(commitValidatedResult).not.toHaveBeenCalled();
        if (stage === 'page') {
          expect(reserveMemberSkill).not.toHaveBeenCalled();
          expect(model).not.toHaveBeenCalled();
        }
      }
    },
  );

  it('待办提取保留模型用量，空预览结算为零，有依据的草稿只结算一次', async () => {
    const persistence = createExecutionPersistence();
    const quota = {
      reserve: mockReservation({ blocked: false, reserved: 30000, reservationKey: 'todo-preview' }),
      reconcile: vi.fn().mockResolvedValue(true),
    };
    const provider = vi.fn().mockResolvedValue({
      content: 'fixture',
      usage: { promptTokens: 9, completionTokens: 3, totalTokens: 12 },
      usageStatus: 'reported',
    });
    const gateway = createAiGateway({ completeClient: provider, streamClient: vi.fn() });
    const text = '请提交周报';
    const draft = { title: '提交周报', sourceQuote: text, sourceCitation: 1, timing: 'none', owner: 'self' };
    for (const candidates of [[], [draft]]) {
      const result = await executeAiSkill(
        { ...request(), skillId: 'toolbox.extract_todos', input: { text } },
        { user: { id: 'u-1', role: 'user' }, headers: {}, body: {} },
        {
          assertDomainEnabled: () => {},
          resolveContext: async () => resolvedContext('a'.repeat(64)),
          persistence,
          execution: { quota },
          skillDependencies: {
            callStructuredSkillModel: async ({ messages, modelPolicy, trace, validateArguments }) => {
              await gateway.complete(messages, { ...modelPolicy, trace });
              return validateArguments({ candidates });
            },
          },
        },
      );
      expect(result.result.writeCommitted).toBe(false);
      expect(result.result.candidates).toHaveLength(candidates.length);
    }
    expect(provider).toHaveBeenCalledTimes(2);
    expect(persistence.insertAiProviderSpan).toHaveBeenCalledTimes(2);
    expect(quota.reconcile.mock.calls.map(([, tokens]) => tokens)).toEqual([0, 12]);
  });

  it('大段原文必须确认额度，免费预览没有待办时释放会员次数和用户费用', async () => {
    const payload = { ...request(), skillId: 'toolbox.extract_todos', input: { text: '字'.repeat(5001) } };
    const user = { id: 'u-1', role: 'user', isAuthenticated: true };
    const reserveMemberSkill = vi.fn().mockResolvedValue(true);
    const finishMemberUse = vi.fn();
    const deps = {
      assertDomainEnabled: vi.fn(), isLifetimeMember: async () => true,
      resolveThread: async () => null, appendTurn: vi.fn(), reserveMemberSkill, finishMemberUse,
      resolveContext: async () => resolvedContext('a'.repeat(64)),
      skillDependencies: { callStructuredSkillModel: async ({ validateArguments }) => validateArguments({ candidates: [] }) },
      runExecution: vi.fn(async (config, run) => {
        const result = await run();
        expect(config.resolveResultOutcome(result)).toEqual({ status: 'failed', errorCode: 'AI_TODO_NO_CANDIDATES' });
        return result;
      }),
    };
    await expect(executeAiSkill(payload, { user }, deps)).rejects.toMatchObject({
      code: 'MEMBERSHIP_TODO_LIMIT', requiredTokens: expect.any(Number),
    });
    expect(deps.runExecution).not.toHaveBeenCalled();
    await executeAiSkill(payload, { user, headers: { 'x-membership-paid-confirmed': '1' } }, deps);
    expect(deps.runExecution.mock.calls[0][0].billingPolicy).toBe('user');
    expect(reserveMemberSkill).not.toHaveBeenCalled();
    const small = { ...payload, requestId: crypto.randomUUID(), input: { text: '字'.repeat(5000) } };
    await expect(executeAiSkill(small, { user }, deps)).resolves.toMatchObject({
      status: 'preview_ready', result: { candidates: [], writeCommitted: false },
    });
    expect(deps.runExecution.mock.calls[1][0].billingPolicy).toBe('system');
    expect(finishMemberUse).toHaveBeenCalledExactlyOnceWith(expect.anything(), user.id, 'workshop', `todos:${small.requestId}`, false);
  });

  it('会员长 PDF 先返回报价，确认后按普通额度执行，且不预占共享次数', async () => {
    const summary = { ...request(), skillId: 'toolbox.summarize_text', input: { title: 'sample.pdf', text: '字'.repeat(DOCUMENT_SUMMARY_MEMBER_FREE_CHARS + 1) } };
    const user = { id: 'u-1', role: 'user', isAuthenticated: true };
    const runExecution = vi.fn();
    const reserveMemberSkill = vi.fn();
    const deps = { assertDomainEnabled: vi.fn(), isLifetimeMember: async () => true, runExecution, reserveMemberSkill };
    await expect(executeAiSkill(summary, { user }, deps)).rejects.toMatchObject({
      code: 'MEMBERSHIP_SUMMARY_TOO_LONG', requiredTokens: expect.any(Number),
    });
    expect(runExecution).not.toHaveBeenCalled();
    expect(reserveMemberSkill).not.toHaveBeenCalled();
    await executeAiSkill(summary, { user, headers: { 'x-membership-paid-confirmed': '1' } }, deps);
    expect(runExecution).toHaveBeenCalledOnce();
    expect(runExecution.mock.calls[0][0]).toMatchObject({ billingPolicy: 'user' });
    expect(reserveMemberSkill).not.toHaveBeenCalled();
  });

  it('正好两万字的会员 PDF 成功交付一次，失败归还一次预占', async () => {
    const summary = { ...request(), skillId: 'toolbox.summarize_text', input: { title: 'sample.pdf', text: '字'.repeat(DOCUMENT_SUMMARY_MEMBER_FREE_CHARS) } };
    const user = { id: 'u-1', role: 'user', isAuthenticated: true };
    const reserveMemberSkill = vi.fn().mockResolvedValue(true);
    const finishMemberUse = vi.fn();
    const commitValidatedResult = vi.fn();
    const callModel = vi.fn().mockResolvedValue({ kind: 'grounded_markdown', content: 'PDF 摘要' });
    const deps = {
      assertDomainEnabled: vi.fn(), resolveThread: async () => null, appendTurn: vi.fn(), reserveMemberSkill, finishMemberUse,
      commitValidatedResult, callModel, resolveContext: async () => resolvedContext('a'.repeat(64)),
      runExecution: async (config, run) => {
        expect(config).toMatchObject({ billingPolicy: 'system', maxUserProviderCalls: 1 });
        return run();
      },
    };
    await expect(executeAiSkill(summary, { user }, deps)).resolves.toMatchObject({ status: 'completed' });
    expect(reserveMemberSkill).toHaveBeenCalledOnce();
    expect(commitValidatedResult).toHaveBeenCalledWith(expect.objectContaining({ summaryReservation: `summary:${summary.requestId}` }));
    expect(finishMemberUse).not.toHaveBeenCalled();
    const retry = { ...summary, requestId: crypto.randomUUID() };
    callModel.mockRejectedValueOnce(new Error('fixture provider failed'));
    await expect(executeAiSkill(retry, { user }, deps)).rejects.toThrow('fixture provider failed');
    expect(commitValidatedResult).toHaveBeenCalledOnce();
    expect(finishMemberUse).toHaveBeenCalledExactlyOnceWith(expect.anything(), user.id, 'workshop', `summary:${retry.requestId}`, false);
  });

  it.each([
    'BOOKMARK_PAGE_UNREADABLE',
    'BOOKMARK_PAGE_NOT_FOUND',
    'BOOKMARK_PAGE_DNS_FAILED',
    'BOOKMARK_PAGE_TLS_FAILED',
    'BOOKMARK_PAGE_TLS_HANDSHAKE_FAILED',
  ])('书签前置读取失败 %s 保存脱敏入参，不产生模型调用或扣费', async (code) => {
    const persistence = createExecutionPersistence();
    const callModel = vi.fn();
    await expect(
      executeAiSkill(
        { ...request(), skillId: 'bookmark.parse_url', input: { url: 'https://example.com/watch?id=42&token=secret' } },
        { user: { id: 'u-1', role: 'user' } },
        {
          persistence,
          resolveSkill: () => ({
            ...bookmarkParse,
            prepare: async () => {
              throw Object.assign(new Error('private error'), { code });
            },
          }),
          assertDomainEnabled: vi.fn(),
          resolveContext: async () => resolvedContext('a'.repeat(64)),
          resolveThread: async () => null,
          callModel,
        },
      ),
    ).rejects.toMatchObject({ code });
    expect(persistence.insertAiExecution.mock.calls[0][0].inputDiagnostics).toEqual({
      version: 1,
      url: 'https://example.com/watch?id=42',
      urlRedacted: true,
      pageContextProvided: false,
      reservationBudget: expect.objectContaining({
        inputTokens: expect.any(Number),
        totalTokens: expect.any(Number),
      }),
    });
    expect(JSON.stringify(persistence.insertAiExecution.mock.calls[0][0].inputDiagnostics)).not.toContain('private');
    expect(persistence.settleAiExecution.mock.calls[0][0]).toMatchObject({
      status: 'failed',
      errorCode: code,
      providerCallCount: 0,
      chargedTokens: 0,
    });
    expect(callModel).not.toHaveBeenCalled();
  });

  it.each(['model', 'reconcile', 'deferred', 'offline'])(
    '帮助文章在 %s 时转内部，记录模型用量，撤回用户实扣或留给失败对账',
    async (stage) => {
      let visible = true;
      const persistence = createExecutionPersistence();
      const handle = { blocked: false, reserved: 30000, reservationKey: 'help-sample' };
      const quota = {
        reserve: mockReservation(handle),
        reconcile: vi.fn(async () => {
          visible = false;
          return true;
        }),
        releaseReservation: vi.fn(async () => {
          if (stage === 'offline') throw new Error('模拟断连');
          return stage !== 'deferred';
        }),
      };
      const provider = vi.fn(async () => {
        if (stage === 'model') visible = false;
        return { content: '回答', usage: { promptTokens: 9, completionTokens: 3, totalTokens: 12 }, usageStatus: 'reported' };
      });
      const gateway = createAiGateway({ completeClient: provider, streamClient: vi.fn() });
      const hit = { id: 'a', title: '操作指南', version: 'a'.repeat(64), content: '示例' };
      const operation = executeAiSkill(
        request(),
        { user: { id: 'u-1', role: 'user' }, headers: {}, body: {} },
        {
          assertDomainEnabled: vi.fn(),
          persistence,
          execution: { quota },
          database: { query: async () => [visible ? [hit] : []] },
          skillDependencies: { retrieveHelp: async () => [hit] },
          resolveThread: async () => null,
          appendTurn: vi.fn(),
          callModel: async ({ messages, modelPolicy, verifySources }) => {
            await verifySources();
            await gateway.complete(messages, modelPolicy);
            return { kind: 'grounded_markdown', content: '回答。\n\n[1]' };
          },
        },
      );
      await expect(operation).rejects.toMatchObject({ code: 'AI_SKILL_SCOPE_STALE' });
      expect(provider).toHaveBeenCalledOnce();
      expect(quota.reconcile.mock.calls.map(([, tokens]) => tokens)).toEqual([stage === 'model' ? 0 : 12]);
      expect(quota.releaseReservation.mock.calls).toEqual(stage === 'model' ? [] : [[handle]]);
      expect(persistence.settleAiExecution).toHaveBeenCalledOnce();
      expect(persistence.settleAiExecution.mock.calls[0][0]).toMatchObject({
        status: 'failed',
        usage: { totalTokens: 12 },
        chargedTokens: 0,
        quotaSettlementStatus: ['deferred', 'offline'].includes(stage) ? 'deferred' : 'reconciled',
        errorCode: 'AI_SKILL_SCOPE_STALE',
      });
    },
  );

  it('帮助无命中仍调用模型，保留空来源且不返回误导告警或无效按钮', async () => {
    const callModel = vi.fn().mockResolvedValue({ kind: 'grounded_markdown', content: '你好！想了解轻笺的什么功能？' });
    const result = await executeAiSkill(
      { ...request(), input: { question: '你好' } },
      { user: { id: 'u-1', role: 'user' } },
      {
        resolveSkill: () => helpAnswer,
        assertDomainEnabled: vi.fn(),
        resolveContext: async () => resolvedContext('a'.repeat(64)),
        runExecution: async (_config, operation) => operation(),
        callModel,
        database: { query: vi.fn().mockResolvedValue([[]]) },
        skillDependencies: { retrieveHelp: async () => [] },
        resolveThread: async () => null,
        appendTurn: vi.fn(),
      },
    );
    expect(callModel).toHaveBeenCalledOnce();
    expect(callModel).toHaveBeenCalledWith(expect.objectContaining({ sources: [] }));
    expect(result).toMatchObject({
      status: 'completed',
      result: { content: '你好！想了解轻笺的什么功能？' },
      sources: [],
      coverage: { complete: false, warnings: [] },
      availableActions: [],
    });
  });

  it('页面已选定 Skill 后只执行该定义，并由一个根 Execution 包住准备与模型调用', async () => {
    const events = [];
    let insideExecution = false;
    const callModel = vi.fn().mockResolvedValue({ kind: 'grounded_markdown', content: '答案 [1]' });
    const skill = {
      id: 'help.answer',
      version: 1,
      domain: 'test',
      effect: 'read',
      modelPolicy: { maxTokens: 6000, temperature: 0.3 },
      validateInput: vi.fn((input) => input),
      prepare: vi.fn(async () => {
        expect(insideExecution).toBe(true);
        return {
          messages: [{ role: 'user', content: '证据' }],
          sources: [{ id: 's-1' }],
          coverage: { complete: true, warnings: [] },
        };
      }),
    };
    const runExecution = vi.fn(async (config, operation) => {
      events.push(['execution', config.skillId]);
      expect(config.billingPolicy).toBe('user');
      insideExecution = true;
      try {
        return await operation();
      } finally {
        insideExecution = false;
      }
    });
    const result = await executeAiSkill(
      request(),
      { user: { id: 'u-1', role: 'user' } },
      {
        resolveSkill: vi.fn(() => skill),
        assertDomainEnabled: vi.fn(),
        resolveContext: vi.fn().mockResolvedValue(resolvedContext('a'.repeat(64))),
        runExecution,
        callModel,
        modelPolicyOverrides: { maxTokens: 4200, timeoutMs: 150000, temperature: 0 },
      },
    );

    expect(events).toEqual([['execution', 'help.answer']]);
    const executionConfig = runExecution.mock.calls[0][0];
    expect(
      executionConfig.resolveResultOutcome({
        coverage: { warnings: ['image_recognition_fallback:file:private-id'] },
      }),
    ).toEqual({ status: 'partial', errorCode: 'IMAGE_RECOGNITION_FALLBACK' });
    expect(executionConfig.resolveResultOutcome({ coverage: { warnings: [] } })).toEqual({ status: 'success' });
    expect(executionConfig.resolveResultOutcome({ coverage: { complete: false, warnings: [] } })).toEqual({
      status: 'partial',
      errorCode: 'AI_SKILL_COVERAGE_PARTIAL',
    });
    expect(skill.prepare).toHaveBeenCalledTimes(1);
    expect(callModel).toHaveBeenCalledTimes(1);
    expect(callModel).toHaveBeenCalledWith(
      expect.objectContaining({ modelPolicy: { maxTokens: 4200, temperature: 0.3, timeoutMs: 150000 } }),
    );
    expect(result).toMatchObject({ status: 'completed', result: { content: '答案 [1]' } });
  });

  it('按校验后的操作输入解析模型输出预算并传给真实模型调用', async () => {
    const callModel = vi.fn().mockResolvedValue({ kind: 'grounded_markdown', content: '短结果' });
    const resolveModelPolicy = vi.fn(() => ({ maxTokens: 256, temperature: 0.2 }));
    const skill = {
      id: 'help.answer',
      version: 1,
      domain: 'test',
      effect: 'read',
      modelPolicy: { maxTokens: 8_192, temperature: 0.3 },
      resolveModelPolicy,
      validateInput: vi.fn((input) => ({ ...input, normalized: true })),
      prepare: vi.fn(async () => ({
        messages: [{ role: 'user', content: '证据' }],
        sources: [],
        coverage: { complete: true, warnings: [] },
      })),
    };

    await executeAiSkill(
      request(),
      { user: { id: 'u-1', role: 'user' } },
      {
        resolveSkill: () => skill,
        assertDomainEnabled: () => {},
        resolveContext: async () => resolvedContext('b'.repeat(64)),
        runExecution: async (_config, operation) => operation(),
        callModel,
      },
    );

    expect(resolveModelPolicy).toHaveBeenCalledWith({ question: '问题', normalized: true });
    expect(callModel).toHaveBeenCalledWith(
      expect.objectContaining({ modelPolicy: { maxTokens: 256, temperature: 0.2 } }),
    );
  });

  it('Context 或 prepare 失败也属于同一个可审计根 Execution', async () => {
    const failure = Object.assign(new Error('资源范围失效'), { code: 'AI_SKILL_SCOPE_STALE' });
    const operationSpy = vi.fn();
    const runExecution = vi.fn(async (_config, operation) => {
      operationSpy();
      return operation();
    });
    const skill = {
      id: 'help.answer',
      version: 1,
      domain: 'test',
      effect: 'read',
      validateInput: (input) => input,
      prepare: vi.fn(),
    };

    await expect(
      executeAiSkill(
        request(),
        { user: { id: 'u-1', role: 'user' } },
        {
          resolveSkill: () => skill,
          assertDomainEnabled: () => {},
          resolveContext: vi.fn().mockRejectedValue(failure),
          runExecution,
        },
      ),
    ).rejects.toBe(failure);

    expect(runExecution).toHaveBeenCalledOnce();
    expect(operationSpy).toHaveBeenCalledOnce();
    expect(skill.prepare).not.toHaveBeenCalled();
  });

  it('服务端内部积分任务可以让固定产物使用系统额度，公开请求仍无法声明该策略', async () => {
    let executionConfig;
    const skill = {
      id: 'help.answer',
      version: 1,
      domain: 'test',
      effect: 'read',
      validateInput: (input) => input,
      prepare: async () => ({
        result: { kind: 'grounded_markdown', content: '固定产物' },
        sources: [],
        coverage: { complete: true, warnings: [] },
        modelCalled: false,
      }),
    };
    await executeAiSkill(
      request(),
      { user: { id: 'u-1', role: 'user' } },
      {
        resolveSkill: () => skill,
        assertDomainEnabled: () => {},
        resolveContext: async () => resolvedContext('e'.repeat(64)),
        runExecution: async (config, operation) => {
          executionConfig = config;
          return operation();
        },
        executionConfigOverrides: { billingPolicy: 'system', systemId: 'toolbox_points' },
      },
    );
    expect(executionConfig).toMatchObject({ billingPolicy: 'system', systemId: 'toolbox_points' });
  });

  it('内部 Skill 拒绝公共调用，但可信 Worker 可按任务选择用户或系统计费', async () => {
    const runExecution = vi.fn(async (_config, operation) => operation());
    const skill = {
      id: 'help.answer',
      version: 1,
      domain: 'test',
      effect: 'read',
      internalOnly: true,
      allowedInternalCallers: ['toolbox_worker'],
      validateInput: (input) => input,
      prepare: async () => ({
        result: { kind: 'grounded_markdown', content: '内部产物' },
        sources: [],
        coverage: { complete: true, warnings: [] },
        modelCalled: false,
      }),
    };
    await expect(
      executeAiSkill(request(), { user: { id: 'u-1', role: 'user' } }, { resolveSkill: () => skill, runExecution }),
    ).rejects.toMatchObject({ code: 'AI_SKILL_INTERNAL_ONLY', status: 403 });
    expect(runExecution).not.toHaveBeenCalled();

    await expect(
      executeAiSkill(
        request(),
        { user: { id: 'u-1', role: 'user' } },
        {
          resolveSkill: () => skill,
          runExecution,
          executionConfigOverrides: { billingPolicy: 'system', systemId: 'toolbox_points' },
        },
      ),
    ).rejects.toMatchObject({ code: 'AI_SKILL_INTERNAL_ONLY', status: 403 });
    expect(runExecution).not.toHaveBeenCalled();

    await expect(
      executeAiSkill(
        request(),
        { user: { id: 'u-1', role: 'user' } },
        {
          resolveSkill: () => skill,
          assertDomainEnabled: () => {},
          resolveContext: async () => resolvedContext('f'.repeat(64)),
          runExecution,
          internalCaller: 'toolbox_worker',
          executionConfigOverrides: { billingPolicy: 'system', systemId: 'toolbox_points' },
        },
      ),
    ).resolves.toMatchObject({ result: { content: '内部产物' } });
    expect(runExecution).toHaveBeenCalledOnce();

    let userBillingConfig;
    await expect(
      executeAiSkill(
        request(),
        { user: { id: 'u-1', role: 'user' } },
        {
          resolveSkill: () => skill,
          assertDomainEnabled: () => {},
          resolveContext: async () => resolvedContext('f'.repeat(64)),
          runExecution: async (config, operation) => {
            userBillingConfig = config;
            return operation();
          },
          internalCaller: 'toolbox_worker',
        },
      ),
    ).resolves.toMatchObject({ result: { content: '内部产物' } });
    expect(userBillingConfig).toMatchObject({ billingPolicy: 'user', skillId: 'help.answer' });
  });

  it('Context-aware Skill 在根 Execution 内按服务端权威范围重编译调用计划', async () => {
    const configureExecution = vi.fn();
    const context = {
      ...resolvedContext('e'.repeat(64)),
      resourceRefs: Array.from({ length: 81 }, (_, index) => ({
        type: 'note',
        id: `n-${index + 1}`,
        version: 'v1',
      })),
    };
    const skill = {
      id: 'tag.analyze',
      version: 1,
      domain: 'tag',
      effect: 'read',
      modelPolicy: { maxTokens: 3_200, temperature: 0.1 },
      providerPlanPolicy: {
        contextAware: true,
        modelGenerationCalls: ({ resourceCount }) => Math.ceil(resourceCount / 40) + 1,
        outputRepairCalls: ({ resourceCount }) => Math.ceil(resourceCount / 40) + 1,
        maxCharsPerResource: 800,
        maxTotalEvidenceChars: 400_000,
      },
      validateInput: (input) => input,
      prepare: async () => ({
        result: { kind: 'grounded_markdown', content: '完成' },
        sources: [],
        coverage: { complete: true, warnings: [] },
        modelCalled: false,
      }),
    };

    const result = await executeAiSkill(
      { ...request(), skillId: 'tag.analyze', scope: { resourceRefs: [{ type: 'tag', id: 'tag-1' }] } },
      { user: { id: 'u-1', role: 'user' } },
      {
        resolveSkill: () => skill,
        assertDomainEnabled: () => {},
        resolveContext: async () => context,
        runExecution: async (_config, operation) => operation(),
        configureExecution,
      },
    );

    expect(configureExecution).toHaveBeenCalledWith(
      expect.objectContaining({
        maxUserProviderCalls: 4,
        maxPlatformProviderCalls: 4,
        providerPlan: expect.objectContaining({
          stages: {
            model_generation: { billingScope: 'user', maxCalls: 4 },
            output_repair: { billingScope: 'platform', maxCalls: 4 },
          },
        }),
      }),
    );
    expect(result.receipt.resourceCount).toBe(81);
  });

  it('Skill 可确定性返回结果而完全不调用模型', async () => {
    const callModel = vi.fn();
    const skill = {
      id: 'help.answer',
      version: 1,
      domain: 'test',
      effect: 'read',
      validateInput: (input) => input,
      prepare: async () => ({
        result: { kind: 'grounded_markdown', content: '没有可靠材料。' },
        sources: [],
        coverage: { complete: false, warnings: ['empty'] },
        modelCalled: false,
      }),
    };
    const result = await executeAiSkill(
      request(),
      { user: { id: 'u-1', role: 'user' } },
      {
        resolveSkill: () => skill,
        assertDomainEnabled: () => {},
        resolveContext: async () => resolvedContext('b'.repeat(64)),
        runExecution: async (_config, operation) => operation(),
        callModel,
      },
    );
    expect(callModel).not.toHaveBeenCalled();
    expect(result.receipt).toMatchObject({ modelCalled: false, writeCommitted: false });
  });

  it('结构化 Skill 可以替换模型适配器并在根 execution 内返回预览', async () => {
    const structured = vi.fn().mockResolvedValue({ kind: 'structured_draft', title: '任务', writeCommitted: false });
    const skill = {
      id: 'help.answer',
      version: 1,
      domain: 'test',
      effect: 'preview',
      modelPolicy: { maxTokens: 500, temperature: 0 },
      validateInput: (input) => input,
      prepare: async () => ({
        messages: [{ role: 'user', content: '生成草稿' }],
        sources: [],
        coverage: { complete: true, warnings: [] },
        callModel: structured,
        structuredTool: { name: 'submit' },
        validateArguments: (value) => value,
      }),
    };
    const result = await executeAiSkill(
      request(),
      { user: { id: 'u-1', role: 'user' } },
      {
        resolveSkill: () => skill,
        assertDomainEnabled: () => {},
        resolveContext: async () => resolvedContext('c'.repeat(64)),
        runExecution: async (_config, operation) => operation(),
      },
    );
    expect(structured).toHaveBeenCalledWith(expect.objectContaining({ structuredTool: { name: 'submit' } }));
    expect(result.status).toBe('preview_ready');
  });

  it('服务端记录真实 Skill 生命周期且范围拒绝不会被记成普通失败', async () => {
    const recordTelemetry = vi.fn().mockResolvedValue({ accepted: true });
    const skill = {
      id: 'help.answer',
      version: 1,
      domain: 'test',
      effect: 'read',
      validateInput: (input) => input,
      prepare: async () => ({ result: { kind: 'text', content: 'ok' }, modelCalled: false }),
    };
    await executeAiSkill(
      request(),
      { user: { id: 'u-1', role: 'user' } },
      {
        resolveSkill: () => skill,
        assertDomainEnabled: () => {},
        resolveContext: async () => resolvedContext('d'.repeat(64)),
        runExecution: async (_config, operation) => operation(),
        recordTelemetry,
      },
    );
    await Promise.resolve();
    expect(recordTelemetry.mock.calls.map(([, payload]) => payload.event)).toEqual([
      'ai_skill_started',
      'ai_skill_completed',
    ]);
    expect(recordTelemetry.mock.calls[1][1].dimensions).toMatchObject({
      skillId: 'help.answer',
      outcome: 'success',
      resourceCountBucket: '0',
    });

    recordTelemetry.mockClear();
    const rejected = Object.assign(new Error('scope'), { code: 'AI_SKILL_SCOPE_STALE' });
    await expect(
      executeAiSkill(
        request(),
        { user: { id: 'u-1', role: 'user' } },
        {
          resolveSkill: () => skill,
          assertDomainEnabled: () => {},
          resolveContext: async () => {
            throw rejected;
          },
          runExecution: async (_config, operation) => operation(),
          recordTelemetry,
        },
      ),
    ).rejects.toBe(rejected);
    await Promise.resolve();
    expect(recordTelemetry.mock.calls.map(([, payload]) => payload.event)).toEqual([
      'ai_skill_started',
      'ai_skill_scope_rejected',
    ]);
  });

  it('固定产物交付失败时根 Execution 退款，重试成功只结算最终可交付结果', async () => {
    const persistence = createExecutionPersistence();
    const quota = {
      reserve: mockReservation(
        { blocked: false, reserved: 5_000, reservationKey: 'daily-failed' },
        { blocked: false, reserved: 5_000, reservationKey: 'daily-ready' },
      ),
      reconcile: vi.fn().mockResolvedValue(true),
    };
    const provider = vi.fn().mockResolvedValue({
      content: '固定结果',
      usage: { promptTokens: 8, completionTokens: 2, totalTokens: 10 },
      usageStatus: 'reported',
    });
    const gateway = createAiGateway({ completeClient: provider, streamClient: vi.fn() });
    const callModel = async ({ messages, modelPolicy, trace }) => {
      const result = await gateway.complete(messages, { ...modelPolicy, trace });
      return { kind: 'grounded_markdown', content: result.content };
    };
    const skill = {
      id: 'help.answer',
      version: 1,
      domain: 'test',
      effect: 'read',
      modelPolicy: { maxTokens: 600, temperature: 0 },
      validateInput: (input) => input,
      prepare: async () => ({
        messages: [{ role: 'user', content: '生成固定结果' }],
        sources: [],
        coverage: { complete: true, warnings: [] },
      }),
    };
    const dependencies = {
      resolveSkill: () => skill,
      assertDomainEnabled: () => {},
      resolveContext: async () => resolvedContext('a'.repeat(64)),
      callModel,
      persistence,
      execution: { quota },
    };
    const leaseLost = Object.assign(new Error('租约已失效'), {
      code: 'DAILY_BRIEF_LEASE_LOST',
      status: 409,
    });

    await expect(
      executeAiSkill(
        request(),
        { user: { id: 'u-1', role: 'user' }, headers: {}, body: {} },
        {
          ...dependencies,
          commitValidatedResult: async () => {
            throw leaseLost;
          },
        },
      ),
    ).rejects.toBe(leaseLost);

    await expect(
      executeAiSkill(
        { ...request(), requestId: crypto.randomUUID() },
        { user: { id: 'u-1', role: 'user' }, headers: {}, body: {} },
        { ...dependencies, commitValidatedResult: vi.fn().mockResolvedValue(undefined) },
      ),
    ).resolves.toMatchObject({ status: 'completed', result: { content: '固定结果' } });

    expect(provider).toHaveBeenCalledTimes(2);
    expect(quota.reconcile.mock.calls.map(([, tokens]) => tokens)).toEqual([0, 10]);
    expect(persistence.settleAiExecution.mock.calls.map(([execution]) => execution.status)).toEqual([
      'failed',
      'success',
    ]);
    expect(persistence.settleAiExecution.mock.calls[0][0]).toMatchObject({
      errorCode: 'DAILY_BRIEF_LEASE_LOST',
      chargedTokens: 0,
      usage: { totalTokens: 10 },
    });
    expect(persistence.settleAiExecution.mock.calls[1][0]).toMatchObject({
      errorCode: null,
      chargedTokens: 10,
      usage: { totalTokens: 10 },
    });
  });
});
