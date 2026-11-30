import type { AgentAction, AgentGrant, AgentSchema } from '@/api/agentIntegrationApi';

export const agentResourceGroups = ['todo', 'note', 'cloud', 'bookmark', 'search', 'tag', 'workspace', 'account', 'workshop', 'trash'] as const;

export const agentActionTones = {
  read: 'todo',
  create: 'success',
  update: 'pending',
  delete: 'danger',
  restore: 'bookmark',
} as const satisfies Record<AgentAction, string>;

export function agentGrantState(grant: AgentGrant, now: number) {
  if (grant.state === 'revoked') return 'revoked';
  const deadline = grant.legacySetupExpiresAt ?? grant.expiresAt;
  return deadline !== null && Date.parse(deadline) <= now ? 'expired' : grant.state;
}

export function customAgentExpiry(value: string, now: number): string | null {
  const deadline = new Date(value);
  const diff = deadline.getTime() - now;
  return diff > 0 && diff <= 30 * 24 * 60 * 60 * 1000 ? deadline.toISOString() : null;
}

function schemaType(schema: AgentSchema): string {
  if (schema.type === 'array') return (schema.items ? schemaType(schema.items) : 'unknown') + '[]';
  if (schema.type === 'object' && typeof schema.additionalProperties === 'object') {
    return 'Record<string, ' + schemaType(schema.additionalProperties) + '>';
  }
  if (Array.isArray(schema.type)) return schema.type.join(' | ');
  if (schema.anyOf) return [...new Set(schema.anyOf.map(schemaType))].join(' | ');
  return schema.type ?? 'unknown';
}

export type AgentSchemaField = { path: string; type: string; required: boolean; schema: AgentSchema };

export function agentSchemaFields(schema: AgentSchema, path = ''): AgentSchemaField[] {
  return Object.entries(schema.properties ?? {}).flatMap(([name, property]) => {
    const fieldPath = path + name;
    return [
      {
        path: fieldPath,
        type: schemaType(property),
        required: schema.required?.includes(name) ?? false,
        schema: property,
      },
      ...agentSchemaFields(property, fieldPath + '.'),
      ...(property.items ? agentSchemaFields(property.items, fieldPath + '[].') : []),
    ];
  });
}
