import { mockReservation } from '../../../test-utils/aiReservation.js';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { captureRedis } from '../../../test-utils/captureRedis.js';
import { createAiGateway } from '../../agent/aiGateway.js';
import {
  captureTools,
  confirmCaptureDraft,
  enrichBookmarkDraft,
  readCaptureDraft,
  reviseCaptureDraft,
} from './index.js';

const links = captureTools.prepare_bookmarks.run;
const todos = captureTools.extract_todos.run;
const requestId = 'input-0001';
const text = '这周的私密记录。明天交稿。';
const task = {
  title: '交稿',
  sourceQuote: '明天交稿',
  sourceCitation: 1,
  owner: 'self',
  timing: 'plan',
  dateExpression: '明天',
  checklist: ['校对'],
};
const input = { requestId, text, sourceDate: '2026-12-13' };
const version = ({ draftId, revision }) => ({ draftId, revision });
const confirmation = (draft) => ({ ...version(draft), reviewHash: draft.reviewHash });
const edit = (draft, changes) => ({ ...version(draft), changes });

function fixture(candidates = [task]) {
  const { store, redis } = captureRedis();
  const req = {
    user: { id: 'user1', isAuthenticated: true, role: 'user' },
    headers: { 'x-membership-paid-confirmed': '1' },
  };
  const context = {
    req,
    scopeId: 'grant1',
    authorizeAi: vi.fn(async () => 'standard'),
    authorizeWrite: vi.fn(async () => true),
  };
  const model = vi.fn(async ({ validateArguments }) => validateArguments({ candidates }));
  const suggest = vi.fn(async () => ({
    name: '标题',
    description: '摘要',
    matchedTagIds: ['tag1'],
    newTags: ['新标签'],
    resolvedUrl: 'https://redirect.example.org',
  }));
  const query = vi.fn(async () => [[{ revision: 1, settings: {} }]]);
  const connection = { query, beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn() };
  const deps = {
    redis,
    database: { getConnection: vi.fn(async () => connection), query },
    ai: {
      assertDomainEnabled: vi.fn(),
      runExecution: vi.fn(async (_config, run) => run()),
      reserveMemberSkill: vi.fn(async () => false),
      finishMemberUse: vi.fn(),
      skillDependencies: { callStructuredSkillModel: model, suggestBookmarkMeta: suggest },
    },
    resolveVersions: vi.fn(async ({ resourceRefs }) => resourceRefs.map((r) => ({ ...r, version: 'v1' }))),
    lookup: vi.fn(async () => []),
    createTodoPlan: vi.fn(async () => ({ todoId: 'todo1' })),
    createBookmark: vi.fn(async () => ({ id: 'bookmark1' })),
  };
  return { store, context, deps, model, suggest, connection };
}

describe('capture preview contracts', () => {
  it('exposes only two preview schemas and rejects spoofed scope or approval', async () => {
    const { context, deps } = fixture();
    expect(Object.keys(captureTools)).toEqual(['prepare_bookmarks', 'extract_todos']);
    for (const tool of Object.values(captureTools)) {
      expect(z.toJSONSchema(tool.input, { io: 'input' }).additionalProperties).toBe(false);
      expect(z.toJSONSchema(tool.output).properties.items.type).toBe('array');
      for (const patch of [
        { confirmed: true },
        { userId: 'u' },
        { billingPolicy: 'system' },
        { resourceRefs: [{ type: 'note', id: 'n' }] },
        { text: ' ' },
      ]) {
        await expect(tool.run({ requestId, text, ...patch }, context, deps)).rejects.toMatchObject({
          code: 'CAPTURE_INVALID',
        });
      }
      await expect(
        tool.run({ requestId, text }, { ...context, req: { ...context.req, adminContext: {} } }, deps),
      ).rejects.toMatchObject({ code: 'CAPTURE_FORBIDDEN' });
    }
    expect(deps.redis.set).not.toHaveBeenCalled();
  });

  it('extracts locally, preserves original URLs and charges only for explicitly selected enrichments', async () => {
    const { context, deps, suggest, store } = fixture();
    const url = 'https://example.org/doc?utm_source=abc';
    deps.lookup.mockResolvedValue(['https://example.org/doc']);
    const draft = await links(
      { requestId, text: '私密内容 [说明](' + url + ') ' + url + ' https://example.org/doc' },
      context,
      deps,
    );
    expect(draft).toMatchObject({
      duplicates: 1,
      revision: 1,
      items: [
        { selected: true, similar: true, fields: { name: '说明' }, count: 2, url },
        { selected: false, saved: true },
      ],
    });
    expect(JSON.stringify([...store])).not.toContain('私密内容');
    expect(context.authorizeAi).not.toHaveBeenCalled();
    expect(deps.lookup).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user1', urls: [url, 'https://example.org/doc'] }),
    );
    const enhance = (d, i) => enrichBookmarkDraft({ ...version(d), itemIds: [d.items[i].itemId] }, context, deps);
    await expect(enhance(draft, 1)).rejects.toMatchObject({ code: 'CAPTURE_STALE' });
    const enriched = await enhance(draft, 0);
    expect(enriched.items[0]).toMatchObject({ url, fields: { name: '标题', tagIds: ['tag1'], tagNames: ['新标签'] } });
    await expect(enhance(enriched, 0)).rejects.toMatchObject({ code: 'CAPTURE_STALE' });
    expect(suggest).toHaveBeenCalledOnce();
    expect(deps.ai.reserveMemberSkill).toHaveBeenCalledWith('user1', 'bookmark', enriched.items[0].aiRequestId);
    expect(deps.createBookmark).not.toHaveBeenCalled();
    const result = await confirmCaptureDraft(confirmation(enriched), context, deps);
    expect(result.items.map((i) => i.receipt.status)).toEqual(['created', 'duplicate']);
    expect(deps.createBookmark).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user1',
        bookmark: { name: '标题', description: '摘要', url },
        tagIds: ['tag1'],
        tagNames: ['新标签'],
      }),
    );
  });

  it('retains prior successes when membership runs out partway and requires paid consent to continue', async () => {
    const { context, deps, suggest } = fixture();
    const draft = await links({ requestId, text: 'https://one.org https://two.org' }, context, deps);
    deps.ai.reserveMemberSkill
      .mockResolvedValueOnce(true)
      .mockRejectedValue(Object.assign(new Error(), { code: 'MEMBERSHIP_DAILY_LIMIT' }));
    await expect(
      enrichBookmarkDraft({ ...version(draft), itemIds: draft.items.map((i) => i.itemId) }, context, deps),
    ).rejects.toMatchObject({ code: 'MEMBERSHIP_DAILY_LIMIT' });
    const partial = await readCaptureDraft({ draftId: draft.draftId }, context, deps);
    expect(partial.items.map((r) => !!r.aiRequestId)).toEqual([true, false]);
    context.authorizeAi.mockResolvedValue('quota');
    await enrichBookmarkDraft({ ...version(partial), itemIds: [partial.items[1].itemId] }, context, deps);
    expect(suggest).toHaveBeenCalledTimes(2);
    expect(deps.ai.runExecution.mock.calls.map(([c]) => c.billingPolicy)).toEqual(['system', 'user']);
  });

  it('does not re-run extraction on replay, edit, save or retry; cannot forge a write through arguments', async () => {
    const { context, deps, model, store } = fixture([task, { ...task, title: '另一个', owner: 'other' }]);
    await expect(todos(input, { ...context, authorizeAi: undefined }, deps)).rejects.toMatchObject({
      code: 'CAPTURE_AI_APPROVAL_REQUIRED',
    });
    const draft = await todos(input, context, deps);
    expect(draft.items[0]).toMatchObject({
      selected: true,
      sourceQuote: '明天交稿',
      fields: { plannedAt: '2026-12-14', dueAt: null, remindAt: null },
    });
    expect(draft.items[1].selected).toBe(false);
    expect(JSON.stringify([...store])).not.toContain('私密记录');
    expect(deps.createTodoPlan).not.toHaveBeenCalled();
    const itemId = draft.items[0].itemId;
    await expect(
      reviseCaptureDraft(edit(draft, [{ itemId, fields: { owner: 'self' } }]), context, deps),
    ).rejects.toMatchObject({ code: 'CAPTURE_INVALID' });
    const edited = await reviseCaptureDraft(
      edit(draft, [{ itemId, fields: { title: '交终稿', tagIds: ['tag1'] } }]),
      context,
      deps,
    );
    expect(edited.items[0].itemId).toBe(itemId);
    expect(await todos(input, context, deps)).toEqual(edited);
    await expect(todos({ ...input, text: '另一段内容' }, context, deps)).rejects.toMatchObject({
      code: 'CAPTURE_REQUEST_CONFLICT',
    });
    await expect(confirmCaptureDraft(confirmation(draft), context, deps)).rejects.toMatchObject({
      code: 'CAPTURE_STALE',
    });
    const command = confirmation(edited);
    await expect(confirmCaptureDraft({ ...command, confirmed: true }, context, deps)).rejects.toMatchObject({
      code: 'CAPTURE_INVALID',
    });
    await expect(confirmCaptureDraft(command, { ...context, authorizeWrite: undefined }, deps)).rejects.toMatchObject({
      code: 'CAPTURE_CONFIRMATION_REQUIRED',
    });
    expect(deps.createTodoPlan).not.toHaveBeenCalled();
    const saved = await confirmCaptureDraft(command, context, deps);
    expect(saved.items.map((row) => row.receipt.status)).toEqual(['created', 'skipped']);
    expect(await confirmCaptureDraft(command, context, deps)).toEqual(saved);
    expect(model).toHaveBeenCalledOnce();
    expect(deps.createTodoPlan).toHaveBeenCalledOnce();
    expect(deps.createTodoPlan).toHaveBeenCalledWith(
      expect.anything(),
      'user1',
      expect.objectContaining({
        title: '交终稿',
        tagIds: ['tag1'],
        checklist: [{ text: '校对' }],
        timing: expect.objectContaining({ anchorDate: '2026-12-14', startTime: null, dueTime: null }),
        singleTaskReminder: expect.objectContaining({ mode: 'none' }),
      }),
    );
  });

  it('blocks foreign scopes, concurrent revisions, and stale or missing source versions', async () => {
    const { context, deps } = fixture();
    deps.loadEvidence = vi.fn(async () => ({
      sourceTexts: { 'note:n': 'https://example.org' },
      coverage: { complete: true, warnings: [] },
    }));
    const draft = await links({ requestId, resourceRefs: [{ type: 'note', id: 'n' }] }, context, deps);
    const key = { draftId: draft.draftId };
    for (const alt of [{ scopeId: 'other' }, { req: { user: { ...context.req.user, id: 'user2' } } }]) {
      await expect(readCaptureDraft(key, { ...context, ...alt }, deps)).rejects.toMatchObject({
        code: 'CAPTURE_NOT_FOUND',
      });
    }
    const update = (name) =>
      reviseCaptureDraft(edit(draft, [{ itemId: draft.items[0].itemId, fields: { name } }]), context, deps);
    const results = await Promise.allSettled([update('甲'), update('乙')]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const latest = await readCaptureDraft(key, context, deps);
    deps.resolveVersions.mockResolvedValueOnce([{ type: 'note', id: 'n', version: 'v2' }]).mockResolvedValueOnce([]);
    await expect(confirmCaptureDraft(confirmation(latest), context, deps)).rejects.toMatchObject({
      code: 'CAPTURE_SOURCE_STALE',
    });
    await expect(readCaptureDraft(key, context, deps)).rejects.toMatchObject({ code: 'CAPTURE_SOURCE_STALE' });
    expect(deps.createBookmark).not.toHaveBeenCalled();
  });

  it('freezes an uncertain commit until the original selection can be replayed', async () => {
    const { context, deps, connection } = fixture();
    const draft = await links({ requestId, text: 'https://example.org' }, context, deps);
    connection.destroy = vi.fn();
    connection.commit.mockRejectedValueOnce(new Error('connection lost'));
    await expect(confirmCaptureDraft(confirmation(draft), context, deps)).rejects.toMatchObject({
      code: 'CAPTURE_COMMIT_UNKNOWN',
    });
    expect(connection.destroy).toHaveBeenCalledOnce();
    expect(connection.release).not.toHaveBeenCalled();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 121000);
    try {
      expect(await readCaptureDraft({ draftId: draft.draftId }, context, deps)).toEqual(draft);
      await expect(
        reviseCaptureDraft(edit(draft, [{ itemId: draft.items[0].itemId, remove: true }]), context, deps),
      ).rejects.toMatchObject({ code: 'CAPTURE_BUSY' });
      const saved = await confirmCaptureDraft(confirmation(draft), context, deps);
      expect(saved.items[0].receipt.status).toBe('created');
      const [initial, replay] = deps.createBookmark.mock.calls;
      expect(replay[0].idempotencyKey).toBe(initial[0].idempotencyKey);
    } finally {
      clock.mockRestore();
    }
  });

  it('R13 确认回滚后改名保留条目号，重新批准时换操作号，原样重试仍用新号', async () => {
    const { context, deps, connection } = fixture();
    const draft = await links({ requestId, text: 'https://example.org' }, context, deps);
    const itemId = draft.items[0].itemId;
    deps.createBookmark.mockRejectedValueOnce(new Error('rollback')).mockRejectedValueOnce(new Error('rollback'));
    const failed = await confirmCaptureDraft(confirmation(draft), context, deps);
    const changed = await reviseCaptureDraft(edit(failed, [{ itemId, fields: { name: '新标题' } }]), context, deps);
    expect(changed.items[0].itemId).toBe(itemId);
    await expect(confirmCaptureDraft(confirmation(failed), context, deps)).rejects.toMatchObject({ code: 'CAPTURE_STALE' });
    context.authorizeWrite.mockResolvedValueOnce(false);
    await expect(confirmCaptureDraft(confirmation(changed), context, deps)).rejects.toMatchObject({
      code: 'CAPTURE_CONFIRMATION_REQUIRED',
    });
    expect(deps.createBookmark).toHaveBeenCalledOnce();
    const again = await confirmCaptureDraft(confirmation(changed), context, deps);
    const result = await confirmCaptureDraft(confirmation(again), context, deps);
    expect(result.items[0].receipt.status).toBe('created');
    expect(connection.rollback).toHaveBeenCalledTimes(2);
    expect(connection.commit).toHaveBeenCalledOnce();
    const [first, next, retry] = deps.createBookmark.mock.calls.map(([args]) => args.idempotencyKey);
    expect(first).not.toBe(next);
    expect(next).toBe(retry);
    expect(JSON.stringify(result)).not.toContain(next);
  });

  it('原操作冲突与后续核对失败均保持冻结，不能改稿换号', async () => {
    const { context, deps } = fixture();
    const draft = await links({ requestId, text: 'https://example.org' }, context, deps);
    deps.createBookmark
      .mockRejectedValueOnce(Object.assign(new Error(), { code: 'BOOKMARK_IDEMPOTENCY_CONFLICT' }))
      .mockRejectedValueOnce(new Error('offline'));
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now');
    try {
      for (const step of [1, 2]) {
        await expect(confirmCaptureDraft(confirmation(draft), context, deps)).rejects.toMatchObject({
          code: 'CAPTURE_COMMIT_UNKNOWN',
        });
        clock.mockReturnValue(now + step * 121000);
        await expect(
          reviseCaptureDraft(edit(draft, [{ itemId: draft.items[0].itemId, remove: true }]), context, deps),
        ).rejects.toMatchObject({ code: 'CAPTURE_BUSY' });
      }
      const [first, retry] = deps.createBookmark.mock.calls;
      expect(first[0].idempotencyKey).toBe(retry[0].idempotencyKey);
    } finally {
      clock.mockRestore();
    }
  });

  it('retries only failed rows, reusing the domain idempotency key with independent transactions', async () => {
    const { context, deps, connection } = fixture();
    const draft = await links(
      { requestId, text: 'https://one.org https://two.org https://three.org https://four.org' },
      context,
      deps,
    );
    const edited = await reviseCaptureDraft(
      edit(draft, [{ itemId: draft.items[3].itemId, remove: true }]),
      context,
      deps,
    );
    deps.createBookmark
      .mockResolvedValueOnce({ id: 'a' })
      .mockRejectedValueOnce(Object.assign(new Error(), { code: 'DUPLICATE_URL' }))
      .mockRejectedValueOnce(new Error('private SQL'));
    const saved = await confirmCaptureDraft(confirmation(edited), context, deps);
    expect(saved.items.map((r) => r.receipt)).toEqual([
      { status: 'created', resourceId: 'a' },
      { status: 'duplicate' },
      { status: 'failed', code: 'CAPTURE_WRITE_FAILED' },
    ]);
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(connection.rollback).toHaveBeenCalledTimes(2);
    const retried = await confirmCaptureDraft(confirmation(saved), context, deps);
    expect(retried.items.map((r) => r.receipt.status)).toEqual(['created', 'duplicate', 'created']);
    expect(deps.createBookmark).toHaveBeenCalledTimes(4);
    const calls = deps.createBookmark.mock.calls;
    expect(calls[2][0].idempotencyKey).toBe(calls[3][0].idempotencyKey);
    await expect(
      reviseCaptureDraft(edit(retried, [{ itemId: draft.items[0].itemId, remove: true }]), context, deps),
    ).rejects.toMatchObject({ code: 'CAPTURE_STALE' });
  });
});

describe('source and billing boundaries', () => {
  it('preserves anchor URLs in rich notes without disclosing hidden content to ordinary skills', async () => {
    const { context, deps } = fixture();
    const resourceRefs = [{ type: 'note', id: 'note1' }];
    deps.database.query.mockResolvedValue([
      [
        {
          id: 'note1',
          type: 'html',
          content:
            '<p><a href="https://example.org/path?k=1&amp;v=2">详情</a></p>' +
            '<img src="https://img.example.org"><script>https://hidden.example.org</script>',
        },
      ],
    ]);
    const draft = await links({ requestId, resourceRefs }, context, deps);
    expect(draft.items).toHaveLength(1);
    expect(draft.items[0]).toMatchObject({
      url: 'https://example.org/path?k=1&v=2',
      sourceId: 'note:note1',
      fields: { name: '详情' },
    });
    const { loadExplicitResourceEvidence } = await import('../../aiSkill/resourceEvidence.js');
    const ordinary = await loadExplicitResourceEvidence({ userId: 'user1', resourceRefs, database: deps.database });
    expect(ordinary.sourceTexts['note:note1']).toBe('详情');
    expect(context.authorizeAi).not.toHaveBeenCalled();
  });

  it('rolls back a confirmed draft if the shared creation gate changes inside the transaction', async () => {
    const { context, deps, connection } = fixture();
    const draft = await todos(input, context, deps);
    const policy = { revision: 1, settings: {} };
    deps.database.query.mockImplementation(async () => [[policy]]);
    deps.createTodoPlan.mockImplementationOnce(async () => {
      policy.revision = 3;
      policy.settings = { 'flow:ai_create_todo/sharedWrite': 3 };
      return { todoId: 'uncommitted' };
    });
    const result = await confirmCaptureDraft(confirmation(draft), context, deps);
    expect(result.items[0].receipt.status).toBe('failed');
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.commit).not.toHaveBeenCalled();
    await expect(confirmCaptureDraft(confirmation(result), context, deps)).rejects.toMatchObject({
      code: 'CAPTURE_WRITE_PAUSED',
    });
    expect(deps.createTodoPlan).toHaveBeenCalledTimes(1);
  });

  it('checks the note entry before asking the model to extract tasks', async () => {
    const { context, deps, model } = fixture();
    const request = { requestId, resourceRefs: [{ type: 'note', id: 'doc1' }], sourceDate: input.sourceDate };
    deps.database.query.mockResolvedValueOnce([[]]);
    await expect(todos(request, context, deps)).rejects.toThrow('CAPABILITY_POLICY_UNAVAILABLE');
    deps.database.query.mockResolvedValue([[{ revision: 2, settings: { 'skill:note.extract_todos/page': -2 } }]]);
    await expect(todos(request, context, deps)).rejects.toMatchObject({ code: 'AI_SKILL_DOMAIN_DISABLED' });
    expect(model).not.toHaveBeenCalled();
  });

  it.each(['note', 'file'])(
    'extracts only from approved %s refs and leaves reminder suggestions inactive',
    async (type) => {
      const { context, deps } = fixture([
        { ...task, timing: 'reminder', timeExpression: '下午3点', sourceQuote: '明天下午3点交稿' },
      ]);
      const resourceRefs = [{ type, id: 'doc1' }];
      const source = type + ':doc1';
      deps.ai.resolveContext = async ({ request }) => ({
        identity: { subjectUserId: 'user1' },
        resourceRefs: request.scope.resourceRefs,
        scopeDigest: 'a'.repeat(64),
      });
      const prepare = vi.fn();
      Object.assign(deps.ai.skillDependencies, {
        prepareExplicitResourceEvidence: prepare,
        loadExplicitResourceEvidence: async () => ({
          evidence: '[1] 明天下午3点交稿',
          sources: [{ id: source }],
          sourceTexts: { [source]: '明天下午3点交稿' },
          coverage: { complete: true, warnings: [] },
        }),
      });
      const draft = await todos(
        { requestId, resourceRefs, sourceDate: input.sourceDate, recognizeImages: type === 'file' },
        context,
        deps,
      );
      expect(context.authorizeAi).toHaveBeenCalledWith(
        expect.objectContaining({
          skillId: type + '.extract_todos',
          resourceRefs: [{ ...resourceRefs[0], version: 'v1' }],
          recognizeImages: type === 'file',
        }),
      );
      expect(prepare).toHaveBeenCalledTimes(type === 'file' ? 1 : 0);
      expect(draft.items[0]).toMatchObject({
        sourceId: source,
        reminderSuggestion: '2026-12-14 15:00:00',
        fields: { dueAt: null, plannedAt: null, remindAt: null },
      });
      deps.resolveVersions.mockImplementation(async ({ resourceRefs, lockForShare }) =>
        lockForShare ? [] : resourceRefs,
      );
      const rejected = await confirmCaptureDraft(confirmation(draft), context, deps);
      expect(rejected.items[0].receipt).toEqual({ status: 'failed', code: 'CAPTURE_SOURCE_STALE' });
      expect(deps.createTodoPlan).not.toHaveBeenCalled();
    },
  );

  it('deduplicates concurrent AI requests and returns empty drafts without charging', async () => {
    const { context, deps, model } = fixture([]);
    const provider = vi.fn(async () => ({
      content: 'fixture',
      usageStatus: 'reported',
      usage: { promptTokens: 7, completionTokens: 3, totalTokens: 10 },
    }));
    const gateway = createAiGateway({ completeClient: provider, streamClient: vi.fn() });
    const quota = {
      reserve: mockReservation({ blocked: false, reserved: 30000, reservationKey: 'capture-test' }),
      reconcile: vi.fn(async () => true),
    };
    delete deps.ai.runExecution;
    deps.ai.execution = { quota };
    deps.ai.persistence = {
      insertAiExecution: vi.fn(),
      updateAiExecutionReservation: vi.fn(),
      renewAiExecutionLease: vi.fn(),
      insertAiProviderSpan: vi.fn(),
      settleAiExecution: vi.fn(),
    };
    model.mockImplementation(async ({ messages, modelPolicy, trace, validateArguments }) => {
      await gateway.complete(messages, { ...modelPolicy, trace });
      return validateArguments({ candidates: [] });
    });
    const concurrent = await Promise.allSettled([todos(input, context, deps), todos(input, context, deps)]);
    expect(concurrent.find(({ status }) => status === 'rejected').reason.code).toBe('CAPTURE_BUSY');
    const draft = await todos(input, context, deps);
    expect(draft.items).toEqual([]);
    expect(model).toHaveBeenCalledOnce();
    expect(provider).toHaveBeenCalledOnce();
    expect(quota.reconcile.mock.calls.map(([, tokens]) => tokens)).toEqual([0]);
    await expect(confirmCaptureDraft(confirmation(draft), context, deps)).rejects.toMatchObject({
      code: 'CAPTURE_EMPTY',
    });
  });

  it('rejects malformed mixed selections and expires without automatically re-requesting AI', async () => {
    const { context, deps, store, model } = fixture();
    for (const data of [
      {
        resourceRefs: [
          { type: 'note', id: '1' },
          { type: 'file', id: '2' },
        ],
      },
      { text, recognizeImages: true },
      {
        resourceRefs: [
          { type: 'note', id: '1' },
          { type: 'note', id: '1' },
        ],
      },
      { text, sourceDate: '2026-02-30' },
    ])
      await expect(todos({ requestId, ...data }, context, deps)).rejects.toMatchObject({ code: 'CAPTURE_INVALID' });
    const draft = await todos(input, context, deps);
    const itemId = draft.items[0].itemId;
    await expect(
      reviseCaptureDraft(edit(draft, [{ itemId, fields: { dueAt: '2026-02-30 10:00:00' } }]), context, deps),
    ).rejects.toMatchObject({ code: 'CAPTURE_INVALID' });
    store.clear();
    await expect(confirmCaptureDraft(confirmation(draft), context, deps)).rejects.toMatchObject({
      code: 'CAPTURE_NOT_FOUND',
    });
    expect(model).toHaveBeenCalledOnce();
    expect(deps.createTodoPlan).not.toHaveBeenCalled();
  });
});
