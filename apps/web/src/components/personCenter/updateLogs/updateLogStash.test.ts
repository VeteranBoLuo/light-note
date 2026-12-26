import { afterEach, expect, it, vi } from 'vitest';
import { readUpdateLogStash, removeUpdateLogStash, writeUpdateLogStash } from './updateLogStash';

const stash = {
  form: { title: '标题', productVersion: '1.0.0', publishDate: '2026-12-23', summary: '', contentMarkdown: '正文' },
  pendingImageKeys: ['a.png'],
  basedOn: '旧内容',
};
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it('按账号和日志分开保存，互不影响', () => {
  expect(writeUpdateLogStash('u1', 'log-1', stash)).toBe(true);
  expect(readUpdateLogStash('u1', 'log-1')).toEqual(stash);
  expect(readUpdateLogStash('u1', '')).toBeNull();
  expect(readUpdateLogStash('u2', 'log-1')).toBeNull();
  removeUpdateLogStash('u1', 'log-1');
  expect(readUpdateLogStash('u1', 'log-1')).toBeNull();
});

it('写不进去时如实返回失败，内容损坏时当作没有暂存', () => {
  writeUpdateLogStash('u1', 'broken', { ...stash, form: { title: '只有标题' } as never });
  expect(readUpdateLogStash('u1', 'broken')).toBeNull();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('quota', 'QuotaExceededError');
  });
  expect(writeUpdateLogStash('u1', 'log-1', stash)).toBe(false);
});
