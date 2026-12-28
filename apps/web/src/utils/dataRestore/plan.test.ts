import { describe, expect, it } from 'vitest';
import { compareExcerpts, contentHash, retargetContent, type ContentTargets } from './content';
import { buildRestorePlan, uploadBytes } from './plan';
import { countExposedNotes } from './run';
import { backup, bookmark, file, node, note, requests, same } from './testFixtures';

describe('对比备份和现在的资料', () => {
  it('没有差别时什么都不列，也不多发请求', async () => {
    const source = backup({
      notes: [note('a', { tags: ['t'] }), note('b', { parentId: 'a' })],
      bookmarks: [bookmark('m', { tags: ['t'] })],
      files: [file('1', { folderId: 'f' })],
      tags: [node('t', '工作')],
      folders: [node('f', '合同')],
    });
    const ask = requests();
    const plan = await buildRestorePlan(source, await same(source), ask);
    expect([plan.total, plan.add, plan.changed, plan.extra]).toEqual([4, [], [], []]);
    expect(ask.checkImages).not.toHaveBeenCalled();
    expect(ask.readContents).not.toHaveBeenCalled();
  });

  it('缺少、不同和多出来的分开列出，位置和差异能直接看', async () => {
    const source = backup({
      notes: [
        note('a', { title: '年度计划', content: '目标：读 12 本书' }),
        note('b', { title: '子页', parentId: 'a' }),
      ],
      bookmarks: [bookmark('m'), bookmark('gone')],
      files: [file('1'), file('2')],
      tags: [node('t', '工作')],
    });
    const now = await same(source);
    now.notes = [
      { ...now.notes[0], hash: 'x'.repeat(64) },
      { ...now.notes[0], id: 'new', title: '后来写的' },
    ];
    now.bookmarks = [
      { ...now.bookmarks[0], tags: ['t'] },
      { ...now.bookmarks[0], id: 'late', url: 'https://late.example.com/' },
    ];
    now.files = [{ ...now.files[0], version: 'changed', size: 80 }];
    const plan = await buildRestorePlan(source, now, requests({ a: '目标：读 8 本书' }));
    expect(plan.add.map((item) => [item.key, item.place])).toEqual([
      ['notes:b', '年度计划'],
      ['bookmarks:gone', 'gone.example.com'],
      ['files:2', ''],
    ]);
    expect(plan.changed.map((item) => [item.key, item.fields])).toEqual([
      ['notes:a', ['content']],
      ['bookmarks:m', ['tags']],
      ['files:1', ['content']],
    ]);
    expect(plan.changed[0].now[0].parts.filter((part) => part.changed).map((part) => part.text)).toEqual(['8']);
    expect(plan.changed[0].backup[0].parts.filter((part) => part.changed).map((part) => part.text)).toEqual(['12']);
    expect(plan.extra.map((item) => item.key)).toEqual(['notes:new', 'bookmarks:late']);
    expect(uploadBytes(plan.add, plan.changed)).toBe(200);
  });

  it('改过名的标签按编号认，不算不同；删掉的标签算不同', async () => {
    const source = backup({ notes: [note('a', { tags: ['t'] })], tags: [node('t', '工作')] });
    const renamed = await same(source);
    renamed.tags[0].name = '上班';
    expect((await buildRestorePlan(source, renamed, requests())).changed).toEqual([]);
    const removed = await same(source);
    removed.tags = [];
    removed.notes[0].tags = [];
    expect((await buildRestorePlan(source, removed, requests())).changed[0].fields).toEqual(['tags']);
  });

  it('换账号时按网址、文件名和层级名称对应，笔记用固定的新编号', async () => {
    const source = backup({
      notes: [note('a', { tags: ['t'], content: '看 [子页](/noteLibrary/b)' }), note('b')],
      bookmarks: [bookmark('m')],
      files: [file('1', { folderId: 'f' })],
      tags: [node('p', '工作'), node('t', '周报', 'p')],
      folders: [node('f', '合同')],
    });
    const now = await same(source);
    now.sameAccount = false;
    now.noteIds = { a: 'a2', b: 'b2' };
    now.notes = [{ ...now.notes[0], id: 'a2', tags: ['t2'], hash: await contentHash('看 [子页](/noteLibrary/b2)') }];
    now.bookmarks[0] = { ...now.bookmarks[0], id: 'm2', url: 'https://m.example.com' };
    now.files[0] = { ...now.files[0], id: '9', folderId: 'f2', version: 'other' };
    now.tags = [
      { id: 'p2', name: '工作', parentId: null },
      { id: 't2', name: '周报', parentId: 'p2' },
    ];
    now.folders = [{ id: 'f2', name: '合同', parentId: null }];
    const plan = await buildRestorePlan(source, now, requests());
    expect(plan.changed).toEqual([]);
    expect(plan.add.map((item) => item.key)).toEqual(['notes:b']);
    expect(plan.extra).toEqual([]);
    expect(Object.fromEntries(plan.targets.tags)).toEqual({ p: 'p2', t: 't2' });
  });

  it('只备份了笔记时，书签和文件不算多出来的；没备份成功的也不移走', async () => {
    const source = backup({
      types: ['notes'],
      notes: [note('a')],
      missing: [{ kind: 'notes', id: 'lost', title: '没存上' }],
    });
    const now = await same(source);
    now.notes.push({ ...now.notes[0], id: 'lost' }, { ...now.notes[0], id: 'late' });
    now.bookmarks = [
      { id: 'm', title: '', url: 'https://m.example.com', description: '', top: false, tags: [], archived: false },
    ];
    expect((await buildRestorePlan(source, now, requests())).extra.map((item) => item.key)).toEqual(['notes:late']);
  });

  it('回收站里还有同样的文件时直接取回，不再上传', async () => {
    const source = backup({ files: [file('1'), file('2')] });
    const now = await same(source);
    now.files[0].trashed = true;
    now.files[1] = { ...now.files[1], trashed: true, version: 'changed' };
    const plan = await buildRestorePlan(source, now, requests());
    expect(plan.add.map((item) => item.trashedId)).toEqual(['1', undefined]);
    expect(uploadBytes(plan.add, [])).toBe(100);
  });

  it('只换了图片地址的笔记不算不同；丢了的图片列入上传', async () => {
    const address = '/uploads/file-1.png';
    const source = backup({
      notes: [note('a', { content: `![](${address})`, images: { [address]: '笔记/images/1.png' } })],
    });
    const now = await same(source);
    now.notes[0].hash = await contentHash('![](/uploads/restore-1.png)');
    const ask = requests();
    ask.checkImages.mockResolvedValue([{ name: 'file-1.png', url: '/uploads/restore-1.png', ready: false }]);
    const plan = await buildRestorePlan(source, now, ask);
    expect(plan.changed).toEqual([]);
    expect(plan.images.get('file-1.png')).toEqual({ path: '笔记/images/1.png', url: '/uploads/restore-1.png' });
  });

  it('层级成环的旧数据不会漏掉笔记', async () => {
    const source = backup({ notes: [note('a', { parentId: 'b' }), note('b', { parentId: 'a' }), note('c')] });
    const now = await same(backup());
    const plan = await buildRestorePlan(source, now, requests());
    expect(plan.add.map((item) => item.id).sort()).toEqual(['a', 'b', 'c']);
    expect(plan.fresh).toBe(true);
  });

  it('加回公开分享目录里的笔记会被数出来，原来就在里面的不算', async () => {
    const source = backup({
      notes: [note('root'), note('in', { parentId: 'root' }), note('back', { parentId: 'root' }), note('out')],
    });
    const now = await same(source);
    now.sharedNoteIds = ['root'];
    now.notes = now.notes.filter((item) => item.id !== 'back' && item.id !== 'out');
    now.notes[1].hash = '';
    const plan = await buildRestorePlan(source, now, requests());
    expect(countExposedNotes(plan, plan.add, plan.changed)).toBe(1);
    expect(countExposedNotes(plan, [], plan.changed)).toBe(0);
  });
});

describe('正文处理', () => {
  const targets = (extra: Partial<ContentTargets>): ContentTargets => ({
    images: new Map(),
    notes: new Map(),
    bookmarks: new Map(),
    files: new Map(),
    tags: new Map(),
    ...extra,
  });
  it('一次换完图片和站内链接，手绘内容不动', () => {
    const map = targets({
      images: new Map([
        ['/uploads/a.png', '/uploads/b.png'],
        ['https://boluo66.top/uploads/a.png', '/uploads/b.png'],
        ['/uploads/b.png', '/uploads/c.png'],
      ]),
      notes: new Map([['n1', 'n2']]),
      files: new Map([['7', '8']]),
    });
    const content =
      '![](https://boluo66.top/uploads/a.png) ![](/uploads/b.png) /noteLibrary/n1 /noteLibrary/n10 /cloudSpace?fileId=7#p';
    expect(retargetContent(content, 'markdown', map)).toBe(
      '![](/uploads/b.png) ![](/uploads/c.png) /noteLibrary/n2 /noteLibrary/n10 /cloudSpace?fileId=8#p',
    );
    expect(retargetContent('{"a":"/noteLibrary/n1"}', 'drawing', map)).toContain('n1');
  });

  it('差异从第一处不同附近截取，超长内容不会全部比较', () => {
    const head = '开头相同'.repeat(1000);
    const [now, before] = compareExcerpts(`${head}今天读完三本`, `${head}今天读完五本`);
    expect(now.filter((part) => part.changed)).toEqual([{ text: '三', changed: true }]);
    expect(before.filter((part) => part.changed)).toEqual([{ text: '五', changed: true }]);
    expect(now[0].text.startsWith('…')).toBe(true);
    expect(now.map((part) => part.text).join('').length).toBeLessThan(100);
  });
});
