import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { assistantGuide, createAssistantObserver, createAssistantWindow } from './assistantStatus';

const user = reactive({ id: 'owner', role: 'user' });
vi.mock('@/store/useUser', () => ({ default: () => user }));
vi.mock('@/utils/authStorage', () => ({ getAdminContextToken: () => '' }));

const view = (stateVersion: number) => ({
  requestId: 'Q1',
  taskId: 'task',
  taskVersion: 1,
  stateVersion,
  state: 'completed',
  result: { kind: 'answer', text: 'private' },
  usage: { held: 0, charged: 13, pending: false },
});
const event = (n: number) => 'id: ' + n + '\nevent: snapshot\ndata: ' + JSON.stringify(view(n)) + '\n\n';
const stream = (frames: string) =>
  new Response(frames, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
const display = vi.fn();
const { observe, stop } = createAssistantObserver(display);
beforeEach(() => {
  user.id = 'owner';
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  display.mockClear();
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

it.each(['重复候选', '空编号', '缺少候选', '非法类型', '空补充', '时间歧义'])(
  'N14 不恢复损坏的选材卡 %s',
  async (cause) => {
    const candidate = { id: 'one', type: cause === '非法类型' ? 'other' : 'note', title: '示例' };
    const pending = {
      kind: 'clarification',
      reason: cause === '时间歧义' ? 'time' : 'scope',
      pendingId: cause === '空编号' ? '' : 'p1',
      candidates: cause === '缺少候选' ? undefined : cause === '重复候选' ? [candidate, candidate] : [candidate],
      supplement: cause === '空补充' ? '   ' : '仅看标题',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ ...view(2), state: 'waiting', result: undefined, pending })),
    );
    await expect(observe('Q1')).rejects.toThrow('ASSISTANT_UNAVAILABLE');
    expect(display.mock.calls.flat().filter(Boolean)).toEqual([]);
  },
);

it('全量流忽略重复和倒序，跳号及超前游标按服务端权威版本恢复，只查看不重发', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(stream([7, 7, 6, 9].map(event).join('')))
    .mockResolvedValueOnce(Response.json(view(9)));
  vi.stubGlobal('fetch', fetcher);
  await observe('Q1', 'stream', 99);
  expect(display.mock.calls.map(([v]) => v?.stateVersion)).toEqual([undefined, 7, 9]);
  await observe('Q1');
  expect(display).toHaveBeenLastCalledWith(view(9));
  expect(fetcher).toHaveBeenCalledTimes(2);
  for (const [url, init] of fetcher.mock.calls) {
    expect(url).toMatch(/^\/api\/assistant\/status\?requestId=Q1/);
    expect(init.cache).toBe('no-store');
    expect(init.body).toBeUndefined();
  }
});
it('切号时先清空，同号同版本的旧响应迟到也不能恢复正文', async () => {
  const delayed = Promise.withResolvers<Response>();
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockReturnValueOnce(delayed.promise)
      .mockResolvedValueOnce(Response.json({ ...view(9), result: { kind: 'answer', text: 'new' } })),
  );
  const old = observe('Q1');
  user.id = 'other';
  expect(display).toHaveBeenLastCalledWith(null);
  await observe('Q1');
  delayed.resolve(Response.json(view(9)));
  await old;
  expect(
    display.mock.calls
      .flat()
      .filter(Boolean)
      .map((x) => x.result.text),
  ).toEqual(['new']);
  user.id = '';
  expect(display).toHaveBeenLastCalledWith(null);
});
it.each(['event: clear\ndata: {}\n\n', 'id: 8\nevent: snapshot\ndata: {', 'data: damaged\n\n'])(
  '撤权、损坏或截断清空旧结果 %#',
  async (bad) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(stream(event(7) + bad)));
    await expect(observe('Q1', 'stream')).rejects.toThrow('ASSISTANT_UNAVAILABLE');
    expect(display).toHaveBeenLastCalledWith(null);
  },
);
it('进入后台立即停止观察并清屏', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(view(2))));
  await observe('Q1');
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(display).toHaveBeenLastCalledWith(null);
});

it('D4 仅复用当前账号已核验的版本，切号清除窗口且忽略迟到内容', async () => {
  const output = vi.fn();
  const window = createAssistantWindow(output);
  let finish!: (r: Response) => void;
  const fetcher = vi.fn().mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal('fetch', fetcher);
  const loading = window.load();
  user.id = 'other';
  finish(
    Response.json({
      mode: 'request_approval',
      modeVersion: 1,
      memoryVersion: 1,
      topicVersion: 1,
      policyRevision: 1,
      memory: 'OWNER_ONLY',
      turns: [],
    }),
  );
  await loading;
  expect(JSON.stringify(output.mock.calls)).not.toContain('OWNER_ONLY');
  await expect(window.update({ action: 'delete' })).rejects.toThrow('ASSISTANT_UNAVAILABLE');
  expect(fetcher).toHaveBeenCalledOnce();
  window.close();
});
it('R7 当版本冲突时不重试，不使用缓存记忆或客户端提供的审批版本', async () => {
  const output = vi.fn();
  const window = createAssistantWindow(output);
  const meta = { policyRevision: 2, memoryVersion: 3, modeVersion: 9, topicVersion: 1 };
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ...meta, mode: 'auto_execute', memory: '样本', turns: [] }))
    .mockResolvedValueOnce(new Response('', { status: 409 }));
  vi.stubGlobal('fetch', fetcher);
  await window.load();
  await expect(window.update({ action: 'mode', mode: 'view_only' })).rejects.toThrow('ASSISTANT_CONFLICT');
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ ...meta, action: 'mode', mode: 'view_only' });
  expect(output).toHaveBeenLastCalledWith(null);
  expect(fetcher).toHaveBeenCalledTimes(2);
  window.close();
});

it.each([
  [{ kind: 'todo', evidence: { source: 0, quote: '我跟进交接' } }, true],
  [{ kind: 'todo', evidence: { source: 1, quote: '我跟进交接' } }, true],
  [{ kind: 'todo', evidence: { source: 11, quote: '我跟进交接' } }, false],
  [{ kind: 'todo', evidence: { source: 1, quote: ' ' } }, false],
  [{ kind: 'todo', evidence: { source: 1, quote: '我跟进交接', save: true } }, false],
  [
    {
      kind: 'todo',
      evidence: { source: 1, quote: '我跟进交接' },
      reminder: { local: '2027-01-01 10:00:00', offset: '+08:00', timezone: 'Asia/Singapore' },
    },
    false,
  ],
  ...[1, 0, 11].map(
    (n) =>
      [
        { kind: 'bookmark', url: 'https://example.org', saved: false, count: 1, similar: false, source: n },
        n === 1,
      ] as const,
  ),
])('仅展示含可核对出处且无附带操作的资料草稿 %j', async (item, valid) => {
  const pending = {
    kind: 'review',
    decisionId: 'decision',
    modeVersion: 1,
    reviewHash: 'b'.repeat(64),
    expiresAt: Date.now() + 60000,
    items: [{ id: 'a'.repeat(64), position: 1, title: '交接', selected: false, ...item }],
  };
  const value = {
    ...view(1),
    state: 'waiting',
    result: undefined,
    pending,
    usage: { held: 0, charged: 0, memberUses: 1, pending: false },
  };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(value)));
  if (valid) {
    await observe('Q1');
    expect(display).toHaveBeenLastCalledWith(expect.objectContaining({ pending }));
  } else {
    await expect(observe('Q1')).rejects.toThrow('ASSISTANT_UNAVAILABLE');
    expect(display).toHaveBeenLastCalledWith(null);
  }
});

it('E6 一项明确提醒可与本人给出的链接同卡，不把排期套在其他行或来源上', async () => {
  const timed = {
    id: 'a'.repeat(64),
    kind: 'todo',
    title: '打车',
    selected: false,
    reminder: { local: '2027-01-01 10:00:00', offset: '+08:00', timezone: 'Asia/Singapore' },
  };
  const link = {
    id: 'b'.repeat(64),
    kind: 'bookmark',
    title: '行程',
    selected: false,
    url: 'https://example.org',
    saved: false,
    count: 1,
    similar: false,
  };
  const read = (items: object[]) => {
    const pending = {
      kind: 'review',
      decisionId: 'decision',
      modeVersion: 1,
      reviewHash: 'c'.repeat(64),
      expiresAt: Date.now() + 60000,
      items: items.map((item, i) => ({ ...item, position: i + 1 })),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ ...view(1), state: 'waiting', result: undefined, pending })),
    );
    return observe('Q1');
  };
  await read([timed, link]);
  expect(display).toHaveBeenLastCalledWith(
    expect.objectContaining({
      pending: expect.objectContaining({
        items: [expect.objectContaining(timed), expect.objectContaining(link)],
      }),
    }),
  );
  for (const items of [
    [link, timed],
    [timed, { ...timed, id: link.id }],
    [timed, { ...link, source: 1 }],
  ]) {
    await expect(read(items)).rejects.toThrow('ASSISTANT_UNAVAILABLE');
    expect(display).toHaveBeenLastCalledWith(null);
  }
});

it('D6 指南只接受已审核的场景与入口配对，不接收自定义指令或重复场景', async () => {
  const sample = { key: 'today', entry: 'assistant', confirm: false };
  const fetcher = vi.fn().mockResolvedValue(
    Response.json({
      scenes: [
        { ...sample, prompt: 'untrusted', id: 'private' },
        { ...sample, key: 'extract' },
        { ...sample, key: 'extract' },
        { ...sample, key: 'title' },
        { ...sample, key: 'internal' },
      ],
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  expect(await assistantGuide(new AbortController().signal)).toEqual([sample]);
  expect(fetcher).toHaveBeenCalledWith(
    '/api/assistant/guide',
    expect.objectContaining({ method: 'GET', cache: 'no-store' }),
  );
});

it('批量截止日需重新选择，拒绝缺少时区、混入提醒或来源的预览', async () => {
  const row = {
    id: 'a'.repeat(64),
    position: 1,
    kind: 'todo',
    title: '排版',
    selected: false,
    dueAt: '2027-02-05 23:59:00',
    timezone: 'Asia/Singapore',
  };
  const review = {
    kind: 'review',
    decisionId: 'd',
    modeVersion: 1,
    reviewHash: 'a'.repeat(64),
    expiresAt: Date.now() + 60000,
    requireSelection: true,
    items: [row],
  };
  const read = (pending: object) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ ...view(1), result: undefined, state: 'waiting', pending })),
    );
    return observe('Q1');
  };
  await read(review);
  expect(display).toHaveBeenLastCalledWith(expect.objectContaining({ pending: review }));
  await expect(read({ ...review, requireSelection: undefined })).rejects.toThrow('ASSISTANT_UNAVAILABLE');
  for (const patch of [
    { timezone: '' },
    { dueAt: '2027-02-05 08:59:00' },
    { evidence: { source: 0, quote: '材料' } },
    { reminder: { local: row.dueAt, timezone: row.timezone, offset: '+08:00' } },
  ]) {
    await expect(read({ ...review, items: [{ ...row, ...patch }] })).rejects.toThrow('ASSISTANT_UNAVAILABLE');
    expect(display).toHaveBeenLastCalledWith(null);
  }
});
