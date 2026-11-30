import { beforeEach, describe, expect, it } from 'vitest';
import type { AgentGrant } from '@/api/agentIntegrationApi';
import {
  clearPendingAgentInstruction,
  restorePendingAgentInstruction,
  savePendingAgentInstruction,
} from './pendingAgentInstruction';

const deadline = '2099-01-01T00:30:00.000Z';
const grant: AgentGrant = {
  id: 'test-grant',
  createdAt: '2099-01-01T00:00:00.000Z',
  expiresAt: deadline,
  codeExpiresAt: deadline,
  connectedAt: null,
  lastUsedAt: null,
  state: 'pending',
};
const now = Date.parse(grant.createdAt);
const code = 'lnac_' + 'x'.repeat(43);
const instruction = { id: grant.id, selection: 30, text: 'Test instruction\n\nCode: ' + code };
const cached = { id: grant.id, selection: 30, code };

describe('pending agent instructions', () => {
  beforeEach(() => {
    sessionStorage.clear();
    savePendingAgentInstruction('owner', deadline, instruction);
  });

  it('keeps the code and selection for only the verified pending grant', () => {
    clearPendingAgentInstruction('owner');
    expect(restorePendingAgentInstruction('owner', grant, now)).toEqual(cached);

    const customInstruction = { ...instruction, selection: deadline };
    savePendingAgentInstruction('owner', deadline, customInstruction);
    expect(restorePendingAgentInstruction('owner', grant, now)).toEqual({ ...cached, selection: deadline });
  });

  it('recovers the original code from legacy cached text for a fresh instruction', () => {
    sessionStorage.setItem('light-note:agent-pending-instruction', JSON.stringify({
      id: grant.id, selection: 30, ownerId: 'owner', expiresAt: deadline,
      text: '请将当前对话接入我的轻笺。\n\n一次性授权码：' + code + '\n\n请在本对话中复用令牌。',
    }));
    expect(restorePendingAgentInstruction('owner', grant, now)).toEqual(cached);
  });

  it.each([
    ['a replacement', 'owner', { ...grant, id: 'replacement' }, now],
    ['a different deadline', 'owner', { ...grant, codeExpiresAt: '2099-01-01T01:00:00.000Z' }, now],
    ['a different account', 'other', grant, now],
    ['a revoked grant', 'owner', { ...grant, state: 'revoked' }, now],
    ['a redeemed grant', 'owner', { ...grant, state: 'connected' }, now],
    ['an expired grant', 'owner', grant, Date.parse(deadline)],
    ['no pending grant', 'owner', null, now],
  ] satisfies [string, string, AgentGrant | null, number][])(
    'clears the tab copy on %s',
    (_name, owner, pending, time) => {
      expect(restorePendingAgentInstruction(owner, pending, time)).toBeUndefined();
      expect(restorePendingAgentInstruction('owner', grant, now)).toBeUndefined();
    },
  );

  it('restores a permanent grant’s instruction only before the code expires', () => {
    const permanent = { ...grant, expiresAt: null };
    const permanentInstruction = { ...instruction, selection: 'permanent' };
    savePendingAgentInstruction('owner', deadline, permanentInstruction);
    expect(restorePendingAgentInstruction('owner', permanent, now)).toEqual({ ...cached, selection: 'permanent' });
    expect(restorePendingAgentInstruction('owner', permanent, Date.parse(deadline))).toBeUndefined();
  });

  it('clears the instruction when the website account changes or signs out', () => {
    clearPendingAgentInstruction('other');
    expect(restorePendingAgentInstruction('owner', grant, now)).toBeUndefined();
    savePendingAgentInstruction('owner', deadline, instruction);
    clearPendingAgentInstruction();
    expect(restorePendingAgentInstruction('owner', grant, now)).toBeUndefined();
  });
});
