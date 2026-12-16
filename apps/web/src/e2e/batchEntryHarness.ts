import { createApp, h, ref, watch } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory, RouterView } from 'vue-router';
import { createI18n } from 'vue-i18n';
import request from '@/http/request';
import globalDirect from '@/config/globalDirect';
import zh from '@/i18n/locales/zh-CN';
import en from '@/i18n/locales/en-US';
import { bookmarkStore, useUserStore } from '@/store';
import { useResourceSelectionRuntime } from '@/composables/useResourceSelection';
import noteLibraryRoutes from '@/router/modules/noteLibrary';
import MobileAppShell from '@/components/mobile/MobileAppShell.vue';
import Snapshot from '@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue';
import Host from '@/components/resourceActions/ResourceBatchTagsHost.vue';
import '@/assets/css/index.less';

// 真实页面与布局使用内存资料验收，不访问业务服务。
const params = new URLSearchParams(location.search);
const pinia = createPinia();
setActivePinia(pinia);
const type = params.get('module') === 'notes' ? 'note' : 'bookmark';
const treeReentry = params.has('treeReentry');
const treeReads: Array<{ parentId: string | null; depth: number | string }> = [];
const tags = [
  { id: 'tag1', name: '工作' },
  { id: 'tag2', name: '学习' },
];
const items = Array.from({ length: params.has('noteNavigation') ? 26 : 8 }, (_, i) => ({
  id: String(i + 1),
  name: `设计资料 ${i + 1}`,
  title: `设计资料 ${i + 1}`,
  url: 'https://example.com',
  description: '批量标签管理验收资料',
  content: '页面布局与交互设计',
  type: 'html',
  noteType: 'html',
  tags: [],
  tagList: [],
  updateTime: '2026-09-07 12:00:00',
}));
// 首项无图，后续项分别走真实的图片预览组件与手绘画布。
const noteMedia = type === 'note' && params.has('noteMedia');
if (noteMedia) {
  const url = new URL('../assets/profile-backgrounds/mountains.webp', import.meta.url).href;
  const summary = '清晨从山脚出发，沿着山脊向北走。越过最后一道坡，云层散开，远处的群山渐渐清晰。';
  Object.assign(items[0]!, { title: '周末徒步计划', content: '周六早上七点在车站集合，记得带上水、地图和相机。' });
  Object.assign(items[1]!, {
    title: '山间手记，云开时分', content: `<p>${summary}</p><img src="${url}">`,
    previewSummary: summary, previewTextBeforeImage: summary, previewImageLocated: true,
    imagePreview: { sourceType: 'note', sourceId: '2', status: 'ready', url, expiresAt: Date.now() + 3600000 },
  });
  Object.assign(items[2]!, {
    title: '山脊速写', type: 'drawing', noteType: 'drawing',
    content: JSON.stringify({
      v: 2, page: { width: 1448, height: 1448 },
      elements: [
        { id: 'peaks', kind: 'stroke', color: '#22695d', width: 22, points: [150, 930, 490, 550, 680, 730, 960, 390, 1300, 930] },
        { id: 'trail', kind: 'stroke', color: '#ce7940', width: 18, points: [180, 1000, 620, 915, 930, 980, 1250, 960] },
      ],
    }),
  });
}
const noteTreeFeatures = {
  noteTreeRead: params.has('tree'),
  noteTreeWrite: params.has('tree'),
  noteTreeMobile: params.has('tree'),
};
// Two directory scopes plus a nested child exercise selection boundaries on the real note page.
if (params.has('noteScope')) {
  const parents = [null, null, '1', '1', '2', '2', '3', null];
  if (params.has('noteNavigation')) parents[25] = '3';
  items.forEach((item, index) => Object.assign(item, { parentId: parents[index] || null }));
}
if (params.has('noteNavigation')) {
  items.forEach(item => Object.assign(item, {
    childCount: items.filter((child: any) => child.parentId === item.id).length,
    hasChildren: items.some((child: any) => child.parentId === item.id),
  }));
}
// 存档列表验收只使用内存任务，覆盖失败、首次成功和保留旧存档的重试。
const batchFixture = params.has('archiveBatch');
const archiveFixture = params.has('archiveStates') || batchFixture;
let batchPolls = 0;
const archiveStates = new Map([
  ['1', { archiveStatus: 'failed', archiveReason: 'EMPTY_CONTENT', hasSnapshot: false }],
  ['2', { archiveStatus: 'running', archiveReason: '', hasSnapshot: false }],
  ['3', { archiveStatus: 'failed', archiveReason: 'TIMEOUT', hasSnapshot: true }],
]);
if (archiveFixture) items.forEach(item => Object.assign(item, archiveStates.get(item.id)));
request.defaults.adapter = async (config) => {
  const url = String(config.url);
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {};
  let data: any = [];
  if (batchFixture && url.endsWith('/previewArchiveBatch')) {
    const rows = body.ids.map((id: string) => archiveStates.get(id));
    const saved = rows.filter((row: any) => row?.hasSnapshot).length;
    const failed = rows.filter((row: any) => !row?.hasSnapshot && row?.archiveStatus === 'failed').length;
    const active = rows.filter((row: any) => row?.archiveStatus === 'running').length;
    data = { total: rows.length, saved, failed, active, missing: rows.length - saved - failed - active,
      blocked: 0, unavailable: 0, fingerprint: 'fixture' };
  } else if (batchFixture && url.endsWith('/batchArchive')) {
    const ids = body.ids.filter((id: string) => !archiveStates.has(id) ||
      (body.retryFailed && !archiveStates.get(id)?.hasSnapshot && archiveStates.get(id)?.archiveStatus === 'failed'));
    ids.forEach((id: string) => archiveStates.set(id, { archiveStatus: 'pending', archiveReason: '', hasSnapshot: false }));
    batchPolls = 0;
    data = { ids };
  } else if (batchFixture && url.endsWith('/getArchiveBatchProgress')) {
    const complete = ++batchPolls >= 2;
    const failedIds = complete && body.ids.includes('4') ? ['4'] : [];
    if (complete) body.ids.forEach((id: string) => archiveStates.set(id, {
      archiveStatus: id === '4' ? 'failed' : 'succeeded',
      archiveReason: id === '4' ? 'TIMEOUT' : '', hasSnapshot: id !== '4',
    }));
    data = { saved: complete ? body.ids.length - failedIds.length : 0, pending: complete ? 0 : body.ids.length,
      failedIds, reasons: failedIds.length ? [{ code: 'TIMEOUT', count: 1 }] : [], skipped: 0 };
  } else if (batchFixture && url.endsWith('/getArchiveStates')) {
    data = { items: body.ids.map((id: string) => ({ id, ...archiveStates.get(id) })) };
  } else if (archiveFixture && url.endsWith('/getArchiveStates')) {
    data = { items: body.ids.map((id: string) => {
      const state = archiveStates.get(id);
      if (state) Object.assign(state, { archiveStatus: 'succeeded', archiveReason: '', hasSnapshot: true });
      return { id, ...state };
    }) };
  } else if (archiveFixture && url.endsWith('/archive')) {
    data = { ok: true, status: 'pending' };
    archiveStates.set(body.id, { archiveStatus: 'pending', archiveReason: '', hasSnapshot: true });
  } else if (archiveFixture && url.endsWith('/snapshot')) {
    const state = archiveStates.get(body.id);
    data = {
      bookmarkUrl: 'https://example.com',
      content: state?.hasSnapshot ? '此前保存的正文' : null,
      archiveTask: { status: state?.archiveStatus, reasonCode: state?.archiveReason },
    };
  } else if (url.endsWith('/snapshot')) {
    const state = params.get('state') || 'failed';
    data = {
      content: state === 'empty' || state === 'pending' ? null : '这是此前保存的网页正文。'.repeat(60),
      title: '网页存档示例',
      update_time: '2026-09-07 20:00:00',
      source: 'rendered_dom',
      failedCount: state === 'failed' ? 3 : 0,
      archiveTask:
        state === 'empty'
          ? null
          : {
              status: state,
              attempts: state === 'pending' ? 0 : 1,
              msg:
                state === 'failed'
                  ? '网站拒绝自动读取，请在浏览器中查看'
                  : state === 'retry_wait'
                    ? '读取网页超时，可稍后重试'
                    : null,
            },
    };
  } else if (url.endsWith('/archive')) data = { ok: true, status: 'pending' };
  else if (url.endsWith('/getBookmarkList') || url.endsWith('/queryNoteList')) {
    const scopeItems = params.has('noteScope') && url.endsWith('/queryNoteList')
      ? items.filter((item: any) => (!body.parentId || item.parentId === body.parentId) &&
          (!body.keyword || item.title.includes(body.keyword)))
      : params.has('tree') && url.endsWith('/queryNoteList') ? items.slice(0, 3) : items;
    const visible = !batchFixture ? scopeItems : scopeItems.map(item => ({ ...item, ...archiveStates.get(item.id) }))
      .filter(item => {
        switch (body.filters?.archive) {
          case 'missing': return !item.archiveStatus;
          case 'saved': return item.hasSnapshot;
          case 'failed': return item.archiveStatus === 'failed';
          case 'active': return ['pending', 'running'].includes(item.archiveStatus || '');
          default: return true;
        }
      });
    data = { items: visible, total: visible.length, page: 1, hasMore: false };
  } else if (url.endsWith('/getNoteTreeFeatures')) data = { features: noteTreeFeatures };
  else if (url.endsWith('/queryNoteTree')) {
    if (treeReentry) treeReads.push(body);
    data = {
      parentId: body.parentId || null,
      maxDepth: 8,
      items: (params.has('noteScope')
        ? items.filter((item: any) => item.parentId === (body.parentId || null))
        : body.parentId ? [] : items).map((item: any) => ({
          ...item,
          parentId: item.parentId || null,
          hasChildren: params.has('noteScope') && items.some((child: any) => child.parentId === item.id),
          childCount: params.has('noteScope') ? items.filter((child: any) => child.parentId === item.id).length : 0,
          isTop: false,
          sort: Number(item.id),
        })),
    };
  } else if (url.endsWith('/getNoteDetail')) {
    const item = items.find((entry) => entry.id === body.id);
    data = treeReentry && item ? {
      ...item, type: 'markdown', createBy: 'fixture-user', noteTreeFeatures,
      breadcrumb: [{ id: item.id, title: item.title }],
    } : item;
  }
  else if (url.endsWith('/queryNoteBreadcrumb')) {
    if (params.has('noteScope')) {
      const path: Array<{ id: string; title: string }> = [];
      const visited = new Set<string>();
      let current: any = items.find(item => item.id === (body.noteId || body.id));
      while (current && !visited.has(current.id)) {
        visited.add(current.id);
        path.unshift({ id: current.id, title: current.title });
        current = items.find(item => item.id === current.parentId);
      }
      data = { items: path };
    } else data = { items: items.filter((item) => item.id === (body.noteId || body.id)) };
  }
  else if (url.endsWith('/batchSelectionPreview'))
    data = {
      resolvedItems: body.selection.items.map((item: any) => ({ ...item, title: `设计资料 ${item.id}` })),
      unavailableItems: [],
    };
  else if (url.endsWith('/batchResourceTagWorkspace'))
    data = {
      items: body.selection.items.map((item: any) => ({ ...item, title: `设计资料 ${item.id}` })),
      selectionSummary: {
        editableCount: body.selection.items.length,
        typeCounts: { [type]: body.selection.items.length },
      },
      allTags: tags,
      selectedResourceTags: [],
      tagRelationCounts: {},
      resourceTagsMap: {},
    };
  else if (url.endsWith('/batchUpdateResourceTags'))
    data = { affectedRelationCount: body.selection.items.length, skippedRelationCount: 0 };
  else if (url.endsWith('/previews'))
    data = {
      id: 'fixture-run',
      status: 'preview',
      options: body,
      summary: {
        total: body.selection?.items?.length || 1,
        types: { bookmark: 1 },
        files: { parsed: 0, metadata: 0 },
        aiEnabled: true,
      },
    };
  else if (url.endsWith('/summary')) data = null;
  return { config, status: 200, statusText: 'OK', headers: {}, data: { status: 200, data } };
};
const { default: Home } = await import('@/view/home/Home.vue');
const { default: Center } = await import('@/view/organize/OrganizeCenter.vue');
const { default: CloudActions } = await import('@/components/cloudSpace/MobileCloudSpaceActionsDrawer.vue');
const { default: BookmarkManage } = await import('@/view/manage/BookmarkMg.vue');
const { default: Layout } = await import('@/view/index.vue');
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    {
      path: '/',
      component: Layout,
      children: [
        { path: 'home', name: 'home', component: Home },
        { path: 'manage/bookmarkMg', name: batchFixture ? 'bookmarkMg' : 'bookmarkManage', component: BookmarkManage },
        noteLibraryRoutes[0],
        treeReentry ? noteLibraryRoutes[2] :
          { path: 'note/:id', alias: '/noteLibrary/:id', name: 'noteDetail', component: { render: () => null } },
        { path: 'organize', name: 'organizeCenter', component: Center },
        {
          path: 'cloud-menu',
          component: {
            setup() {
              const open = ref(true);
              const sort = ref('latest');
              return () =>
                h(CloudActions, {
                  open: open.value,
                  'onUpdate:open': (value: boolean) => (open.value = value),
                  sortValue: sort.value,
                  sortOptions: [
                    { value: 'latest', label: '最新上传' },
                    { value: 'name', label: '文件名称' },
                  ],
                  onSort: (value: string) => (sort.value = value),
                });
            },
          },
        },
      ],
    },
  ],
});
// 浏览器验收直接复用页面正在使用的内存路由，避免动态导入/HMR 生成另一个 Web history 实例。
Object.assign(window, { batchEntryFixture: {
  router,
  ...(treeReentry ? {
    treeReads,
    createRecipe() {
      const child = items.find((item) => item.id === '3')!;
      items.push(Object.assign({ ...child, id: '99', title: '菜谱' }, { parentId: null }));
      Object.assign(child, { parentId: '99' });
    },
  } : {}),
} });
// 笔记树和库内预览沿用模块路由，验收时同步到内存路由，避免跳出夹具。
if (params.has('tree')) {
  const { default: moduleRouter } = await import('@/router');
  moduleRouter.push = router.push.bind(router);
  moduleRouter.replace = router.replace.bind(router);
  if (params.has('noteNavigation')) {
    moduleRouter.go = router.go.bind(router);
    moduleRouter.back = router.back.bind(router);
    moduleRouter.forward = router.forward.bind(router);
  }
  watch(
    router.currentRoute,
    (route) => {
      moduleRouter.currentRoute.value = route;
    },
    { immediate: true, flush: 'sync' },
  );
}
const bookmark = bookmarkStore();
bookmark.screenWidth = innerWidth;
bookmark.screenHeight = innerHeight;
bookmark.bookmarkList = items as any;
bookmark.tagList = [];
const user = useUserStore();
user.id = 'fixture-user';
user.role = 'user';
if (params.has('noteNavigation') || noteMedia) {
  user.preferences.parentNoteClickBehavior = params.get('parentMode') === 'children' ? 'children' : 'preview';
  user.preferences.noteDirectEdit = params.has('directEdit');
  user.preferences.noteViewMode = params.get('view') === 'list' ? 'list' : 'card';
}
user.preferences.theme = params.get('theme') === 'night' ? 'night' : 'day';
document.documentElement.dataset.theme = user.currentTheme;
document.documentElement.classList.toggle('light-note-mobile-rendering', params.get('renderProfile') === 'mobile');
for (const el of [document.documentElement, document.body, document.getElementById('app')!]) {
  el.style.height = '100%';
  el.style.margin = '0';
}
document.body.style.display = 'block';
document.getElementById('app')!.style.width = '100%';
await router.push(params.get('module') === 'bookmark-mobile' ? '/manage/bookmarkMg' : params.get('module') === 'cloud' ? '/cloud-menu' : type === 'note' ? '/noteLibrary' : '/home');
const app = createApp({
  setup() {
    useResourceSelectionRuntime();
    return () => [
      h(MobileAppShell, { enabled: bookmark.isMobile, showTopBar: bookmark.isMobile, showBottomNav: false, showTopSwitcher: false }, () =>
        h(RouterView),
      ),
      h(Host),
      ...(params.get('snapshot') ? [h(Snapshot, { visible: true, bookmarkId: 'fixture-bookmark' })] : []),
    ];
  },
});
app
  .use(pinia)
  .use(router)
  .use(createI18n({ legacy: false, locale: params.get('lang') === 'en' ? 'en-US' : 'zh-CN', messages: { 'zh-CN': zh, 'en-US': en } }));
globalDirect(app);
app.mount('#app');
