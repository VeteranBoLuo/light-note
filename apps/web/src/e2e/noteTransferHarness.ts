import { createApp, h, ref } from 'vue';
import { createPinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { createI18n } from 'vue-i18n';
import NoteImportHost from '@/components/noteLibrary/transfer/NoteImportHost.vue';
import NoteExportDialog from '@/components/noteLibrary/transfer/NoteExportDialog.vue';
import NoteTreeRow from '@/components/noteLibrary/tree/NoteTreeRow.vue';
import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
import BButton from '@/components/base/BasicComponents/BButton.vue';
import request from '@/http/request';
import { bookmarkStore, useNoteImportStore, useUserStore } from '@/store';
import globalDirect from '@/config/globalDirect';
import zh from '@/i18n/locales/zh-CN';
import en from '@/i18n/locales/en-US';
import '@/assets/css/index.less';
const params = new URLSearchParams(location.search);
const locale = params.get('locale') === 'en-US' ? 'en-US' : 'zh-CN';
document.documentElement.dataset.theme = params.get('theme') === 'night' ? 'night' : 'day';
document.documentElement.classList.toggle('light-note-mobile-rendering', params.get('renderProfile') === 'mobile');
const node = {
  id: 'root',
  title: '开发文档',
  type: 'html',
  parentId: null,
  sort: 0,
  isTop: false,
  childCount: 3,
  hasChildren: true,
  revision: 1,
};
// state：review / parsing / queued / running / paused / completed / partial / failed / none；加 share 先出分享确认。
const state = params.get('state') || 'review';
let status = state === 'partial' ? 'completed' : state;
let dismissed = false;
let shared = params.has('share');
const item = (id: string, parentItemId: string | null, title: string, extra = {}) => ({
  id,
  parentItemId,
  title,
  sourceName: `${title}.md`,
  type: 'markdown',
  status: 'ready',
  selected: true,
  warnings: [] as string[],
  warningDetails: [] as { code: string; count: number; sources: string[] }[],
  tags: [] as string[],
  imageCount: 0,
  errorCode: null as string | null,
  noteId: null as string | null,
  ...extra,
});
const missing = {
  warnings: ['missing_image'],
  warningDetails: [{ code: 'missing_image', count: 2, sources: ['洱海.png', '古城.jpg'] }],
};
let items = [
  item('f1', null, '旅行', { type: 'folder', sourceName: '旅行' }),
  item('n1', 'f1', '大理三日行程', { sourceName: '旅行/大理三日行程.md', tags: ['旅行', '旅行/云南'], ...missing }),
  item('n2', 'n1', '出门要带的东西', { sourceName: '旅行/大理三日行程/出门要带的东西.md' }),
  item('n3', 'f1', '一个特别特别长的标题，用来确认清单和正文标题在窄屏里换行或省略都不会把旁边的内容挤出去', {
    sourceName: '旅行/长标题.md',
  }),
  item('n4', null, '产品复盘', { type: 'html', sourceName: '产品复盘.docx' }),
  item('n5', null, '旧日记', { status: 'failed', selected: false, errorCode: 'NOTE_IMPORT_ENCODING' }),
];
const written = (failedId?: string) => {
  items = items.map((entry) =>
    !entry.selected
      ? entry
      : entry.id === failedId
        ? { ...entry, status: 'failed', errorCode: 'NOTE_IMPORT_FAILED' }
        : { ...entry, status: 'completed', noteId: `note-${entry.id}` },
  );
};
if (state === 'completed') written();
if (state === 'partial') written('n3');
if (state === 'none') {
  status = 'completed';
  items = items.map((entry) =>
    entry.selected ? { ...entry, status: 'failed', errorCode: 'NOTE_IMPORT_CONTENT_LIMIT' } : entry,
  );
}
if (state === 'paused')
  items = items.map((entry, i) => (i < 2 ? { ...entry, status: 'completed', noteId: `note-${entry.id}` } : entry));
let step = 1;
const task = () => {
  const notes = items.filter((entry) => entry.type !== 'folder' && entry.selected);
  const count = (value: string) => notes.filter((entry) => entry.status === value).length;
  const running = status === 'running';
  return {
    id: 'task',
    status,
    parentId: params.has('parent') ? node.id : null,
    parentTitle: params.has('parent') ? node.title : null,
    keepFolders: true,
    uploadBytes: Number(params.get('bytes') || 4096),
    errorCode: status === 'failed' ? 'NOTE_IMPORT_ENCRYPTED_ARCHIVE' : params.get('reason'),
    createTime: new Date().toISOString(),
    source: {
      kind: params.get('kind') || 'obsidian',
      name: '我的知识库',
      files: 6,
      skippedCount: 1,
      skipped: [{ name: '任务.csv', extension: 'csv' }],
    },
    progress:
      running || status === 'parsing'
        ? {
            stage: 'writing_note',
            currentItemId: notes[step]?.id,
            filesDone: running ? step : 2,
            filesTotal: running ? notes.length : 6,
          }
        : null,
    counts: { total: notes.length, completed: running ? step : count('completed'), failed: count('failed') },
  };
};
request.defaults.adapter = async (config) => {
  const url = String(config.url);
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {};
  let data: any = {};
  const refuse = (errorCode: string) => ({
    data: { status: 409, msg: '', data: { errorCode } },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  });
  if (url.endsWith('/list'))
    data =
      params.has('empty') || dismissed
        ? []
        : [
            {
              ...task(),
              title: '大理三日行程',
              itemCount: 4,
              completedCount: task().counts.completed,
              failedCount: task().counts.failed,
            },
          ];
  else if (url.endsWith('/dismiss') || url.endsWith('/clear-history')) dismissed = true;
  else if (url.endsWith('/detail') || url.endsWith('/draft')) data = { ...task(), items: structuredClone(items) };
  else if (url.endsWith('/progress')) data = task();
  else if (url.endsWith('/start')) {
    if (shared && !body.shareExposureAcknowledged) return refuse('NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED');
    status = 'running';
    data = { ...task(), items: structuredClone(items) };
  } else if (url.endsWith('/stop')) {
    status = 'paused';
    items = items.map((entry, i) => (i < 2 ? { ...entry, status: 'completed', noteId: `note-${entry.id}` } : entry));
  } else if (url.endsWith('/create')) data = { id: 'task' };
  else if (url.endsWith('/parse')) status = 'review';
  else if (url.endsWith('/preview'))
    data = {
      type: 'markdown',
      content:
        '## 第一天\n\n从[出门要带的东西](https://note-import.invalid/note/n2)开始收拾。\n\n- 洱海骑行\n- 古城晚饭\n\n| 事项 | 费用 |\n| --- | --- |\n| 民宿 | 600 |\n',
    };
  else if (url.endsWith('/previewExportScope'))
    data = {
      count: body.includeDescendants ? 4 : 1,
      descendantCount: 3,
      drawingCount: body.includeDescendants ? 1 : 0,
      scopeToken: 'scope',
      limit: 200,
    };
  else if (url.endsWith('/getNotesForExport'))
    data = {
      notes: [
        { id: 'root', title: '开发文档', type: 'html', content: '<p>正文</p>', parentId: null },
        { id: 'child', title: '子页面', type: 'markdown', content: '# 说明', parentId: 'root' },
      ],
    };
  else if (url.endsWith('/queryNoteTree')) data = { items: [node], hasMore: false };
  else if (url.endsWith('/queryNoteBreadcrumb')) data = { items: [node] };
  return { data: { status: 200, msg: '', data }, status: 200, statusText: 'OK', headers: {}, config };
};
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', component: { render: () => null } },
    { path: '/note/:id', name: 'noteDetail', component: { render: () => null } },
    { path: '/noteLibrary', name: 'noteLibrary', component: { render: () => null } },
  ],
});
const app = createApp({
  setup() {
    const imports = useNoteImportStore();
    Object.assign(useUserStore(), { id: 'harness', role: 'user' });
    const exportVisible = ref(false);
    const store = bookmarkStore();
    const sync = () => {
      store.screenWidth = innerWidth;
      store.screenHeight = innerHeight;
    };
    sync();
    window.addEventListener('resize', sync);
    return () =>
      h('main', { style: 'padding:24px;max-width:1000px;margin:auto' }, [
        h('h1', '笔记库'),
        h(
          BActionMenu,
          {
            items: [
              { key: 'import', label: '导入笔记' },
              { key: 'task', label: '打开这一批' },
              { key: 'divider', divider: true },
              { key: 'templates', label: '模板管理' },
            ],
            triggers: ['click'],
            onSelect: (key: string) => {
              if (key === 'import') imports.open({ kind: 'import', parentId: null });
              else if (key === 'task') imports.open({ kind: 'task', id: 'task' });
            },
          },
          { default: () => h(BButton, {}, () => '更多') },
        ),
        h(BButton, { onClick: () => (exportVisible.value = true) }, () => '目录导出'),
        h('ul', { style: 'padding:16px;width:280px' }, [
          h(NoteTreeRow as any, {
            node,
            depth: 0,
            childrenByParent: new Map(),
            expandedIds: new Set(),
            loadingKeys: new Set(),
            writeEnabled: true,
            dragEnabled: false,
            onImport: () => imports.open({ kind: 'import', parentId: node.id }),
            onExport: () => (exportVisible.value = true),
          }),
        ]),
        h(NoteImportHost),
        h('div', {
          id: 'cloud-transfer-downloads',
          style: 'position:fixed;right:20px;bottom:20px;width:min(380px,calc(100% - 40px))',
        }),
        h(NoteExportDialog, {
          note: node,
          visible: exportVisible.value,
          'onUpdate:visible': (value: boolean) => (exportVisible.value = value),
        }),
      ]);
  },
});
app.use(createPinia());
app.use(createI18n({ legacy: false, locale, messages: { 'zh-CN': zh, 'en-US': en } }));
app.use(router);
globalDirect(app);
await router.isReady();
app.mount('#app');
