import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { logFunction } from '../log.js';
import { summarizeApiLogPayload } from '../logPolicy.js';
import { requestTraceMiddleware } from '../requestTrace.js';
import { buildRequestContext, shouldSkipSecurity } from '../security/requestContext.js';
import { detectSignatures } from '../security/detectors/signatureDetector.js';
import { writeSecurityEvent } from '../security/services/securityLogService.js';

const query = vi.hoisted(() => vi.fn());
vi.mock('../../db/index.js', () => ({ default: { query } }));
vi.mock('../common.js', async () => ({ ...(await import('../agent/data.js')), formatDateTime: () => '' }));
vi.mock('../security/services/autoResponseService.js', () => ({ applyAutomaticSecurityResponse: async () => {} }));

const marker = 'B4-PRIVATE-SAMPLE';
const routes = [
  ['GET', '/api/assistant/entry', 'entry'],
  ['GET', '/api/assistant/guide', 'guide'],
  ['POST', '/api/assistant/material', 'material'],
  ['POST', '/api/assistant/turns', 'turns'],
  ['POST', '/ASSISTANT/Respond/', 'respond'],
  ['GET', '/assistant/status', 'status'],
  ['POST', '/assistant/stop', 'stop'],
  ['GET', '/assistant/entry', 'entry'],
  ['POST', '/assistant/material', 'material'],
  ['GET', '/assistant/window', 'window'],
  ['POST', '/assistant/preferences', 'preferences'],
  ['POST', 'https://example.invalid/api/assistant/turns', 'turns'],
  ['POST', '/assistant/memory/' + marker, 'unknown'],
];
it.each(routes.flatMap((route) => [200, 403, 500].map((status) => [...route, status])))(
  'B4 %s %s %s %i 检测器可查原请求，持久化只记动作和服务端跟踪号',
  async (method, path, action, statusCode) => {
    query.mockReset().mockResolvedValue([[]]);
    const req = {
      method,
      path,
      originalUrl: path + '?requestId=' + marker + '&q=aiQuota',
      ip: '192.0.2.41',
      user: { id: 'person', isAuthenticated: true, role: 'user' },
      query: { requestId: marker },
      params: { title: marker },
      body: {
        decisionId: marker,
        reviewHash: marker,
        selectedIds: [marker],
        text: marker,
        references: [{ id: marker, title: marker }],
        resources: [{ id: marker, type: 'note', revision: 2, version: marker }],
        messages: [{ role: 'tool', content: { title: marker, excerpt: marker, content: marker, id: marker } }],
        tool: { args: [{ title: marker }] },
        [marker.repeat(35)]: marker,
      },
      headers: { referer: marker, fingerprint: marker, 'user-agent': marker, 'x-request-id': marker },
      get(name) {
        return this.headers[name];
      },
    };
    const res = Object.assign(new EventEmitter(), { setHeader: vi.fn(), statusCode });
    requestTraceMiddleware(req, res, vi.fn());
    await logFunction(req, res, vi.fn());
    res.emit('finish');
    expect(shouldSkipSecurity(req)).toBe(false);
    const context = buildRequestContext(req);
    const evidenceList = detectSignatures(context);
    expect(evidenceList.some((item) => item.ruleCode === 'PARAMETER_OVERFLOW')).toBe(true);
    await writeSecurityEvent({
      context,
      evidenceList,
      threat: { threatScore: 12, matchedPayload: marker },
      decision: { actionTaken: 'log' },
      statusCode,
      responseTimeMs: 5,
    });
    const record = (table) =>
      query.mock.calls.find(([sql]) => sql.split(/\s+/u, 3).join(' ') === 'INSERT INTO ' + table)?.[1][0];
    const route = action === 'unknown' ? '/assistant' : '/assistant/' + action;
    expect(record('api_logs')).toMatchObject({
      status_code: statusCode,
      url: route,
      request_id: expect.stringMatching(/^[a-f0-9-]{36}$/u),
    });
    expect(record('security_events')).toMatchObject({ request_path: route, request_url: route });
    expect(record('security_event_evidence')).toHaveLength(evidenceList.length);
    expect(JSON.stringify(query.mock.calls)).not.toContain(marker);
  },
);

it('助手路径不遍历输入，且不改变相似路径的日志', () => {
  const payload = { text: marker };
  Object.defineProperty(payload, 'nested', {
    enumerable: true,
    get: () => {
      throw Error('unexpected read');
    },
  });
  expect(summarizeApiLogPayload('/assistant/turns', payload)).toEqual({ payloadSummary: 'assistant_content_omitted' });
  expect(summarizeApiLogPayload('/assistant-other/turns', payload)).toBe(payload);
});
