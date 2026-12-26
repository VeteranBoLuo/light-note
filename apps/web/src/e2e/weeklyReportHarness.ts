import { createApp } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { h } from 'vue';
import '@/assets/css/index.less';
import { RoleEnum } from '@/config/bookmarkCfg';
import globalDirect from '@/config/globalDirect';
import request from '@/http/request';
import enUS from '@/i18n/locales/en-US';
import zhCN from '@/i18n/locales/zh-CN';
import { applyUiDensity } from '@/composables/useUiDensity';
import { MOBILE_OVERLAY_HISTORY_STATE_KEY } from '@/utils/mobileOverlayHistory';
import { bookmarkStore, useUserStore } from '@/store';
import type { WeeklyReportData, WeeklyReportDay } from '@/utils/weeklyReport';
import WeeklyReportHarness from './WeeklyReportHarness.vue';

/*
 * 成长周报视觉验收：
 * ?state=friday|monday|checkin|edited|collect|long|saved|trashed|history|loading|error&period=current|last
 * &ai=stream|hang|error|unverified（写完|停在生成中|失败|有数字待核对）&theme=night&locale=en-US&density=small|large
 * 数字取自一次真实账号的只读探针结果，资源与待办标题为示例。
 */
const params = new URLSearchParams(window.location.search);
// 独立夹具常在浮层打开时整页重载；清掉上一份文档留下的占位，避免污染下一用例。
const initialHistoryState = { ...window.history.state };
delete initialHistoryState[MOBILE_OVERLAY_HISTORY_STATE_KEY];
window.history.replaceState(initialHistoryState, '', window.location.href);
window.addEventListener('keydown', (event) => {
  if (event.key === 'F8') {
    event.preventDefault();
    window.history.back();
  }
});
const integration = params.get('integration') === 'local';
if (params.get('share') === 'unsupported') {
  Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
}
const state = params.get('state') || 'friday';
const theme = params.get('theme') === 'night' ? 'night' : 'day';
const locale = params.get('locale') === 'en-US' ? 'en-US' : 'zh-CN';
const mobileRendering = params.get('renderProfile') === 'mobile' || window.innerWidth <= 640;

document.documentElement.dataset.theme = theme;
document.documentElement.lang = locale;
document.documentElement.classList.toggle('light-note-mobile-rendering', mobileRendering);
document.body.dataset.visualState = state;
// ?density=small|large 对应紧凑/宽松档；移动端固定标准档。
applyUiDensity(params.get('density'), window.innerWidth <= 767);

function days(start: string, rows: Array<Partial<WeeklyReportDay>>, elapsed = 7): WeeklyReportDay[] {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(Date.parse(`${start}T00:00:00Z`) + index * 86_400_000).toISOString().slice(0, 10);
    const row = index < elapsed ? rows[index] || {} : {};
    const total = ['bookmarks', 'notes', 'files', 'todos', 'organized'].reduce(
      (sum, key) => sum + Number(row[key as keyof WeeklyReportDay] || 0),
      0,
    );
    return { day, ...row, total, future: index >= elapsed };
  });
}

const fridayCurrent: WeeklyReportData = {
  bookmarks: 0,
  notes: 2,
  files: 7,
  todos: 4,
  organized: 0,
  exp: 250,
  checkinDays: 4,
  activeDays: 4,
  level: 15,
  levelName: '文圣',
  generatedAt: '2026-10-16',
  period: {
    kind: 'current',
    start: '2026-10-12',
    end: '2026-10-18',
    dataEnd: '2026-10-16',
    elapsedDays: 5,
    inProgress: true,
    week: 42,
    weekYear: 2026,
    compareStart: '2026-10-05',
    compareEnd: '2026-10-09',
  },
  days: days(
    '2026-10-12',
    [
      {},
      { files: 3, notes: 1, checkins: 1 },
      { files: 2, todos: 1, checkins: 1 },
      { notes: 1, todos: 2, checkins: 1 },
      { files: 2, todos: 1, checkins: 1 },
    ],
    5,
  ),
  prev: { bookmarks: 1, notes: 0, files: 0, todos: 1, organized: 0, exp: 58 },
  completedTodos: [
    { id: 't-4', title: '确认分享入口在 Android 14 上的表现', day: '2026-10-16' },
    { id: 't-3', title: '整理访谈记录里提到的三个问题', day: '2026-10-15' },
    { id: 't-2', title: '回复设计评审意见', day: '2026-10-15' },
    { id: 't-1', title: '更新路线图里的发布时间', day: '2026-10-14' },
  ],
  // 与接口一致：笔记在前，其余按时间倒序。
  items: [
    { type: 'note', id: 'n-2', title: '成长周报改版：口径、隐私与行动入口的取舍记录', day: '2026-10-15' },
    { type: 'note', id: 'n-1', title: '读书笔记：《原则》第三章', day: '2026-10-13' },
    { type: 'file', id: '901', title: '轻笺 Android 分享入口验收记录-1016.png', day: '2026-10-16' },
    { type: 'file', id: '900', title: '周报改版原型截图.png', day: '2026-10-16' },
    { type: 'file', id: '899', title: 'Q4 产品路线图.pdf', day: '2026-10-14' },
    { type: 'file', id: '898', title: '用户访谈提纲.docx', day: '2026-10-14' },
    { type: 'file', id: '897', title: '季度复盘数据.xlsx', day: '2026-10-13' },
    { type: 'file', id: '896', title: '竞品截图.png', day: '2026-10-13' },
    { type: 'file', id: '895', title: '', day: '2026-10-13' },
  ],
  draftNotes: [
    { id: 'n-9', title: '小波机器人｜功能接入实战教程与故障速查', day: '2026-10-16', updated: true },
    { id: 'n-2', title: '成长周报改版：口径、隐私与行动入口的取舍记录', day: '2026-10-15', updated: false },
    { id: 'n-1', title: '读书笔记：《原则》第三章', day: '2026-10-13', updated: false },
  ],
};

const lastWeek: WeeklyReportData = {
  bookmarks: 1,
  notes: 2,
  files: 0,
  todos: 1,
  organized: 0,
  exp: 92,
  checkinDays: 5,
  activeDays: 3,
  level: 15,
  levelName: '文圣',
  generatedAt: '2026-10-16',
  period: {
    kind: 'last',
    start: '2026-10-05',
    end: '2026-10-11',
    dataEnd: '2026-10-11',
    elapsedDays: 7,
    inProgress: false,
    week: 41,
    weekYear: 2026,
    compareStart: '2026-09-28',
    compareEnd: '2026-10-04',
  },
  days: days('2026-10-05', [
    {},
    { checkins: 1 },
    {},
    { bookmarks: 1, checkins: 1 },
    { todos: 1, checkins: 1 },
    { notes: 2, checkins: 1 },
    { checkins: 1 },
  ]),
  prev: { bookmarks: 0, notes: 0, files: 0, todos: 0, organized: 0, exp: 6 },
  completedTodos: [{ id: 't-0', title: '约下周的访谈时间', day: '2026-10-09' }],
  items: [
    { type: 'note', id: 'n-0', title: '一周计划复盘', day: '2026-10-10' },
    { type: 'note', id: 'n-00', title: '设计系统 Token 命名指南', day: '2026-10-10' },
    { type: 'bookmark', id: 'b-0', title: 'MySQL 5.7 排序规则', day: '2026-10-08' },
  ],
  draftNotes: [
    { id: 'n-0', title: '一周计划复盘', day: '2026-10-10', updated: false },
    { id: 'n-00', title: '设计系统 Token 命名指南', day: '2026-10-10', updated: false },
  ],
};

const mondayCurrent: WeeklyReportData = {
  ...fridayCurrent,
  bookmarks: 0,
  notes: 0,
  files: 0,
  todos: 0,
  organized: 0,
  exp: 0,
  checkinDays: 0,
  activeDays: 0,
  period: { ...fridayCurrent.period, dataEnd: '2026-10-12', elapsedDays: 1, compareEnd: '2026-10-05' },
  days: days('2026-10-12', [], 1),
  prev: { bookmarks: 0, notes: 0, files: 0, todos: 0, organized: 0, exp: 0 },
  completedTodos: [],
  items: [],
  draftNotes: [],
};

// 只签到、没有任何记录：仍可分享卡片，不能写周报。
const checkinCurrent: WeeklyReportData = {
  ...mondayCurrent,
  exp: 12,
  checkinDays: 2,
  period: fridayCurrent.period,
  days: days('2026-10-12', [{ checkins: 1 }, { checkins: 1 }], 5),
  prev: fridayCurrent.prev,
};

// 没有任何新增，只改了旧笔记：也能写周报。
const editedCurrent: WeeklyReportData = {
  ...mondayCurrent,
  period: fridayCurrent.period,
  days: days('2026-10-12', [], 5),
  draftNotes: fridayCurrent.draftNotes!.slice(0, 1),
};

// 只存了书签和文件：没有“做成的事”，正文归纳这周在关注什么。
const collectCurrent: WeeklyReportData = {
  ...fridayCurrent,
  bookmarks: 4,
  notes: 0,
  files: 2,
  todos: 0,
  days: days('2026-10-12', [{ bookmarks: 2 }, { bookmarks: 1, files: 1 }, {}, { bookmarks: 1, files: 1 }], 5),
  completedTodos: [],
  draftNotes: [],
  items: [
    { type: 'bookmark', id: 'c-1', title: 'PostgreSQL 部分索引：什么时候该用', day: '2026-10-15' },
    { type: 'file', id: '801', title: '慢查询清单.xlsx', day: '2026-10-15' },
    { type: 'bookmark', id: 'c-2', title: 'EXPLAIN ANALYZE 看懂慢查询', day: '2026-10-13' },
    { type: 'file', id: '800', title: '数据库巡检报告.pdf', day: '2026-10-13' },
    { type: 'bookmark', id: 'c-3', title: '京都红叶季民宿怎么选', day: '2026-10-12' },
    { type: 'bookmark', id: 'c-4', title: '京都五日行程规划', day: '2026-10-12' },
  ],
};

// 重度使用的一周：三类数量都有、数字三位数、标题很长、列表达到接口上限。
const longTitle = '跨团队季度规划会议纪要与后续行动项汇总（含各模块负责人、时间节点与风险说明）';
const longCurrent: WeeklyReportData = {
  ...fridayCurrent,
  bookmarks: 86,
  notes: 31,
  files: 12,
  todos: 128,
  organized: 57,
  days: days(
    '2026-10-12',
    [
      { bookmarks: 40, todos: 30, organized: 20 },
      { notes: 11, todos: 28 },
      { bookmarks: 6, files: 12, todos: 40, organized: 37 },
      { bookmarks: 30, todos: 10 },
      { bookmarks: 10, notes: 20, todos: 20 },
    ],
    5,
  ),
  prev: { bookmarks: 180, notes: 60, files: 40, todos: 160, organized: 90, exp: 900 },
  completedTodos: Array.from({ length: 20 }, (_, index) => ({
    id: `lt-${index}`,
    title: `${longTitle} ${index + 1}`,
    day: '2026-10-16',
  })),
  items: Array.from({ length: 20 }, (_, index) => ({
    type: index < 6 ? ('note' as const) : ('bookmark' as const),
    id: `li-${index}`,
    title: `${longTitle} ${index + 1}`,
    day: '2026-10-16',
  })),
  draftNotes: Array.from({ length: 10 }, (_, index) => ({
    id: `li-${index}`,
    title: `${longTitle} ${index + 1}`,
    day: '2026-10-16',
    updated: index % 2 === 1,
  })),
};
const currentReport =
  { monday: mondayCurrent, checkin: checkinCurrent, edited: editedCurrent, collect: collectCurrent, long: longCurrent }[
    state
  ] || fridayCurrent;

// 更早一周的通知快照：旧版没有 kind 与条目，按历史周报原样展示。
const historySnapshot: WeeklyReportData = {
  bookmarks: 3,
  notes: 1,
  files: 2,
  todos: 5,
  organized: 1,
  exp: 180,
  checkinDays: 6,
  activeDays: 6,
  level: 15,
  levelName: '文圣',
  generatedAt: '2026-10-05',
  period: { start: '2026-09-28', end: '2026-10-04', week: 40, weekYear: 2026 },
  days: days('2026-09-28', [
    { todos: 2, checkins: 1 },
    { bookmarks: 1, checkins: 1 },
    { checkins: 1 },
    { notes: 1, files: 2, checkins: 1 },
    { todos: 3, checkins: 1 },
    { bookmarks: 2, organized: 1, checkins: 1 },
    {},
  ]),
  prev: { bookmarks: 2, notes: 2, files: 0, todos: 3, organized: 0, exp: 120 },
};

const weekly = {
  weekKey: '202642',
  policyVersion: 'C7',
  todayActive: state !== 'monday',
  challenges:
    state === 'monday'
      ? [
          { key: 'wk_collect', metric: 'collect', target: 5, reward: 40, cur: 0 },
          { key: 'wk_note', metric: 'note', target: 3, reward: 60, cur: 0 },
          { key: 'wk_progress', metric: 'progress', target: 5, reward: 60, cur: 0 },
          { key: 'wk_active_days', metric: 'activeDays', target: 5, reward: 50, cur: 0 },
          { key: 'wk_variety', metric: 'variety', target: 3, reward: 40, cur: 0 },
        ].map((item) => ({ ...item, done: false, claimed: false, claimable: false }))
      : [
          {
            key: 'wk_collect',
            metric: 'collect',
            target: 5,
            reward: 40,
            cur: 5,
            done: true,
            claimed: true,
            claimable: false,
          },
          {
            key: 'wk_note',
            metric: 'note',
            target: 3,
            reward: 60,
            cur: 2,
            done: false,
            claimed: false,
            claimable: false,
          },
          {
            key: 'wk_progress',
            metric: 'progress',
            target: 5,
            reward: 60,
            cur: 4,
            done: false,
            claimed: false,
            claimable: false,
          },
          {
            key: 'wk_active_days',
            metric: 'activeDays',
            target: 5,
            reward: 50,
            cur: 4,
            done: false,
            claimed: false,
            claimable: false,
          },
          {
            key: 'wk_variety',
            metric: 'variety',
            target: 3,
            reward: 40,
            cur: 3,
            done: true,
            claimed: false,
            claimable: true,
          },
        ],
};

const pendingForever = () => new Promise<never>(() => {});
let reportFailures = 0;
const savedNotes = new Map<string, string>();

if (integration) request.defaults.baseURL = 'http://127.0.0.1:19096';
else
  request.defaults.adapter = async (config) => {
    const url = String(config.url || '');
    let data: unknown = null;
    if (url.endsWith('/api/growth/weeklyReport/archive')) {
      const fields = config.data as FormData;
      const period = String(fields.get('period'));
      const card = fields.get('card');
      if (
        !(card instanceof File) ||
        card.type !== 'image/png' ||
        !card.size ||
        !String(fields.get('draft') || '').trim()
      ) {
        throw new Error('VISUAL_WEEKLY_REPORT_ARCHIVE_INVALID');
      }
      const noteId = 'weekly-preview-' + period;
      savedNotes.set(period, noteId);
      data = { noteId };
    } else if (url.endsWith('/api/growth/weeklyReport')) {
      if (state === 'loading') return pendingForever();
      if (state === 'error' && reportFailures++ === 0) throw new Error('VISUAL_WEEKLY_REPORT_LOAD_FAILED');
      const period = config.params?.period === 'last' ? 'last' : 'current';
      await new Promise((resolve) => setTimeout(resolve, 120));
      const report = period === 'last' ? lastWeek : currentReport;
      const noteId = savedNotes.get(period) || (state === 'saved' || state === 'trashed' ? 'weekly-preview' : '');
      data = noteId ? { ...report, archive: { noteId, trashed: state === 'trashed' } } : report;
    } else if (url.includes('/api/growth/weekly')) {
      data = weekly;
    }
    return {
      data: { status: 200, msg: 'ok', data: structuredClone(data) },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
      request: null,
    };
  };

// AI 起草走 fetch 流，与普通请求分开模拟；写出的内容是固定示例，不调用真实模型。
const aiMode = params.get('ai') || 'stream';
// 与服务端一致：每段末尾带一行材料编号，前端展示时去掉。
const zh = locale !== 'en-US';
const collecting = state === 'collect';
const aiDraft = collecting
  ? zh
    ? `这周主要在收集数据库排查的资料：两份书签分别讲部分索引和执行计划，另存了慢查询清单和巡检报告，正好对应怎么找、怎么改。\n\n[1] [2] [3] [4]\n\n其余收藏围绕京都出行，一份是五日行程，一份比较红叶季的民宿。\n\n[5] [6]`
    : `Most of this week went into collecting database material: two bookmarks on partial indexes and query plans, plus a slow query list and an inspection report.\n\n[1] [2] [3] [4]\n\nThe rest is about Kyoto, one five-day route and one guide to autumn stays.\n\n[5] [6]`
  : zh
    ? `这周的重心是语音记忆的检索和隐私：标准测试从 370 提升到 410（共 1,000 题），但长档案检索还是短板，最该先查。\n\n[1] [2]\n\n长档案五组共 400 次查询都调用了查档，却一次也没找到目标原文，最小一档也失败，所以问题不在数据量。以上都是离线模拟结果。\n\n[2]\n\n成长周报改版定下了三件事：哪些算一条记录、哪些只给自己看、每个入口该把人带到哪里。分享入口已在 Android 14 上确认。\n\n[3] [4]`
    : `This week centred on voice memory search and privacy. The standard test rose from 370 to 410 out of 1,000, while long archives remain the weak spot to look at first.\n\n[1] [2]\n\nAll 400 long-archive queries ran a lookup but none found the source text, even at the smallest size, so volume is not the cause. These are offline simulations.\n\n[2]\n\nThe weekly report redesign settled what counts as a record, what stays private and where each entry leads.\n\n[3] [4]`;
const passages: Record<string, unknown>[] = collecting
  ? collectCurrent.items!.map((item) => ({ ...item, section: '', updated: false }))
  : [
      {
        type: 'note',
        ...fridayCurrent.draftNotes![0],
        section: 'Mac 评测中心的基线对比、长档案和评分核查',
        excerpt: '工作区快照对照，V1 标准 370 → 410 / 1,000，基线两次复跑均为 370。提升集中在删除后保留其他记忆。',
      },
      {
        type: 'note',
        ...fridayCurrent.draftNotes![0],
        section: '记忆评测中心 · V2 长档案压力测试',
        excerpt: '旧版五档均为 0/40。合成查询都调用了查档，但没有找到目标原文，最小一档也失败。',
      },
      {
        type: 'note',
        ...fridayCurrent.draftNotes![1],
        section: '',
        excerpt: '周报卡只放汇总数字，标题和正文不进图片。本周只和上周同一时段比，不然周五看着像退步。',
      },
      { type: 'todo', ...fridayCurrent.completedTodos![0], section: '', excerpt: '', updated: false },
    ];
if (!integration) {
  window.fetch = async (input, options) => {
    const signal = options?.signal ?? (input instanceof Request ? input.signal : null);
    const body = JSON.parse(String(options?.body ?? (input instanceof Request ? await input.clone().text() : '{}')));
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: string, value: unknown) =>
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`));
        let aborted = false;
        signal?.addEventListener('abort', () => {
          aborted = true;
          controller.error(new DOMException('Aborted', 'AbortError'));
        });
        const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
        send('start', {});
        await wait(500);
        if (aborted) return;
        if (aiMode === 'error') {
          send('error', { code: 'AI_SKILL_FAILED', status: 502, message: 'AI 服务暂时繁忙，请稍后重试。' });
          controller.close();
          return;
        }
        const limit = aiMode === 'hang' ? Math.floor(aiDraft.length * 0.6) : aiDraft.length;
        for (let index = 0; index < limit && !aborted; index += 12) {
          send('delta', { content: aiDraft.slice(index, Math.min(limit, index + 12)) });
          await wait(20);
        }
        if (aborted || aiMode === 'hang') return;
        send('complete', {
          protocolVersion: body.protocolVersion ?? 1,
          requestId: body.requestId,
          threadId: 'weekly-preview',
          skillId: body.skillId,
          skillVersion: 1,
          status: 'completed',
          result: {
            kind: 'grounded_markdown',
            content: aiDraft,
            ...(aiMode === 'unverified' ? { unverifiedNumbers: ['400', '370'] } : {}),
          },
          sources: passages,
          coverage: { requested: 0, processed: 0, skipped: 0, truncated: 0 },
        });
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  };
}

const router = createRouter({
  history: createMemoryHistory(),
  routes: integration
    ? [
        { path: '/growth', component: () => import('@/view/growth/GrowthPage.vue') },
        {
          path: '/notifications',
          component: () => import('@/components/notification/NotificationBell.vue'),
          props: { page: true },
        },
        {
          path: '/:pathMatch(.*)*',
          component: {
            render: () =>
              h('p', { 'data-testid': 'integration-destination' }, `已导航：${router.currentRoute.value.fullPath}`),
          },
        },
      ]
    : [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
});
await router.push(integration ? '/growth' : '/');

const pinia = createPinia();
setActivePinia(pinia);
const app = createApp(WeeklyReportHarness, {
  initialPeriod: params.get('period') === 'last' ? 'last' : 'current',
  snapshot: state === 'history' ? historySnapshot : null,
  integration,
});
app.use(pinia);
app.use(router);
app.use(
  createI18n({
    legacy: false,
    locale,
    fallbackLocale: 'zh-CN',
    messages: { 'zh-CN': zhCN, 'en-US': enUS },
  }),
);

const user = useUserStore(pinia);
user.setUserInfo({
  id: integration ? 'weekly-acceptance-owner' : 'visual-weekly-report-user',
  role: RoleEnum.USER,
  userName: '周报验收账号',
  alias: '周报验收账号',
  preferences: { theme, lang: locale, noteViewMode: 'card' },
});
bookmarkStore(pinia).screenWidth = window.innerWidth;

globalDirect(app);
app.mount('#app');

// ?scroll=bottom：数据就绪后把周报内容区滚到底部，便于截取移动端下半屏。
if (params.get('scroll') === 'bottom') {
  window.setTimeout(() => {
    const content = document.querySelector<HTMLElement>('.wr-scroll');
    if (content) content.scrollTop = content.scrollHeight;
  }, 900);
}
