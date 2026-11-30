import type { AgentGrant } from '@/api/agentIntegrationApi';

const STORAGE_KEY = 'light-note:agent-pending-instruction';

export type PendingAgentInstruction = { id: string; selection: number | string; text: string };
type PendingAgentCode = Pick<PendingAgentInstruction, 'id' | 'selection'> & { code: string };
type StoredInstruction = Omit<PendingAgentCode, 'code'> & {
  ownerId: string;
  expiresAt: string;
  code?: string;
  text?: string;
};

const codeFromText = (text: string) => text.match(/^(?:一次性授权码：|Code:)[ \t]*(lnac_[A-Za-z0-9_-]{43})\r?$/mu)?.[1];

function readStoredInstruction(): StoredInstruction | null {
  try {
    return JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function clearPendingAgentInstruction(keepForOwner?: string) {
  const stored = keepForOwner ? readStoredInstruction() : null;
  if (stored && stored.ownerId === keepForOwner && Date.parse(stored.expiresAt) > Date.now()) return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked by the browser.
  }
}

export function savePendingAgentInstruction(ownerId: string, expiresAt: string, instruction: PendingAgentInstruction) {
  const code = codeFromText(instruction.text);
  if (!ownerId || !code) return;
  const { id, selection } = instruction;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ id, selection, code, ownerId, expiresAt }));
  } catch {
    // Copying remains available from the current page's memory.
  }
}

export function restorePendingAgentInstruction(
  ownerId: string,
  pending: AgentGrant | null,
  now: number,
): PendingAgentCode | undefined {
  const stored = readStoredInstruction();
  if (
    stored &&
    ownerId &&
    stored.ownerId === ownerId &&
    pending?.state === 'pending' &&
    stored.id === pending.id &&
    stored.expiresAt === pending.codeExpiresAt &&
    Date.parse(pending.codeExpiresAt) > now &&
    (pending.expiresAt === null
      ? stored.selection === 'permanent'
      : Number.isInteger(stored.selection) || stored.selection === pending.expiresAt)
  ) {
    // Older tabs stored the full prompt. Recover only the code and render fresh instructions on the server.
    const code = stored.code ?? (typeof stored.text === 'string' ? codeFromText(stored.text) : undefined);
    if (typeof code === 'string' && /^lnac_[A-Za-z0-9_-]{43}$/u.test(code)) {
      return { id: stored.id, selection: stored.selection, code };
    }
  }
  clearPendingAgentInstruction();
}
