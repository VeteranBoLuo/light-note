import { apiBasePost } from '@/http/request';

export type Account = { id: string; name: string };
type WriteState = 'unavailable' | 'paused' | 'approval' | 'auto_pilot' | 'auto_paused';
export interface Pilot {
  writeState: WriteState;
  revision: number;
  enabled: boolean;
  ready: boolean;
  verifiedRevision: number | null;
  accounts: Account[];
  members: string[];
  tokenLimit: number;
  expiresAt: number | null;
  model: string;
  seconds: number;
  rounds: number;
  calls: number;
  versions: Array<{
    revision: number;
    enabled: boolean;
    writeState: WriteState;
    createdAt: number;
    operator: string;
    reason: string;
    count: number;
    tokenLimit: number;
  }>;
}
export type Action = 'members' | 'pause' | 'resume' | 'pause_writes' | 'resume_writes' | 'pause_auto' | 'resume_auto';

const endpoint = '/api/admin/ai-operations/assistant';
export async function readPilot(): Promise<Pilot> {
  const res = await apiBasePost(endpoint, {}, { silent: true });
  if (res?.status !== 200 || !res.data) throw res;
  return res.data;
}

export async function changePilot(
  action: Action,
  revision: number,
  reason: string,
  members: string[],
  operationId: string,
) {
  const res = await apiBasePost(
    endpoint + '/change',
    { operationId, confirmed: true, action, revision, reason, ...(action === 'members' ? { members } : {}) },
    { silent: true },
  );
  if (res?.status !== 200 || !res.data?.revision) throw res;
}

export function roster(pilot: Pilot) {
  const approved = new Set(pilot.accounts.map((a) => a.id));
  const missing = pilot.members.filter((id) => !approved.has(id));
  return [
    ...pilot.accounts.map((a) => ({ ...a, eligible: true })),
    ...missing.map((id) => ({ id, name: id, eligible: false })),
  ];
}

export function changes(pilot: Pilot, selected: string[]) {
  const previous = new Set(pilot.members),
    next = new Set(selected);
  const accounts = roster(pilot);
  const approved = new Set(pilot.accounts.map((a) => a.id));
  return {
    added: accounts.filter((a) => !previous.has(a.id) && next.has(a.id)),
    removed: accounts.filter((a) => previous.has(a.id) && !next.has(a.id)),
    // 仅减少原名单不需要重新放量，换人则必须重验保留和新增的全部账号。
    blocked: selected.some((id) => !previous.has(id)) && selected.some((id) => !approved.has(id)),
  };
}
