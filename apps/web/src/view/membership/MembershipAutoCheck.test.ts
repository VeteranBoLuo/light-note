import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import { createI18n } from 'vue-i18n';
import type { BookmarkAutoCheck } from '@/api/membershipApi';
import zh from '@/i18n/locales/zh-CN';
import MembershipAutoCheck from './MembershipAutoCheck.vue';

const api = vi.hoisted(() => ({ getBookmarkAutoCheck: vi.fn(), setBookmarkAutoCheck: vi.fn() }));
const message = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('@/api/membershipApi', () => api);
vi.mock('@/store', () => ({ bookmarkStore: () => ({ isMobile: false }) }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: message }));
vi.mock('@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue', () => ({
  __esModule: true,
  default: { props: ['visible', 'bookmarkId'], template: '<output v-if="visible">{{ bookmarkId }}</output>' },
}));

const now = new Date(2026, 11, 23, 12);
const weekly: BookmarkAutoCheck = {
  enabled: true,
  total: 312,
  checkedToday: 46,
  firstRunChecked: null,
  suspect: 1,
  moved: 4,
  unknown: 43,
  archived: 228,
  lastCheckedAt: '2026-12-23 09:00:00',
  recent: [
    {
      id: 'a',
      name: 'Vue 笔记',
      url: 'https://a.example',
      iconUrl: null,
      suspect: true,
      changedAt: '2026-12-23 01:00:00',
      hasSnapshot: true,
    },
    {
      id: 'b',
      name: '',
      url: 'https://b.example',
      iconUrl: null,
      suspect: false,
      changedAt: '2026-12-22 23:00:00',
      hasSnapshot: false,
    },
    {
      id: 'c',
      name: '规范',
      url: 'https://c.example',
      iconUrl: null,
      suspect: false,
      changedAt: '2026-12-20 23:00:00',
      hasSnapshot: false,
    },
  ],
};
let app: App;
beforeEach(() => vi.useFakeTimers({ now }));
afterEach(() => {
  app.unmount();
  vi.useRealTimers();
  vi.resetAllMocks();
});

async function mount() {
  const host = document.createElement('div');
  app = createApp(MembershipAutoCheck);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.component('RouterLink', { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' });
  app.mount(host);
  await vi.advanceTimersByTimeAsync(0);
  return host;
}
const text = (host: Element, selector: string) =>
  host.querySelector(selector)!.textContent!.replace(/\s+/g, ' ').trim();

it('第一遍显示进度并持续刷新，查完后改为每周检查且不再轮询', async () => {
  api.getBookmarkAutoCheck
    .mockResolvedValueOnce({ ...weekly, firstRunChecked: 128, recent: [] })
    .mockResolvedValue({ ...weekly, suspect: 0, recent: [] });
  const host = await mount();
  expect(text(host, '.status')).toBe('正在检查全部 312 个书签');
  expect(text(host, '.progress small')).toBe('128 / 312');
  expect(host.querySelector('.counts')).toBeNull();
  await vi.advanceTimersByTimeAsync(5000);
  expect(text(host, '.status')).toBe('312 个书签，每周查一遍 · 今天查了 46 个');
  expect(host.querySelector('.progress, .counts .dead')).toBeNull();
  expect(host.querySelector('.note.fine')).not.toBeNull();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(api.getBookmarkAutoCheck).toHaveBeenCalledTimes(2);
});

it('列出打不开和恢复的书签，入口直达整理中心对应列表，并能查看存档', async () => {
  api.getBookmarkAutoCheck.mockResolvedValue(weekly);
  const host = await mount();
  const items = [...host.querySelectorAll('.counts > *')];
  expect(items.map((item) => [...item.children].map((el) => el.textContent!.trim()))).toEqual([
    ['1', '打不开'],
    ['4', '跳到别处'],
    ['43', '没法判断'],
    ['228', '有存档'],
  ]);
  const links = items.map((item) => JSON.parse(item.getAttribute('data-to') ?? 'null')?.query);
  expect(links).toEqual([
    { issue: 'bookmark_health' },
    { issue: 'bookmark_health', health: 'moved' },
    { issue: 'bookmark_health', health: 'unknown' },
    undefined,
  ]);
  expect([...host.querySelectorAll('.recent li')].map((li) => li.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
    'Vue 笔记打不开了今天查看存档',
    'https://b.example恢复访问昨天',
    '规范恢复访问12月20日',
  ]);
  host.querySelector<HTMLButtonElement>('.recent button')!.click();
  await vi.waitFor(() => expect(host.querySelector('output')?.textContent).toBe('a'));
});

it('今天还没查时说明上次检查时间，没有书签时引导添加', async () => {
  api.getBookmarkAutoCheck.mockResolvedValueOnce({
    ...weekly,
    checkedToday: 0,
    moved: 0,
    unknown: 0,
    lastCheckedAt: '2026-12-22 09:00:00',
  });
  let host = await mount();
  expect(text(host, '.status')).toBe('312 个书签，每周查一遍 · 上次检查：昨天');
  expect(host.querySelectorAll('.counts > *')).toHaveLength(2);
  app.unmount();
  api.getBookmarkAutoCheck.mockResolvedValueOnce({ ...weekly, total: 0, suspect: 0, archived: 0, recent: [] });
  host = await mount();
  expect(text(host, '.status')).toBe('收藏后自动开始检测');
  expect(host.querySelector('.counts, .recent')).toBeNull();
  expect(text(host, '.note a')).toContain('去添加书签');
});

it('关闭后保留结果；保存失败时开关不变并提示', async () => {
  api.getBookmarkAutoCheck.mockResolvedValueOnce(weekly).mockResolvedValue({ ...weekly, enabled: false });
  api.setBookmarkAutoCheck.mockRejectedValueOnce(new Error()).mockResolvedValue({ ...weekly, enabled: false });
  const host = await mount();
  const toggle = host.querySelector<HTMLElement>('[role="switch"]')!;
  api.getBookmarkAutoCheck.mockResolvedValueOnce(weekly);
  toggle.click();
  await vi.advanceTimersByTimeAsync(0);
  expect(message.error).toHaveBeenCalledWith('没有保存成功，请重试');
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  toggle.click();
  await vi.advanceTimersByTimeAsync(0);
  expect(api.setBookmarkAutoCheck).toHaveBeenLastCalledWith(false);
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  expect(text(host, '.status')).toBe('自动检测已关闭 · 上次检查：今天');
  expect(text(host, '.note')).toContain('已有结果都保留');
  expect(host.querySelector('.counts')).not.toBeNull();
  expect(host.querySelector('.recent')).toBeNull();
});

it('读取失败只影响这张卡，可以重试；已有结果时后台刷新失败不打断', async () => {
  api.getBookmarkAutoCheck
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(weekly)
    .mockRejectedValue(new Error());
  const host = await mount();
  expect(host.querySelector('[role="alert"]')!.textContent).toContain('检测情况暂时读不到');
  expect(host.querySelector('[role="switch"]')).toBeNull();
  host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
  await vi.advanceTimersByTimeAsync(0);
  expect(host.querySelector('.recent')).not.toBeNull();
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(0);
  await nextTick();
  expect(host.querySelector('.recent')).not.toBeNull();
  expect(host.querySelector('[role="alert"]')).toBeNull();
});
