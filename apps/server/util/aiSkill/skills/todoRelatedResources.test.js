import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClient } from 'redis';
import skill, { findRelatedCandidates } from './todoRelatedResources.js';

const input = { title: '核对远山报价', description: '检查运输费用' };
const context = { scopeDigest: 'scope-a', identity: { subjectUserId: 'a' } };
const note = {
  type: 'note',
  id: 'n',
  title: '采购纪要',
  kind: 'noteText',
  evidence: '远山运输',
  strong: false,
  version: 'v1',
  score: 1,
};
const args = (items, overrides = {}) => ({
  input,
  context,
  dependencies: { findCandidates: async () => items, ...overrides },
});
describe('todo.related_resources', () => {
  it('空候选、明确匹配都不需要 Redis 或 Provider', async () => {
    for (const list of [[], [{ ...note, strong: true }]]) {
      const prepared = await skill.prepare(args(list));
      expect(prepared.modelCalled).toBe(false);
      expect(prepared.result.items).toHaveLength(list.length);
    }
    expect(skill.validateInput({ title: ' 远山  项目 ', description: '  ' })).toEqual({
      title: '远山 项目',
      description: '',
    });
    expect(() => skill.validateInput({ title: ' ', description: '' })).toThrow();
    expect(() => skill.validateInput({ ...input, userId: 'b' })).toThrow();
  });
  it('only recalls private indexed text and stored file metadata; a metadata-only image can match', async () => {
    const searchPersonalKnowledge = vi.fn(async () => ({
      hits: [{ ...note, excerpt: '序'.repeat(350) + '远山报价已含税', resourceVersion: 'v1' }],
    }));
    const queryFiles = vi.fn(async () => ({
      items: [{ id: 'f', title: 'IMG_4821.jpg', raw: { folder_name: '远山项目' }, tags: [{ name: '报价' }] }],
    }));
    const rows = await findRelatedCandidates(input, 'owner', { queryFiles, searchPersonalKnowledge });
    expect(searchPersonalKnowledge).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'owner', scope: { types: ['note', 'file', 'bookmark'] } }),
    );
    expect(queryFiles.mock.calls.every(([owner]) => owner === 'owner')).toBe(true);
    expect(rows).toHaveLength(2);
    expect(rows.find(item => item.id === 'n').evidence).toContain('远山报价已含税');
    expect(rows).toContainEqual(
      expect.objectContaining({ id: 'f', kind: 'folderTags', evidence: '远山项目 · 报价', strong: true }),
    );
  });
});

// Optional integration against a dedicated disposable Unix socket, never the application's Redis.
const socket = process.env.TODO_RELATED_TEST_REDIS_SOCKET;
describe.skipIf(!socket)('按证据版本复用和并发认领', () => {
  let redis;
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\/ln-related-[^/]+\/redis\.sock$/u.test(socket))
      throw new Error('Dedicated test socket required');
    redis = createClient({ socket: { path: socket } });
    await redis.connect();
  });
  afterAll(async () => {
    if (redis?.isOpen) await redis.quit();
  });
  it('two opens share generation; a new editor gets ready or empty results; permission, task and evidence changes miss', async () => {
    const run = args([note], {
      redis,
      callStructuredSkillModel: async () => {
        throw new Error('test failure');
      },
    });
    const first = await skill.prepare(run);
    let confirmWaiting;
    const waiting = new Promise((resolve) => {
      confirmWaiting = resolve;
    });
    const observer = {
      eval: async (...params) => {
        const state = await redis.eval(...params);
        if (state[0] === 'waiting') confirmWaiting();
        return state;
      },
      mGet: (keys) => redis.mGet(keys),
    };
    const pending = skill.prepare({ ...run, dependencies: { ...run.dependencies, redis: observer } });
    await waiting;
    const model = vi.fn(async () => [0]);
    await expect(first.callModel({})).rejects.toThrow('test failure');
    await expect(pending).rejects.toBeDefined();
    const next = args([note], { redis, callStructuredSkillModel: model });
    const leader = await skill.prepare(next);
    const waiter = skill.prepare(next);
    await leader.callModel({});
    expect((await waiter).result.items[0].id).toBe('n');
    expect((await skill.prepare(next)).modelCalled).toBe(false);
    expect(model).toHaveBeenCalledTimes(1);
    for (const changed of [
      { ...next, context: { ...context, scopeDigest: 'scope-b' } },
      { ...next, input: { ...input, title: '改后的标题' } },
      args([{ ...note, version: 'v2' }], { redis }),
    ]) {
      changed.dependencies = { ...changed.dependencies, callStructuredSkillModel: async () => [] };
      const miss = await skill.prepare(changed);
      expect(miss.result).toBeUndefined();
      expect(() => miss.validateArguments({ order: [99] })).toThrow();
      await miss.callModel({});
      expect((await skill.prepare(changed)).result.items).toEqual([]);
    }
  });
  it('drops a resource deleted while ranking is in flight', async () => {
    const findCandidates = vi.fn().mockResolvedValueOnce([note]).mockResolvedValueOnce([]);
    const prepared = await skill.prepare({
      ...args([], { redis, findCandidates, callStructuredSkillModel: async () => [0] }),
      context: { ...context, scopeDigest: 'deletion-test' },
    });
    expect((await prepared.callModel({})).items).toEqual([]);
    expect(findCandidates).toHaveBeenCalledTimes(2);
  });
});
