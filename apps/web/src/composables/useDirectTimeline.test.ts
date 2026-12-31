import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, ref } from 'vue';
import { getDirectMessages, readDirectMessage } from '@/api/communityDirectApi';
import { clearCommunityChatDraftMemory, getDirectReadingAnchor, rememberDirectReadingAnchor } from './useCommunityChatDraftMemory';
import { useDirectTimeline } from './useDirectTimeline';

vi.mock('@/api/communityDirectApi', () => ({
  getDirectMessages: vi.fn(),
  readDirectMessage: vi.fn(),
}));
vi.mock('./useCommunityChatUnread', () => ({
  useCommunityChatUnread: () => ({ directRevision: ref(0), refreshAfterDirectRead: vi.fn() }),
}));

let unmount: (() => void) | undefined;

afterEach(() => {
  unmount?.();
  clearCommunityChatDraftMemory();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function mountTimeline(expectedTop = 600, rowTop = 350) {
  const viewport = document.createElement('div');
  const content = document.createElement('div');
  viewport.append(content);
  let scrollHeight = 1000;
  let scrollTop = 0;
  const row = document.createElement('article');
  row.dataset.message = 'latest';
  row.getBoundingClientRect = () => ({ top: rowTop - scrollTop, bottom: rowTop + 100 - scrollTop } as DOMRect);
  content.append(row);
  Object.defineProperties(viewport, {
    clientHeight: { get: () => 400 },
    scrollHeight: { get: () => scrollHeight },
    scrollTop: {
      get: () => scrollTop,
      set: (value: number) => { scrollTop = Math.max(0, Math.min(value, scrollHeight - 400)); },
    },
  });
  let resize: ResizeObserverCallback | undefined;
  const observed = new Set<Element>();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { resize = callback; }
    observe(element: Element) { observed.add(element); }
    disconnect() { observed.clear(); }
  });
  function resizeContent(height: number) {
    scrollHeight = height;
    if (observed.has(content)) resize?.([], {} as ResizeObserver);
  }

  vi.mocked(getDirectMessages).mockResolvedValue({
    status: 200,
    msg: '',
    data: { peer: { userPublicId: 'peer' }, items: [{ publicId: 'latest', attachments: [] }] },
  });
  vi.mocked(readDirectMessage).mockResolvedValue({ status: 200, msg: '', data: { readThrough: 'latest' } });
  let timeline!: ReturnType<typeof useDirectTimeline>;
  const app = createApp({
    setup() {
      timeline = useDirectTimeline('owner:user', 'peer', ref(viewport), ref(content), () => false);
      return () => null;
    },
  });
  app.mount(document.createElement('div'));
  unmount = () => app.unmount();

  await vi.waitFor(() => expect(scrollTop).toBe(expectedTop));
  return { viewport, timeline, resizeContent };
}

it('切回私聊时按消息恢复部分可见的首行，手动回到底部后再打开最新页', async () => {
  const first = await mountTimeline();
  first.viewport.scrollTop = 375;
  first.timeline.onScroll();
  unmount?.();
  expect(getDirectReadingAnchor('owner:user', 'peer')?.offsetTop).toBe(-25);
  expect(getDirectReadingAnchor('owner:user', 'other')).toBeUndefined();
  expect(getDirectReadingAnchor('other:user', 'peer')).toBeUndefined();

  vi.mocked(readDirectMessage).mockClear();
  const restored = await mountTimeline(445, 420);
  expect(getDirectMessages).toHaveBeenLastCalledWith('peer', { around: 'latest' }, expect.anything());
  expect(restored.timeline.selected.value).toBe('');
  expect(restored.timeline.followingLatest.value).toBe(false);
  expect(readDirectMessage).not.toHaveBeenCalled();
  restored.viewport.scrollTop = 600;
  restored.timeline.onScroll();
  unmount?.();
  await mountTimeline();
  expect(getDirectMessages).toHaveBeenLastCalledWith('peer', {}, expect.anything());
});

it('私聊恢复后距离最新消息还有 5px 时保持未读，进入 4px 范围后确认一次', async () => {
  rememberDirectReadingAnchor('owner:user', 'peer', { publicId: 'latest', offsetTop: -25, scrollTop: 375, scrollHeight: 1000 });
  const { timeline, viewport } = await mountTimeline(375);
  viewport.scrollTop = 595;
  timeline.onScroll();
  expect(readDirectMessage).not.toHaveBeenCalled();
  viewport.scrollTop = 596;
  timeline.onScroll();
  await nextTick();
  viewport.scrollTop = 600;
  timeline.onScroll();
  expect(readDirectMessage).toHaveBeenCalledTimes(1);
  expect(readDirectMessage).toHaveBeenCalledWith('peer', 'latest');
});

it('私聊定位到最后一条、已经停在底部时视为看到最新，稳定可见后确认已读但不改为跟随', async () => {
  vi.useFakeTimers();
  try {
    rememberDirectReadingAnchor('owner:user', 'peer', { publicId: 'latest', offsetTop: -250, scrollTop: 600, scrollHeight: 1000 });
    const { timeline } = await mountTimeline(600);
    await vi.advanceTimersByTimeAsync(0);
    expect(timeline.followingLatest.value).toBe(false);
    expect(timeline.atLatestEnd.value).toBe(true);
    await vi.advanceTimersByTimeAsync(700);
    expect(readDirectMessage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(readDirectMessage).toHaveBeenCalledTimes(1);
    expect(readDirectMessage).toHaveBeenCalledWith('peer', 'latest');
    expect(timeline.followingLatest.value).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it('私聊原消息已删除时清除阅读位置并回到最新页', async () => {
  rememberDirectReadingAnchor('owner:user', 'peer', { publicId: 'gone', offsetTop: -15, scrollTop: 80, scrollHeight: 800 });
  vi.mocked(getDirectMessages).mockRejectedValueOnce({ response: { status: 400 } });
  const { timeline } = await mountTimeline();
  expect(getDirectMessages).toHaveBeenCalledTimes(2);
  expect(getDirectReadingAnchor('owner:user', 'peer')).toBeUndefined();
  expect(timeline.failed.value).toBe(false);
  expect(timeline.followingLatest.value).toBe(true);
});

it('打开私聊后随晚加载的图片贴底，主动上翻后保持阅读位置', async () => {
  const { viewport, timeline, resizeContent } = await mountTimeline();
  resizeContent(1190);
  expect(viewport.scrollTop).toBe(790);
  expect(timeline.atBottom.value).toBe(true);
  expect(timeline.followingLatest.value).toBe(true);

  timeline.onUserScrollIntent();
  viewport.scrollTop = 400;
  timeline.onScroll();
  resizeContent(1300);
  expect(viewport.scrollTop).toBe(400);
  expect(timeline.atBottom.value).toBe(false);
  expect(timeline.followingLatest.value).toBe(false);

  await timeline.scrollEnd();
  expect(viewport.scrollTop).toBe(900);
  expect(timeline.atBottom.value).toBe(true);
  expect(timeline.followingLatest.value).toBe(true);
});

it('私聊仅在手动滚到最新页底部后恢复跟随', async () => {
  const { timeline, viewport, resizeContent } = await mountTimeline();
  timeline.historical.value = true;
  viewport.scrollTop = 300;
  timeline.onScroll();
  viewport.scrollTop = 600;
  timeline.onScroll();
  expect(timeline.followingLatest.value).toBe(false);

  timeline.historical.value = false;
  resizeContent(1200);
  expect(viewport.scrollTop).toBe(600);
  viewport.scrollTop = 800;
  timeline.onScroll();
  resizeContent(1350);
  expect(timeline.followingLatest.value).toBe(true);
  expect(viewport.scrollTop).toBe(950);
});

it('私聊发送前已上翻则贴底，发送后才上翻则保留阅读位置', async () => {
  const { timeline, viewport } = await mountTimeline();
  const sent = { publicId: 'sent', content: '测试', attachments: [], createdAt: '', isOwn: true };
  viewport.scrollTop = 300;
  timeline.onScroll();
  timeline.beginSend();
  timeline.sent([sent]);
  await nextTick();
  expect(viewport.scrollTop).toBe(600);

  timeline.beginSend();
  timeline.onUserScrollIntent();
  viewport.scrollTop = 180;
  timeline.onScroll();
  timeline.sent([{ ...sent, publicId: 'next' }]);
  await nextTick();
  expect(viewport.scrollTop).toBe(180);
  expect(timeline.items.value.map(item => item.publicId)).toEqual(['latest', 'sent', 'next']);
});

it('私聊从历史窗口发送后获取完整最新页，退出定位并贴底', async () => {
  const { timeline, viewport } = await mountTimeline();
  timeline.historical.value = true;
  timeline.selected.value = 'old';
  viewport.scrollTop = 120;
  timeline.onScroll();
  const sent = { publicId: 'sent', content: '测试', attachments: [], createdAt: '', isOwn: true };
  vi.mocked(getDirectMessages).mockResolvedValueOnce({
    status: 200, msg: '',
    data: { peer: { userPublicId: 'peer' }, items: [{ publicId: 'middle' }, sent] },
  });
  timeline.beginSend();
  timeline.sent([sent]);
  await vi.waitFor(() => expect(viewport.scrollTop).toBe(600));
  expect(timeline.selected.value).toBe('');
  expect(timeline.historical.value).toBe(false);
  expect(timeline.items.value.map(item => item.publicId)).toEqual(['middle', 'sent']);
});

it('翻看历史时撤回同步替换原文并清除引用，迟到的旧页不能恢复内容', async () => {
  const { timeline, viewport } = await mountTimeline();
  const original = { publicId: 'original', content: '原文', attachments: [], createdAt: '', isOwn: false };
  const reply = {
    ...original, publicId: 'reply', isOwn: true, content: '回复',
    reply: { publicId: 'original', content: '原文', status: 'active', authorName: '作者', hasImages: false },
  };
  timeline.items.value = [original, reply];
  timeline.historical.value = true;
  viewport.scrollTop = 150;
  timeline.onScroll();
  vi.mocked(readDirectMessage).mockClear();
  vi.mocked(getDirectMessages).mockResolvedValueOnce({
    status: 200, msg: '', data: {
      peer: { userPublicId: 'peer' }, items: [], serverTime: 10000,
      recalls: [{ publicId: 'original', recalledAt: '2026-12-15T00:00:00Z' }],
    },
  });
  await timeline.load({}, true);
  expect(timeline.items.value[0]).toMatchObject({ content: '', attachments: [], recalledAt: expect.any(String) });
  expect(timeline.items.value[1].reply).toMatchObject({ status: 'unavailable', content: '' });
  expect(timeline.historical.value).toBe(true);
  expect(viewport.scrollTop).toBe(150);
  expect(readDirectMessage).not.toHaveBeenCalled();
  vi.mocked(getDirectMessages).mockResolvedValueOnce({
    status: 200, msg: '', data: { peer: { userPublicId: 'peer' }, items: [original, reply] },
  });
  await timeline.load();
  expect(timeline.items.value[0].content).toBe('');
  expect(timeline.items.value[1].reply?.content).toBe('');
});

const directRow = (id: number) => ({
  publicId: String(id), content: String(id), createdAt: '', attachments: [], isOwn: false,
});

it.each([39, 40, 41, 80])('离开底部时新增 %i 条保留阅读窗口，回最新页不拼接断层', async (count) => {
  const { timeline, viewport } = await mountTimeline();
  timeline.items.value = Array.from({ length: 80 }, (_, i) => directRow(i + 1));
  timeline.onUserScrollIntent();
  viewport.scrollTop = 230;
  timeline.onScroll();
  const items = Array.from({ length: 40 }, (_, i) => directRow(41 + count + i));
  const response = { status: 200, msg: '', data: { peer: { userPublicId: 'peer' }, items, hasOlder: true } };
  vi.mocked(getDirectMessages).mockResolvedValue(response);
  await timeline.load({}, true);
  expect(timeline.items.value[9].publicId).toBe('10');
  expect(timeline.historical.value).toBe(count >= 40);
  expect(timeline.items.value).toHaveLength(count < 40 ? 80 + count : 80);
  await timeline.load();
  expect(timeline.historical.value).toBe(false);
  expect(timeline.items.value.slice(-40)).toEqual(items);
  expect(new Set(timeline.items.value.map((row) => row.publicId)).size).toBe(timeline.items.value.length);
});

it('删除后从前一页补齐的消息与当前窗口重叠，仍在最新页', async () => {
  const { timeline, viewport } = await mountTimeline();
  timeline.items.value = Array.from({ length: 40 }, (_, i) => directRow(41 + i));
  timeline.onUserScrollIntent();
  viewport.scrollTop = 230;
  timeline.onScroll();
  const items = Array.from({ length: 40 }, (_, i) => directRow(40 + i));
  vi.mocked(getDirectMessages).mockResolvedValueOnce({
    status: 200, msg: '', data: { peer: { userPublicId: 'peer' }, items, hasOlder: true, deletedIds: ['80'] },
  });
  await timeline.load({}, true);
  expect(timeline.historical.value).toBe(false);
  expect(timeline.items.value).toEqual(items);
});

it('跨端仅本人删除同步到历史页、引用和选中项，旧分页不能恢复', async () => {
  const { timeline } = await mountTimeline();
  const original = directRow(1);
  const reply = { ...directRow(2), reply: {
    publicId: '1', status: 'active', content: '原文', authorName: '作者', hasImages: false,
  } };
  timeline.items.value = [original, reply, directRow(3)];
  timeline.historical.value = true;
  timeline.selected.value = '1';
  vi.mocked(getDirectMessages).mockResolvedValueOnce({
    status: 200, msg: '', data: { peer: {}, items: [], deletedIds: ['1', '3'] },
  });
  await timeline.load({}, true);
  expect(timeline.selected.value).toBe('');
  expect(timeline.items.value.map((row) => row.publicId)).toEqual(['2']);
  expect(timeline.items.value[0].reply).toMatchObject({ status: 'unavailable', content: '' });
  vi.mocked(getDirectMessages).mockResolvedValueOnce({
    status: 200, msg: '', data: { peer: {}, items: [original] },
  });
  await timeline.load({ before: '2' });
  expect(timeline.items.value.map((row) => row.publicId)).toEqual(['2']);
});

it('跟随最新时允许整页更新', async () => {
  const { timeline } = await mountTimeline();
  const items = Array.from({ length: 40 }, (_, i) => directRow(81 + i));
  vi.mocked(getDirectMessages).mockResolvedValueOnce({
    status: 200, msg: '', data: { peer: {}, items, hasOlder: true },
  });
  await timeline.load({}, true);
  expect(timeline.items.value).toEqual(items);
  expect(timeline.historical.value).toBe(false);
});
