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
const names = [
  '1520662937-4375-20170906.jpg',
  'ff392acb3913ff27f32cf3851884b1dc8f5e5338.webp',
  'a9cf8ef6ly1fiecn4v8maj20b50b2jro.jpg',
  'Counter-strike 2 2026.09.13 - 19.47.36.02.DVR.mp4',
  'IMG_20261101_223756.jpg',
  '产品调研记录',
  'Vue.js 官方文档',
];
let items = Array.from({ length: state === 'empty' ? 0 : state === 'few' ? 2 : 777 }, (_, index) => ({
  id: String(index + 1),
  resourceType:
    index === 5 || (index > 6 && index % 5 === 0)
      ? 'note'
      : index === 6 || (index > 6 && index % 5 === 1)
        ? 'bookmark'
        : 'file',
  name: names[index] || (index === 776 ? '最后一项 777.pdf' : '用于核对连续浏览的资料 ' + (index + 1) + '.pdf'),
  deletedAt: index === 6 ? '2025-11-01 10:36:12' : '2026-11-04 00:58:34',
  fileSize: index === 3 ? 22649242 : 6144 + index * 64,
  batchCount: index === 5 ? 4 : 1,
}));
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
    const matches = items.filter(
      (item) =>
        (!body.resourceType || item.resourceType === body.resourceType) &&
        (!body.keyword || item.name.includes(body.keyword)),
    );
    const offset = Number(body.cursor || 0);
    const end = offset + (body.pageSize || 100);
    data = {
      items: matches.slice(offset, end),
      total: matches.length,
      trashTotal: items.length,
      hasMore: end < matches.length,
      nextCursor: end < matches.length ? String(end) : null,
    };
  } else if (url.endsWith('/trash/fileSize')) data = { totalSize: items.length ? 711039386 : 0 };
  else if (url.endsWith('/growth/me'))
    data = { trashDays: params.has('finite') ? 30 : 36500, spaceMb: 20480, points: 0 };
  else if (url.endsWith('/trash/restore') || url.endsWith('/trash/permanentDelete')) {
    const before = items.length;
    items = items.filter((item) => item.resourceType !== body.resourceType || !body.ids.includes(item.id));
    data = { restored: before - items.length, deleted: before - items.length };
    if (state === 'delete-outcome-unknown' && url.endsWith('/trash/permanentDelete')) {
      status = 500;
      data = { code: 'TRASH_DELETE_OUTCOME_UNKNOWN' };
    }
  } else if (url.endsWith('/trash/restoreAll') || url.endsWith('/trash/emptyAll')) {
    data = { restored: items.length, deleted: items.length };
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
