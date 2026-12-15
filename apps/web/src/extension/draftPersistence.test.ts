import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStoredExtensionDraft, createExtensionDraftPersistence } from './draftPersistence';
import { listAccountDrafts, removeAccountDraft } from './useAccountDraft';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('浏览器插件草稿持久化队列', () => {
  it('串行写入，丢弃时等待在途写入后再清除且拒绝后续回写', async () => {
    const first = deferred();
    const started = deferred();
    const calls: string[] = [];
    const persistence = createExtensionDraftPersistence(
      vi.fn(async (value: string) => {
        calls.push(`write:${value}:start`);
        if (value === 'first') {
          started.resolve();
          await first.promise;
        }
        calls.push(`write:${value}:end`);
      }),
      vi.fn(async () => {
        calls.push('clear');
      }),
    );

    void persistence.save('first');
    void persistence.save('second');
    await started.promise;
    const discardPromise = persistence.discard();
    void persistence.save('after-discard');
    first.resolve();
    await discardPromise;

    expect(calls).toEqual(['write:first:start', 'write:first:end', 'clear']);
  });

  it('单次写入失败不会阻断后续草稿保存', async () => {
    const write = vi.fn().mockRejectedValueOnce(new Error('storage unavailable')).mockResolvedValueOnce(undefined);
    const persistence = createExtensionDraftPersistence(
      write,
      vi.fn(async () => undefined),
    );

    await persistence.save('first').catch(() => undefined);
    await persistence.save('second');

    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith('second');
  });
});

describe('浏览器插件账号草稿', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('兼容无标题的旧草稿，删除选中条目时保留同账号的另一条和其他账号内容', async () => {
    const records: Record<string, unknown> = {
      'lightNoteDraft:note:a': { revision: 'first', value: { title: '', content: '\n# 我的笔记\n第二行' } },
      'lightNoteDraft:note:b': { revision: 'other', value: { title: '另一账号' } },
      'lightNoteDraftIndex:note:a': { html: { title: '', updatedAt: 12 } },
      'lightNoteDraft:note:a:html': {
        revision: 'second',
        value: { type: 'html', title: '', content: '<p><br></p><p>首行<strong>正文</strong></p><p>末行</p>' },
      },
    };
    const local = {
      get: async (keys: string | string[]) => Object.fromEntries([keys].flat().map((key) => [key, records[key]])),
      set: async (values: Record<string, unknown>) => Object.assign(records, values),
      remove: async (key: string) => delete records[key],
    };
    vi.stubGlobal('chrome', { storage: { local } });
    vi.stubGlobal('navigator', { locks: { request: (_key: string, run: () => unknown) => run() } });
    const drafts = await listAccountDrafts('a');
    expect(drafts.map((draft) => draft.title)).toEqual(['首行正文', '我的笔记']);
    await removeAccountDraft('a', drafts[1]);
    expect((await listAccountDrafts('a')).map((draft) => draft.title)).toEqual(['首行正文']);
    expect((await listAccountDrafts('b'))[0].title).toBe('另一账号');
  });

  it('另一窗口的草稿更新不会被旧窗口覆盖或清理', async () => {
    const records: Record<string, unknown> = {};
    const area = {
      get: async (key: string) => ({ [key]: records[key] }),
      set: async (values: Record<string, unknown>) => {
        Object.assign(records, values);
      },
      remove: async (key: string) => {
        delete records[key];
      },
    } as chrome.storage.StorageArea;
    vi.stubGlobal('navigator', { locks: { request: (_key: string, run: () => unknown) => run() } });
    const first = createStoredExtensionDraft<string>(area, 'todo:a');
    const second = createStoredExtensionDraft<string>(area, 'todo:a');
    await expect(first.load()).resolves.toBeNull();
    await expect(second.load()).resolves.toBeNull();
    await second.save('new draft');
    await expect(first.save('old draft')).rejects.toThrow('EXTENSION_DRAFT_CHANGED');
    await first.discard();
    await expect(createStoredExtensionDraft<string>(area, 'todo:a').load()).resolves.toBe('new draft');
    await expect(createStoredExtensionDraft<string>(area, 'todo:b').load()).resolves.toBeNull();
  });
});

it('同一账号可新建独立草稿，保存其中一条后其余草稿仍可继续', async () => {
  const records: Record<string, unknown> = {};
  const area = {
    get: async (key: string) => ({ [key]: records[key] }),
    set: async (values: Record<string, unknown>) => {
      Object.assign(records, values);
    },
    remove: async (key: string) => {
      delete records[key];
    },
  } as chrome.storage.StorageArea;
  const open = (id: string) =>
    createStoredExtensionDraft<string>(area, 'draft:' + id, { key: 'index', id, title: (value) => value });
  vi.stubGlobal('navigator', { locks: { request: (_key: string, run: () => unknown) => run() } });
  try {
    const first = open('1');
    await first.save('旧稿');
    const next = open('2');
    await expect(next.load()).resolves.toBeNull();
    await next.save('新稿');
    expect(Object.keys(records.index as object)).toHaveLength(2);
    const before = (records.index as Record<string, { revision: string }>)['2'].revision;
    await next.save('其他窗口刚刚修改的新稿');
    await expect(open('2').removeRevision(before)).rejects.toThrow('EXTENSION_DRAFT_CHANGED');
    expect(await open('2').load()).toBe('其他窗口刚刚修改的新稿');
    const current = (records.index as Record<string, { revision: string }>)['2'].revision;
    await open('2').removeRevision(current);
    expect(Object.keys(records.index as object)).toEqual(['1']);
    await expect(open('1').load()).resolves.toBe('旧稿');
    await expect(open('2').load()).resolves.toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});
