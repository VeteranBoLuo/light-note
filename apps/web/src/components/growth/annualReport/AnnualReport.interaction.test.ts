import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';
import enUS from '@/i18n/locales/en-US';

const mocks = vi.hoisted(() => ({
  user: null as any,
  getReport: vi.fn(),
  archive: vi.fn(),
  posterFile: vi.fn(),
  complete: vi.fn(),
  status: vi.fn(),
  seen: vi.fn(),
  success: vi.fn(),
  preferences: vi.fn(),
  sendRoom: vi.fn(),
  upload: vi.fn(),
  feed: vi.fn(),
}));
vi.mock('@/store', () => ({ useUserStore: () => mocks.user }));
vi.mock('@/api/growthApi', () => ({
  getAnnualReport: mocks.getReport,
  archiveAnnualReport: mocks.archive,
  completeAnnualReport: mocks.complete,
  getAnnualReportStatus: mocks.status,
  getGrowthPreferences: mocks.preferences,
}));
vi.mock('@/api/communityChatApi', () => ({
  getCommunityChatRooms: async () => ({
    status: 200,
    data: {
      messagingEnabled: true,
      access: { canPost: true, filesEnabled: true },
      items: [{ slug: 'general', type: 'text' }],
    },
  }),
  createCommunityChatClientRequestId: () => 'request-1',
  uploadCommunityChatImage: mocks.upload,
  discardCommunityChatImage: vi.fn(),
  sendCommunityChatMessage: mocks.sendRoom,
}));
vi.mock('@/api/communityFeedApi', () => ({ feedGet: mocks.feed }));
vi.mock('@/api/userApi', () => ({ default: { markFeatureAnnouncementSeen: mocks.seen } }));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@/composables/usePosterExport', () => ({
  usePosterExport: () => ({ posterFile: mocks.posterFile, busy: ref(false), exporting: ref(false) }),
}));
vi.mock('@/api/cloudFileUploadApi', () => ({ ensureCloudFolder: vi.fn(), uploadCloudFile: vi.fn() }));
vi.mock('@/utils/canvasExport', () => ({ prepareMaskedIconsForCanvas: vi.fn() }));
vi.mock('@/utils/mobileOverlayHistory', () => ({
  closeCurrentMobileOverlayThen: async (close: () => void, next: () => unknown) => (close(), next()),
}));
vi.mock('@/components/base/BasicComponents/BDrawer.vue', () => ({
  default: defineComponent({
    props: ['open'],
    setup:
      (props, { slots }) =>
      () =>
        props.open ? h('aside', { class: 'drawer' }, slots.default?.()) : null,
  }),
}));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { error: vi.fn(), success: mocks.success, info: vi.fn() },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { render: () => h('span') } }));
vi.mock('vue-router', () => ({
  useRoute: () => ({ fullPath: '/growth/annual/2026' }),
  useRouter: () => ({ push: vi.fn() }),
}));

import { markAnnualReportSeen, useAnnualReportEntry } from '@/composables/useAnnualReportEntry';
import { useAnnualReport } from '@/composables/useAnnualReport';
import type { AnnualReport } from '@/utils/annualReport';
import { annualDayLevel, formatAnnualCompact } from '@/utils/annualReport';
import AnnualReportDetails from './AnnualReportDetails.vue';
import AnnualFinal from './AnnualFinal.vue';
import AnnualShare from './AnnualShare.vue';
import AnnualStory from './AnnualStory.vue';
import AnnualReportPoster from './AnnualReportPoster.vue';
import AnnualReportMobile from './AnnualReportMobile.vue';
import { annualTitleSub, annualTitleText } from './annualTitle';

const FULL: AnnualReport = {
  year: 2026,
  available: true,
  phase: 'preview',
  start: '2026-01-01',
  dataEnd: '2026-12-14',
  tier: 'full',
  chapters: ['cover', 'overview', 'rhythm', 'notes', 'bookmarks', 'keywords', 'time', 'action', 'poster'],
  profile: { joinedDay: '2025-03-01', joinDays: 641, level: 11, levelName: '翰林' },
  title: { key: 'combined', noun: 'bookmark', modifier: 'night', basis: 38 },
  overview: {
    total: 512,
    byType: { bookmark: 186, note: 142, file: 97, todo: 64, organize: 23 },
    resources: 425,
    batchExcluded: 35,
    first: { type: 'bookmark', id: 'b1', title: 'MDN · CSS 容器查询', date: '2026-01-03' },
    last: { type: 'note', id: 'n9', title: '周末计划', date: '2026-12-14' },
  },
  rhythm: {
    activeDays: 168,
    days: Array.from({ length: 348 }, (_, index) => (index % 3 === 0 ? 2 : 0)),
    months: [22, 18, 35, 78, 52, 41, 47, 55, 49, 58, 39, 18],
    monthActive: [9, 7, 13, 24, 17, 14, 16, 18, 15, 17, 12, 6],
    longestStreak: { days: 19, start: '2026-04-02', end: '2026-04-20' },
    busiestDay: { date: '2026-04-12', count: 23 },
    busiestMonth: { month: 4, count: 78 },
  },
  notes: {
    count: 142,
    chars: 186_000,
    avgChars: 1310,
    perMonth: [6, 5, 9, 22, 15, 11, 13, 14, 12, 17, 12, 6],
    mostRevised: { id: 'n1', title: '2026 读书清单', versions: 37 },
    longest: { id: 'n2', title: '置身事内 · 读书笔记', chars: 12_000 },
    highlights: [{ id: 'n1', title: '2026 读书清单', versions: 37, chars: 800 }],
  },
  bookmarks: {
    count: 186,
    domains: [
      { domain: 'github.com', count: 31 },
      { domain: 'juejin.cn', count: 18 },
    ],
    busiestDay: { date: '2026-03-18', count: 14 },
  },
  keywords: {
    top: [
      { id: 't1', name: '前端', count: 64 },
      { id: 't2', name: '读书', count: 41 },
      { id: 't3', name: 'Android', count: 27 },
    ],
    newTags: [{ id: 't3', name: 'Android', count: 27, month: 3 }],
  },
  time: {
    hours: Array.from({ length: 24 }, (_, hour) => (hour >= 21 ? 60 : 10)),
    peakHour: 23,
    peakSegment: { key: 'night', from: 21, to: 24, share: 38 },
    weekdayShare: 71,
  },
  action: {
    todos: 64,
    organized: 23,
    checkinDays: 121,
    longestCheckinStreak: 46,
    achievements: 9,
    points: 3420,
    exp: 9000,
    startLevel: 1,
    level: 11,
    since: '2026-07-08',
  },
  light: null,
};

function i18nFor(locale: 'zh-CN' | 'en-US') {
  return createI18n({ legacy: false, locale, messages: { 'zh-CN': zhCN, 'en-US': enUS } });
}

function mount(component: any, props: Record<string, unknown> = {}, locale: 'zh-CN' | 'en-US' = 'zh-CN') {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(component, props) });
  app.use(i18nFor(locale));
  app.mount(host);
  return { host, unmount: () => (app.unmount(), host.remove()) };
}

beforeEach(() => {
  mocks.user = reactive({ id: 'u1', role: 'user', alias: '小满', preferences: {}, adminContext: null });
  mocks.getReport.mockReset();
  mocks.complete.mockReset();
  mocks.success.mockReset();
  mocks.preferences.mockReset().mockResolvedValue({ status: 200, data: { celebrationEnabled: true } });
  mocks.seen.mockReset().mockResolvedValue({ status: 200 });
  mocks.status.mockResolvedValue({ status: 200, data: { available: true, eligible: true, entryActive: true } });
  window.localStorage.clear();
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('annual report helpers', () => {
  it('builds titles from rule keys in both languages', () => {
    const zh = i18nFor('zh-CN').global;
    const en = i18nFor('en-US').global;
    expect(annualTitleText(FULL, zh.t)).toBe('深夜收藏家');
    expect(annualTitleSub(FULL, zh.t, 'zh-CN')).toBe('晚上九点后，留下了 38% 的记录');
    expect(annualTitleText(FULL, en.t)).toBe('Night-owl Collector');
    const plain = { ...FULL, title: { key: 'combined', noun: 'note', modifier: null, basis: 40 } } as AnnualReport;
    expect(annualTitleText(plain, zh.t)).toBe('笔耕者');
    expect(annualTitleSub(plain, zh.t, 'zh-CN')).toBe('笔记占了今年 40% 的记录');
    const starter = {
      ...FULL,
      tier: 'light',
      title: { key: 'starter', noun: null, modifier: null, basis: null },
      profile: { ...FULL.profile!, joinedDay: '2026-11-02' },
    } as AnnualReport;
    expect(annualTitleText(starter, zh.t)).toBe('启程者');
    expect(annualTitleSub(starter, zh.t, 'zh-CN')).toContain('来到轻笺');
  });

  it('grades calendar days and compacts big numbers', () => {
    expect([0, 1, 3, 5, 15].map(annualDayLevel)).toEqual([0, 1, 2, 3, 4]);
    expect(formatAnnualCompact(186_000, 'zh-CN')).toBe('18.6万');
    expect(formatAnnualCompact(9_999, 'zh-CN')).toBe('9,999');
  });
});

describe('annual report rendering', () => {
  it('renders every story chapter without leaking a zero chapter', async () => {
    for (const chapter of FULL.chapters!.filter((key) => key !== 'poster')) {
      const view = mount(AnnualStory, { report: FULL, chapter, displayName: '小满', avatarSrc: '' });
      await nextTick();
      expect(view.host.textContent?.trim().length, chapter).toBeGreaterThan(10);
      view.unmount();
    }
    const overview = mount(AnnualStory, { report: FULL, chapter: 'overview', displayName: '小满', avatarSrc: '' });
    expect(overview.host.textContent).toContain('另有 35 条批量导入未计入');
    overview.unmount();
  });

  it('轻量报告也独立展示笔记，单月不画空趋势，最近资料倒序且只在明细中展示', () => {
    const { first, last } = FULL.overview!;
    const report: AnnualReport = {
      ...FULL,
      tier: 'light',
      chapters: ['cover', 'overview', 'notes', 'poster'],
      overview: { ...FULL.overview!, recent: [first!, last!] },
      rhythm: { ...FULL.rhythm!, activeDays: 1, months: [0, 21] },
      notes: { ...FULL.notes!, perMonth: [0, 10] },
    };
    const story = mount(AnnualStory, { report, chapter: 'notes', displayName: '小满' });
    expect(story.host.textContent).toContain('置身事内');
    expect(story.host.querySelector('.months')).toBeNull();
    story.unmount();
    const details = mount(AnnualReportDetails, { report, chapter: 'overview' });
    expect(details.host.querySelector('.ard-name')?.textContent).toBe(last!.title);
    details.unmount();
    const poster = mount(AnnualReportPoster, {
      report, displayName: '小满', avatarSrc: '', showName: true, showKeywords: false,
    });
    expect(poster.host.querySelector('.chart')).toBeNull();
    expect(poster.host.textContent).not.toContain(last!.title);
    poster.unmount();
  });

  it('仅一条记录时海报以日期为主，隐藏身份和资料标题', () => {
    const report: AnnualReport = {
      ...FULL,
      tier: 'light',
      overview: {
        ...FULL.overview!,
        byType: { bookmark: 1, note: 0, file: 0, todo: 0, organize: 0 },
        total: 1,
      },
    };
    const poster = mount(AnnualReportPoster, {
      report, displayName: '小满', avatarSrc: '', showName: false, showKeywords: false,
    });
    expect(poster.host.textContent).toContain('01 / 03');
    expect(poster.host.textContent).not.toContain('MDN');
    expect(poster.host.textContent).not.toContain('小满');
    expect(poster.host.querySelector('.counts')).toBeNull();
    poster.unmount();
  });

  it('keeps the poster to totals and only shows keywords when asked', async () => {
    const hidden = mount(AnnualReportPoster, {
      report: FULL,
      displayName: '小满',
      avatarSrc: '',
      showName: false,
      showKeywords: false,
    });
    expect(hidden.host.textContent).toContain('我的 2026');
    expect(hidden.host.textContent).toContain('深夜收藏家');
    expect(hidden.host.textContent).not.toContain('前端');
    expect(hidden.host.textContent).not.toContain('读书清单');
    expect(hidden.host.textContent).not.toContain('小满');
    hidden.unmount();
    const shown = mount(AnnualReportPoster, {
      report: FULL,
      displayName: '小满',
      avatarSrc: '',
      showName: true,
      showKeywords: true,
    });
    expect(shown.host.textContent).toContain('小满');
    expect(shown.host.textContent).toContain('前端');
    shown.unmount();
  });
});

describe('annual report entry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T00:00:00+08:00'));
    mocks.status.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('跨年时自动开放，普通账号在此之前不探测、不展示，入口到期自动消失', async () => {
    vi.setSystemTime(new Date('2026-12-31T23:59:59.999+08:00'));
    const v1 = 'annual-report-2026-v1';
    mocks.user.preferences = { featureAnnouncements: { 'annual-report-2026': v1 } };
    localStorage.setItem(`light-note:feature-announcement:annual-report-2026:${v1}:u1`, v1);
    let entry!: ReturnType<typeof useAnnualReportEntry>;
    const view = mount(
      defineComponent({
        setup() {
          entry = useAnnualReportEntry();
          return () => null;
        },
      }),
    );
    await entry.refresh();
    expect(mocks.status).not.toHaveBeenCalled();
    expect(entry.visible.value).toBe(false);
    expect(entry.unseen.value).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await entry.refresh();
    expect(mocks.status).toHaveBeenCalledTimes(1);
    expect(entry.visible.value).toBe(true);
    expect(entry.unseen.value).toBe(true);
    expect(entry.todayVisible.value).toBe(true);
    await entry.dismissToday();
    expect(mocks.seen).toHaveBeenCalledWith({
      announcementId: 'annual-report-2026',
      version: 'annual-report-2026-v2',
      opened: false,
    });
    expect(entry.todayVisible.value).toBe(false);
    expect(entry.unseen.value).toBe(true);
    await markAnnualReportSeen('open');
    expect(entry.todayVisible.value).toBe(false);
    expect(entry.unseen.value).toBe(false);
    expect(entry.visible.value).toBe(true);
    await vi.advanceTimersByTimeAsync(31 * 86400000);
    expect(entry.visible.value).toBe(false);
    view.unmount();
  });

  it.each(['test', 'root'])('仅本人可提前预览，%s 切换为普通账号后立即隐藏', async (role) => {
    vi.setSystemTime(new Date('2026-12-31T23:59:59.999+08:00'));
    mocks.user.role = role;
    let entry!: ReturnType<typeof useAnnualReportEntry>;
    const view = mount(
      defineComponent({
        setup() {
          entry = useAnnualReportEntry();
          return () => null;
        },
      }),
    );
    await entry.refresh();
    expect(entry.visible.value).toBe(true);
    expect(entry.unseen.value).toBe(true);
    expect(entry.todayVisible.value).toBe(true);
    await entry.dismissToday();
    expect(mocks.seen).not.toHaveBeenCalled();
    expect(entry.todayVisible.value).toBe(false);
    expect(entry.unseen.value).toBe(true);
    await markAnnualReportSeen('open');
    expect(entry.unseen.value).toBe(false);
    mocks.user.role = 'user';
    await nextTick();
    expect(entry.visible.value).toBe(false);
    expect(entry.unseen.value).toBe(false);
    mocks.user.role = role;
    await nextTick();
    await entry.refresh();
    expect(entry.unseen.value).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await entry.refresh();
    expect(entry.unseen.value).toBe(true);
    expect(entry.todayVisible.value).toBe(true);
    await entry.dismissToday();
    expect(mocks.seen).toHaveBeenCalledTimes(1);
    expect(entry.todayVisible.value).toBe(false);
    expect(entry.unseen.value).toBe(true);
    view.unmount();
  });

  it('跨设备只关闭今日时保留红点，打开记录同步后清除红点，切换账号互不影响', async () => {
    const version = 'annual-report-2026-v2';
    mocks.user.preferences = { featureAnnouncements: { 'annual-report-2026': version } };
    let entry!: ReturnType<typeof useAnnualReportEntry>;
    const view = mount(
      defineComponent({
        setup() {
          entry = useAnnualReportEntry();
          return () => null;
        },
      }),
    );
    await entry.refresh();
    expect(entry.todayVisible.value).toBe(false);
    expect(entry.unseen.value).toBe(true);
    mocks.user.preferences.featureAnnouncements['annual-report-2026:opened'] = version;
    expect(entry.unseen.value).toBe(false);
    expect(entry.visible.value).toBe(true);
    mocks.user.id = 'another';
    mocks.user.preferences = {};
    await nextTick();
    await entry.refresh();
    expect(entry.todayVisible.value).toBe(true);
    expect(entry.unseen.value).toBe(true);
    view.unmount();
  });

  it('requires an eligible account, an available report and an active entry window', async () => {
    mocks.status.mockClear();
    mocks.user.role = 'visitor';
    let entry!: ReturnType<typeof useAnnualReportEntry>;
    const view = mount(
      defineComponent({
        setup() {
          entry = useAnnualReportEntry();
          return () => null;
        },
      }),
    );
    expect(entry.visible.value).toBe(false);
    mocks.user.role = 'user';
    mocks.user.adminContext = { mode: 'readonly' };
    await nextTick();
    expect(mocks.status).not.toHaveBeenCalled();
    mocks.user.adminContext = null;
    for (const field of ['available', 'eligible', 'entryActive', 'all']) {
      mocks.status.mockResolvedValueOnce({
        status: 200,
        data: { available: true, eligible: true, entryActive: true, [field]: false },
      });
      mocks.user.id = 'account-' + field;
      await nextTick();
      await entry.refresh();
      expect(entry.visible.value).toBe(field === 'all');
      if (field !== 'all') expect(entry.unseen.value).toBe(false);
    }
    view.unmount();
  });
});

describe('annual report state', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-02T10:00:00+08:00'));
  });
  afterEach(() => vi.useRealTimers());

  function host(year = ref(2026)) {
    let api!: ReturnType<typeof useAnnualReport>;
    const view = mount(
      defineComponent({
        setup() {
          api = useAnnualReport(year);
          return () => h('div');
        },
      }),
    );
    return { api: () => api, view };
  }

  it('records opening the report even if Today was already dismissed on this or another device', async () => {
    const announcementId = 'annual-report-2026';
    const version = 'annual-report-2026-v2';
    mocks.user.preferences = { featureAnnouncements: { [announcementId]: version } };
    localStorage.setItem(`light-note:feature-announcement:${announcementId}:${version}:u1`, version);
    mocks.getReport.mockResolvedValue({ status: 200, data: FULL });
    mocks.seen.mockResolvedValue({ status: 200, data: { persisted: true } });
    const { api, view } = host();
    await vi.waitFor(() => expect(api().state.value).toBe('ready'));
    expect(mocks.seen).toHaveBeenCalledWith({ announcementId, version, opened: true });
    await api().load();
    expect(mocks.seen).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('records the commemorative achievement once when the poster is reached', async () => {
    mocks.getReport.mockResolvedValue({ status: 200, data: FULL });
    mocks.complete.mockResolvedValue({ status: 200, data: { key: 'annual_review_2026', newlyUnlocked: true } });
    const { api, view } = host();
    await vi.waitFor(() => expect(api().state.value).toBe('ready'));
    expect(mocks.seen).toHaveBeenCalledTimes(1);
    api().toPoster();
    await vi.waitFor(() => expect(mocks.complete).toHaveBeenCalledTimes(1));
    // 与升级一样播放庆祝动画，不再弹提示消息。
    await vi.waitFor(() => expect(api().unlockedAchievement.value).toBe('annual_review_2026'));
    expect(mocks.success).not.toHaveBeenCalled();
    api().prev();
    await nextTick();
    api().toPoster();
    await nextTick();
    expect(mocks.complete).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('falls back to a message when celebrations are turned off in growth preferences', async () => {
    mocks.getReport.mockResolvedValue({ status: 200, data: FULL });
    mocks.complete.mockResolvedValue({ status: 200, data: { key: 'annual_review_2026', newlyUnlocked: true } });
    mocks.preferences.mockResolvedValue({ status: 200, data: { celebrationEnabled: false } });
    const { api, view } = host();
    await vi.waitFor(() => expect(api().state.value).toBe('ready'));
    api().toPoster();
    await vi.waitFor(() => expect(mocks.success).toHaveBeenCalledWith('获得纪念成就「年度回望 · 2026」'));
    expect(api().unlockedAchievement.value).toBeNull();
    view.unmount();
  });

  it('快速回访只请求一次年度报告，已离开的页面不再写入打开状态', async () => {
    let finish!: (value: unknown) => void;
    mocks.getReport.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const first = host();
    first.view.unmount();
    const second = host();
    expect(mocks.getReport).toHaveBeenCalledTimes(1);
    finish({ status: 200, data: FULL });
    await vi.waitFor(() => expect(second.api().state.value).toBe('ready'));
    expect(first.api().report.value).toBeNull();
    second.view.unmount();
  });

  it('drops a stale response after the account changes', async () => {
    let resolveFirst!: (value: unknown) => void;
    mocks.getReport.mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve))).mockResolvedValueOnce({
      status: 200,
      data: { ...FULL, tier: 'light', chapters: ['cover', 'overview', 'poster'] },
    });
    const { api, view } = host();
    mocks.user.id = 'u2';
    await vi.waitFor(() => expect(api().state.value).toBe('ready'));
    resolveFirst({ status: 200, data: FULL });
    await nextTick();
    expect(api().chapters.value).toEqual(['cover', 'overview', 'poster']);
    view.unmount();
  });
});

describe('mobile navigation', () => {
  it('turns pages by tapping the sides but not when a button is pressed', async () => {
    const events: string[] = [];
    const view = mount(AnnualReportMobile, {
      year: 2026,
      report: FULL,
      state: 'ready',
      chapters: FULL.chapters,
      index: 1,
      current: 'overview',
      isFirst: false,
      isLast: false,
      ownerKey: 'u1',
      displayName: '小满',
      avatarSrc: '',
      showName: true,
      showKeywords: false,
      onNext: () => events.push('next'),
      onPrev: () => events.push('prev'),
    });
    await nextTick();
    const story = view.host.querySelector<HTMLElement>('.arm-story')!;
    story.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 600 }) as DOMRect;
    story.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 40 }));
    story.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 250 }));
    view.host.querySelector<HTMLElement>('.arm-turn button:first-child')!.click();
    view.host.querySelector<HTMLElement>('.arm-turn button:last-child')!.click();
    view.host.querySelector<HTMLElement>('.s-detail')!.click();
    expect(events).toEqual(['prev', 'next', 'prev', 'next']);
    view.unmount();
  });
});

describe('年度归档与分享', () => {
  const poster = new File(['poster'], '2026.png', { type: 'image/png' });
  function share() {
    const props = reactive({
      posterFile: vi.fn(async () => poster),
      busy: false,
      exporting: false,
      onClose: vi.fn(),
      onPost: vi.fn(),
      'onUpdate:busy': (value: boolean) => {
        props.busy = value;
      },
    });
    const view = mount(AnnualShare, props);
    const click = async (text: string) => {
      const button = Array.from(view.host.querySelectorAll('button')).find((el) => el.textContent?.trim() === text);
      expect(button, text).toBeDefined();
      button!.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    return { ...view, props, click };
  }
  beforeEach(() => {
    mocks.upload.mockReset();
    mocks.sendRoom.mockReset();
    mocks.feed.mockReset();
  });
  it.each([
    ['overview', '周末计划'],
    ['notes', '2026 读书清单'],
    ['bookmarks', 'github.com'],
    ['keywords', '前端'],
  ])('展示 %s 的明细，不提供资料跳转', (chapter, title) => {
    const view = mount(AnnualReportDetails, { report: FULL, chapter });
    expect(view.host.textContent).toContain(title);
    expect(view.host.querySelector('a, button, [role="link"], [role="button"]')).toBeNull();
    view.unmount();
  });

  it.each([false, true])('直接保存海报，失败后可重试，移动布局 %s', async (mobile) => {
    mocks.posterFile.mockResolvedValue(poster);
    mocks.archive
      .mockReset()
      .mockResolvedValueOnce({ status: 413, msg: '容量不足' })
      .mockResolvedValueOnce({ status: 200, data: { fileId: '1' } });
    const view = mount(AnnualFinal, {
      report: FULL,
      ownerKey: 'u1',
      displayName: '小满',
      avatarSrc: '',
      showName: true,
      showKeywords: false,
      mobile,
    });
    const save = Array.from(view.host.querySelectorAll('button')).find(
      (el) => el.textContent?.trim() === '保存到云空间',
    )!;
    save.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(view.host.querySelector('[role="alert"]')?.textContent).toBe('容量不足');
    save.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.archive).toHaveBeenCalledTimes(2);
    expect(mocks.archive).toHaveBeenLastCalledWith(poster, { year: 2026, dataEnd: FULL.dataEnd });
    expect(view.host.querySelector('[role="alert"]')).toBeNull();
    expect(mocks.success).toHaveBeenCalled();
    view.unmount();
  });
  it('公共聊天室确认前不导出，网络失败重试复用附件和发送号', async () => {
    mocks.upload.mockResolvedValue({ status: 200, data: { publicId: 'picture' } });
    mocks.sendRoom
      .mockRejectedValueOnce(new Error())
      .mockResolvedValue({ status: 200, data: { message: { publicId: 'm' } } });
    const { click, props, unmount } = share();
    await click('公共聊天室');
    expect(props.posterFile).not.toHaveBeenCalled();
    await click('确认发送');
    expect(props.onClose).not.toHaveBeenCalled();
    await click('确认发送');
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    expect(mocks.sendRoom).toHaveBeenCalledTimes(2);
    expect(mocks.sendRoom.mock.calls[0]).toEqual([
      'general',
      { content: '', imagePublicIds: ['picture'], clientRequestId: 'request-1' },
    ]);
    expect(mocks.sendRoom.mock.calls[1]).toEqual(mocks.sendRoom.mock.calls[0]);
    expect(props.onClose).toHaveBeenCalledOnce();
    unmount();
  });
  it('只提供公共聊天室、社区和系统分享，系统分享不上传到聊天室', async () => {
    const onSystem = vi.fn();
    const view = mount(AnnualShare, { posterFile: mocks.posterFile, exporting: false, busy: false, onSystem });
    const destinations = Array.from(view.host.querySelectorAll<HTMLButtonElement>('.destination'));
    expect(destinations.map((button) => button.textContent?.trim())).toEqual(['公共聊天室', '分享到社区', '系统分享']);
    destinations[2].click();
    expect(onSystem).toHaveBeenCalledOnce();
    expect(mocks.upload).not.toHaveBeenCalled();
    view.unmount();
  });
  it('社区仅预填发帖编辑器，写入关闭时禁止附图', async () => {
    mocks.feed
      .mockResolvedValueOnce({ feedEnabled: true, writesEnabled: false })
      .mockResolvedValueOnce({ feedEnabled: true, writesEnabled: true, imagesEnabled: true })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ enabled: true });
    const { click, props, unmount } = share();
    await click('分享到社区');
    await click('打开发帖编辑器');
    expect(props.posterFile).not.toHaveBeenCalled();
    await click('打开发帖编辑器');
    expect(props.onPost).toHaveBeenCalledWith(expect.objectContaining({ file: poster }));
    expect(mocks.upload).not.toHaveBeenCalled();
    unmount();
  });
});
