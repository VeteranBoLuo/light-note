// In-memory fixture: all business requests are intercepted before transport.
import { createApp, h } from 'vue';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import Trash from '@/view/trash/Trash.vue';
import TrashMobile from '@/view/trash/TrashMobile.vue';
import { bookmarkStore, useUserStore } from '@/store';
import cloudSpaceStore from '@/store/cloudSpace';
import { applyUiDensity } from '@/composables/useUiDensity';
import globalDirect from '@/config/globalDirect';
import request from '@/http/request';
import zh from '@/i18n/locales/zh-CN';
import en from '@/i18n/locales/en-US';
import '@/assets/css/index.less';

const params = new URLSearchParams(location.search);
const state = params.get('state') || 'default';
const locale = params.get('locale') === 'en-US' ? 'en-US' : 'zh-CN';
const mobile = innerWidth < 768;
const finite = params.has('finite');
const NOW = Date.now();
const stamp = (daysAgo: number) => {
  const date = new Date(NOW - daysAgo * 864e5);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ');
};
const pixel = (color: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="${color}"/><circle cx="470" cy="130" r="60" fill="#ffd9a0"/><path d="M0 320 200 170 360 300 480 210 640 330V400H0Z" fill="#4c5fd5"/></svg>`)}`;
// 前几条覆盖每种类型与恢复去向，其余用于核对连续浏览和批量处理。
const samples: Record<string, any>[] = [
  {
    resourceType: 'note',
    name: '产品调研记录',
    batchCount: 4,
    summary: '访谈了 6 位用户，大家最常提到的是找不到旧资料',
    location: '产品规划',
    shareCount: 1,
    noteType: 'html',
  },
  {
    resourceType: 'bookmark',
    name: 'Vue.js 官方文档',
    url: 'https://cn.vuejs.org/guide/introduction',
    summary: '渐进式 JavaScript 框架',
  },
  { resourceType: 'file', name: 'IMG_20261101_223756.jpg', fileSize: 3145728, image: true, location: '旅行照片' },
  {
    resourceType: 'file',
    name: 'Counter-strike 2 2026.09.13 - 19.47.36.02.DVR.mp4',
    fileSize: 22649242,
    shareCount: 1,
  },
  {
    resourceType: 'todo',
    name: '交季度报告',
    dueAt: '2026-12-20 18:00:00',
    todoStatus: 'pending',
    location: '工作',
  },
  { resourceType: 'note', name: '会议纪要草稿', locationLost: true, noteType: 'html' },
  { resourceType: 'file', name: 'ff392acb3913ff27f32cf3851884b1dc8f5e5338.webp', fileSize: 6144, image: true },
  {
    resourceType: 'note',
    name: '<b>带标签的标题</b> & 一段特别长的标题用来核对换行与省略是否正常显示完整内容',
    noteType: 'markdown',
  },
  { resourceType: 'note', name: '流程草图', noteType: 'drawing' },
];
const ages = [0, 0, 1, 1, 3, 5, 9, 24, 28];
let items: any[] = Array.from({ length: state === 'empty' ? 0 : state === 'few' ? 9 : 777 }, (_, index) => {
  const sample = samples[index];
  const type = ['file', 'note', 'bookmark', 'todo', 'file'][index % 5];
  const base = sample || {
    resourceType: type,
    name: index === 776 ? '最后一项 777.pdf' : `用于核对连续浏览的资料 ${index + 1}${type === 'file' ? '.pdf' : ''}`,
    fileSize: 6144 + index * 64,
    url: 'https://example.com/' + index,
    todoStatus: 'completed',
  };
  const { image, ...item } = base;
  return {
    batchCount: 1,
    shareCount: 0,
    location: null,
    ...item,
    id: String(index + 1),
    deletedAt: stamp(ages[index] ?? Math.min(29.5, 6 + index / 40)),
    ...(image ? { imagePreview: { status: 'ready', url: pixel('#dfe5ff') } } : {}),
  };
});
const previews: Record<string, any> = {
  '1': {
    noteType: 'html',
    content:
      '<h2>访谈结论</h2><p>访谈了 6 位用户，大家最常提到的是<strong>找不到旧资料</strong>。</p><ul><li>按来源找</li><li>按时间找</li></ul><p><a href="https://example.com">原始记录</a></p><script>window.__xss = true</script><img src="x" onerror="window.__xss = true">',
  },
  '5': {
    description: '整理三个月的数据\n发给负责人',
    checklist: [
      { text: '汇总数据', done: true },
      { text: '写结论', done: false },
    ],
  },
  '6': { noteType: 'html', content: '<p><br></p>' },
  '8': { noteType: 'markdown', content: '# 标题\n\n> 引用\n\n```js\nconst a = 1;\n```' },
  '9': { noteType: 'drawing', content: '' },
};
const calls: { url: string; data: any }[] = [];
let firstFailed = false;
let appendFailed = false;
request.defaults.adapter = async (config) => {
  const url = config.url || '';
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {};
  calls.push({ url, data: body });
  let data: any = {};
  let status = 200;
  if (url.endsWith('/trash/list')) {
    if (params.has('slow')) await new Promise((resolve) => setTimeout(resolve, 500));
    if (state === 'error' && !firstFailed) {
      firstFailed = true;
      status = 500;
    }
    if (state === 'append-error' && body.cursor && !appendFailed) {
      appendFailed = true;
      status = 500;
    }
    const matches = items
      .filter(
        (item) =>
          (!body.resourceType || item.resourceType === body.resourceType) &&
          (!body.keyword || item.name.includes(body.keyword)),
      )
      .sort((a, b) => (body.sort === 'expiring' ? 1 : -1) * a.deletedAt.localeCompare(b.deletedAt));
    const offset = Number(body.cursor || 0);
    const end = offset + (body.pageSize || 100);
    data = {
      items: matches.slice(offset, end),
      total: matches.length,
      trashTotal: items.length,
      hasMore: end < matches.length,
      nextCursor: end < matches.length ? String(end) : null,
      ...(body.cursor
        ? {}
        : { retainDays: finite ? 30 : null, shareTotal: items.reduce((sum, item) => sum + item.shareCount, 0) }),
    };
  } else if (url.endsWith('/trash/preview')) {
    if (params.has('slow')) await new Promise((resolve) => setTimeout(resolve, 500));
    const item = items.find((entry) => entry.id === body.id && entry.resourceType === body.resourceType);
    if (state === 'preview-error') status = 500;
    else if (!item) status = 404;
    else
      data =
        previews[body.id] ||
        (body.resourceType === 'file'
          ? { imageUrl: item.imagePreview?.url || null }
          : body.resourceType === 'todo'
            ? { description: '', checklist: [] }
            : { noteType: 'html', content: `<p>${'这里是正文，用来核对长内容滚动。'.repeat(80)}</p>` });
  } else if (url.endsWith('/trash/revokeShares')) {
    const item = items.find((entry) => entry.id === body.id && entry.resourceType === body.resourceType);
    data = { revoked: item?.shareCount || 0 };
    if (item) item.shareCount = 0;
  } else if (url.endsWith('/trash/fileSize'))
    data = { totalSize: !items.length ? 0 : params.has('heavy') ? 7086696038 : 711039386 };
  else if (url.endsWith('/growth/me')) data = { trashDays: finite ? 30 : 36500, spaceMb: 20480, points: 0 };
  else if (url.endsWith('/trash/restore') || url.endsWith('/trash/permanentDelete')) {
    if (params.has('slow')) await new Promise((resolve) => setTimeout(resolve, 500));
    const chosen = items.filter((item) => item.resourceType === body.resourceType && body.ids.includes(item.id));
    if (state === 'partial' && body.resourceType === 'todo') status = 500;
    else {
      items = items.filter((item) => !chosen.includes(item));
      const pages = chosen.reduce((sum, item) => sum + item.batchCount, 0);
      const renamed = chosen.filter((item) => item.name.startsWith('Counter-strike'));
      data = {
        restored: pages,
        deleted: pages,
        topLevel: chosen.filter((item) => item.locationLost).length,
        renamedCount: renamed.length,
        renamedTo: renamed.length === 1 ? renamed[0].name.replace('.mp4', '(1).mp4') : null,
      };
    }
    if (state === 'delete-outcome-unknown' && url.endsWith('/trash/permanentDelete')) {
      status = 500;
      data = { code: 'TRASH_DELETE_OUTCOME_UNKNOWN' };
    }
  } else if (url.endsWith('/trash/restoreAll') || url.endsWith('/trash/emptyAll')) {
    data = { restored: items.length + 3, deleted: items.length + 3, topLevel: 1, renamedCount: 0, renamedTo: null };
    items = [];
  } else if (url.toLowerCase().includes('usedspace')) data = { usedSpace: 1024, quotaMB: 20480 };
  return {
    data: { data, status, msg: status === 200 ? '' : '暂时无法读取内容' },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  };
};
const pinia = createPinia();
useUserStore(pinia).$patch({ id: 'trash-fixture', role: 'user', alias: 'Fixture' });
cloudSpaceStore(pinia).maxSpace = 20480;
const bookmark = bookmarkStore(pinia);
function syncViewport() {
  bookmark.screenWidth = innerWidth;
  applyUiDensity(params.get('density'), bookmark.isMobileDevice);
  document.documentElement.classList.toggle(
    'light-note-mobile-rendering',
    params.get('renderProfile') === 'mobile' || bookmark.isMobileDevice,
  );
}
document.documentElement.dataset.theme = params.get('theme') === 'night' ? 'night' : 'day';
syncViewport();
window.addEventListener('resize', syncViewport);
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', redirect: '/trash' },
    { path: '/trash', name: 'trash', component: Trash },
    { path: '/ptrash', name: 'ptrash', component: TrashMobile },
    { path: '/home', component: { render: () => h('div', 'Home') } },
    { path: '/personCenter', component: { render: () => h('div', 'Profile') } },
    { path: '/:path(.*)*', component: { render: () => h('div', 'Resource') } },
  ],
});
const app = createApp({ render: () => h(RouterView) });
app.use(pinia);
app.use(createI18n({ legacy: false, locale, messages: { 'zh-CN': zh, 'en-US': en } }));
app.use(router);
globalDirect(app);
await router.push(mobile ? '/ptrash' : '/trash');
await router.isReady();
app.mount('#app');
Object.assign(window, {
  trashFixture: { calls, setDensity: (value: string) => applyUiDensity(value, bookmark.isMobileDevice) },
});
