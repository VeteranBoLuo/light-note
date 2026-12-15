import { expect, it } from 'vitest';
import { bookmarkDirectoryCounts } from './bookmarkTagTree';

it('counts a bookmark only once per ancestor even across branches and nested tags', () => {
  const counts = bookmarkDirectoryCounts([
    { id: 'a', name: 'A', bookmarkList: ['1'] },
    { id: 'b', name: 'B', parentId: 'a', bookmarkList: ['1', '2'] },
    { id: 'c', name: 'C', parentId: 'a', bookmarkList: ['2'] },
    { id: 'd', name: 'D', parentId: 'b', bookmarkList: ['3'] },
    { id: 'e', name: 'E' },
  ]);
  expect(counts.get('a')).toEqual({ direct: 1, total: 3 });
  expect(counts.get('b')).toEqual({ direct: 2, total: 3 });
  expect(counts.get('c')).toEqual({ direct: 1, total: 1 });
  expect(counts.get('e')).toEqual({ direct: 0, total: 0 });
});
