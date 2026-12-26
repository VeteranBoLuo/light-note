import { describe, expect, it } from 'vitest';
import { finalizeNoteLinks, planPlacement, resolveParentId, selectedFolderIds } from './structure.js';

const row = (id, parent = null, extra = {}) => ({
  id,
  parent_item_id: parent,
  type: 'markdown',
  status: 'ready',
  selected: 1,
  note_id: null,
  ...extra,
});

describe('文件夹变成上级页面', () => {
  it('只保留下面有选中笔记的文件夹', () => {
    const rows = [
      row('a', null, { type: 'folder' }),
      row('b', 'a', { type: 'folder' }),
      row('note', 'b'),
      row('empty', 'a', { type: 'folder' }),
      row('skipped', 'empty', { selected: 0 }),
    ];
    expect(selectedFolderIds(rows, ['note']).sort()).toEqual(['a', 'b']);
  });
});

describe('导入落点', () => {
  const place = ({ trails, targetId, ...input }) =>
    resolveParentId({ ...planPlacement(input), targetId, trailOf: async (id) => trails[id] || [] });
  it('上级没选中或已被删除时继续往上找', async () => {
    const rows = [
      row('top', null, { status: 'completed', note_id: 'top-note' }),
      row('deleted', 'top', { status: 'completed', note_id: 'gone' }),
      row('unselected', 'deleted', { selected: 0 }),
      row('item', 'unselected'),
    ];
    const input = { rows, item: rows[3], targetId: 'target', trails: { 'top-note': ['target', 'top-note'] } };
    expect(await place({ ...input, keepFolders: true })).toBe('top-note');
    expect(await place({ ...input, keepFolders: false })).toBe('target');
    expect(planPlacement({ ...input, keepFolders: false }).siblings).toEqual(['top', 'deleted', 'item']);
  });
  it('太深的内容放到能放下的最深一层', async () => {
    const trails = { n8: Array.from({ length: 8 }, (_, i) => `n${i + 1}`) };
    const rows = [row('parent', null, { status: 'completed', note_id: 'n8' }), row('item', 'parent')];
    expect(await place({ rows, item: rows[1], keepFolders: true, targetId: null, trails })).toBe('n7');
  });
});

describe('内部链接', () => {
  const id = '00000000-0000-0000-0000-000000000001';
  const url = `https://note-import.invalid/note/${id}`;
  it.each([
    ['markdown', `[a\\]b](${url})`, '[a\\]b](/noteLibrary/n)', 'a\\]b'],
    ['markdown', `<a href="${url}">x</a>`, '<a href="/noteLibrary/n">x</a>', '<a href="#">x</a>'],
    ['html', `<p><a href="${url}" target="_blank" rel="noopener">x <b>y</b></a></p>`, '<p><a href="/noteLibrary/n">x <b>y</b></a></p>', '<p>x <b>y</b></p>'],
  ])('%s %s', (type, source, linked, text) => {
    expect(finalizeNoteLinks(source, type, () => '/noteLibrary/n')).toBe(linked);
    expect(finalizeNoteLinks(source, type, () => null)).toBe(text);
  });
});
