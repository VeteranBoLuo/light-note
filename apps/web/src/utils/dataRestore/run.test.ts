import { describe, expect, it, vi } from 'vitest';
import { DataRestoreError } from '@/api/dataRestoreApi';
import type { Backup } from './backup';
import { buildRestorePlan, type RestorePlan } from './plan';
import { runRestore, type RestoreJob } from './run';
import { backup, bookmark, file, node, note, requests, same } from './testFixtures';
import { ZipError } from './zip';

/** 按内容记账的假接口：写过什么、按什么顺序写。 */
function server(overrides: Record<string, any> = {}) {
  const log: [string, any][] = [];
  const api = {
    restoreStructure: vi.fn(async (tags: any[], folders: any[]) => {
      log.push(['structure', [...tags, ...folders]]);
      const make = (items: any[]) =>
        items.map((item) => ({ id: item.id, status: 'added' as const, targetId: `new-${item.id}` }));
      return { tags: make(tags), folders: make(folders) };
    }),
    restoreItems: vi.fn(async (action: string, _account: string, items: any[], extra: any) => {
      log.push([action, items, extra] as any);
      return items.map((item) => ({
        id: item.id,
        status: item.replace || item.targetId ? 'replaced' : 'added',
        targetId: item.targetId || item.id,
      }));
    }),
    restoreFile: vi.fn(async (item: any, source: any) => {
      log.push(['file', { item, upload: Boolean(source) }]);
      return { id: item.id, status: 'added', targetId: item.targetId || item.trashedId || `new-${item.id}` };
    }),
    uploadImages: vi.fn(async (_account: string, images: any[]) => {
      log.push(['images', images.map((image) => image.name)]);
      return images.map((image) => ({ id: image.name, status: 'added' as const }));
    }),
    trashItems: vi.fn(async (items: any) => {
      log.push(['trash', items]);
      return { trashed: { notes: items.notes.length, bookmarks: items.bookmarks.length, files: items.files.length } };
    }),
    ...overrides,
  };
  return { api: api as any, log, of: (name: string) => log.filter(([key]) => key === name).map(([, value]) => value) };
}
async function planOf(source: Backup, change: (now: Awaited<ReturnType<typeof same>>) => void = () => undefined) {
  const now = await same(source);
  change(now);
  return buildRestorePlan(source, now, requests());
}
const job = (plan: RestorePlan, extra: Partial<RestoreJob> = {}): RestoreJob => ({
  plan,
  add: plan.add,
  replace: [],
  back: false,
  shareAcknowledged: false,
  signal: new AbortController().signal,
  onProgress: vi.fn(),
  ...extra,
});

describe('执行恢复', () => {
  it('先建标签和文件夹，再按书签、文件、笔记写入，笔记里用新的编号', async () => {
    const source = backup({
      notes: [note('a', { tags: ['t'], content: '见 [文件](/cloudSpace?fileId=1)' })],
      bookmarks: [bookmark('m', { tags: ['t'] })],
      files: [file('1', { folderId: 'f' })],
      tags: [node('p', '工作'), node('t', '周报', 'p'), node('unused', '没用到')],
      folders: [node('f', '合同')],
    });
    const plan = await planOf(source, (now) => {
      now.notes = [{ ...now.notes[0], id: 'other', tags: [] }];
      Object.assign(now, { bookmarks: [], files: [], tags: [], folders: [] });
    });
    const { api, log, of } = server();
    const onProgress = vi.fn();
    const result = await runRestore(job(plan, { onProgress }), api);
    expect(result).toEqual({ added: 3, replaced: 0, trashed: 0, failures: [], interrupted: false });
    expect(log.map(([key]) => key)).toEqual(['structure', 'structure', 'bookmarks', 'file', 'notes']);
    // 只建用得到的标签，上级一起带上。
    expect(of('structure')[0]).toEqual([
      expect.objectContaining({ id: 'p', parentId: null }),
      expect.objectContaining({ id: 't', parentKey: 'p' }),
    ]);
    expect(of('bookmarks')[0][0].tagIds).toEqual(['new-t']);
    expect(of('file')[0]).toMatchObject({ upload: true, item: { folderId: 'new-f' } });
    expect(of('notes')[0][0]).toMatchObject({ tagIds: ['new-t'], content: '见 [文件](/cloudSpace?fileId=new-1)' });
    expect(onProgress.mock.calls.at(-1)).toEqual(['notes', 1]);
  });

  it('空账号和回到备份时补齐整套标签，回到备份还会移走多出来的', async () => {
    const source = backup({ notes: [note('a')], tags: [node('t', '工作')], folders: [node('f', '合同')] });
    const fresh = await planOf(source, (now) => Object.assign(now, { notes: [], tags: [], folders: [] }));
    const first = server();
    await runRestore(job(fresh), first.api);
    expect(
      first
        .of('structure')
        .flat()
        .map((item: any) => item.id),
    ).toEqual(['t', 'f']);

    const plan = await planOf(source, (now) => now.notes.push({ ...now.notes[0], id: 'late' }));
    const second = server();
    expect((await runRestore(job(plan, { back: true }), second.api)).trashed).toBe(1);
    expect(second.of('trash')).toEqual([{ notes: ['late'], bookmarks: [], files: [] }]);
    const merge = server();
    expect((await runRestore(job(plan), merge.api)).trashed).toBe(0);
    expect(merge.log).toEqual([]);
  });

  it('上级没有一起恢复时，笔记放到最近的、还在的那一层', async () => {
    const source = backup({
      notes: [
        note('root'),
        note('mid', { parentId: 'root' }),
        note('x', { parentId: 'mid', sort: 0 }),
        note('leaf', { parentId: 'mid', sort: 1 }),
      ],
    });
    const plan = await planOf(source, (now) => {
      now.notes = now.notes.filter((item) => item.id === 'root');
    });
    const { api, of } = server();
    await runRestore(job(plan, { add: plan.add.filter((item) => item.id !== 'mid') }), api);
    const items = of('notes')[0];
    expect(items.map((item: any) => [item.id, item.parentId, item.previousId])).toEqual([
      ['x', 'root', undefined],
      ['leaf', 'root', 'x'],
    ]);
  });

  it('换回备份里的内容时带上对比时的版本，确认过的公开分享一起传', async () => {
    const source = backup({ notes: [note('a')], files: [file('1')] });
    const plan = await planOf(source, (now) => {
      now.notes[0].hash = '';
      now.files[0].version = 'changed';
    });
    const { api, log, of } = server();
    const result = await runRestore(job(plan, { add: [], replace: plan.changed, shareAcknowledged: true }), api);
    expect(result).toMatchObject({ added: 0, replaced: 2 });
    expect(of('notes')[0][0]).toMatchObject({ replace: true, revision: 3 });
    expect((log.find(([key]) => key === 'notes') as any)[2]).toEqual({ shareExposureAcknowledged: true });
    expect(of('file')[0]).toMatchObject({ upload: true, item: { targetId: '1' } });
  });

  it('只改了名字或位置的文件不重新上传', async () => {
    const plan = await planOf(backup({ files: [file('1')] }), (now) => (now.files[0].name = '改过.pdf'));
    const { api, of } = server();
    await runRestore(job(plan, { add: [], replace: plan.changed }), api);
    expect(of('file')[0].upload).toBe(false);
  });

  it('一项失败不影响其他项，并留下能看懂的原因', async () => {
    const source = backup({
      notes: [note('a'), note('b')],
      files: [file('1'), file('2')],
      read: vi.fn(async (path: string) => {
        if (path.includes('1')) throw new ZipError('BROKEN');
        return new Blob(['x']);
      }),
    });
    const plan = await planOf(source, (now) => Object.assign(now, { notes: [], files: [] }));
    const { api } = server({
      restoreFile: async (item: any, upload: any) => {
        await upload.read();
        return { id: item.id, status: 'added', targetId: item.id };
      },
      restoreItems: async (_action: string, _account: string, items: any[]) =>
        items.map((item) =>
          item.id === 'a'
            ? { id: 'a', status: 'failed', code: 'CONTENT_TOO_LONG' }
            : { id: item.id, status: 'added', targetId: item.id },
        ),
    });
    const result = await runRestore(job(plan), api);
    expect(result).toMatchObject({ added: 2, interrupted: false });
    expect(result.failures.map(({ key, code }) => [key, code])).toEqual([
      ['files:1', 'BACKUP_BROKEN'],
      ['notes:a', 'CONTENT_TOO_LONG'],
    ]);
  });

  it('图片传不上去时笔记照常恢复，并保留原来的图片地址', async () => {
    const [good, bad] = ['/uploads/file-1.png', '/uploads/file-2.png'];
    const source = backup({
      notes: [note('a', { content: `![](${good}) ![](${bad})`, images: { [good]: 'i/1.png', [bad]: 'i/2.png' } })],
      read: async () => new Blob(['x']),
    });
    const now = await same(source);
    now.notes = [];
    const ask = requests();
    ask.checkImages.mockImplementation(async (names) =>
      names.map((name) => ({ name, url: `/uploads/restore-${name}`, ready: false })),
    );
    const plan = await buildRestorePlan(source, now, ask);
    const { api, of } = server({
      uploadImages: async (_account: string, images: any[]) =>
        images.map(({ name }) =>
          name === 'file-2.png' ? { id: name, status: 'failed', code: 'IMAGE_INVALID' } : { id: name, status: 'added' },
        ),
    });
    const result = await runRestore(job(plan), api);
    expect(of('notes')[0][0].content).toBe(`![](/uploads/restore-file-1.png) ![](${bad})`);
    expect(result).toMatchObject({ added: 1, failures: [{ key: '', kind: 'image', code: 'IMAGE_INVALID' }] });
    // 再试时只传还没成功的那张。
    expect([...plan.images.keys()]).toEqual(['file-2.png']);
  });

  it('断网时停在半路，剩下的都算没恢复，也不会移走任何资料', async () => {
    const source = backup({ notes: [note('a')], bookmarks: [bookmark('m')], files: [file('1')] });
    const plan = await planOf(source, (now) => {
      now.notes = [{ ...now.notes[0], id: 'late' }];
      Object.assign(now, { bookmarks: [], files: [] });
    });
    const { api, of } = server({
      restoreFile: async () => {
        throw new DataRestoreError('NETWORK', true);
      },
    });
    const result = await runRestore(job(plan, { back: true }), api);
    expect(result).toMatchObject({ added: 1, trashed: 0, interrupted: true });
    expect(result.failures.map(({ key, kind }) => [key, kind])).toEqual([
      ['notes:a', 'notes'],
      ['files:1', 'files'],
      ['', 'trash'],
    ]);
    expect([of('notes'), of('trash')]).toEqual([[], []]);
  });

  it('停止后不再发新的请求', async () => {
    const source = backup({ bookmarks: Array.from({ length: 45 }, (_, index) => bookmark(`m${index}`)) });
    const plan = await planOf(source, (now) => (now.bookmarks = []));
    const controller = new AbortController();
    const { api } = server();
    const restoreItems = api.restoreItems;
    api.restoreItems = vi.fn(async (...args: any[]) => {
      controller.abort(new Error('RESTORE_STOPPED'));
      return restoreItems(...args);
    });
    await expect(runRestore(job(plan, { signal: controller.signal }), api)).rejects.toThrow('RESTORE_STOPPED');
    expect(api.restoreItems).toHaveBeenCalledTimes(1);
  });
});
