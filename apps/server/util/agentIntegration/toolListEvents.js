import { AsyncLocalStorage } from 'node:async_hooks';
import { DEFAULT_NEGOTIATED_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/server';
import { NotificationRealtimeEvents } from '../notificationRealtimeEvents.js';
import { requireAgentGrant } from './grants.js';

const channel = 'lightnote:mcp:tools-changed:v1';
const toolListChanges = new NotificationRealtimeEvents({
  channel,
  getRedis: async () => (await import('../redisClient.js')).default,
  logger: { error: () => console.error('[lightnote-mcp] code=AGENT_TOOL_EVENT_REDIS_UNAVAILABLE') },
});
const context = new AsyncLocalStorage();
const connections = new Map();
const MAX_STREAMS_PER_USER = 5;
const MAX_STREAMS = 500;
const HEARTBEAT_MS = 15_000;
let totalStreams = 0;

const catalogChannel = 'catalog:all';
export function signalCatalogChange() {
  toolListChanges.publish([catalogChannel]);
}

export function signalAgentGrantChange(grantId) {
  toolListChanges.publish([grantId]);
}

// The SDK owns framing and subscription IDs. Scope its event delivery to the
// authenticated grant, since the SDK's default bus broadcasts to all streams.
export const agentToolEventBus = {
  subscribe(listener) {
    const stream = context.getStore();
    if (!stream) throw new Error('Missing authenticated MCP subscription context');
    return stream.subscribe(() => listener({ kind: 'tools_list_changed' }));
  },
  // The catalog is fixed for the lifetime of an API process. Reconnecting
  // subscriptions receive a refresh signal after authorization is checked.
  publish() {},
};

export function isLegacyToolStream(req) {
  const version = req.get('MCP-Protocol-Version') || DEFAULT_NEGOTIATED_PROTOCOL_VERSION;
  return req.method === 'GET' && SUPPORTED_PROTOCOL_VERSIONS.includes(version) &&
    version >= '2025-03-26' && /\btext\/event-stream\b/i.test(req.get('Accept') || '') &&
    Boolean(req.accepts('text/event-stream'));
}

export function withAgentToolStream(req, res, serve) {
  if (res.destroyed) return;
  const { id: grantId, userId, expiresAt } = req.agentAuthorization;
  const count = connections.get(userId) || 0;
  if (count >= MAX_STREAMS_PER_USER || totalStreams >= MAX_STREAMS) return res.status(429).end();
  connections.set(userId, count + 1);
  totalStreams++;
  res.once('close', () => {
    totalStreams--;
    const remaining = connections.get(userId) - 1;
    if (remaining) connections.set(userId, remaining);
    else connections.delete(userId);
  });

  const authorization = req.get('Authorization');
  function subscribe(sendChange) {
    let sentRefresh = false;
    let closed = false;
    let checking = false;
    let pending = false;
    let expiryTimer;
    let retryTimer;

    async function checkGrant() {
      pending = true;
      if (checking || closed) return;
      checking = true;
      try {
        while (pending && !closed) {
          pending = false;
          await requireAgentGrant(authorization);
          if (closed || res.destroyed) return;
          // A fresh stream may follow a deployment with a different tool catalog.
          if (!sentRefresh) {
            sentRefresh = true;
            sendChange();
          }
        }
      } catch {
        res.destroy();
      } finally {
        checking = false;
      }
    }

    function connectBridge() {
      void toolListChanges.start().then((ready) => {
        if (closed) return;
        if (ready) void checkGrant();
        else retryTimer = setTimeout(connectBridge, 25_000).unref();
      });
    }

    function enforceExpiry() {
      const remaining = Date.parse(expiresAt) - Date.now();
      if (remaining <= 0) res.destroy();
      else expiryTimer = setTimeout(enforceExpiry, Math.min(remaining, 2_147_483_647)).unref();
    }

    const unsubscribe = toolListChanges.subscribe(grantId, checkGrant);
    const offCatalog = toolListChanges.subscribe(catalogChannel, () => {
      sentRefresh = false;
      void checkGrant();
    });
    const close = () => {
      if (closed) return;
      closed = true;
      offCatalog();
      unsubscribe();
      clearTimeout(expiryTimer);
      clearTimeout(retryTimer);
      res.off('close', close);
    };
    res.once('close', close);
    if (expiresAt) enforceExpiry();
    // Reconcile changes made between HTTP authentication and subscription setup.
    void checkGrant();
    connectBridge();
    return close;
  }
  return context.run({ subscribe }, () => serve(subscribe));
}

// Legacy Streamable HTTP may open a standalone GET stream, even with no session
// ID. Its notifications are independent of the existing stateless POST handler.
export function serveLegacyToolStream(res, subscribe) {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'private, no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  const write = (frame) => {
    if (!res.destroyed && !res.write(frame)) res.destroy();
  };
  const method = 'notifications/tools/list_changed';
  subscribe(() => write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method })}\n\n`));
  const heartbeat = setInterval(() => write(': keepalive\n\n'), HEARTBEAT_MS).unref();
  res.once('close', () => clearInterval(heartbeat));
}
