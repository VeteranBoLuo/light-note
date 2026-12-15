import { it, expect, vi } from 'vitest';
const request = vi.hoisted(() => vi.fn());
vi.mock('@/http/request', () => ({ default: request }));
import { streamTranslation, streamTranslationWithReconnect } from './translationStream';
function response(parts: string[]) {
  const encoder = new TextEncoder();
  request.mockResolvedValue({
    data: new ReadableStream({
      start(controller) {
        // Split UTF-8 even inside Chinese characters and SSE frame delimiters.
        for (const part of parts) for (const byte of encoder.encode(part)) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    }),
  });
}
it('decodes split streamed text and returns the final persisted artifact', async () => {
  response([
    'event: start\ndata: {"jobId":"job"}\n\n',
    'event: snapshot\ndata: {"original":"Hello","content":"你好"}\n\n',
    'event: complete\ndata: {"id":"artifact","content":"你好"}\n\n',
  ]);
  const onStart = vi.fn(),
    onSnapshot = vi.fn();
  const result = await streamTranslation(
    { quoteId: 'q', clientRequestId: 'r' },
    { signal: new AbortController().signal, onStart, onSnapshot },
  );
  expect(onStart).toHaveBeenCalledWith('job');
  expect(onSnapshot).toHaveBeenCalledWith({ original: 'Hello', content: '你好' });
  expect(result.id).toBe('artifact');
});
it('distinguishes a definitive failure from a lost completion response', async () => {
  const input = { quoteId: 'q', clientRequestId: 'r' },
    handlers = { signal: new AbortController().signal, onStart: vi.fn(), onSnapshot: vi.fn() };
  response(['event: error\ndata: {"code":"AI_TRANSLATION_OUTPUT_INVALID","status":502,"definitive":true}\n\n']);
  await expect(streamTranslation(input, handlers)).rejects.toMatchObject({ definitive: true });
  response(['event: start\ndata: {"jobId":"job"}\n\n']);
  await expect(streamTranslation(input, handlers)).rejects.toMatchObject({ code: 'TRANSLATION_STREAM_UNKNOWN' });
});

it('reconstructs deltas and resets on repaired snapshots, including surrogate pairs', async () => {
  const encode = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  response([
    encode('snapshot', { original: 'source', content: '你😀' }),
    encode('delta', { offset: 3, content: '好' }),
    encode('snapshot', { content: '修复' }),
    encode('delta', { offset: 2, content: '完成' }),
    encode('complete', { id: 'artifact', content: '修复完成' }),
  ]);
  const onSnapshot = vi.fn();
  await streamTranslation(
    { quoteId: 'q', clientRequestId: 'r' },
    {
      signal: new AbortController().signal,
      onStart: vi.fn(),
      onSnapshot,
    },
  );
  expect(onSnapshot.mock.calls.map(([update]) => update.content)).toEqual(['你😀', '你😀好', '修复', '修复完成']);
  expect(request.mock.lastCall?.[0].data).toEqual({ quoteId: 'q', clientRequestId: 'r', streamVersion: 2 });
});

it('a mismatched delta is an uncertain connection failure, not permission to create another job', async () => {
  response(['event: delta\ndata: {"offset":5,"content":"lost"}\n\n']);
  await expect(
    streamTranslation(
      { quoteId: 'q', clientRequestId: 'r' },
      {
        signal: new AbortController().signal,
        onStart: vi.fn(),
        onSnapshot: vi.fn(),
      },
    ),
  ).rejects.toMatchObject({ code: 'TRANSLATION_STREAM_UNKNOWN' });
});

it('HTTP route rejection unlocks editing, but timeouts and server errors remain uncertain', async () => {
  const input = { quoteId: 'q', clientRequestId: 'r' };
  const handlers = { signal: new AbortController().signal, onStart: vi.fn(), onSnapshot: vi.fn() };
  request.mockRejectedValueOnce({ response: { status: 404 }, code: 'ERR_BAD_REQUEST' });
  await expect(streamTranslation(input, handlers)).rejects.toMatchObject({
    code: 'TRANSLATION_STREAM_UNAVAILABLE',
    definitive: true,
  });
  for (const status of [408, 500, 502, 503]) {
    request.mockRejectedValueOnce({ status });
    await expect(streamTranslation(input, handlers)).rejects.not.toHaveProperty('definitive');
  }
});

it('delivers the final result even when the transport never sends EOF', async () => {
  const close = vi.fn();
  request.mockResolvedValueOnce({ data: new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('event: complete\ndata: {"id":"a","content":"你好"}\n\n'));
    },
    cancel: close,
  }) });
  const result = await streamTranslation({ quoteId: 'q', clientRequestId: 'r' }, {
    signal: new AbortController().signal, onStart: vi.fn(), onSnapshot: vi.fn(),
  });
  expect(result.id).toBe('a');
  expect(close).toHaveBeenCalledOnce();
});

it('renews the idle deadline on heartbeats and leaves a silent job reconnectable', async () => {
  vi.useFakeTimers();
  try {
    let source!: ReadableStreamDefaultController<Uint8Array>;
    request.mockImplementationOnce(async ({ signal }) => ({ data: new ReadableStream({
      start(controller) {
        source = controller;
        signal.addEventListener('abort', () => controller.error(new Error('Transport lost')));
      },
    }) }));
    const caller = new AbortController();
    const read = streamTranslation({ quoteId: 'q', clientRequestId: 'r' }, {
      signal: caller.signal, onStart: vi.fn(), onSnapshot: vi.fn(),
    });
    const rejected = expect(read).rejects.not.toHaveProperty('definitive');
    await vi.advanceTimersByTimeAsync(30000);
    source.enqueue(new TextEncoder().encode('event: heartbeat\ndata: {}\n\n'));
    await vi.advanceTimersByTimeAsync(30000);
    expect(request.mock.lastCall?.[0].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(15000);
    await rejected;
    expect(caller.signal.aborted).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it('断流后沿用相同报价和请求标识取回原结果', async () => {
  vi.useFakeTimers();
  try {
    const input = { quoteId: 'original-quote', clientRequestId: 'original-request' };
    const start = vi.fn();
    request.mockRejectedValueOnce(new TypeError('connection reset'));
    response(['event: complete\ndata: {"id":"original-result","content":"你好"}\n\n']);
    const recovered = streamTranslationWithReconnect(input, {
      signal: new AbortController().signal, onStart: vi.fn(), onSnapshot: vi.fn(), onReconnect: start,
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect((await recovered).id).toBe('original-result');
    expect(start).toHaveBeenCalledOnce();
    expect(request.mock.calls.slice(-2).map(([config]) => config.data)).toEqual([
      { ...input, streamVersion: 2 }, { ...input, streamVersion: 2 },
    ]);
  } finally {
    vi.useRealTimers();
  }
});

it('服务端确认失败后停止自动重连', async () => {
  response(['event: error\ndata: {"code":"AI_PROVIDER_ERROR","definitive":true}\n\n']);
  const onReconnect = vi.fn();
  await expect(streamTranslationWithReconnect({ quoteId: 'q', clientRequestId: 'r' }, {
    signal: new AbortController().signal, onStart: vi.fn(), onSnapshot: vi.fn(), onReconnect,
  })).rejects.toMatchObject({ definitive: true });
  expect(onReconnect).not.toHaveBeenCalled();
});
