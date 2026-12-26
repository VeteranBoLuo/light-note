import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import { noteTransferZh } from '@/i18n/locales/noteTransfer';

const push = vi.hoisted(() => vi.fn());
const store = reactive<any>({});
vi.mock('@/store', () => ({ useNoteImportStore: () => store }));
vi.mock('@/store/noteImport', () => ({
  isActiveImport: (status: string) => ['parsing', 'queued', 'running'].includes(status),
}));
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/composables/useForegroundRefresh', () => ({ useForegroundRefresh: vi.fn() }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<i/>' } }));
vi.mock('./NoteImportDialog.vue', () => ({ default: { template: '<b class="dialog"/>' } }));
const { default: Host } = await import('./NoteImportHost.vue');

const task = (status: string, extra = {}) => ({
  id: 'task',
  status,
  parentId: 'page',
  parentTitle: '旅行',
  source: { kind: 'obsidian', name: '我的知识库' },
  counts: { total: 3, completed: 0, failed: 0 },
  progress: null,
  ...extra,
});
let cleanup: () => void;
let dock: HTMLElement;
async function mount() {
  dock = document.createElement('div');
  dock.id = 'cloud-transfer-downloads';
  document.body.append(dock);
  const host = document.createElement('div');
  const app = createApp({ render: () => h(Host) });
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      messages: {
        'zh-CN': { noteTransfer: noteTransferZh, note: { knowledgeRoot: '根目录' }, common: { close: '关闭' } },
      },
    }),
  );
  app.mount(host);
  await nextTick();
  await nextTick();
  cleanup = () => {
    app.unmount();
    dock.remove();
  };
}
const text = () => dock.textContent!.replace(/\s+/g, ' ');
const press = (label: string) =>
  [...dock.querySelectorAll('button')]
    .find((b) => `${b.getAttribute('aria-label')}${b.textContent}`.includes(label))!
    .click();
beforeEach(() => {
  push.mockClear();
  Object.assign(store, {
    visible: false,
    upload: null,
    stale: false,
    tasks: {},
    open: vi.fn(),
    forget: vi.fn(),
    restore: vi.fn(),
    refresh: vi.fn(),
  });
});
afterEach(() => cleanup());

describe('右下角进度卡', () => {
  it('没有导入时什么都不显示，窗口开着时也不重复显示', async () => {
    await mount();
    expect(text()).toBe('');
    store.tasks = { task: task('running') };
    store.visible = true;
    await nextTick();
    expect(text()).toBe('');
  });
  it('显示写到第几篇，点开回到这一批', async () => {
    store.tasks = { task: task('running', { counts: { total: 3, completed: 1, failed: 1 } }) };
    await mount();
    expect(text()).toContain('2 / 3');
    press('查看');
    expect(store.open).toHaveBeenCalledWith({ kind: 'task', id: 'task' });
  });
  it('导好后留着提醒，点查看去导入的位置', async () => {
    store.tasks = { task: task('completed', { counts: { total: 3, completed: 3, failed: 0 } }) };
    await mount();
    expect(text()).toContain('3 篇笔记导入好了');
    expect(text()).toContain('旅行');
    press('查看');
    expect(push).toHaveBeenCalledWith({ name: 'noteLibrary', query: { parent: 'page' } });
    press('关闭');
    expect(store.forget).toHaveBeenCalledWith('task');
  });
  it('有没导成功的、中途自己停下的，都说清楚', async () => {
    store.tasks = { task: task('completed', { counts: { total: 3, completed: 2, failed: 1 } }) };
    await mount();
    expect(text()).toContain('1 篇');
    store.tasks = {
      task: task('paused', { counts: { total: 3, completed: 2, failed: 0 }, errorCode: 'NOTE_IMPORT_TARGET_CHANGED' }),
    };
    await nextTick();
    expect(text()).toContain('分享状态变了');
  });
  it('上传时关掉窗口也看得到进度', async () => {
    store.upload = { stage: 'uploading', percent: 40, name: '我的知识库', count: 9, parentId: 'page' };
    await mount();
    expect(text()).toContain('40%');
    press('查看');
    expect(store.open).toHaveBeenCalledWith({ kind: 'import', parentId: 'page' });
  });
});
