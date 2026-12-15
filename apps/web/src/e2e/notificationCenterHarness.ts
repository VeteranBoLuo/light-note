import { notificationCategory } from '@lightnote/shared';
import { createApp, h } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { bookmarkStore, useUserStore } from '@/store';
import { applyUiDensity } from '@/composables/useUiDensity';
import request from '@/http/request';
import globalDirect from '@/config/globalDirect';
import NotificationBell from '@/components/notification/NotificationBell.vue';
import { useNotification, type NotificationItem } from '@/composables/useNotification';
import zh from '@/i18n/locales/zh-CN';
import en from '@/i18n/locales/en-US';
import '@/assets/css/index.less';

// Disposable fixture: every request is intercepted; no real notification is read, changed or sent.
const params = new URLSearchParams(location.search),
  page = params.get('view') === 'page';
const pinia = createPinia();
setActivePinia(pinia);
useUserStore().$patch({ id: 'notice-fixture', role: 'user' });
bookmarkStore().screenWidth = innerWidth;
document.body.style.cssText = 'display:block;margin:0;background:var(--background-color);color:var(--text-color)';
document.getElementById('app')!.style.cssText = 'width:100%;max-width:none;margin:0;height:100vh';
document.documentElement.dataset.theme = params.get('theme') || 'day';
document.documentElement.classList.toggle('light-note-mobile-rendering', params.get('renderProfile') === 'mobile');
applyUiDensity(params.get('density') || 'medium', innerWidth < 1000);
const items: NotificationItem[] = [
  {
    id: 'batch-result',
    type: 'public_resource',
    title: '公开资源审核结果',
    content: '',
    isRead: 0,
    createTime: new Date().toISOString(),
    link: '/search/publications',
    meta: { kind: 'result', counts: { approve: 12, reject: 2 } },
  },
];
if (params.has('readToggle')) {
  items.splice(
    0,
    items.length,
    {
      id: 'preview-todo',
      type: 'todo_reminder',
      title: '待办提醒',
      content: '整理今日笔记',
      isRead: 0,
      createTime: new Date().toISOString(),
      link: null,
      meta: { todoId: 'preview-todo-item' },
      todoState: 'pending',
    },
    {
      id: 'preview-system',
      type: 'system',
      title: '资料整理已完成',
      content: '这是一条已读示例通知，可以标记为未读，留待稍后查看。',
      isRead: 1,
      createTime: new Date(Date.now() - 600000).toISOString(),
      link: null,
      meta: {},
    },
    {
      id: 'preview-long',
      type: 'system',
      title: '长标题示例：你的笔记整理结果已经生成，可以稍后继续查看详细内容',
      content: '右侧两个操作始终保留固定位置，切换状态不会改变通知宽度。',
      isRead: 1,
      createTime: new Date(Date.now() - 1200000).toISOString(),
      link: null,
      meta: {},
    },
  );
}
if (params.has('manor')) {
  items.splice(
    0,
    items.length,
    ...['manor_water_expiring', 'manor_digest'].map((type, index) => ({
      id: `manor-notice-${index}`,
      type,
      title: '庄园通知',
      content: '',
      link: '/knowledge-manor',
      isRead: 0,
      createTime: new Date().toISOString(),
      meta: {
        manor: {
          dayKey: '20261102',
          water: index === 0 ? 10 : 0,
          ripe: 3,
          tankFull: 1,
          compostFull: true,
          crafted: true,
          rewards: 1,
        },
      },
    })),
  );
}
if (params.has('v1')) {
  const notices: Array<[string, string, string, number, NotificationItem['todoState']?, object?]> = [
    ['system', '🎉 你的 2026 年度报告来了', '花 1 分钟，看看这一年留下的记录。', 1, undefined, { annualReport: 2026 }],
    ['todo_reminder', '待办提醒', '整理本周读书笔记', 2, 'pending'],
    ['community_feed', '你的帖子收到新评论', '林舟评论了《我的读书笔记整理方法》', 3],
    ['streak_risk', '连签 3 天，别断啦！', '今天还没签到，来保持你的连续签到吧～', 48],
    [
      'community_feed',
      '帖子审核通过',
      '《我的读书笔记整理方法》已通过审核',
      120,
      undefined,
      { kind: 'result', action: 'approve' },
    ],
    ['todo_reminder', '待办提醒', '确认项目复盘时间', 336, 'completed'],
    ['todo_reminder', '待办提醒', '整理开发任务', 360, 'unavailable'],
  ];
  if (params.has('follow')) {
    notices.unshift(['community_feed', '小菠萝 关注了你', '', 0, undefined, { kind: 'follow', actorName: '小菠萝' }]);
  }
  if (params.has('paging')) {
    for (let i = 0; i < 45; i++) notices.push(['system', '历史通知 ' + i, '历史消息', 400 + i]);
    notices.push(['opinion_reply', '反馈回复', '感谢反馈', 480]);
  }
  items.splice(
    0,
    items.length,
    ...notices.map(([type, title, content, hours, todoState, meta], index) => ({
      id: 'example-' + index,
      type,
      title,
      content,
      isRead: index < 3 || (index >= 7 && index % 2 === 0) ? 0 : 1,
      createTime: new Date(Date.now() - hours * 3600000).toISOString(),
      link: null,
      meta: meta || (todoState ? { todoId: 'todo-' + index } : {}),
      todoState,
    })),
  );
}
const counts: Record<string, number> = {
  todo_reminder: 21,
  system: 3,
  level_up: 1,
  opinion_reply: 128,
  community_feed: 6,
  public_resource: 1,
};
const unread = params.get('unread') === 'off' ? { unreadTotal: 0, byType: {} } : { unreadTotal: 160, byType: counts };
function syncFixtureUnread() {
  const byType: Record<string, number> = Object.fromEntries(Object.keys(counts).map((key) => [key, 0]));
  for (const item of items) if (!item.isRead) byType[item.type] = (byType[item.type] || 0) + 1;
  unread.byType = byType;
  unread.unreadTotal = Object.values(byType).reduce((total, count) => total + count, 0);
}
if (params.has('readToggle') || params.has('manor') || params.has('v1')) syncFixtureUnread();
const matchesType = (item: NotificationItem, type: string) =>
  !type || type === 'all' || type === notificationCategory(item.type);
// Keep mock responses consistent with count changes while the popover remains open.
window.addEventListener('fixture-notification-unread', (event) => {
  const count = Number((event as CustomEvent<number>).detail) || 0;
  unread.unreadTotal = count * Object.keys(counts).length;
  unread.byType = Object.fromEntries(Object.keys(counts).map((type) => [type, count]));
  void useNotification().refreshUnread();
});
const originalFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (new URL(url, location.href).pathname === '/api/notification/stream')
    return Promise.resolve(new Response('', { status: 503 }));
  return originalFetch(input, init);
};
request.defaults.adapter = async (config) => {
  const path = String(config.url),
    input = typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {};
  let data: unknown = {};
  let status = 200;
  let msg = '';
  if (path.endsWith('/notification/unreadCount')) data = unread;
  else if (path.endsWith('/todo/complete')) {
    const item = items.find((row) => row.meta?.todoId === input.id);
    if (item) item.todoState = 'completed';
  } else if (path.endsWith('/notification/setReadState')) {
    document.body.dataset.readStateWrites = String(Number(document.body.dataset.readStateWrites || 0) + 1);
    await new Promise((resolve) => setTimeout(resolve, Number(params.get('writeDelay')) || 250));
    const item = items.find((row) => row.id === input.id);
    if (params.has('failRead')) {
      status = 500;
      msg = '演示：状态切换失败，请重试';
    } else if (!item) status = 404;
    else {
      item.isRead = input.isRead ? 1 : 0;
      syncFixtureUnread();
      data = { id: item.id, isRead: Boolean(item.isRead) };
    }
  } else if (path.endsWith('/notification/markRead')) {
    items.forEach((item) => {
      if (input.ids?.includes(item.id)) item.isRead = 1;
    });
    syncFixtureUnread();
  } else if (path.endsWith('/notification/markAllRead')) {
    items.forEach((item) => {
      if (matchesType(item, input.type)) item.isRead = 1;
    });
    if (params.has('readToggle') || params.has('manor') || params.has('v1')) syncFixtureUnread();
    else if (!input.type || input.type === 'all') {
      unread.unreadTotal = 0;
      unread.byType = {};
      items.forEach((item) => (item.isRead = 1));
    }
  } else if (path.endsWith('/notification/delete')) {
    document.body.dataset.deleteWrites = String(Number(document.body.dataset.deleteWrites || 0) + 1);
    if (params.has('failDelete')) status = 500;
    else {
      const index = items.findIndex((item) => input.ids.includes(item.id));
      if (index >= 0) items.splice(index, 1);
      syncFixtureUnread();
    }
  } else if (path.endsWith('/notification/list')) {
    if (params.has('retry') && !document.body.dataset.failed) {
      document.body.dataset.failed = '1';
      status = 500;
    }
    const visible =
      params.get('state') === 'empty'
        ? []
        : items.filter((item) => matchesType(item, input.type) && (!input.unreadOnly || !item.isRead));
    const target = visible.findIndex((item) => item.id === input.notificationId);
    const pageSize = input.pageSize || 20;
    const currentPage = target < 0 ? input.currentPage || 1 : Math.floor(target / pageSize) + 1;
    const start = (currentPage - 1) * pageSize;
    data = {
      items: visible.slice(start, start + pageSize).map((item) => ({ ...item })),
      total: visible.length,
      ...unread,
      currentPage,
      pageSize,
      targetFound: target >= 0,
    };
  }
  return { config, status: 200, statusText: 'OK', headers: {}, data: { status, data, msg } };
};
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', name: 'fixture', component: NotificationBell },
    { path: '/knowledge-manor', component: { render: () => null } },
  ],
});
const app = createApp({
  render: () =>
    router.currentRoute.value.path === '/knowledge-manor'
      ? h('main', [h('h1', '已进入庄园路由（隔离夹具）')])
      : h(
          'main',
          {
            style: page ? 'height:100vh' : 'display:flex;justify-content:flex-end;padding:var(--ui-space-24,24px)',
          },
          [h(NotificationBell, { page })],
        ),
});
app.use(pinia);
app.use(createI18n({ legacy: false, locale: params.get('locale') || 'zh-CN', messages: { 'zh-CN': zh, 'en-US': en } }));
app.use(router);
globalDirect(app);
await router.isReady();
app.mount('#app');
