import { it, expect } from 'vitest';
import { AGENT_TOOLS, toolContract } from '../../agentIntegration/tools.js';
import { resourceQueries } from '../resourceQuery.js';
import { assistantTodoQuery } from '../todoQuery.js';
import { buildReadCatalog } from './readCatalog.js';

it('D3 四读双向定位到准确版本，外部契约、示例和错误仍与 MCP 一致', () => {
  const catalog = buildReadCatalog();
  expect(catalog.records).toHaveLength(8);
  for (const tool of [assistantTodoQuery, ...Object.values(resourceQueries)]) {
    const local = catalog.lookup({ entry: 'assistant', kind: 'tool', id: tool.name, version: String(tool.version) });
    expect(local.definition.internalOnly).toBe(true);
    const external = catalog.lookup(local.counterpart);
    expect(external.contract).toEqual(toolContract(tool.name));
    expect(catalog.lookup(external.counterpart)).toEqual(local);
    const { exampleInput, exampleOutput } = external.contract;
    expect(AGENT_TOOLS[tool.name].input.safeParse(exampleInput).success).toBe(true);
    expect(AGENT_TOOLS[tool.name].output.safeParse(exampleOutput).success).toBe(true);
    expect(external.contract.errors.map(({ code }) => code)).toContain('INVALID_ARGUMENTS');
    expect(catalog.lookup({ ...local.counterpart, version: 'old' })).toBeNull();
  }
});

it('D3 增删字段、分支、枚举、错误码都会改变版本，缺少对应工具或变为写入时停止生成', () => {
  const catalog = buildReadCatalog();
  const current = catalog.records.find((row) => row.entry === 'mcp' && row.id === 'query_todos');
  for (const mutate of [
    (tool) => {
      delete tool.inputSchema.properties.scope;
    },
    (tool) => {
      tool.inputSchema.properties.more = { type: 'boolean' };
    },
    (tool) => {
      delete tool.inputSchema.allOf;
    },
    (tool) => {
      tool.outputSchema.properties.items = { enum: ['new'] };
    },
    (tool) => {
      tool.errors.pop();
    },
  ]) {
    const other = buildReadCatalog((name) => {
      const source = structuredClone(toolContract(name));
      if (name === current.id) mutate(source);
      return source;
    });
    expect(other.lookup(current)).toBeNull();
  }
  expect(() => buildReadCatalog(() => null)).toThrow();
  expect(() => buildReadCatalog((name) => ({ ...toolContract(name), action: 'write' }))).toThrow();
});

it('D3 共用参数按相同边界校验，助手拒绝外部扩展能力', () => {
  for (const [name, args] of [
    ['get_note', { id: 'n58', contentOffset: 0 }],
    ['search_knowledge', { query: '报价', types: ['note'] }],
    ['search_resources', { keyword: '报价', types: ['bookmark'] }],
  ]) {
    const local = resourceQueries[name].input;
    const external = AGENT_TOOLS[name].input;
    expect(local.parse(args)).toEqual(external.parse(args));
    for (const bad of [
      { ...args, userId: 'other' },
      { ...args, confirmed: true },
      { ...args, types: [] },
    ]) {
      expect(local.safeParse(bad).success).toBe(false);
      expect(external.safeParse(bad).success).toBe(false);
    }
  }
  const all = { view: 'organize', type: 'note' };
  expect(AGENT_TOOLS.search_resources.input.safeParse(all).success).toBe(true);
  expect(resourceQueries.search_resources.input.safeParse(all).success).toBe(false);
});
