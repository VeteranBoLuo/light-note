import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { agentCatalog, toolContract } from '../../agentIntegration/tools.js';
import { listAiSkills, resolveAiSkill } from '../../aiSkill/registry.js';
import { indexCapabilities, publicChannels } from './catalog.js';

const ref = { entry: 'assistant', kind: 'tool', id: 'query_todos', version: '1' };
const initial = { ...ref, operation: 'todo.list', state: 'enabled', internalOnly: false };
const reviewed = {
  operation: initial.operation,
  title: '查待办',
  purpose: '核对到期日',
  example: '今天有哪些待办？',
  limits: '仅限本人',
  entries: [{ ...ref, fee: '按用量', confirmation: '只查询', prompt: 'private' }],
  prompt: 'private',
  eligible: true,
};

it('M1 两个入口各自升级，旧号仍指向原定义，未知版本没有当前版本兜底', () => {
  const versions = ['assistant', 'mcp'].flatMap((entry) => [
    { ...initial, entry, state: 'disabled' },
    { ...initial, entry, version: '2', operation: 'todo.page' },
  ]);
  const { lookup } = indexCapabilities(versions);
  for (const row of versions) expect(lookup(row)).toEqual(row);
  expect(lookup({ ...ref, version: '3' })).toBeUndefined();
  expect(lookup({ ...ref, version: undefined })).toBeUndefined();
  expect(() => indexCapabilities([initial, initial])).toThrow('重复的能力版本');
  expect(() => indexCapabilities([initial, { ...initial, version: '2' }])).toThrow('重复启用');
});

it('D1 仅发布已审阅的七类字段，入口依赖、技术参数和账号资格不公开', () => {
  const catalog = indexCapabilities([{ ...initial, provider: 'private' }]);
  expect(catalog.publicScenario(reviewed)).toEqual({
    title: reviewed.title,
    purpose: reviewed.purpose,
    example: reviewed.example,
    limits: reviewed.limits,
    entries: [{ entry: 'assistant', fee: '按用量', confirmation: '只查询' }],
  });
  expect(() => catalog.publicScenario({ ...reviewed, limits: ' ' })).toThrow();
  expect(() => catalog.publicScenario({ ...reviewed, entries: [{ ...ref, fee: '按用量' }] })).toThrow();
  for (const change of [
    { state: 'registered' },
    { state: 'connected' },
    { state: 'disabled' },
    { operation: 'todo.create' },
    { version: '2' },
    { internalOnly: true },
  ]) {
    expect(() => indexCapabilities([{ ...initial, ...change }]).publicScenario(reviewed)).toThrow('公开入口');
  }
});

it('用现有 MCP 契约摘要和专项版本核对引用，不把注册状态当成开放状态', () => {
  const tools = agentCatalog().map(({ name: id }) => {
    const contract = toolContract(id);
    expect(contract.name).toBe(id);
    const version = createHash('sha256').update(JSON.stringify(contract)).digest('hex');
    return { entry: 'mcp', kind: 'tool', id, version, operation: id, internalOnly: false, state: 'registered' };
  });
  const skills = listAiSkills().map(({ id, version }) => ({
    entry: 'page',
    kind: 'skill',
    id,
    version: String(version),
    operation: id,
    state: 'registered',
    internalOnly: resolveAiSkill(id, version).internalOnly === true,
  }));
  const rows = [...tools, ...skills];
  const { lookup } = indexCapabilities(rows);
  expect(tools.some((row) => row.id === ref.id)).toBe(true);
  expect(skills.some((row) => row.internalOnly)).toBe(true);
  for (const row of rows) expect(lookup(row)).toEqual(row);
});

it('D4 撤回助手后只展示仍有效的页面入口，最后一个入口下线后所有渠道同时撤回', () => {
  const page = { ...initial, entry: 'page', id: 'note' };
  const scenario = {
    ...reviewed,
    slug: 'today',
    entries: [...reviewed.entries, { ...page, fee: '按用量', confirmation: '只查询' }],
  };
  const channels = (state) =>
    publicChannels(
      [
        { ...initial, state: 'disabled' },
        { ...page, state },
      ],
      [scenario],
    );
  const published = channels('enabled');
  expect(published.pages[0].entries.map((e) => e.entry)).toEqual(['page']);
  expect(JSON.stringify(published)).not.toMatch(/assistant|private|eligible|internalOnly/);
  expect(channels('disabled')).toEqual({ pages: [], search: [], answers: [], sitemap: [] });
});
