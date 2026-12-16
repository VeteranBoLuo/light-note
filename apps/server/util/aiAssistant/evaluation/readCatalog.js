import { createHash } from 'node:crypto';
import { z } from 'zod';
import { toolContract } from '../../agentIntegration/tools.js';
import { assistantTodoQuery } from '../todoQuery.js';
import { resourceQueries } from '../resourceQuery.js';
import { indexCapabilities } from './catalog.js';

const reads = [assistantTodoQuery, ...Object.values(resourceQueries)];
const fingerprint = (schema) => createHash('sha256').update(JSON.stringify(schema)).digest('hex');

// 离线对照，不导出整个 MCP 给模型，也不把“目录存在”当作有权调用。
// 同名入口只关联已实现的操作。如 query_todos 仅对照 list，不继承 detail 和 overview。
export function buildReadCatalog(contractFor = toolContract) {
  const records = [];
  const links = [];
  for (const tool of reads) {
    const external = contractFor(tool.name);
    if (!external || external.name !== tool.name || external.action !== 'read') throw Error('缺少对应的 MCP 读取契约');
    const shared = { kind: 'tool', id: tool.name, operation: tool.operation, state: 'registered' };
    const local = {
      name: tool.name,
      description: tool.description,
      version: tool.version,
      inputSchema: z.toJSONSchema(tool.input, { io: 'input' }),
      outputSchema: z.toJSONSchema(tool.output),
    };
    const assistant = { ...shared, entry: 'assistant', version: String(tool.version), internalOnly: true };
    const mcp = { ...shared, entry: 'mcp', version: fingerprint(external), internalOnly: false };
    records.push(assistant, mcp);
    links.push({ assistant, mcp, local, external, digest: fingerprint(local) });
  }
  const index = indexCapabilities(records);
  return {
    records,
    lookup(ref) {
      const row = index.lookup(ref);
      if (!row) return null;
      const link = links.find((item) => item[row.entry].id === row.id);
      return row.entry === 'assistant'
        ? { definition: row, contract: link.local, digest: link.digest, counterpart: link.mcp }
        : { definition: row, contract: link.external, digest: row.version, counterpart: link.assistant };
    },
  };
}
