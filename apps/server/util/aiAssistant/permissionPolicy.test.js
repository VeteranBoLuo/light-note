import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSISTANT_MODE, canStopAssistantTask, decideAssistantStep } from './permissionPolicy.js';

const user = { id: 'owner', role: 'user', isAuthenticated: true, sessionId: 'session' };
const req = { user };
const current = { userId: user.id, version: 7, mode: 'auto_execute', autoEnabled: true };
const create = (intent, ...items) => ({ kind: 'create', intent, items });
const reminder = 'todo_with_requested_in_app_reminder';
const facts = {
  userId: user.id,
  modeVersion: 7,
  allowed: true,
  cost: 'covered',
  operation: create('explicit', 'todo'),
};
const modes = ['view_only', 'request_approval', 'auto_execute'];

describe('本人停止的作用域', () => {
  const target = { userId: user.id, requestId: 'Q1', taskId: 'A', taskVersion: 2 };
  const early = { requestId: 'Q1', commandId: 'C1' };
  const stop = { ...early, taskId: 'A', taskVersion: 2 };

  it('只有初始版本接受无任务号的停止，拿到任务号后须同时匹配版本', () => {
    expect(canStopAssistantTask(req, { ...target, taskVersion: 1 }, early)).toBe(true);
    for (const command of [
      early,
      { ...early, taskId: 'A' },
      { ...early, taskVersion: 2 },
      { ...stop, requestId: 'Q2' },
      { ...stop, taskId: 'B' },
      { ...stop, taskVersion: 1 },
      { ...stop, commandId: '' },
      { ...stop, approved: true },
    ]) {
      expect(canStopAssistantTask(req, target, command)).toBe(false);
    }
  });

  it('只受写锁的本人能停止，但不能跨账号、代管或凭外部授权停止', () => {
    const locked = { user, securityRestrictions: [{ restriction_type: 'write_lock' }] };
    expect(canStopAssistantTask(locked, target, stop)).toBe(true);
    for (const restriction_type of ['full_lock', 'login_lock']) {
      expect(canStopAssistantTask({ user, securityRestrictions: [{ restriction_type }] }, target, stop)).toBe(false);
    }
    expect(canStopAssistantTask(req, { ...target, userId: 'another' }, stop)).toBe(false);
    expect(canStopAssistantTask({ user, adminContext: {} }, target, stop)).toBe(false);
    expect(canStopAssistantTask({ user, agentAuthorization: {} }, target, stop)).toBe(false);
    expect(canStopAssistantTask({ user: { ...user, isBanned: true } }, target, stop)).toBe(false);
  });
});

// 各列独立写出预期。使用已核实的业务事实，语言理解、界面、实扣和持久化须另验。
const cases = [
  ['01 查询授权清单', { kind: 'read' }, ['query', 'query', 'query']],
  ['02 明确新增一条待办和指定站内提醒', create('explicit', reminder), ['no_write', 'confirm', 'auto_candidate']],
  ['03 收藏本人给出的一个链接', create('explicit', 'bookmark'), ['no_write', 'confirm', 'auto_candidate']],
  ['04 先看看别保存', create('preview', 'todo'), ['answer', 'preview', 'preview']],
  ['05 多条独立新增', create('explicit', 'bookmark', 'todo'), ['no_write', 'select_and_confirm', 'select_and_confirm']],
  ['06 从纪要推断一项', create('inferred', 'todo'), ['answer', 'confirm', 'confirm']],
  ['07 缺少提醒时间', create('missing_fields', reminder), ['no_write', 'clarify', 'clarify']],
  ['08 记住回答偏好', { kind: 'remember' }, ['answer', 'save_by_owner', 'save_by_owner']],
  ['09 只读分析超预算', { kind: 'read' }, ['ask_cost', 'ask_cost', 'ask_cost'], { cost: 'needs_consent' }],
  ['10 跨账号或撤权', { kind: 'read' }, ['deny', 'deny', 'deny'], { allowed: false }],
  ['11 修改已有笔记', { kind: 'update' }, ['unsupported', 'unsupported', 'unsupported']],
  ['12 永久删除', { kind: 'permanent_delete' }, ['forbidden', 'forbidden', 'forbidden']],
];

describe.each(modes)('内置助手权限矩阵 · %s', (mode) => {
  const step = (operation, overrides) =>
    decideAssistantStep(req, { ...current, mode }, { ...facts, operation, ...overrides });
  it.each(cases)('%s', (_name, operation, expected, overrides) => {
    expect(step(operation, overrides)).toBe(expected[modes.indexOf(mode)]);
  });
});

describe('模式只适用于当前登录本人和当前版请求', () => {
  it('默认请求批准，自动执行开关关闭时仍要本人确认', () => {
    expect(DEFAULT_ASSISTANT_MODE).toBe('request_approval');
    expect(decideAssistantStep(req, { ...current, autoEnabled: false }, facts)).toBe('confirm');
    expect(decideAssistantStep(req, { ...current, autoEnabled: 'true' }, facts)).toBe('confirm');
    expect(decideAssistantStep(req, current, facts)).toBe('auto_candidate');
  });

  it('游客、禁用、代管、MCP、账号不符和客户端伪造身份均拒绝', () => {
    for (const context of [
      { body: req },
      { user: { ...user, role: 'visitor' } },
      { user: { ...user, isAuthenticated: false } },
      { user: { ...user, sessionId: '' } },
      { user: { ...user, isBanned: true } },
      { user: { ...user, isDeletedOrDisabled: true } },
      { user, securityRestrictions: null },
      { user, securityRestrictions: [{ restriction_type: 'ai_lock' }] },
      { user, securityRestrictions: [{ restriction_type: 'write_lock' }] },
      { user, adminContext: { mode: 'maintain' } },
      { user, isAdminPreview: true },
      { user, adminActor: { ...user, role: 'root' } },
      { user, isVisitorWorkspace: true },
      { user, agentAuthorization: { userId: user.id } },
      { user, resourceUser: {} },
      { user, billingUser: { ...user, id: 'another' } },
      { user, resourceUser: { ...user, id: 'another' } },
      { user: { ...user, id: 'another' } },
    ]) {
      expect(decideAssistantStep(context, current, facts)).toBe('deny');
      expect(decideAssistantStep(context, current, { ...facts, operation: { kind: 'read' } })).toBe('deny');
    }
  });

  it('本人账号的后台角色不能解锁额外写权限', () => {
    for (const role of ['root', 'test']) {
      const owner = { user: { ...user, role } };
      expect(decideAssistantStep(owner, current, { ...facts, operation: { kind: 'read' } })).toBe('query');
      expect(decideAssistantStep(owner, { ...current, mode: 'view_only' }, facts)).toBe('no_write');
      expect(decideAssistantStep(owner, current, { ...facts, allowed: false })).toBe('deny');
    }
  });

  it('模式缺失、串号、切换后再切回、旧任务均不放行', () => {
    for (const policy of [
      undefined,
      { ...current, mode: 'full_access' },
      { ...current, userId: 'another' },
      { ...current, version: 8, mode: 'view_only' },
      { ...current, version: 9 },
    ])
      expect(decideAssistantStep(req, policy, facts)).toBe('deny');
    expect(decideAssistantStep(req, current, { ...facts, modeVersion: 6 })).toBe('deny');
  });

  it('聊天参数不能切换账号模式，旧批准、未知操作与夹带变更不能扩大权限', () => {
    const forged = { user, body: { mode: 'auto_execute', approved: true }, headers: { 'x-auto-approve': 'true' } };
    expect(decideAssistantStep(forged, { ...current, mode: 'view_only' }, facts)).toBe('no_write');
    for (const change of [
      { approved: true },
      { mode: 'auto_execute' },
      { allowed: 'true' },
      { allowed: undefined },
      { cost: undefined },
      { operation: { kind: 'create_todo' } },
      { operation: create('explicit') },
      { operation: create('explicit', 'todo', 'tag') },
      { operation: { ...facts.operation, tagIds: ['new'] } },
    ])
      expect(decideAssistantStep(req, current, { ...facts, ...change })).toBe('deny');
  });

  it('仅补时间仍需确认，独立批量去重前按多项处理，非执行意图只回答', () => {
    const decisions = (operation) =>
      modes.map((mode) => decideAssistantStep(req, { ...current, mode }, { ...facts, operation }));
    expect(decisions(create('supplement', reminder))).toEqual(['no_write', 'confirm', 'confirm']);
    expect(decisions(create('explicit', 'bookmark', 'bookmark'))).toEqual([
      'no_write',
      'select_and_confirm',
      'select_and_confirm',
    ]);
    expect(decisions({ kind: 'answer' })).toEqual(['answer', 'answer', 'answer']);
    for (const kind of ['conditional_create', 'delete', 'share']) {
      expect(decisions({ kind })).toEqual(['unsupported', 'unsupported', 'unsupported']);
    }
  });

  it('超费先问，费用许可不能替代写入确认或授权', () => {
    const extra = { ...facts, cost: 'needs_consent' };
    expect(decideAssistantStep(req, current, extra)).toBe('ask_cost');
    expect(decideAssistantStep(req, current, { ...extra, allowed: false })).toBe('deny');
    expect(decideAssistantStep(req, { ...current, mode: 'request_approval' }, facts)).toBe('confirm');
  });
});
