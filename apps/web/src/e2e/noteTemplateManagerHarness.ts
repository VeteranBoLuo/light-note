import { createApp, h } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createWebHashHistory, RouterView } from 'vue-router';
import axios from 'axios';
import request from '@/http/request';
import i18n, { setLocale } from '@/i18n';
import globalDirect from '@/config/globalDirect';
import { bookmarkStore, useUserStore } from '@/store';
import { applyUiDensity } from '@/composables/useUiDensity';
import NoteTemplateManage from '@/view/noteLibrary/NoteTemplateManage.vue';
import MobileTopBar from '@/components/mobile/MobileTopBar.vue';
import type { NoteTemplateDetail } from '@/types/noteTemplate';
import '@/assets/css/index.less';

// 真实页面和编辑器，所有 API 由内存适配器处理；不连接数据库、后端或 AI。
const params = new URLSearchParams(location.search);
const locale = params.get('locale') === 'en-US' ? 'en-US' : 'zh-CN';
const theme = params.get('theme') === 'night' ? 'night' : 'day';
await setLocale(locale);
const pinia = createPinia();
setActivePinia(pinia);
const bookmark = bookmarkStore(pinia);
const syncViewport = () => {
  bookmark.screenWidth = innerWidth;
  bookmark.screenHeight = innerHeight;
  applyUiDensity(params.get('density'), !bookmark.isDesktop);
};
syncViewport();
window.addEventListener('resize', syncViewport);
document.documentElement.dataset.theme = theme;
document.documentElement.classList.toggle('light-note-mobile-rendering', params.get('renderProfile') === 'mobile');
const user = useUserStore(pinia);
user.setUserInfo({
  id: 'template-manager-fixture',
  role: 'user',
  preferences: { theme, lang: locale, noteViewMode: 'card' },
});

const html =
  '<h1>本周复盘</h1><p>回顾进展，记录收获，明确下一步。</p><h2>本周完成</h2><ul><li>记录本周完成的重要事项</li></ul><h2>收获与思考</h2><ul><li>有哪些值得保留的经验？</li></ul><h2>下周计划</h2><p>写下下一周最重要的一件事</p>';
const markdown =
  '# 本周复盘\n\n回顾进展，记录收获，明确下一步。\n\n## 本周完成\n\n- 记录本周完成的重要事项\n\n## 下周计划\n\n- [ ] 写下下一周最重要的一件事';
const count = params.get('state') === 'empty' ? 0 : Math.min(20, Math.max(1, Number(params.get('count')) || 1));
const templates = new Map<string, NoteTemplateDetail>();
for (let index = 0; index < count; index++) {
  const type = params.get('type') === 'markdown' || index % 2 ? 'markdown' : 'html';
  const id = 'fixture-' + (index + 1);
  templates.set(id, {
    id,
    type,
    revision: 1,
    name: params.has('long')
      ? '一个用来检查窄屏省略和完整字段的很长的每周复盘模板名称'
      : index
        ? '技术记录 ' + (index + 1)
        : '每周复盘',
    titleTemplate: '周复盘 · {{date}}',
    description: params.has('noDescription') ? '' : '记录本周进展，整理收获与下周计划',
    content: params.has('blank') ? '' : type === 'html' ? html : markdown,
    createTime: '2026-11-05 15:46:00',
    updateTime: '2026-11-05 15:46:00',
  });
}
let failure = params.get('state') || '';
let nextId = count;
const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
const respond = (config: any, data: unknown, status = 200) => ({
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
  data: { status, msg: status === 200 ? '' : 'Fixture request failed', data },
});
const adapter: NonNullable<typeof request.defaults.adapter> = async (config) => {
  const path = String(config.url || '');
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {};
  calls.push({ path, body });
  if (failure === 'slow' && /queryNoteTemplates|getNoteTemplateDetail/.test(path))
    await new Promise((resolve) => setTimeout(resolve, 1500));
  if (path.endsWith('/queryNoteTemplates')) {
    if (failure === 'list-error') return respond(config, null, 500);
    return respond(
      config,
      [...templates.values()].map(({ content: _content, ...summary }) => summary),
    );
  }
  if (path.endsWith('/getNoteTemplateDetail')) {
    if (failure === 'detail-error') return respond(config, null, 500);
    return respond(config, templates.get(body.id) || null);
  }
  if (path.endsWith('/updateNoteTemplate')) {
    if (failure === 'slow-save') await new Promise((resolve) => setTimeout(resolve, 1500));
    const current = templates.get(body.id);
    if (!current) return respond(config, null, 404);
    if (failure === 'save-error') return respond(config, null, 500);
    if (failure === 'conflict' || body.baseRevision !== current.revision)
      return respond(config, { code: 'NOTE_TEMPLATE_VERSION_CONFLICT' }, 409);
    const updated = { ...current, ...body, revision: current.revision + 1 };
    templates.set(current.id, updated);
    return respond(config, updated);
  }
  if (path.endsWith('/addNoteTemplate') || path.endsWith('/duplicateNoteTemplate')) {
    if (templates.size >= 20) return respond(config, null, 409);
    const source = path.endsWith('/duplicateNoteTemplate') ? templates.get(body.id) : body;
    const id = 'fixture-' + ++nextId;
    const created = {
      ...source,
      id,
      revision: 1,
      name: path.endsWith('/duplicateNoteTemplate') ? source.name + ' 副本' : source.name,
      updateTime: '2026-11-05 15:46:00',
    } as NoteTemplateDetail;
    templates.set(id, created);
    return respond(config, created);
  }
  if (path.endsWith('/delNoteTemplate')) {
    templates.delete(body.id);
    return respond(config, {});
  }
  return respond(config, {});
};
request.defaults.adapter = adapter;
axios.defaults.adapter = adapter;
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (new URL(url, location.href).pathname === '/api/notification/stream') {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(': fixture\n\n'));
        init?.signal?.addEventListener('abort', () => controller.close(), { once: true });
      },
    });
    return Promise.resolve(new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } }));
  }
  return nativeFetch(input, init);
};
Object.assign(window, {
  __templateManagerFixture: {
    calls,
    templates,
    setFailure(value: string) {
      failure = value;
    },
  },
});

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/noteLibrary/templates', name: 'noteTemplateManage', component: NoteTemplateManage },
    { path: '/noteLibrary/add', component: { render: () => h('p', { 'data-fixture-note-create': '' }, '新建笔记') } },
    { path: '/noteLibrary', component: { render: () => h('p', { 'data-fixture-note-library': '' }, '笔记库') } },
  ],
});
await router.push('/noteLibrary/templates');
const app = createApp({
  setup: () => () =>
    h('div', { class: 'template-manager-harness' }, [
      bookmark.isMobile ? h(MobileTopBar) : null,
      h('div', { class: 'template-manager-harness__content' }, h(RouterView)),
    ]),
});
app.use(pinia);
app.use(router);
app.use(i18n);
globalDirect(app);
app.mount('#app');
