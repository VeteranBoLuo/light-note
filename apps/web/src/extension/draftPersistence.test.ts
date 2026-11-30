import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStoredExtensionDraft, createExtensionDraftPersistence } from './draftPersistence';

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

  it('另一窗口的草稿更新不会被旧窗口覆盖或清理', async () => {
    const records: Record<string, unknown> = {};
    const area = {
      get: async (key: string) => ({ [key]: records[key] }),
      set: async (values: Record<string, unknown>) => { Object.assign(records, values); },
      remove: async (key: string) => { delete records[key]; },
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
