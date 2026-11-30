import { expect, it } from 'vitest';
import { clearPendingAgentInstruction } from './pendingAgentInstruction';

it('removes the legacy tab-local setup code without affecting other session data', () => {
  sessionStorage.setItem('light-note:agent-pending-instruction', 'legacy-test-data');
  sessionStorage.setItem('other-session-test-data', 'keep');
  clearPendingAgentInstruction();
  expect(sessionStorage.getItem('light-note:agent-pending-instruction')).toBeNull();
  expect(sessionStorage.getItem('other-session-test-data')).toBe('keep');
  sessionStorage.removeItem('other-session-test-data');
});
