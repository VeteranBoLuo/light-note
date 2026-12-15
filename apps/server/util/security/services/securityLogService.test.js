import { describe, expect, it, vi } from 'vitest';
import pool from '../../../db/index.js';
import { buildRequestContext } from '../requestContext.js';
import { writeSecurityEvent } from './securityLogService.js';

vi.mock('../../../db/index.js', () => ({ default: { query: vi.fn(async () => [[{ total: 0 }]]) } }));
vi.mock('./autoResponseService.js', () => ({ applyAutomaticSecurityResponse: vi.fn(async () => null) }));
vi.mock('./accountReputation.js', () => ({ updateAccountReputation: vi.fn() }));
vi.mock('./ipReputation.js', () => ({ ensureIpLocation: vi.fn(), updateIpReputation: vi.fn() }));

describe('私聊安全事件落库', () => {
  it('保留事件规则和状态，省略会话标识、请求内容及命中原文', async () => {
    const marker = 'synthetic-private-text';
    const path = '/api/community-chat/direct/' + marker + '/messages';
    const context = buildRequestContext({
      method: 'POST',
      path,
      originalUrl: path + '?keyword=' + marker,
      headers: { referer: marker, 'user-agent': marker },
      body: { content: marker },
    });
    const evidence = {
      ruleCode: 'LOCAL_TEST_RULE',
      ruleName: '测试规则',
      matchedField: 'body.' + marker,
      matchedValuePreview: marker,
      evidenceMessage: marker,
    };
    await writeSecurityEvent({
      context,
      evidenceList: [evidence],
      threat: { threatScore: 10, matchedRule: evidence.ruleName, matchedPayload: marker },
      decision: { actionTaken: 'log', blocked: false },
      statusCode: 200,
    });

    const [, [event]] = pool.query.mock.calls.find(([sql]) => sql.startsWith('INSERT INTO security_events'));
    const [, [evidenceRows]] = pool.query.mock.calls.find(([sql]) =>
      sql.startsWith('INSERT INTO security_event_evidence'),
    );
    expect(event).toMatchObject({
      request_path: '/community-chat/direct/:peer/messages',
      request_url: '/community-chat/direct/:peer/messages',
      primary_rule_code: 'LOCAL_TEST_RULE',
      status_code: 200,
      matched_payload: '',
    });
    expect(evidenceRows).toHaveLength(1);
    expect(JSON.stringify([event, evidenceRows])).not.toContain(marker);
  });
});
