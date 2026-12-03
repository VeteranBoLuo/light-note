import { apiBaseGet, apiBasePost, type ApiResponse } from '@/http/request';

const base = '/api/agent/v1';
const quiet = { silent: true } as const;

export type AgentGrantState = 'pending' | 'issued' | 'connected' | 'expired' | 'revoked';
export type AgentGrant = {
  id: string;
  displayName?: string | null;
  createdAt: string;
  connectedAt: string | null;
  expiresAt: string | null;
  legacySetupExpiresAt: string | null;
  automaticConfigAvailable: boolean;
  manualConfigAvailable?: boolean;
  lastUsedAt: string | null;
  state: AgentGrantState;
};
export type AgentGrantPage = {
  items: (AgentGrant & { lastCallAt: string | null })[];
  hasMore: boolean;
  hasInactive: boolean;
};
export type AgentExpiry = { durationMinutes: number } | { expiresAt: string | null };
export type ManualAgentGrant = {
  id: string;
  accessToken: string;
  expiresAt: string | null;
  replacedLegacy?: boolean;
};
export type AgentGroup = 'connection' | 'todo' | 'note' | 'cloud' | 'bookmark' | 'trash' | 'search' | 'tag' | 'workspace' | 'account' | 'workshop';
export type AgentAction = 'read' | 'create' | 'update' | 'delete' | 'restore';
export type AgentTool = {
  name: string;
  group: AgentGroup;
  action: AgentAction;
  title: string;
  description: string;
  examplePrompt: string;
};
export type AgentSchema = {
  type?: string | string[];
  properties?: Record<string, AgentSchema>;
  required?: string[];
  items?: AgentSchema;
  additionalProperties?: boolean | AgentSchema;
  anyOf?: AgentSchema[];
  description?: string;
  enum?: unknown[];
  const?: unknown;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  maxItems?: number;
  format?: string;
  pattern?: string;
};
export type AgentToolContract = AgentTool & {
  permission: string;
  inputSchema: AgentSchema;
  outputSchema: AgentSchema;
  errors: { code: string; message: string }[];
  exampleInput: Record<string, unknown>;
  exampleOutput: Record<string, unknown>;
};

function data<T>(response: ApiResponse): T {
  if (response.status !== 200 || response.data == null) throw new Error('AGENT_REQUEST_FAILED');
  return response.data as T;
}

export async function listAgentGrants(page: number) {
  return data<AgentGrantPage>(await apiBaseGet(base + '/grants', { page }, quiet));
}

export async function createAgentGrant(input: AgentExpiry & { displayName?: string | null }) {
  return data<{ record: AgentGrant }>(await apiBasePost(base + '/grants', input, quiet));
}

export async function getAgentInstruction(id: string, language: 'zh' | 'en') {
  return data<{ instruction: string }>(
    await apiBasePost(base + '/grants/' + encodeURIComponent(id) + '/instruction', { language }, quiet),
  );
}

export async function getAgentMcpUrl(signal: AbortSignal) {
  const response = await fetch(base + '/guide', { signal });
  if (!response.ok) throw new Error('AGENT_GUIDE_UNAVAILABLE');
  const { mcp } = await response.json();
  if (typeof mcp?.url !== 'string') throw new Error('AGENT_GUIDE_UNAVAILABLE');
  return mcp.url as string;
}

export async function getManualAgentGrant(id: string) {
  return data<ManualAgentGrant>(await apiBasePost(base + '/grants/manual', { id, replaceLegacy: true }, quiet));
}

export async function revokeAgentGrant(id: string) {
  return data<{ revoked: boolean }>(
    await apiBasePost(base + '/grants/' + encodeURIComponent(id) + '/revoke', {}, quiet),
  );
}

export async function clearInactiveAgentGrants() {
  return data<{ count: number }>(await apiBasePost(base + '/grants/clear-inactive', {}, quiet));
}

export async function renameAgentGrant(id: string, displayName: string | null) {
  return data<{ displayName: string | null }>(
    await apiBasePost(base + '/grants/' + encodeURIComponent(id) + '/name', { displayName }, quiet),
  );
}

export async function listAgentTools() {
  return data<{ items: AgentTool[] }>(await apiBaseGet(base + '/catalog', undefined, quiet));
}

export async function getAgentToolContract(name: string) {
  return data<AgentToolContract>(
    await apiBaseGet(base + '/catalog/' + encodeURIComponent(name) + '/contract', undefined, quiet),
  );
}
