import { createApp, defineAsyncComponent, h, ref } from 'vue';
import GlobalCloudUploadQueue from '@/components/cloudSpace/GlobalCloudUploadQueue.vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory, RouterView } from 'vue-router';
import { createI18n } from 'vue-i18n';
import request from '@/http/request';
import globalDirect from '@/config/globalDirect';
import zh from '@/i18n/locales/zh-CN';
import en from '@/i18n/locales/en-US';
import { bookmarkStore, cloudSpaceStore, inboxStore, useUserStore } from '@/store';
import { useResourceSelectionStore } from '@/store/resourceSelection';
import { applyUiDensity } from '@/composables/useUiDensity';
import { getMobileTopBarBinding } from '@/composables/useMobileTopBar';
import { useResourceSelectionRuntime } from '@/composables/useResourceSelection';
import { buildNoteDetailRequestScope } from '@/api/noteDetailPrefetch';
import ResourceBatchTagsHost from '@/components/resourceActions/ResourceBatchTagsHost.vue';
import ResourceSelectionDrawer from '@/components/resourceActions/ResourceSelectionDrawer.vue';
import '@/assets/css/index.less';
const params = new URLSearchParams(location.search);
const pinia = createPinia();
setActivePinia(pinia);
// 使用内存文件驱动真实云空间页面，滚动验收不访问业务服务。
const fileCount = Math.min(5000, Math.max(1, Number(params.get('count')) || 60));
const scopeFixture = params.has('scope');
const items = Array.from({ length: params.has('empty') ? 0 : fileCount }, (_, i) => ({
  id: params.has('numericIds') ? i + 1 : String(i + 1),
  fileName: `滚动验收资料 ${i + 1}.${params.has('preview') ? 'txt' : 'zip'}`,
  fileUrl: params.has('preview')
    ? `data:text/plain;charset=utf-8,${encodeURIComponent('批量预览验收内容 ' + (i + 1))}`
    : '',
  fileType: params.has('preview') ? 'text/plain' : 'application/zip',
  fileSize: 1024,
  uploadTime: '2026-09-11 12:00:00',
  tags: [],
  folderName: scopeFixture ? '旅行资料' : params.has('batch') ? (i % 2 === 0 ? '项目资料' : '旅行资料') : '',
  folderId: scopeFixture
    ? i >= 100
      ? '4'
      : i === 0 && !params.has('directEmpty')
        ? '1'
        : i % 2 === 0
          ? '2'
          : '3'
    : params.has('batch')
      ? i % 2 === 0
        ? 'folder-a'
        : 'folder-b'
      : undefined,
  isPending: params.has('batch') && i % 3 !== 0,
}));
const fixture = {
  requests: [] as Array<{ url: string; body: any }>,
  failNextWrite: false,
  delayWrite: 0,
  holdWrite: false,
  releaseWrite: () => {},
  failNextPreferenceWrite: false,
  holdPreferenceWrite: false,
  releasePreferenceWrite: () => {},
  failNextListRead: false,
};
const selectedFiles = (selection: any) =>
  (selection?.items || []).flatMap((ref: any) => {
    const file = items.find((item) => String(item.id) === String(ref.id));
    return file ? [{ ...file, id: String(file.id), type: 'file', title: file.fileName }] : [];
  });
let uploadedCount = 0;
request.defaults.adapter = async (config) => {
  const url = String(config.url);
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {};
  fixture.requests.push({ url, body });
  const inboxWrite = /\/(?:enqueue|complete|batchAddResourcesToInbox)$/.test(url);
  if (inboxWrite && fixture.holdWrite)
    await new Promise<void>((resolve) => {
      fixture.releaseWrite = () => {
        fixture.holdWrite = false;
        resolve();
      };
    });
  if (inboxWrite && fixture.delayWrite) await new Promise((resolve) => setTimeout(resolve, fixture.delayWrite));
  if (inboxWrite && fixture.failNextWrite) {
    fixture.failNextWrite = false;
    return { config, status: 200, statusText: 'OK', headers: {}, data: { status: 500, msg: '验收写入失败' } };
  }
  let data: any = {};
  if (url.endsWith('/file/preferences')) {
    if (config.method === 'post') {
      if (fixture.holdPreferenceWrite)
        await new Promise<void>((resolve) => {
          fixture.releasePreferenceWrite = () => {
            fixture.holdPreferenceWrite = false;
            resolve();
          };
        });
      if (fixture.failNextPreferenceWrite) {
        fixture.failNextPreferenceWrite = false;
        return { config, status: 200, statusText: 'OK', headers: {}, data: { status: 503 } };
      }
      localStorage.setItem('fixture:cloud-scope:account', JSON.stringify(body.includeDescendants));
    }
    data = { includeDescendants: JSON.parse(localStorage.getItem('fixture:cloud-scope:account') || 'false') === true };
  } else if (url.endsWith('/queryFiles')) {
    if (fixture.failNextListRead) {
      fixture.failNextListRead = false;
      return { config, status: 200, statusText: 'OK', headers: {}, data: { status: 503 } };
    }
    if (params.has('slow')) await new Promise((resolve) => setTimeout(resolve, 1500));
    const files = items.filter(
      (item) =>
        (!body.filters?.pendingOnly || item.isPending) &&
        (!body.filters?.folderId ||
          body.filters.folderId === 'all' ||
          item.folderId === body.filters.folderId ||
          (scopeFixture &&
            body.filters.includeDescendants === true &&
            ((body.filters.folderId === '1' && ['2', '3'].includes(item.folderId || '')) ||
              (body.filters.folderId === '2' && item.folderId === '3')))) &&
        (!scopeFixture || !body.filters?.fileName || item.fileName.includes(body.filters.fileName)) &&
        (!scopeFixture || !body.filters?.category || body.filters.category.includes('compress')),
    );
    const page = Math.max(1, Number(body.currentPage) || 1);
    const pageSize = params.has('paged') ? Math.max(1, Number(body.pageSize) || 48) : files.length;
    const start = (page - 1) * pageSize;
    data = {
      items: files.slice(start, start + pageSize),
      total: files.length,
      page,
      hasMore: start + pageSize < files.length,
    };
  } else if (url.endsWith('/getFileInfo')) data = items.find((item) => String(item.id) === String(body.id));
  else if (url.endsWith('/checkFileNames')) data = [];
  else if (url.endsWith('/uploadFiles')) {
    data = body.files.map((file: any, index: number) => ({
      filename: file.fileName,
      fileType: file.fileType,
      objectKey: `fixture/${uploadedCount + index + 1}`,
      // 验收脚本拦截本地 PUT，不接触真实对象存储。
      uploadUrl: `${location.origin}/__cloud-upload-fixture__/${uploadedCount + index + 1}`,
      headers: {},
    }));
  } else if (url.endsWith('/confirmUpload')) {
    data = body.files.map((file: any) => {
      const id = `uploaded-${++uploadedCount}`;
      items.unshift({
        ...file,
        id,
        folderId: body.folderId || undefined,
        uploadTime: '2026-10-13 12:00:00',
        tags: [],
        folderName: '',
        isPending: true,
      });
      return { filename: file.fileName, fileId: id, status: '已上传' };
    });
  } else if (url.endsWith('/queryFolder'))
    data = {
      items: scopeFixture
        ? [
            { id: '1', parentId: null, name: '旅游', path: ['旅游'], childCount: 1 },
            { id: '2', parentId: '1', name: '2026 旅行', path: ['旅游', '2026 旅行'], childCount: 1 },
            { id: '3', parentId: '2', name: '原片', path: ['旅游', '2026 旅行', '原片'] },
            { id: '4', parentId: null, name: '其他资料', path: ['其他资料'] },
          ].map((folder) => ({
            ...folder,
            directFileCount: items.filter((item) => item.folderId === folder.id).length,
          }))
        : params.has('batch')
          ? ['folder-a', 'folder-b'].map((id, i) => ({
              id,
              name: i === 0 ? '项目资料' : '旅行资料',
              parentId: null,
              sort: i,
              directFileCount: items.filter((item) => item.folderId === id).length,
            }))
          : [],
      allFileCount: items.length,
    };
  else if (url.endsWith('/queryTotalFileSize')) data = { totalSizeMB: 1, quotaMB: 1024 };
  else if (url.endsWith('/batchSelectionPreview')) {
    const resolvedItems = selectedFiles(body.selection);
    data = { resolvedItems, unavailableItems: [], total: resolvedItems.length, byType: { file: resolvedItems.length } };
  } else if (url.endsWith('/batchResourceTagWorkspace')) {
    data = {
      items: selectedFiles(body.selection),
      tagRelationCounts: {},
      resourceTagsMap: {},
      allTags: [{ id: 'fixture-tag', name: '旅行资料' }],
      selectedResourceTags: [],
    };
  } else if (inboxWrite) {
    const pending = !url.endsWith('/complete');
    const ids = new Set<string>(
      body.items?.map((item: any) => String(item.resourceId)) ||
        body.selection?.items?.map((item: any) => String(item.id)) ||
        [],
    );
    const changed = items.filter((item) => ids.has(String(item.id)) && item.isPending !== pending);
    changed.forEach((item) => (item.isPending = pending));
    data = pending
      ? { added: changed.length, reopened: 0, ignored: ids.size - changed.length }
      : { completed: changed.length };
  } else if (url.endsWith('/inbox/count')) {
    const count = items.filter((item) => item.isPending).length;
    data = { pendingTotal: count, typeTotals: { file: count, note: 0, bookmark: 0 } };
  }
  return { config, status: 200, statusText: 'OK', headers: {}, data: { status: 200, data: structuredClone(data) } };
};
const { default: Cloud } = await import('@/view/cloudSpace/cloudSpace.vue');
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/cloudSpace', name: 'cloudSpace', component: Cloud }],
});
const bookmark = bookmarkStore();
bookmark.screenWidth = innerWidth;
bookmark.screenHeight = innerHeight;
const user = useUserStore();
user.id = 'scroll-fixture';
user.role = 'user';
user.preferences.theme = params.get('theme') === 'night' ? 'night' : 'day';
user.preferences.cloudView = params.get('view') === 'card' ? 'card' : 'table';
document.documentElement.dataset.theme = user.currentTheme;
document.documentElement.classList.toggle('light-note-mobile-rendering', params.get('renderProfile') === 'mobile');
applyUiDensity(params.get('density') || 'medium', !bookmark.isDesktop);
for (const el of [document.documentElement, document.body, document.getElementById('app')!]) {
  el.style.height = '100%';
  el.style.width = '100%';
  el.style.margin = '0';
}
await router.push(scopeFixture ? '/cloudSpace?folderId=1' : '/cloudSpace');
const QuickCaptureModal = defineAsyncComponent(() => import('@/components/inbox/QuickCaptureModal.vue'));
const inbox = inboxStore();
// 让真实设置页与云空间共用账号偏好，保留待测的文件列表、分页和批量操作。
const settingsOpen = ref(false);
const GeneralSettings = defineAsyncComponent(() => import('@/view/settings/components/SettingsGeneralSection.vue'));
const app = createApp({
  setup() {
    useResourceSelectionRuntime();
    return () => [
      h(GlobalCloudUploadQueue),
      h(RouterView),
      settingsOpen.value &&
        h(
          'div',
          {
            style: { position: 'fixed', inset: 0, overflow: 'auto', zIndex: 100, background: 'var(--card-background)' },
          },
          [h(GeneralSettings)],
        ),
      h(ResourceBatchTagsHost),
      h(ResourceSelectionDrawer),
      inbox.quickCaptureVisible &&
        h(QuickCaptureModal, {
          visible: true,
          'onUpdate:visible': (visible: boolean) => {
            inbox.quickCaptureVisible = visible;
          },
        }),
    ];
  },
});
app
  .use(pinia)
  .use(router)
  .use(
    createI18n({
      legacy: false,
      locale: params.get('lang') === 'en' ? 'en-US' : 'zh-CN',
      messages: { 'zh-CN': zh, 'en-US': en },
    }),
  );
globalDirect(app);
app.mount('#app');
Object.assign(window, {
  __cloudBatchFixture: {
    applyUiDensity,
    openQuickCapture: () => inbox.openQuickCapture('file', { autoDetectText: true }),
    requests: fixture.requests,
    selection: useResourceSelectionStore(),
    cloud: cloudSpaceStore(),
    files: items,
    controls: fixture,
    showSettings: (open: boolean) => {
      settingsOpen.value = open;
    },
    openMore: () => getMobileTopBarBinding('cloudSpace')?.onAuxiliaryAction?.(),
    // 夹具只挂载云空间工作区；手机共享导航不在此处加载，直接初始化其既有选择会话。
    enterBatch: () => useResourceSelectionStore().start('files', buildNoteDetailRequestScope(user)),
  },
});
