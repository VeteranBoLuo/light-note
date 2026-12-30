import { effectScope, nextTick, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { useChatPostLinkTitles } from './useChatPostLinkTitles';

const { feedGet } = vi.hoisted(() => ({ feedGet: vi.fn() }));
vi.mock('@/api/communityFeedApi', () => ({ feedGet }));

const id = '4251bc9b-6c2c-4b0b-b00c-7641b5fbff73';
const missing = '4251bc9b-6c2c-4b0b-b00c-7641b5fbff74';
const link = (publicId: string) => `https://boluo66.top/community/posts/${publicId}`;
let componentScope = effectScope();
afterEach(() => {
  componentScope.stop();
  componentScope = effectScope();
  feedGet.mockReset();
});

it('batches duplicate links, caches outcomes and ignores external URLs', async () => {
  feedGet.mockResolvedValueOnce({ items: [{ publicId: id, title: '发帖教程' }] });
  const messages = ref([link(id), link(id) + '?from=/community/feed', link(missing)]);
  const titles = componentScope.run(() => useChatPostLinkTitles(() => 'viewer', () => messages.value, (apply) => apply()))!;
  await nextTick();
  expect(feedGet).toHaveBeenCalledWith('posts/link-titles', { ids: `${id},${missing}` }, expect.any(Object));
  expect([...titles.value]).toEqual([[id, { title: '发帖教程' }], [missing, null]]);
  messages.value.push(`https://example.com/community/posts/${id}`, link(id));
  await nextTick();
  expect(feedGet).toHaveBeenCalledTimes(1);
});

it('ignores responses from a previous account and falls back on a request error', async () => {
  let resolveOld!: (value: { items: Array<{ publicId: string; title: string }> }) => void;
  feedGet.mockImplementationOnce(() => new Promise((resolve) => (resolveOld = resolve)));
  feedGet.mockRejectedValueOnce(new Error('offline'));
  const viewer = ref('old');
  const titles = componentScope.run(() => useChatPostLinkTitles(() => viewer.value, () => [link(id)], (apply) => apply()))!;
  viewer.value = 'new';
  await nextTick();
  resolveOld({ items: [{ publicId: id, title: '仅旧账号可读' }] });
  await nextTick();
  expect(titles.value.get(id)).toBe('failed');
  expect(feedGet.mock.calls[0][2].signal.aborted).toBe(true);
});

it('rechecks post visibility and type when switching between room and direct messages', async () => {
  feedGet
    .mockResolvedValueOnce({ items: [{ publicId: id, title: '更新特辑', isHtml: true }] })
    .mockResolvedValueOnce({ items: [] });
  const scope = ref('room');
  const titles = componentScope.run(() => useChatPostLinkTitles(() => scope.value, () => [link(id)]))!;
  await nextTick();
  expect(titles.value.get(id)).toEqual({ title: '更新特辑', isHtml: true });
  scope.value = '';
  expect(titles.value.size).toBe(0);
  await nextTick();
  scope.value = 'direct';
  expect(titles.value.has(id)).toBe(false);
  await nextTick();
  await nextTick();
  expect(titles.value.get(id)).toBeNull();
  expect(feedGet).toHaveBeenCalledTimes(2);
});
