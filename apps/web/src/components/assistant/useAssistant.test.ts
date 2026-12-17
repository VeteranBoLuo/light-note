import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { effectScope, reactive } from 'vue';
import {
  assistantAvailable,
  selectMaterial,
  type AssistantSnapshot,
  type AssistantWindow,
} from '@/api/assistantStatus';
import { useAssistant, withExample } from './useAssistant';

const user = reactive({ id: 'owner', role: 'user', adminPreview: false });
vi.mock('@/store/useUser', () => ({ default: () => user }));
vi.mock('@/utils/authStorage', () => ({ getAdminContextToken: () => '' }));
const run = () => {
  const scope = effectScope();
  const ui = scope.run(() => useAssistant())!;
  return { scope, ui };
};
let session: ReturnType<typeof run>;
let state: AssistantWindow;
let status: AssistantSnapshot;
const requests: Array<{ url: string; body: any; signal: AbortSignal }> = [];
let intercept: ((url: string, body: any) => Promise<Response> | undefined) | undefined;
const question = '我需要一个例子';
const snapshot = (id: string, version = 1): AssistantSnapshot => ({
  taskId: 'task-' + id,
  requestId: id,
  stateVersion: version * 2,
  taskVersion: version,
  state: 'completed',
  result: { kind: 'answer', text: '一条回答' },
  usage: { charged: 3, held: 0, pending: false },
});
function finish(id: string, message = question) {
  status = snapshot(id);
  state.turns.push({
    taskId: status.taskId,
    requestId: id,
    stateVersion: status.stateVersion,
    taskVersion: 1,
    state: 'completed',
    seq: state.turns.length + 1,
    memoryVersion: null,
    modeVersion: state.modeVersion,
    topicVersion: 1,
    messages: [message],
  });
}
beforeEach(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  Object.assign(user, { id: 'owner', role: 'user', adminPreview: false });
  session = run();
  state = {
    mode: 'request_approval',
    effectiveMode: 'request_approval',
    policyRevision: 3,
    memory: null,
    modeVersion: 2,
    memoryVersion: 4,
    topicVersion: 1,
    before: null,
    turns: [],
  };
  requests.length = 0;
  intercept = undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const path = url.split('?')[0].split('/').at(-1)!;
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ url, body, signal: init.signal! });
      const mock = intercept?.(path, body);
      if (mock) return mock;
      if (path === 'window') return Response.json(state);
      if (path === 'turns') finish(body.requestId, body.text);
      if (path === 'stop') status = { ...snapshot(body.requestId), state: 'stopped', result: undefined };
      return Response.json(status);
    }),
  );
});
afterEach(() => {
  session.scope.stop();
  vi.unstubAllGlobals();
});
const commands = () => requests.map((r) => r.body).filter(Boolean);
it('记忆预览保留现有内容和本人完整原话，超限也不截断，切换范围即失效', async () => {
  const { ui } = session;
  state.memory = '保留旧偏好';
  const text = '希望以后都用' + '中文'.repeat(510);
  finish('test', text);
  state.turns[0].memoryVersion = state.memoryVersion;
  status.result = { kind: 'answer', text: '此处不是记忆正文', memoryPreviewVersion: state.memoryVersion };
  await ui.open();
  expect(ui.memoryPreview.value).toBe(state.memory + '\n' + text);
  expect(commands()).toEqual([]);
  ui.ignoreMemory.value = true;
  expect(ui.memoryPreview.value).toBeUndefined();
  ui.ignoreMemory.value = false;
  ui.newTopic.value = true;
  expect(ui.memoryPreview.value).toBeUndefined();
});
it.each(['stale', 'view', 'supplement', 'plain'])('记忆预览不使用过期或不对应的消息 %s', async (kind) => {
  finish('test', '帮我记住');
  if (kind === 'view') state.effectiveMode = 'view_only';
  if (kind === 'supplement') state.turns[0].messages.push('新补充');
  if (kind !== 'plain')
    status.result = { kind: 'answer', text: '提示', memoryPreviewVersion: kind === 'stale' ? 1 : 4 };
  await session.ui.open();
  expect(session.ui.memoryPreview.value).toBeUndefined();
});
it('问法只追加在原稿末尾，保留换行和空格，超限时不截断原稿或示例', () => {
  expect(withExample('', question)).toBe(question);
  expect(withExample('先核对  ', question)).toBe('先核对  \n' + question);
  expect(withExample('已换行\n', question)).toBe('已换行\n' + question);
  const draft = '字'.repeat(7999 - question.length);
  expect(withExample(draft, question)).toHaveLength(8000);
  expect(withExample(draft + '字', question)).toBeNull();
  expect(commands()).toEqual([]);
});

it('条件新增未受理时说明限制，原文可修改，不能自动重发或等待恢复', async () => {
  const { ui } = session;
  await ui.open();
  const text = '收藏两条书签，要么全存要么都不存';
  ui.text.value = text;
  intercept = (path) =>
    path === 'turns'
      ? Promise.resolve(Response.json({ code: 'ASSISTANT_INDEPENDENT_ONLY' }, { status: 400 }))
      : undefined;
  await ui.submit();
  expect(ui.text.value).toBe(text);
  expect(ui.error.value).toBe('independentOnly');
  expect(ui.unresolved.value).toBe('');
  expect(commands()).toHaveLength(1);
});
it('访客和代管不探测入口，普通账号只读资格，选材只传显式标识及试点版本', async () => {
  user.adminPreview = true;
  await expect(assistantAvailable(new AbortController().signal)).rejects.toThrow();
  user.adminPreview = false;
  user.role = 'visitor';
  await expect(assistantAvailable(new AbortController().signal)).rejects.toThrow();
  expect(requests).toEqual([]);
  user.role = 'user';
  const ref = { type: 'note' as const, id: 'my-note', revision: 4, version: '2026-12-15T12:01:02.000Z' };
  intercept = (path) => Promise.resolve(Response.json(path === 'entry' ? { available: true } : { title: 'A', ref }));
  expect(await assistantAvailable(new AbortController().signal)).toBe(true);
  const material = await selectMaterial(ref, 3, new AbortController().signal);
  expect(material.ref).toEqual(ref);
  expect(requests.map((r) => r.url)).toEqual(['/api/assistant/entry', '/api/assistant/material']);
  expect(commands()).toEqual([{ id: 'my-note', type: 'note', policyRevision: 3 }]);
  await expect(selectMaterial({ ...ref, id: 'other' }, 3, new AbortController().signal)).rejects.toThrow();
});
it('云文本选材拒绝时间戳版本，仅发送类型、标识和对象版本', async () => {
  const { ui } = session;
  await ui.open();
  const key = { type: 'file' as const, id: '123' };
  const ref = { ...key, version: '2026-12-12T00:00:00.000Z' };
  const pick = () => selectMaterial(key, 3, new AbortController().signal);
  intercept = (path) =>
    path === 'material' ? Promise.resolve(Response.json({ title: 'PRIVATE.md', ref })) : undefined;
  await expect(pick()).rejects.toThrow();
  ref.version = 'a'.repeat(64);
  ui.sources.value = [{ kind: 'material', ...(await pick()) }];
  ui.text.value = '收藏所选文件里的全部链接';
  await ui.submit();
  expect(commands().at(-1).resources).toEqual([ref]);
  expect(JSON.stringify(commands())).not.toContain('PRIVATE');
});

it('普通追问绑定最新回答，手选资料另起独立请求且不附标题，换模式不能沿用旧答案', async () => {
  const { ui } = session;
  finish('A');
  await ui.open();
  ui.text.value = question;
  await ui.submit();
  expect(commands()[0].window).toMatchObject({ intent: 'reply', replyTo: { taskId: 'task-A', taskVersion: 1 } });
  const ref = { type: 'note' as const, id: 'abc', version: '2026-12-10T10:20:30.000Z', revision: 6 };
  ui.sources.value = [{ kind: 'material', ref, title: 'PRIVATE' }];
  ui.text.value = question;
  await ui.submit();
  expect(commands()[1].window.intent).toBe('new');
  expect(commands()[1].resources).toEqual([ref]);
  expect(JSON.stringify(commands())).not.toContain('PRIVATE');
  expect(ui.sources.value).toHaveLength(0);
  ui.close();
  state.modeVersion++;
  await ui.open();
  expect(ui.replying.value).toBe(false);
});
it('收起后不停止、不重发，原请求完成后重新查询；试点变更清空旧选择和输入', async () => {
  const { ui } = session;
  let done!: (response: Response) => void;
  intercept = (path, body) => {
    if (path === 'turns') {
      finish(body.requestId);
      return new Promise((resolve) => {
        done = resolve;
      });
    }
  };
  await ui.open();
  ui.text.value = question;
  const running = ui.submit();
  await ui.submit();
  ui.close();
  expect(ui.windowData.value).toBeNull();
  expect(requests.at(-1)?.signal.aborted).toBe(false);
  done(Response.json(status));
  await running;
  await ui.open();
  expect(ui.current.value.result?.kind).toBe('answer');
  expect(commands()).toHaveLength(1);
  ui.text.value = '只保存到本窗口';
  ui.sources.value = [{ kind: 'list', id: 'A', title: '清单' }];
  ui.close();
  await ui.open();
  expect(ui.text.value).toBe('只保存到本窗口');
  state.policyRevision++;
  state.turns = [];
  ui.close();
  await ui.open();
  expect(ui.text.value).toBe('');
  expect(ui.sources.value).toEqual([]);
  expect(ui.current.value).toBeUndefined();
});
it('响应和首次查询都断线，恢复只查原号，禁止另发一笔', async () => {
  const { ui } = session;
  await ui.open();
  intercept = (path, body) => {
    if (path === 'turns') {
      finish(body.requestId);
      return Promise.reject(Error('lost'));
    }
    if (path === 'status') return Promise.reject(Error('offline'));
  };
  ui.text.value = question;
  await ui.submit();
  expect(ui.unresolved.value).toBe(status.requestId);
  await ui.submit();
  ui.close();
  intercept = undefined;
  await ui.open();
  expect(commands()).toHaveLength(1);
  expect(ui.text.value).toBe('');
  expect(ui.unresolved.value).toBe('');
  expect(requests.at(-1)?.url).toBe('/api/assistant/status?requestId=' + status.requestId + '&protocolVersion=2');
});
it('首包前本人停止仅使用原号和新命令号，晚到的回答不覆盖停止', async () => {
  const { ui } = session;
  await ui.open();
  let finishCall!: (r: Response) => void;
  intercept = (path) => {
    if (path === 'turns')
      return new Promise((resolve) => {
        finishCall = resolve;
      });
  };
  ui.text.value = question;
  const job = ui.submit();
  await ui.stop();
  expect(commands()[1]).toEqual({ requestId: commands()[0].requestId, commandId: expect.any(String) });
  finishCall(Response.json(snapshot(commands()[0].requestId)));
  await job;
  expect(ui.current.value?.result).toBeUndefined();
  expect(ui.pendingText.value).toBe('');
  expect(ui.sending.value).toBe(false);
});
it.each([true, false])('同名材料须明确选择，补充使用原任务凭证，不能携带新授权，已点选 %s', async (picked) => {
  const { ui } = session;
  finish('A');
  const item = { type: 'note' as const, id: 'abc' };
  status = {
    ...status,
    state: 'waiting',
    result: undefined,
    pending: { kind: 'clarification', pendingId: 'p1', reason: 'scope', candidates: [{ ...item, title: '纪要' }] },
  };
  await ui.open();
  ui.text.value = '选第一项';
  ui.beginSupplement(picked ? item : undefined);
  expect(ui.canExtract.value).toBe(false);
  await ui.submit();
  expect(commands()).toEqual([
    {
      requestId: 'A',
      taskId: 'task-A',
      taskVersion: 1,
      action: 'clarify',
      text: '选第一项',
      pendingId: 'p1',
      commandId: expect.any(String),
    },
  ]);
});
it.each([
  ['我选择第 1 项', undefined, true],
  ['I choose item 1', undefined, true],
  ['我选择第 1 项', '以最新交期为准，给我摘要', false],
  ['I choose item 1', 'I changed my mind. Only show the title.', false],
])('自动点选文案与本人另写的补充分开发送 %#', async (label, edit, only) => {
  const { ui } = session;
  finish('A');
  const item = { type: 'note' as const, id: 'abc' };
  status = {
    ...status,
    state: 'waiting',
    result: undefined,
    pending: { kind: 'clarification', pendingId: 'p1', reason: 'scope', candidates: [{ ...item, title: '纪要' }] },
  };
  await ui.open();
  ui.beginSupplement(item, label);
  if (edit) ui.text.value = edit;
  await ui.submit();
  const [sent] = commands();
  expect(sent.text).toBe(edit);
  expect(sent.selection).toEqual(only ? item : undefined);
  expect(sent.position).toBe(only ? 1 : undefined);
  expect(sent.allowContent).toBeUndefined();
  expect(sent.supportsAutomatic).toBeUndefined();
});

it.each(['原样', '编辑再改回'])('跨端恢复补充后仅原样点选可确认，%s', async (mode) => {
  const { ui } = session;
  finish('A');
  const item = { type: 'note' as const, id: 'abc' };
  const supplement = '换一份看标题';
  status = {
    ...status,
    state: 'waiting',
    result: undefined,
    pending: {
      kind: 'clarification',
      pendingId: 'p2',
      reason: 'scope',
      supplement,
      candidates: [{ ...item, title: '纪要' }],
    },
  };
  await ui.open();
  expect(ui.current.value?.pending).toMatchObject({ supplement });
  const label = '我选择第 1 项';
  ui.beginSupplement(item, label);
  if (mode === '编辑再改回') {
    ui.text.value = '新的指令';
    ui.text.value = label;
  }
  await ui.submit(mode === '原样' ? 'read' : undefined);
  const [sent] = commands();
  if (mode === '原样') {
    expect(sent.allowContent).toBe(true);
    expect(sent).toMatchObject({ pendingId: 'p2', selection: item, position: 1, confirmSupplement: true });
    expect(sent.text).toBeUndefined();
  } else {
    expect(sent.text).toBe(label);
    expect(sent.selection).toBeUndefined();
    expect(sent.confirmSupplement).toBeUndefined();
  }
});

it.each(['同意', '关闭重开', '改内容', '忽略记忆', '丢失执行回包', '丢失询价回包', '非法单位'])(
  '专项费用仅确认本轮有效报价，%s',
  async (change) => {
    const { ui } = session;
    const quote = { unit: change === '非法单位' ? 'other' : 'tokens', limit: 30000, ref: 'a'.repeat(64) };
    intercept = (path, body) => {
      if (path !== 'turns') return;
      if (!body.extractionApproval) {
        if (change === '丢失询价回包') return Promise.reject(Error('offline'));
        return Promise.resolve(Response.json({ code: 'ASSISTANT_EXTRACTION_CONFIRM', quote }, { status: 409 }));
      }
      if (change === '丢失执行回包') {
        finish(body.requestId, body.text);
        return Promise.reject(Error('offline'));
      }
    };
    await ui.open();
    ui.text.value = question;
    const offer = await ui.submit('extractTodos');
    expect(commands()).toHaveLength(1);
    expect(commands()[0]).toMatchObject({ extractTodos: true, text: question });
    expect(commands()[0].extractionApproval).toBeUndefined();
    if (change === '非法单位' || change === '丢失询价回包') {
      expect(offer).toBeUndefined();
      expect(ui.text.value).toBe(question);
      expect(ui.unresolved.value).toBeFalsy();
      return;
    }
    if (!offer) throw Error('missing quote');
    expect(offer.quote).toEqual(quote);
    if (change === '关闭重开') {
      ui.close();
      await ui.open();
    }
    if (change === '改内容') ui.text.value += '明天';
    if (change === '忽略记忆') ui.ignoreMemory.value = true;
    await offer.start();
    await offer.start();
    if (change === '同意' || change === '丢失执行回包') {
      expect(commands()).toHaveLength(2);
      expect(commands()[1]).toEqual({ ...commands()[0], extractionApproval: quote });
      expect(ui.current.value?.state).toBe('completed');
      expect(ui.unresolved.value).toBeFalsy();
    } else expect(commands()).toHaveLength(1);
  },
);

it.each(['version', 'pending', 'removed'])('重开窗口后不把旧选择带到已变化的任务 %s', async (change) => {
  const { ui } = session;
  finish('A');
  const item = { type: 'note' as const, id: 'abc' };
  status = {
    ...status,
    state: 'waiting',
    result: undefined,
    pending: { kind: 'clarification', pendingId: 'p1', reason: 'scope', candidates: [{ ...item, title: '纪要' }] },
  };
  await ui.open();
  ui.beginSupplement(item, '我选择第 1 项');
  ui.close();
  await ui.open();
  expect(ui.selection.value).toEqual(item);
  ui.close();
  if (change === 'version') status.taskVersion++;
  if (change === 'pending') status.pending!.pendingId = 'p2';
  if (change === 'removed') state.turns = [];
  await ui.open();
  expect(ui.supplement.value).toBe(false);
  expect(ui.selection.value).toBeUndefined();
  expect(ui.text.value).toBe('');
  await ui.submit();
  expect(commands()).toHaveLength(0);
});
it('翻到前一页时发现另一端删除了记忆，丢弃旧快照并重新读取首屏', async () => {
  const { ui } = session;
  state.before = 10;
  state.memory = '旧记忆';
  finish('old', '用过这份记忆的原话');
  await ui.open();
  state.memory = null;
  state.memoryVersion++;
  state.before = null;
  state.turns = [];
  await ui.refresh('', true);
  expect(requests.slice(-2).map((r) => r.url)).toEqual(['/api/assistant/window?before=10', '/api/assistant/window']);
  expect(ui.turns.value).toHaveLength(0);
  expect(ui.snapshots.value).toEqual({});
});
it.each([
  [429, { data: { code: 'AI_ACTION_RATE_LIMITED' } }, 'quota'],
  [409, { code: 'ASSISTANT_TODO_INCOMPLETE' }, 'incomplete'],
  [409, { code: 'ASSISTANT_TODO_SCOPE' }, 'todoScope'],
  [409, { code: 'ASSISTANT_MATERIAL_STEP' }, 'invalidMaterialStep'],
  [409, { code: 'ASSISTANT_MATERIAL_STALE' }, 'materialStale'],
  [503, { code: 'ASSISTANT_INVALID_RESULT' }, 'invalidResult'],
] as const)('明确返回 %s 时保留用户输入，不进入未知回执状态', async (code, data, expected) => {
  const { ui } = session;
  await ui.open();
  intercept = (path) => (path === 'turns' ? Promise.resolve(Response.json(data, { status: code })) : undefined);
  ui.text.value = question;
  await ui.submit();
  expect(ui.error.value).toBe(expected);
  expect(ui.text.value).toBe(question);
  expect(ui.unresolved.value).toBe('');
  expect(commands()).toHaveLength(1);
});
it('过期账号不保留旧回答或记忆', async () => {
  const { ui } = session;
  state.memory = '偏好';
  finish('A');
  await ui.open();
  expect(ui.current.value.result?.kind).toBe('answer');
  intercept = () => Promise.resolve(new Response('', { status: 404 }));
  await ui.refresh();
  expect(ui.error.value).toBe('denied');
  expect(ui.windowData.value).toBeNull();
  expect(ui.turns.value).toEqual([]);
  expect(ui.snapshots.value).toEqual({});
});

const idA = 'a'.repeat(64);
const idB = 'b'.repeat(64);
function showReview() {
  finish('card');
  const card = {
    kind: 'review' as const,
    decisionId: 'decision-A',
    reviewHash: 'c'.repeat(64),
    modeVersion: state.modeVersion,
    expiresAt: Date.now() + 900000,
    items: [
      {
        kind: 'bookmark' as const,
        id: idA,
        position: 1,
        title: '书签 A',
        url: 'https://example.org/a',
        saved: false,
        count: 1,
        similar: false,
        selected: false as const,
      },
      { kind: 'todo' as const, position: 2, id: idB, title: '取快递', selected: false as const },
    ],
  };
  status = { ...status, state: 'waiting', pending: card, result: undefined };
  state.turns[0].state = 'waiting';
  return card;
}
it('超限时不能把截短的消息、记忆或改稿发出去，缩短后完整发送末尾限制', async () => {
  const { ui } = session;
  const card = showReview();
  await ui.open();
  const end = '先别保存';
  const message = '字'.repeat(8000) + end;
  ui.text.value = message;
  await ui.submit();
  await ui.setPreference({ action: 'save', confirmed: true, text: '字'.repeat(999) + '🎯' });
  await ui.decide({ action: 'revise', itemId: idB, title: '字'.repeat(201) }, card.decisionId);
  await ui.decide({ action: 'revise', instruction: '字'.repeat(256) + end }, card.decisionId);
  expect(ui.text.value).toBe(message);
  expect(commands()).toEqual([]);
  expect(ui.card.value?.decisionId).toBe(card.decisionId);
  ui.text.value = message.slice(end.length);
  await ui.submit();
  expect(commands()).toMatchObject([{ text: message.slice(end.length) }]);
});

it('精简仅限当前卡中正在编辑的原始标题，点击一次授权，只发该条标识和个人额度上限', async () => {
  const { ui } = session;
  const card = showReview();
  const edited = { ...card, items: card.items.map((i) => ({ ...i, shortenLimit: 2048 as const })) };
  status = { ...status, pending: edited };
  await ui.open();
  const request = { action: 'revise_ai' as const, itemId: idA, personalTokenLimit: 2048 as const };
  await ui.decide(request, card.decisionId);
  ui.reviewForm.value = { selected: [], editing: idA, title: '正在手写的标题' };
  await ui.decide(request, card.decisionId);
  ui.reviewForm.value.title = card.items[0].title;
  await ui.decide({ ...request, itemId: idB }, card.decisionId);
  expect(commands()).toEqual([]);
  intercept = (path) => {
    if (path !== 'respond') return;
    status = {
      ...status,
      taskVersion: 2,
      stateVersion: 4,
      pending: {
        ...edited,
        requireSelection: true,
        decisionId: 'new-A',
        reviewHash: 'e'.repeat(64),
        items: edited.items.map((i, index) => ({
          ...i,
          id: (index ? 'e' : 'f').repeat(64),
          ...(index ? {} : { beforeTitle: i.title, title: '精简标题' }),
        })),
      },
    };
    return Promise.reject(Error('lost'));
  };
  await Promise.all([ui.decide(request, card.decisionId), ui.decide(request, card.decisionId)]);
  expect(commands()).toEqual([
    {
      ...request,
      taskId: 'task-card',
      taskVersion: 1,
      protocolVersion: 2,
      commandId: expect.any(String),
      requestId: 'card',
      decisionId: card.decisionId,
      reviewHash: card.reviewHash,
    },
  ]);
  expect(ui.unresolved.value).toBe('');
  expect(ui.reviewForm.value).toEqual({ selected: [], editing: '', title: '' });
  expect(ui.card.value?.items[0].beforeTitle).toBe(card.items[0].title);
});
it('只预览不能提交，主动选择后断线恢复空选项，旧卡与重复开启都无效', async () => {
  const { ui } = session;
  const card = showReview();
  status = { ...status, pending: { ...card, previewOnly: true } };
  await ui.open();
  const approve = { action: 'approve' as const, selectedIds: [idA] };
  const enable = { action: 'revise' as const, enableSelection: true as const };
  await ui.decide(approve, card.decisionId);
  expect(commands()).toEqual([]);
  const pending = {
    ...card,
    requireSelection: true as const,
    decisionId: 'decision-B',
    reviewHash: 'd'.repeat(64),
    items: card.items.map((item, index) => ({ ...item, id: (index ? 'e' : 'f').repeat(64) })),
  };
  intercept = (path) => {
    if (path !== 'respond') return;
    status = { ...status, pending, taskVersion: 2, stateVersion: 4 };
    return Promise.reject(Error('lost'));
  };
  await ui.decide(enable, card.decisionId);
  expect(ui.card.value).toEqual(pending);
  expect(ui.reviewForm.value.selected).toEqual([]);
  expect(ui.unresolved.value).toBe('');
  await ui.decide(enable, pending.decisionId);
  await ui.decide(approve, card.decisionId);
  await ui.decide(approve, pending.decisionId);
  expect(commands()).toMatchObject([{ ...enable, decisionId: card.decisionId, reviewHash: card.reviewHash }]);
  expect(commands()[0]).not.toHaveProperty('selectedIds');
});
it('卡片确认只发原版本和勾选项，连续点击只提交一次，丢包后只查原结果且保留未发输入', async () => {
  const { ui } = session;
  const card = showReview();
  await ui.open();
  expect(ui.reviewForm.value.selected).toEqual([]);
  ui.text.value = '接下来再问这个';
  ui.beginSupplement();
  expect(ui.supplement.value).toBe(false);
  const approve = { action: 'approve' as const, selectedIds: [idB] };
  await ui.decide({ ...approve, selectedIds: [] }, card.decisionId);
  await ui.decide({ ...approve, selectedIds: [idB, idB] }, card.decisionId);
  await ui.decide(approve, 'another-card');
  expect(commands()).toEqual([]);
  intercept = (path) => {
    if (path !== 'respond') return;
    status = {
      ...status,
      taskVersion: 2,
      stateVersion: 4,
      state: 'completed',
      pending: undefined,
      receipts: [{ id: idB, position: 2, kind: 'todo', status: 'created', resourceId: 'todo-ID' }],
    };
    Object.assign(state.turns[0], { taskVersion: 2, stateVersion: 4, state: 'completed' });
    return Promise.reject(Error('lost'));
  };
  await Promise.all([ui.decide(approve, card.decisionId), ui.decide(approve, card.decisionId)]);
  expect(commands()).toEqual([
    {
      ...approve,
      taskId: 'task-card',
      taskVersion: 1,
      requestId: 'card',
      commandId: expect.any(String),
      protocolVersion: 2,
      decisionId: card.decisionId,
      reviewHash: card.reviewHash,
    },
  ]);
  expect(ui.text.value).toBe('接下来再问这个');
  expect(ui.current.value.receipts).toEqual(status.receipts);
  expect(ui.card.value).toBeUndefined();
  expect(ui.unresolved.value).toBe('');
});
it('换卡、切后台和关闭都会清除旧勾选与编辑中的标题', async () => {
  const { ui } = session;
  const original = showReview();
  await ui.open();
  ui.reviewForm.value = { selected: [idA], editing: idA, title: '尚未提交' };
  status = {
    ...status,
    taskVersion: 2,
    stateVersion: 3,
    pending: { ...original, decisionId: 'decision-B', reviewHash: 'f'.repeat(64) },
  };
  await ui.inspect('card');
  expect(ui.reviewForm.value).toEqual({ selected: [], editing: '', title: '' });
  await ui.decide({ action: 'reject' }, original.decisionId);
  expect(commands()).toEqual([]);
  ui.reviewForm.value.selected.push(idB);
  ui.close();
  expect(ui.reviewForm.value.selected).toEqual([]);
  await ui.open();
  ui.reviewForm.value.selected.push(idB);
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(ui.reviewForm.value.selected).toEqual([]);
  expect(ui.card.value).toBeUndefined();
});
it.each(['expired', 'view_only', 'mode', 'invalid', 'preselected', 'hiddenImpact', 'duplicate', 'position'])(
  '卡片失效或端上不能完整展示时拒绝提交 %s',
  async (fault) => {
    const { ui } = session;
    const card = showReview();
    if (fault === 'expired') card.expiresAt = Date.now();
    if (fault === 'view_only') state.mode = 'view_only';
    if (fault === 'mode') state.modeVersion++;
    if (fault === 'invalid') Object.assign(card.items[0], { kind: 'unknown' });
    if (fault === 'preselected') Object.assign(card.items[1], { selected: true });
    if (fault === 'hiddenImpact') Object.assign(card.items[1], { tagIds: ['hidden'] });
    if (fault === 'duplicate') card.items[1].id = idA;
    if (fault === 'position') card.items[1].position = 1;
    await ui.open();
    await ui.decide({ action: 'approve', selectedIds: [idA] }, card.decisionId);
    expect(commands()).toEqual([]);
  },
);
it('S4 清单选择只修改本人指定的待办，换卡清空勾选，旧端决定不能提交', async () => {
  const { ui } = session;
  const card = showReview();
  await ui.open();
  ui.reviewForm.value.selected = [idB];
  const pick = { action: 'revise' as const, itemId: idB, listId: 'south' };
  await ui.decide({ ...pick, itemId: idA }, card.decisionId);
  await ui.decide({ ...pick, listId: '  ' }, card.decisionId);
  await ui.decide({ ...pick, listId: null }, card.decisionId);
  expect(commands()).toEqual([]);
  intercept = (path) => {
    if (path !== 'respond') return;
    status = {
      ...status,
      taskVersion: 2,
      stateVersion: 3,
      pending: {
        ...card,
        decisionId: 'decision-B',
        reviewHash: 'e'.repeat(64),
        requireSelection: true,
        items: card.items.map((i, index) =>
          index ? { ...i, id: 'f'.repeat(64), list: { id: 'south', name: '收件' } } : i,
        ),
      },
    };
    return Promise.resolve(Response.json(status));
  };
  await ui.decide(pick, card.decisionId);
  expect(ui.card.value?.items[1]).toMatchObject({ list: { id: 'south', name: '收件' } });
  expect(ui.reviewForm.value.selected).toEqual([]);
  await ui.decide({ action: 'approve', selectedIds: [idB] }, card.decisionId);
  await ui.decide({ action: 'approve', selectedIds: [idB] }, 'decision-B');
  expect(commands()).toEqual([
    expect.objectContaining({ ...pick, decisionId: card.decisionId, reviewHash: card.reviewHash }),
  ]);
});
it.each(['缺名称', '未换卡', '未知影响', '书签'])('S4 拒绝无法核对的清单卡 %s', async (fault) => {
  const card = showReview();
  const list = { id: 'south', name: fault === '缺名称' ? ' ' : '收件', ...(fault === '未知影响' && { write: true }) };
  Object.assign(card.items[fault === '书签' ? 0 : 1], { list });
  if (fault !== '未换卡') Object.assign(card, { requireSelection: true });
  await session.ui.open();
  expect(session.ui.card.value).toBeUndefined();
  await session.ui.decide({ action: 'approve', selectedIds: [idB] }, card.decisionId);
  expect(commands()).toEqual([]);
});
it('S4 待核实不重新规划或重新保存', async () => {
  const { ui } = session;
  showReview();
  state.turns[0].state = 'paused';
  status = { ...status, state: 'paused', pending: undefined, reconciling: true };
  await ui.open();
  expect(ui.current.value?.reconciling).toBe(true);
  ui.beginSupplement();
  expect(ui.supplement.value).toBe(false);
  await ui.resume();
  await ui.decide({ action: 'retry_save' }, 'decision-A');
  expect(commands()).toEqual([]);
});
it('已保存一项的暂停任务不能通过模型继续，也不能直接改选。继续只发送原决定', async () => {
  const { ui } = session;
  const card = showReview();
  state.turns[0].state = 'paused';
  status = {
    ...status,
    state: 'paused',
    pending: undefined,
    retry: { ...card, items: [card.items[1]] },
    receipts: [
      { id: idA, position: 1, kind: 'bookmark', status: 'created', resourceId: 'bookmark-id' },
      { id: idB, position: 2, kind: 'todo', status: 'pending' },
    ],
  };
  await ui.open();
  ui.beginSupplement();
  await ui.resume();
  await ui.decide({ action: 'approve', selectedIds: [idB] }, card.decisionId);
  expect(commands()).toEqual([]);
  await ui.decide({ action: 'retry_save' }, card.decisionId);
  expect(commands()).toEqual([
    {
      action: 'retry_save',
      taskId: 'task-card',
      taskVersion: 1,
      requestId: 'card',
      commandId: expect.any(String),
      protocolVersion: 2,
      decisionId: card.decisionId,
      reviewHash: card.reviewHash,
    },
  ]);
});

it('指定提醒已过时只允许改时间，不允许重试或只改标题，输入错误保留当前卡', async () => {
  const { ui } = session;
  const card = showReview();
  const reminder = { local: '2027-01-12 08:00:00', timezone: 'Asia/Singapore', offset: '+08:00' };
  state.turns[0].state = 'paused';
  status = {
    ...status,
    state: 'paused',
    pending: undefined,
    reason: 'reminder_past',
    retry: { ...card, items: [{ id: idB, position: 1, kind: 'todo', title: '打车', selected: false, reminder }] },
    receipts: [{ id: idB, position: 1, kind: 'todo', status: 'pending' }],
  };
  await ui.open();
  await ui.decide({ action: 'retry_save' }, card.decisionId);
  await ui.decide({ action: 'revise', itemId: idB, title: '打车去机场' }, card.decisionId);
  expect(commands()).toEqual([]);
  ui.reviewForm.value.newTime = '08:00';
  intercept = (path) =>
    path === 'respond'
      ? Promise.resolve(Response.json({ code: 'ASSISTANT_REMINDER_TIME' }, { status: 400 }))
      : undefined;
  await ui.decide({ action: 'revise', itemId: idB, reminderQuote: '08:00' }, card.decisionId);
  expect(ui.error.value).toBe('invalidReminder');
  expect(ui.card.value?.decisionId).toBe(card.decisionId);
  expect(ui.reviewForm.value.newTime).toBe('08:00');
  expect(commands()).toMatchObject([{ action: 'revise', itemId: idB, reminderQuote: '08:00' }]);
});

it.each([{}, { local: '2027-01-12 08:00:00', timezone: 'Asia/Singapore', offset: '+08:00', channel: 'email' }])(
  '不能完整展示提醒时间或包含未知通知渠道时不允许确认',
  async (reminder) => {
    const { ui } = session;
    const card = showReview();
    card.items.splice(0, 1);
    Object.assign(card.items[0], { position: 1, reminder });
    await ui.open();
    await ui.decide({ action: 'approve', selectedIds: [idB] }, card.decisionId);
    expect(commands()).toEqual([]);
  },
);
it('只读提取不允许提交或隐式复用原材料作为下一轮上下文', async () => {
  const { ui } = session;
  finish('A', '提取我的待办');
  status.result = { kind: 'suggestions', items: [{ title: '跟进', source: 1, quote: '我负责跟进' }] };
  await ui.open();
  expect(ui.replying.value).toBe(false);
  ui.text.value = question;
  await ui.submit();
  expect(commands()[0].window.intent).toBe('new');
  expect(JSON.stringify(commands())).not.toContain('我负责跟进');
});

it('只有确实展示自动档时才声明支持自动新增', async () => {
  const { ui } = session;
  Object.assign(state, { mode: 'auto_execute', effectiveMode: 'auto_execute', automaticAvailable: true });
  await ui.open();
  ui.text.value = '新增待办买牛奶';
  await ui.submit();
  expect(commands()[0].window.supportsAutomatic).toBe(true);
});

it('自动档内的批量卡仍须勾选并确认', async () => {
  const { ui } = session;
  const card = showReview();
  Object.assign(state, { mode: 'auto_execute', effectiveMode: 'auto_execute', automaticAvailable: true });
  await ui.open();
  expect(ui.card.value?.decisionId).toBe(card.decisionId);
  expect(commands()).toHaveLength(0);
  await ui.decide({ action: 'approve', selectedIds: [idB] }, card.decisionId);
  expect(commands()[0]).toMatchObject({ action: 'approve', selectedIds: [idB] });
});

it.each(['view_only', undefined] as const)('实际权限为 %s 时不展示旧的可提交卡片', async (effectiveMode) => {
  const { ui } = session;
  const card = showReview();
  state.effectiveMode = effectiveMode;
  await ui.open();
  expect(ui.card.value).toBeUndefined();
  await ui.decide({ action: 'approve', selectedIds: [idB] }, card.decisionId);
  expect(commands()).toEqual([]);
});

it('回复草稿和普通输入分开，出错能修改，澄清响应丢失只查原任务，新目标不能代选保存', async () => {
  const { ui } = session;
  const card = showReview();
  await ui.open();
  ui.text.value = '普通输入';
  ui.reviewForm.value.selected = [idA];
  ui.reviewForm.value.instruction = '全选并保存';
  intercept = (path) =>
    path === 'respond'
      ? Promise.resolve(Response.json({ code: 'ASSISTANT_DRAFT_INSTRUCTION' }, { status: 400 }))
      : undefined;
  await ui.decide({ action: 'revise', instruction: '全选并保存' }, card.decisionId);
  expect(ui.error.value).toBe('invalidInstruction');
  expect(ui.reviewForm.value).toMatchObject({ selected: [idA], instruction: '全选并保存' });
  ui.reviewForm.value.instruction = '去掉第一条';
  const first = 'd'.repeat(64);
  const second = 'e'.repeat(64);
  const pending = {
    ...card,
    requireSelection: true as const,
    decisionId: 'choice-1',
    reviewHash: 'f'.repeat(64),
    items: card.items.map((i, index) => ({ ...i, id: index ? second : first })),
    choice: { title: null, targetIds: [first, second] as [string, string] },
  };
  intercept = (path) => {
    if (path !== 'respond') return;
    status = { ...status, pending, taskVersion: 2, stateVersion: 4 };
    return Promise.reject(Error('lost'));
  };
  await ui.decide({ action: 'revise', instruction: '去掉第一条' }, card.decisionId);
  expect(ui.unresolved.value).toBe('');
  expect(ui.card.value).toEqual(pending);
  expect(ui.text.value).toBe('普通输入');
  expect(ui.reviewForm.value).toEqual({ selected: [], title: '', editing: '' });
  await ui.decide({ action: 'approve', selectedIds: [second] }, pending.decisionId);
  await ui.decide({ action: 'revise', targetId: idA }, pending.decisionId);
  await ui.decide({ action: 'revise', instruction: '去掉第二条' }, pending.decisionId);
  await ui.decide({ action: 'revise', itemId: second, title: 'x' }, pending.decisionId);
  expect(commands()).toHaveLength(2);
  intercept = undefined;
  await ui.decide({ action: 'revise', targetId: second }, pending.decisionId);
  expect(commands()[2]).toEqual({
    action: 'revise',
    targetId: second,
    commandId: expect.any(String),
    taskId: 'task-card',
    taskVersion: 2,
    requestId: 'card',
    protocolVersion: 2,
    decisionId: pending.decisionId,
    reviewHash: pending.reviewHash,
  });
});
it.each([
  { title: null, targetIds: [idA, idA] },
  { title: null, targetIds: [idA, 'f'.repeat(64)] },
  { targetIds: [idA, idB] },
  { title: '', targetIds: [idA, idB] },
])('澄清目标重复、越界、缺动作或空标题不允许当成普通确认卡 %j', async (choice) => {
  const { ui } = session;
  const card = showReview();
  status.pending = { ...card, requireSelection: true, choice } as typeof status.pending;
  await ui.open();
  expect(ui.card.value).toBeUndefined();
  expect(commands()).toHaveLength(0);
});

it('E6 确认后响应和首次查询均丢失，只能回查原号，不能猜测失败或重复提交', async () => {
  const { ui } = session;
  const card = showReview();
  await ui.open();
  const approval = { action: 'approve' as const, selectedIds: [idB] };
  intercept = (path) => {
    if (path === 'respond' || path === 'status') return Promise.reject(Error('lost'));
  };
  await ui.decide(approval, card.decisionId);
  expect(ui.unresolved.value).toBe('card');
  expect(ui.card.value).toBeUndefined();
  expect(ui.current.value?.receipts).toBeUndefined();
  await ui.decide(approval, card.decisionId);
  ui.close();
  await ui.open();
  expect(ui.unresolved.value).toBe('card');
  expect(commands()).toHaveLength(1);
  intercept = undefined;
  status = {
    ...status,
    taskVersion: 2,
    stateVersion: 4,
    state: 'completed',
    pending: undefined,
    receipts: [{ id: idB, position: 2, kind: 'todo', status: 'created', resourceId: 'todo-ID' }],
  };
  await ui.inspect('card');
  expect(ui.unresolved.value).toBe('');
  expect(ui.current.value?.receipts).toEqual(status.receipts);
  expect(commands()).toHaveLength(1);
});

it.each(['ask', 'unrelated', 'removed', 'changed'])(
  '单篇引用须明确点选，移除或换代后不能暗中沿用 %s',
  async (action) => {
    const { ui } = session;
    finish('A');
    const ref = { id: 'n1', type: 'note' as const, version: '2026-12-14T11:00:00.000Z', revision: 4 };
    status.result = {
      kind: 'materials',
      coverage: 'passages',
      more: false,
      unresolved: false,
      replySource: ref,
      items: [{ ...ref, title: 'PRIVATE', excerpt: 'SECRET', point: 'SUMMARY' }],
    };
    await ui.open();
    expect(ui.replying.value).toBe(false);
    expect(ui.replyNote.value?.title).toBe('PRIVATE');
    if (action !== 'unrelated') ui.sources.value = [ui.replyNote.value!];
    if (action === 'removed') ui.sources.value = [];
    if (action === 'changed') {
      ui.close();
      state.modeVersion++;
      await ui.open();
    }
    ui.text.value = question;
    await ui.submit();
    if (action === 'changed') {
      expect(commands()).toHaveLength(0);
      expect(ui.error.value).toBe('conflict');
      return;
    }
    const sent = commands()[0];
    if (action === 'ask') {
      expect(sent.window).toMatchObject({ intent: 'reply', replyTo: { taskId: 'task-A', taskVersion: 1 } });
      expect(sent.resources).toEqual([ref]);
    } else {
      expect(sent.window.intent).toBe('new');
      expect(sent.resources).toBeUndefined();
    }
    expect(JSON.stringify(sent)).not.toMatch(/PRIVATE|SECRET|SUMMARY/);
  },
);
