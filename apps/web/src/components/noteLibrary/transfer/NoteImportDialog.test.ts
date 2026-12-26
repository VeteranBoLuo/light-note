import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import { noteTransferZh } from '@/i18n/locales/noteTransfer';

const user = reactive({ id: 'me', role: 'user', adminContext: null });
const api = vi.hoisted(() => vi.fn());
const alert = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
const enqueue = vi.hoisted(() => vi.fn());
const picked = vi.hoisted(() => ({ files: [] as File[] }));
vi.mock('@/http/request', () => ({ apiBasePost: api }));
vi.mock('@/store', async () => ({ useNoteImportStore: (await import('@/store/noteImport')).default }));
vi.mock('@/store/useUser', () => ({ default: () => user }));
vi.mock('@/store/noteLibraryCache', () => ({ default: () => ({ markListsStale: vi.fn() }) }));
vi.mock('@/store/cloudUpload', () => ({ default: () => ({ enqueue }) }));
vi.mock('@/api/noteDetailPrefetch', () => ({ buildNoteDetailRequestScope: (value: any) => value.id }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: {
    props: ['visible'],
    template: '<section v-if="visible"><slot name="title"/><slot name="headerActions"/><slot/></section>',
  },
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/components/base/BasicComponents/BUpload.vue', () => ({
  default: {
    emits: ['change'],
    template: '<i/>',
    methods: {
      open() {
        (this as any).$emit('change', picked.files);
      },
    },
  },
}));
// 清单在测试环境没有高度，改为全部渲染。
vi.mock('@/components/base/BasicComponents/BVirtualList.vue', () => ({
  default: {
    props: ['items'],
    template: '<div><slot v-for="(item, index) in items" :item="item" :index="index"/></div>',
  },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<i/>' } }));
vi.mock('../tree/NoteDirectoryPicker.vue', () => ({
  default: {
    props: ['visible'],
    emits: ['selected'],
    template: '<button v-if="visible" @click="$emit(\'selected\', \'page\')">放到旅行</button>',
  },
}));
vi.mock('@/router', () => ({ default: { push } }));
vi.mock('./NoteImportScene.vue', () => ({ default: { template: '<i/>' } }));
vi.mock('@/utils/mobileOverlayHistory', () => ({
  closeCurrentMobileOverlayThen: async (close: () => void, next: () => unknown) => {
    close();
    await next();
  },
}));
const { default: Dialog } = await import('./NoteImportDialog.vue');
const { default: useNoteImportStore } = await import('@/store/noteImport');

let host: HTMLElement;
let cleanup: () => void;
let store: ReturnType<typeof useNoteImportStore>;
let task: any;
let records: any[];
const note = (id: string, extra = {}) => ({
  id,
  parentItemId: 'folder',
  title: id,
  sourceName: `旅行/${id}.md`,
  type: 'markdown',
  status: 'ready',
  selected: true,
  imageCount: 0,
  warnings: [],
  noteId: null,
  errorCode: null,
  ...extra,
});
const fixture = (status = 'review', items = [note('大理'), note('清单')]) => ({
  id: 'task',
  status,
  uploadBytes: 4,
  createTime: '2026-12-26T06:00:00Z',
  parentId: null,
  parentTitle: null,
  keepFolders: true,
  errorCode: null as string | null,
  source: { kind: 'obsidian', name: '我的知识库', files: 2, skippedCount: 0, skipped: [] },
  items: [{ ...note('folder', { type: 'folder', title: '旅行', sourceName: '旅行' }), parentItemId: null }, ...items],
});
const progressOf = (value: any) => {
  const notes = value.items.filter((item: any) => item.type !== 'folder' && item.selected);
  const count = (status: string) => notes.filter((item: any) => item.status === status).length;
  const { items: _items, ...rest } = value;
  return {
    ...rest,
    progress: null,
    counts: { total: notes.length, completed: count('completed'), failed: count('failed') },
  };
};
const written = (id: string) => note(id, { status: 'completed', noteId: `note-${id}` });
async function settle() {
  await vi.advanceTimersByTimeAsync(0);
  for (let i = 0; i < 12; i++) await nextTick();
}
const poll = async () => {
  await vi.advanceTimersByTimeAsync(1500);
  await settle();
};
const text = () => host.textContent!.replace(/\s+/g, ' ');
const sent = (action: string) =>
  api.mock.calls
    .filter(([url]) => url.replace('/api/note/imports/', '').split('?')[0] === action)
    .map(([, data]) => data);
async function click(label: string) {
  const target = [...host.querySelectorAll<HTMLElement>('button')].find((button) =>
    `${button.getAttribute('aria-label') || ''} ${button.textContent}`.includes(label),
  );
  expect(target, `找不到按钮「${label}」：${text()}`).toBeTruthy();
  target!.click();
  await settle();
}
async function openTask(value: any) {
  task = value;
  store.open({ kind: 'task', id: 'task' });
  await settle();
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  localStorage.clear();
  records = [];
  task = fixture();
  picked.files = [new File(['# 你好'], '你好.md')];
  api.mockReset();
  api.mockImplementation(async (url: string) => {
    if (url.endsWith('queryNoteBreadcrumb'))
      return { status: 200, data: { items: [{ title: '生活' }, { title: '旅行' }] } };
    if (url.endsWith('/list')) return { status: 200, data: structuredClone(records) };
    if (url.endsWith('/create')) return { status: 200, data: { id: 'task' } };
    if (url.endsWith('/progress')) return { status: 200, data: progressOf(structuredClone(task)) };
    if (url.endsWith('/preview')) return { status: 200, data: { content: '正文', type: 'markdown' } };
    if (url.endsWith('/start')) task = { ...task, status: 'queued' };
    return { status: 200, data: structuredClone(task) };
  });
  const pinia = createPinia();
  setActivePinia(pinia);
  store = useNoteImportStore();
  host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(Dialog) });
  app.use(pinia);
  app.directive('auto-scrollbar', {});
  app.directive('mermaid', {});
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      missingWarn: false,
      messages: {
        'zh-CN': { noteTransfer: noteTransferZh, note: { knowledgeRoot: '根目录', untitled: '未命名', back: '返回' } },
      },
    }),
  );
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
});
afterEach(() => {
  cleanup();
  store.$dispose();
  vi.useRealTimers();
});

describe('导入流程', () => {
  it('选文件、核对、后台写入，到结果', async () => {
    store.open({ kind: 'import', parentId: 'page' });
    await settle();
    expect(text()).toContain('旅行');
    task = fixture('parsing');
    await click('Word');
    expect(sent('create')).toEqual([{ parentId: 'page' }]);
    task = fixture();
    await poll();
    expect(text()).toContain('导入 2 篇');
    await click('导入 2 篇');
    expect(sent('start')).toEqual([{ id: 'task', shareExposureAcknowledged: false }]);
    task = fixture('running', [written('大理'), note('清单')]);
    await poll();
    expect(text()).toContain('1 / 2');
    task = fixture('completed', [written('大理'), written('清单')]);
    await poll();
    expect(text()).toContain('2 篇笔记导入好了');
    await click('在笔记库中查看');
    expect(store.visible).toBe(false);
    expect(push).toHaveBeenCalledWith({ name: 'noteLibrary', query: {} });
  });
  it('格式不对当场说明，不建任务；PDF 可以改放云空间', async () => {
    picked.files = [new File(['x'], '合同.pdf')];
    store.open({ kind: 'import', parentId: null });
    await settle();
    await click('选择文件');
    expect(sent('create')).toEqual([]);
    expect(text()).toContain('PDF');
    await click('云空间');
    expect(enqueue).toHaveBeenCalledWith(picked.files);
    expect(store.visible).toBe(false);
  });
  it('没核对完的上一批可以接着来', async () => {
    records = [{ ...fixture(), title: '大理', itemCount: 2, items: undefined }];
    store.open({ kind: 'import', parentId: null });
    await settle();
    expect(text()).toContain('我的知识库');
    await click('继续');
    expect(text()).toContain('导入 2 篇');
  });
});

describe('核对时的改动', () => {
  it('标题、勾选、层级和位置边改边存，关窗也不丢', async () => {
    await openTask(fixture());
    const title = host.querySelector<HTMLTextAreaElement>('.note-import-paper textarea')!;
    title.value = '大理三日';
    title.dispatchEvent(new Event('input'));
    await click('根目录');
    await click('放到旅行');
    await vi.advanceTimersByTimeAsync(600);
    expect(sent('draft')).toEqual([{ id: 'task', parentId: 'page', items: [{ id: '大理', title: '大理三日' }] }]);
    title.value = '大理三日行程';
    title.dispatchEvent(new Event('input'));
    store.visible = false;
    await settle();
    expect(sent('draft')[1]).toEqual({ id: 'task', items: [{ id: '大理', title: '大理三日行程' }] });
  });
  it('没存上的改动会在开始导入前补存，存不上就不开始', async () => {
    await openTask(fixture());
    const normal = api.getMockImplementation()!;
    api.mockImplementation(async (url: string, ...rest: any[]) => {
      if (url.endsWith('/draft')) throw new Error('offline');
      return normal(url, ...rest);
    });
    const title = host.querySelector<HTMLTextAreaElement>('.note-import-paper textarea')!;
    title.value = '新标题';
    title.dispatchEvent(new Event('input'));
    await vi.advanceTimersByTimeAsync(600);
    await click('导入 2 篇');
    expect(sent('draft')).toHaveLength(2);
    expect(sent('start')).toEqual([]);
    api.mockImplementation(normal);
  });
  it('位置在公开分享里时先确认', async () => {
    await openTask(fixture());
    const normal = api.getMockImplementation()!;
    api.mockImplementationOnce(async () => ({
      status: 409,
      data: { errorCode: 'NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED' },
    }));
    await click('导入 2 篇');
    expect(alert).toHaveBeenCalledTimes(1);
    api.mockImplementation(normal);
    alert.mock.calls[0][0].onOk();
    await settle();
    expect(sent('start')[1]).toEqual({ id: 'task', shareExposureAcknowledged: true });
  });
});

describe('写入与结果', () => {
  it('停下后可以接着导；停止前发出的旧进度不会盖回去', async () => {
    await openTask(fixture('running'));
    let old!: (value: any) => void;
    api.mockImplementationOnce(() => new Promise((resolve) => (old = resolve)));
    await vi.advanceTimersByTimeAsync(1500);
    await click('停止');
    task = fixture('paused', [written('大理'), note('清单')]);
    old({ status: 200, data: progressOf(fixture('running')) });
    await poll();
    expect(text()).toContain('剩下 1 篇没有导入');
    await click('继续');
    expect(sent('start')).toHaveLength(1);
  });
  it('自己停下来时说明原因', async () => {
    await openTask({ ...fixture('paused', [written('大理'), note('清单')]), errorCode: 'NOTE_IMPORT_TARGET_CHANGED' });
    expect(text()).toContain('分享状态变了');
  });
  it('没导入成功的写明原因，重试有用才给重试', async () => {
    const failed = (errorCode: string) =>
      fixture('completed', [written('大理'), note('清单', { status: 'failed', errorCode })]);
    await openTask(failed('NOTE_IMPORT_FAILED'));
    expect(text()).toContain('清单');
    await click('重试');
    expect(sent('start')).toHaveLength(1);
    store.visible = false;
    await settle();
    await openTask(failed('NOTE_IMPORT_CONTENT_LIMIT'));
    expect([...host.querySelectorAll('button')].some((button) => button.textContent!.includes('重试'))).toBe(false);
  });
  it('一篇都没导入时不让去看结果，直接给下一步', async () => {
    const failed = note('大理', { status: 'failed', errorCode: 'NOTE_IMPORT_CONTENT_LIMIT' });
    await openTask(fixture('completed', [failed]));
    expect(text()).toContain(noteTransferZh.noneTitle);
    expect(text()).not.toContain(noteTransferZh.viewInLibrary);
    await click(noteTransferZh.importMore);
    expect(text()).toContain('Obsidian');
  });
  it('连不上时保留进度并提示', async () => {
    await openTask(fixture('running', [written('大理'), note('清单')]));
    api.mockRejectedValue(new Error('offline'));
    await poll();
    expect(text()).toContain('1 / 2');
    expect(text()).toContain(noteTransferZh.stale);
  });
  it('晚到的旧结果不会盖住新打开的导入', async () => {
    let late!: (value: any) => void;
    api.mockImplementationOnce(() => new Promise((resolve) => (late = resolve)));
    store.open({ kind: 'task', id: 'task' });
    await settle();
    store.open({ kind: 'import', parentId: null });
    await settle();
    late({ status: 200, data: fixture('completed', [written('大理'), written('清单')]) });
    await settle();
    expect(text()).not.toContain('导入好了');
    expect(text()).toContain('Obsidian');
  });
});

describe('导入记录', () => {
  const record = (id: string, status: string, extra = {}) => ({
    ...progressOf(fixture(status)),
    id,
    title: id,
    itemCount: 2,
    completedCount: 0,
    failedCount: 0,
    ...extra,
  });
  it('清空前先确认，清空后以服务端返回为准', async () => {
    records = [record('done', 'completed', { source: null }), record('wait', 'review')];
    store.open({ kind: 'import', parentId: null });
    await settle();
    await click('导入记录');
    expect(sent('list').length).toBeGreaterThan(1);
    await click(noteTransferZh.clearDone);
    expect(alert).toHaveBeenCalledTimes(1);
    records = [records[1]];
    await alert.mock.calls[0][0].onOk();
    await settle();
    expect(sent('clear-history')).toHaveLength(1);
    expect(text()).not.toContain('done');
    expect(text()).toContain('我的知识库');
  });
});
