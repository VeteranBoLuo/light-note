import { apiBasePost, type RequestOptions } from '@/http/request';

export type AgentAccessAccountState = 'all' | 'connected' | 'pending' | 'inactive';
export type AgentAccessGrantState = 'pending' | 'issued' | 'connected' | 'expired' | 'revoked';
export type AgentAccessResult = 'all' | 'ok' | 'error';
export type AgentAccessCallDays = 7 | 30 | 'all';

export interface AgentAccessTotals {
  users: number;
  connected: number;
  pending: number;
}

export interface AgentAccessUser {
  id: string;
  alias: string | null;
  grantCount: number;
  connected: number;
  pending: number;
  lastUsedAt: string | null;
}

export interface AgentAccessGrant {
  id: string;
  displayName: string | null;
  state: AgentAccessGrantState;
  createdAt: string;
  expiresAt: string | null;
  lastCallAt: string | null;
}

export interface AgentAccessCall {
  id: string;
  requestId: string | null;
  requestTime: string;
  durationMs: number | null;
  tool: string;
  toolTitle: string | null;
  outcome: string;
  grantId: string | null;
}

interface AgentAccessPage<T> {
  items: T[];
  hasMore: boolean;
  nextCursor: string | null;
}

export interface AgentAccessUserPage extends AgentAccessPage<AgentAccessUser> {
  overview?: AgentAccessTotals;
}

const prefix = '/api/admin/agent-access';
const cursorBody = (cursor: string | null) => (cursor ? { cursor } : {});

export function readAdminAgentAccessUsers(
  keyword: string,
  state: AgentAccessAccountState,
  cursor: string | null,
  options: RequestOptions,
) {
  return apiBasePost(prefix + '/users', { keyword, state, ...cursorBody(cursor) }, { ...options, silent: true });
}

export function readAdminAgentAccessGrants(userId: string, cursor: string | null, options: RequestOptions) {
  return apiBasePost(prefix + '/grants', { userId, ...cursorBody(cursor) }, { ...options, silent: true });
}

export function readAdminAgentAccessCalls(
  filters: { userId: string; grantId?: string; days: AgentAccessCallDays; result: AgentAccessResult },
  cursor: string | null,
  options: RequestOptions,
) {
  return apiBasePost(prefix + '/calls', { ...filters, ...cursorBody(cursor) }, { ...options, silent: true });
}
