import { createApp, h } from 'vue';
import { createPinia } from 'pinia';
import { createRouter, createWebHashHistory, RouterView } from 'vue-router';
import { normalizeProductVersion } from '@lightnote/shared';
import { bookmarkStore, useUserStore } from '@/store';
import UpdateLogEditor from '@/components/personCenter/UpdateLogEditor.vue';
import UpdateLogs from '@/components/personCenter/UpdateLogs.vue';
import type { UpdateLogItem } from '@/api/updateLogApi';
import { densityCssVariables, requiresStandardDensity, resolveUiDensity } from '@/config/uiDensity';
import globalDirect from '@/config/globalDirect';
import i18n from '@/i18n';
import en from '@/i18n/locales/en-US-core';
import request from '@/http/request';
import '@/assets/css/index.less';

// Local-only fixture. All APIs fail closed unless explicitly handled below; no real writes.
const params = new URLSearchParams(location.search);
const mobile = params.get('renderProfile') === 'mobile';
const theme = params.get('theme') === 'night' ? 'night' : 'day';
const locale = params.get('locale') === 'en-US' ? 'en-US' : 'zh-CN';
const root = params.get('role') === 'root';
const entry = (id: string, publishDate: string, title: string, rest: Partial<UpdateLogItem> = {}): UpdateLogItem => ({
  id,
  title,
  publishDate,
  productVersion: '',
  summary: '',
  highlights: [],
  tags: [],
  contentMarkdown: '',
  imageKeys: [],
  status: 'published',
  ...rest,
});
const sections = (...names: string[]) =>
  names.map((name) => `## ${name}\n\n- ${name}：这里写用户能直接用上的变化。\n- 第二条说明，用来检查换行和列表间距。`).join('\n\n');
const items: UpdateLogItem[] = [
  entry('next-release', '2026-12-31', '下一次整版更新', {
    productVersion: '2.0.0',
    summary: '这是管理端草稿，正式发布前不会成为最新版本。',
    tags: ['书签', '云空间'],
    contentMarkdown: sections('目录更好点', '笔记', '云空间'),
    status: 'draft',
  }),
  entry('release-1-1', '2026-11-12', '轻笺 1.1.0 · 新年版本：扩展与 Android 应用收集更顺手', {
    productVersion: '1.1.0',
    summary: '浏览器扩展、手机分享和待整理连成一条线，收进来的内容更容易找回。',
    contentMarkdown: sections('浏览器扩展', 'Android 应用', '待整理', '云空间', '成长与商店', '其他改进'),
  }),
  entry('milestone', '2026-10-30', '知识庄园开放：资料处理、公开分享与创作体验升级', {
    productVersion: '1.0.0',
    summary: '汇总 9 月 18 日以来的主要更新：知识庄园向登录用户开放，完善笔记创作、数据导出、成长装扮与跨端收集体验。',
    contentMarkdown: sections('知识庄园开放', '笔记创作'),
  }),
  entry('community', '2026-09-18', '🎉 新版社区上线 && 🚀 资源整理与跨端体验升级', {
    summary: '新版社区与公开主页上线，完善图文阅读、资源检索和 AI 整理进度。',
    contentMarkdown: '1. 新增广场，支持图文交流。\n2. 完善笔记与云空间体验。',
  }),
  entry('old-2026', '2026-06-08', '云空间支持拖拽上传', { highlights: ['支持把文件拖进页面上传。', '上传进度更清楚。'] }),
  entry('old-2025', '2025-03-02', '书签支持标签', { highlights: ['给书签加上标签，方便按主题查找。'] }),
  entry('old-2024', '2024-12-20', '轻笺上线', { highlights: ['第一版上线。'] }),
];
// 验收脚本可以注入真实的公开日志，检查实际篇幅。
const injected = (window as Window & { __updateLogItems?: UpdateLogItem[] }).__updateLogItems;
if (injected) items.splice(root ? 1 : 0, items.length, ...injected);
if (params.get('onlyDraft') === '1') items.splice(1);
if (params.get('empty') === '1') items.splice(0);
if (params.get('longVersion') === '1' && items[1]) items[1].productVersion = `${'1'.repeat(28)}.1.0`;
let saveAttempts = 0;
let created = 0;
const fail = params.get('listFail') === '1';
const byDate = () => [...items].sort((a, b) => b.publishDate.localeCompare(a.publishDate));
request.defaults.adapter = async (config) => {
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {};
  let data: unknown;
  let status = 200;
  let msg = 'ok';
  if (fail && ['/api/updateLog/list', '/api/updateLog/manageList', '/api/json/getConfigByName'].includes(String(config.url))) {
    status = 503;
    data = null;
  } else if (config.url === '/api/updateLog/list') data = { items: byDate().filter((item) => item.status === 'published') };
  else if (config.url === '/api/updateLog/manageList') data = { items: byDate() };
  else if (config.url === '/api/updateLog/createDraft') {
    const item = entry(`created-${(created += 1)}`, '2026-12-23', '未命名更新', { status: 'draft' });
    items.push(item);
    data = { item: { ...item } };
  } else if (config.url === '/api/updateLog/uploadImage') {
    data = { objectKey: 'fixture/image.png', url: '/icon-192.png' };
  } else if (config.url === '/api/updateLog/cleanupImages') data = {};
  else if (config.url === '/api/updateLog/delete') {
    items.splice(items.findIndex((item) => item.id === body.id), 1);
    data = {};
  } else if (config.url === '/api/updateLog/save') {
    saveAttempts += 1;
    const item = items.find((entry) => entry.id === body.id);
    const version = normalizeProductVersion(body.productVersion);
    if (!item || version === null) {
      status = 400;
      msg = '产品版本格式无效';
      data = null;
    } else if (params.get('saveFail') === '1' && saveAttempts === 1) {
      status = 503;
      msg = '模拟保存失败，请重试';
      data = null;
    } else {
      Object.assign(item, body, { productVersion: version });
      data = { item: { ...item } };
    }
  } else if (['/api/common/recordOperationLogs', '/api/common/recordAiEvent'].includes(String(config.url))) data = null;
  else throw new Error(`Unexpected changelog fixture request: ${config.url}`);
  // Match HTTP JSON isolation; Vue must not share mutable records with the fixture store.
  return { config, status: 200, statusText: 'OK', headers: {}, data: { status, msg, data: structuredClone(data) } };
};

document.documentElement.dataset.theme = theme;
document.documentElement.classList.toggle('light-note-mobile-rendering', mobile);
for (const [key, value] of Object.entries(
  densityCssVariables(
    resolveUiDensity(params.get('density'), requiresStandardDensity({ name: 'updateLogs' }, !mobile)),
  ),
))
  document.documentElement.style.setProperty(key, value);
i18n.global.setLocaleMessage('en-US', en);
(i18n.global.locale.value as string) = locale;
const pinia = createPinia();
useUserStore(pinia).setUserInfo({
  id: 'changelog-fixture',
  role: root ? 'root' : 'visitor',
  alias: 'Fixture',
  preferences: { lang: locale, theme, noteViewMode: 'card' },
});
bookmarkStore(pinia).screenWidth = window.innerWidth;
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/updateLogs', name: 'updateLogs', component: UpdateLogs },
    { path: '/updateLogs/edit/:id?', name: 'updateLogEdit', component: UpdateLogEditor },
    { path: '/:pathMatch(.*)*', component: { render: () => h('p', 'Fixture destination') } },
  ],
});
const app = createApp({ render: () => h(RouterView) });
app.use(pinia).use(router).use(i18n);
globalDirect(app);
if (!location.hash) await router.push('/updateLogs');
await router.isReady();
app.mount('#app');
