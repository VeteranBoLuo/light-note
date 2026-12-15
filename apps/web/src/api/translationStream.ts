import { withForegroundActivity } from '@/http/requestActivity';
import request, { type RequestOptions } from '@/http/request';
import type { ToolboxArtifact } from './toolbox';
export async function streamTranslation(
  input: { quoteId: string; clientRequestId: string },
  handlers: {
    signal: AbortSignal;
    onStart: (jobId: string) => void;
    onSnapshot: (update: { original?: string; content: string }) => void;
  },
): Promise<ToolboxArtifact> {
  // The server emits a heartbeat every second even before the first translated segment.
  // Abort only the local transport on silence; the caller can reconnect to the same job.
  const transport = new AbortController();
  const abort = () => transport.abort();
  const idleTimeoutMs = 45_000;
  let idleTimer = setTimeout(abort, idleTimeoutMs);
  handlers.signal.addEventListener('abort', abort, { once: true });
  if (handlers.signal.aborted) abort();
  return withForegroundActivity(async () => {
    const response = await request({
      url: '/api/toolbox/translation/stream',
      method: 'post',
      data: { ...input, streamVersion: 2 },
      adapter: 'fetch',
      responseType: 'stream',
      signal: transport.signal,
      timeout: 0,
      silent: true,
    } as RequestOptions).catch((failure) => {
      // A rejected HTTP request is different from losing a running SSE connection.
      // Keep ambiguous timeouts/server failures replayable with the same request ID.
      const status = Number(failure?.response?.status ?? failure?.status);
      if ([400, 401, 403, 404, 409, 413, 422, 429].includes(status)) {
        throw Object.assign(new Error('Translation request rejected'), {
          code: status === 404 ? 'TRANSLATION_STREAM_UNAVAILABLE' : failure?.response?.data?.data?.code || failure?.code,
          status,
          definitive: true,
        });
      }
      throw failure;
    });
    const reader = (response.data as ReadableStream<Uint8Array>)?.getReader?.();
    if (!reader) throw Object.assign(new Error('Stream unavailable'), { code: 'TRANSLATION_STREAM_UNKNOWN' });
    const decoder = new TextDecoder();
    let buffer = '',
      completed: ToolboxArtifact | undefined;
    let content = '';
    const frame = (value: string) => {
      const lines = value.split('\n');
      const event = lines
        .find((line) => line.startsWith('event:'))
        ?.slice(6)
        .trim();
      const data = lines
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      if (!data) return;
      const parsed = JSON.parse(data);
      if (event === 'start') handlers.onStart(parsed.jobId);
      if (event === 'snapshot') {
        if (typeof parsed.content !== 'string') throw new Error('Invalid translation snapshot');
        content = parsed.content;
        handlers.onSnapshot(parsed);
      }
      if (event === 'delta') {
        if (parsed.offset !== content.length || typeof parsed.content !== 'string') {
          throw Object.assign(new Error('Translation stream out of sync'), { code: 'TRANSLATION_STREAM_UNKNOWN' });
        }
        content += parsed.content;
        handlers.onSnapshot({ content });
      }
      if (event === 'complete') {
        if (!parsed.id || typeof parsed.content !== 'string') throw new Error('Invalid translation result');
        completed = parsed;
      }
      if (event === 'error')
        throw Object.assign(new Error(parsed.message), parsed, { definitive: parsed.definitive === true });
    };
    try {
      for (;;) {
        const { done, value } = await reader.read();
        clearTimeout(idleTimer);
        idleTimer = setTimeout(abort, idleTimeoutMs);
        buffer += decoder.decode(value, { stream: !done });
        let boundary;
        while ((boundary = buffer.indexOf('\n\n')) >= 0) {
          frame(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
        }
        if (completed || done) break;
      }
      if (buffer.trim()) frame(buffer);
      if (!completed) throw Object.assign(new Error('Stream interrupted'), { code: 'TRANSLATION_STREAM_UNKNOWN' });
      return completed;
    } finally {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }).finally(() => {
    clearTimeout(idleTimer);
    handlers.signal.removeEventListener('abort', abort);
  });
}

function waitForReconnect(delay: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    function finish() {
      clearTimeout(timer);
      window.removeEventListener('online', finish);
      signal.removeEventListener('abort', finish);
      if (signal.aborted) reject(new DOMException('Aborted', 'AbortError'));
      else resolve();
    }
    const timer = setTimeout(() => {
      if (navigator.onLine) finish();
      else window.addEventListener('online', finish, { once: true });
    }, delay);
    signal.addEventListener('abort', finish, { once: true });
    if (signal.aborted) finish();
  });
}

export async function streamTranslationWithReconnect(
  input: Parameters<typeof streamTranslation>[0],
  handlers: Parameters<typeof streamTranslation>[1] & { onReconnect: () => void },
) {
  const delays = [1000, 2000, 4000, 8000];
  for (let attempt = 0; ; attempt++) {
    try {
      return await streamTranslation(input, handlers);
    } catch (error) {
      if (handlers.signal.aborted || (error as { definitive?: boolean })?.definitive || attempt >= delays.length)
        throw error;
      handlers.onReconnect();
      await waitForReconnect(delays[attempt], handlers.signal);
    }
  }
}
