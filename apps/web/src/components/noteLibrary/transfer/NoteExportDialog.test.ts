import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { noteExportSettingsZh } from '@/i18n/locales/noteExportSettings';

const userState = reactive({ id: 'test' });
const api = vi.hoisted(() => vi.fn());
const delivery = vi.hoisted(() => vi.fn(async (_file: any) => 'downloaded'));
const recordOperation = vi.hoisted(() => vi.fn());
vi.mock('@/utils/fileDelivery', async (importOriginal) => ({
  ...(await importOriginal<any>()),
  deliverGeneratedFile: delivery,
}));
vi.mock('@/utils/androidBridge', () => ({ isLightNoteAndroidApp: () => false }));
vi.mock('@/api/commonApi', () => ({ recordOperation }));
vi.mock('@/http/request', () => ({ apiBasePost: api }));
vi.mock('@/store', () => ({ useUserStore: () => userState, bookmarkStore: () => ({ isMobile: false }) }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: { success: vi.fn() } }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<i/>' } }));
vi.mock('@/components/base/BasicComponents/BModal/BModalSheet.vue', () => ({
  default: {
    props: ['visible', 'title'],
    template: '<section v-if="visible"><h2>{{ title }}</h2><slot/><slot name="footer"/></section>',
  },
}));
const { default: Dialog } = await import('./NoteExportDialog.vue');

const pages = [
  { id: 'root', title: 'Root', type: 'html', content: '<p>First</p>' },
  { id: 'child', title: 'Child', type: 'markdown', content: 'Second' },
];
const scopeOf = (nodes: any[]) => ({
  nodes,
  scopeToken: 'locked',
  count: nodes.length,
  descendantCount: nodes.length - 1,
  limit: 100,
});
const calls = (path: string) => api.mock.calls.filter(([url]) => String(url).endsWith(path));
let cleanup: () => void = () => {};

async function settle() {
  for (let i = 0; i < 15; i += 1) await nextTick();
}
function useScope(nodes: any[]) {
  api.mockImplementation(async (url: string, data: any) => {
    if (url.endsWith('previewExportScope')) return { status: 200, data: scopeOf(nodes) };
    return { status: 200, data: { notes: data.ids ? nodes.slice(0, 1) : nodes } };
  });
}
async function mount(props: Record<string, unknown> = {}) {
  const visible = ref(true);
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup: () => () =>
      h(Dialog, {
        visible: visible.value,
        'onUpdate:visible': (value: boolean) => (visible.value = value),
        note: { id: 'root', title: 'Folder', type: 'html' },
        ...props,
      }),
  });
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      missingWarn: false,
      fallbackWarn: false,
      messages: {
        'zh-CN': { noteExportSettings: noteExportSettingsZh, noteTransfer: { export: '导出' }, common: { cancel: '取消' } },
      },
    }),
  );
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  await settle();
  const button = (text: string) => {
    const found = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
      (item.getAttribute('aria-label') || item.textContent || '').trim().startsWith(text),
    );
    expect(found, text).toBeTruthy();
    return found!;
  };
  const click = async (text: string) => {
    button(text).click();
    await settle();
  };
  return { host, visible, button, click };
}

beforeEach(() => {
  userState.id = 'test';
  api.mockReset();
  delivery.mockClear();
  recordOperation.mockClear();
  useScope(pages);
});
afterEach(() => cleanup());

describe('NoteExportDialog', () => {
  it('没有子页面时只选格式，导出后关闭', async () => {
    useScope(pages.slice(0, 1));
    const { host, visible, click } = await mount();
    expect(host.textContent).not.toContain('导出范围');
    await click('HTML');
    await click('导出');
    await vi.waitFor(() => expect(delivery).toHaveBeenCalledOnce());
    expect(delivery.mock.calls[0][0]).toMatchObject({ fileName: 'Root.html', mimeType: 'text/html' });
    expect(calls('getNotesForExport')[0][1]).toEqual({ ids: ['root'] });
    await vi.waitFor(() => expect(visible.value).toBe(false));
  });

  it('子页面加载失败时仍能导出此页，并可重新加载', async () => {
    api.mockImplementationOnce(async () => ({ status: 500 }));
    const { host, button, click } = await mount({ note: { id: 'root', title: 'Folder', type: 'html', childCount: 1 } });
    expect(host.textContent).toContain(noteExportSettingsZh.scopeFailed);
    expect(button('此页和子页面').disabled).toBe(true);
    expect(button('导出').disabled).toBe(false);
    host.querySelector<HTMLButtonElement>('.note-export__notice button')!.click();
    await settle();
    expect(button('此页和 1 个子页面').disabled).toBe(false);
    await click('HTML');
    await click('此页和 1 个子页面');
    // 切换范围沿用已选格式
    expect(button('HTML').getAttribute('aria-checked')).toBe('true');
  });

  it('超过单次上限时不能选子页面，并说明原因', async () => {
    api.mockImplementation(async () => ({ status: 200, data: { ...scopeOf(pages), nodes: [], count: 120, descendantCount: 119 } }));
    const { host, button } = await mount();
    expect(button('此页和 119 个子页面').disabled).toBe(true);
    expect(host.textContent).toContain('共 120 篇，一次最多导出 100 篇');
  });

  it('详情页导出编辑中的内容，不读取已保存的版本', async () => {
    const exportCurrent = vi.fn();
    const { visible, click } = await mount({ exportCurrent });
    await click('Markdown');
    await click('导出');
    expect(exportCurrent).toHaveBeenCalledWith('markdown');
    expect(visible.value).toBe(false);
    expect(calls('getNotesForExport')).toHaveLength(0);
  });

  it('手绘单篇按入口给出可用格式', async () => {
    const drawing = { id: 'root', title: '草图', type: 'drawing', content: '{"v":1}' };
    useScope([drawing]);
    const { host, click } = await mount({ note: drawing });
    expect([...host.querySelectorAll('[role=radio] strong')].map((node) => node.textContent)).toEqual(['JSON']);
    await click('导出');
    await vi.waitFor(() => expect(delivery.mock.calls[0]?.[0]).toMatchObject({ fileName: '草图.json' }));
    cleanup();
    const detail = await mount({ note: drawing, exportCurrent: vi.fn() });
    expect([...detail.host.querySelectorAll('[role=radio] strong')].map((node) => node.textContent)).toEqual([
      'PNG 图片',
      'JSON',
    ]);
  });

  it('合并时按可见顺序和自定义名称生成，失败重试不丢设置', async () => {
    const { host, click } = await mount();
    await click('HTML');
    await click('此页和 1 个子页面');
    await click('合并为一个文件');
    await click('反转顺序');
    const input = host.querySelector<HTMLInputElement>('.export-name-field input')!;
    expect(input.placeholder).toBe('Folder');
    input.value = '汇编';
    input.dispatchEvent(new Event('input'));
    await settle();
    api.mockImplementationOnce(async () => ({ status: 200, data: { notes: pages.slice(0, 1) } }));
    await click('导出');
    await vi.waitFor(() => expect(host.textContent).toContain(noteExportSettingsZh.changed));
    expect(delivery).not.toHaveBeenCalled();
    await click('导出');
    await vi.waitFor(() => expect(delivery).toHaveBeenCalledOnce());
    const file = delivery.mock.calls[0][0];
    expect(file.fileName).toBe('汇编.html');
    expect(file.content.indexOf('Second')).toBeLessThan(file.content.indexOf('First'));
    expect(calls('getNotesForExport').every(([, data]) => data.scopeToken === 'locked')).toBe(true);
    expect(recordOperation).toHaveBeenCalledWith({
      module: '笔记库',
      operation: '导出笔记目录成功【2篇/merged/html】',
    });
  });

  it('子页面含手绘时不能合并；其他格式先说明不会包含', async () => {
    useScope([...pages, { id: 'draw', title: '草图', type: 'drawing' }]);
    const { host, button, click } = await mount();
    await click('此页和 2 个子页面');
    expect(host.textContent).toContain('1 篇手绘笔记只能用原格式导出');
    await click('原格式');
    expect(host.textContent).not.toContain('只能用原格式导出');
    await click('合并为一个文件');
    expect(host.querySelector('[role=alert]')?.textContent).toContain('草图');
    expect(button('导出').disabled).toBe(true);
    expect(host.querySelectorAll('.export-row')).toHaveLength(3);
  });

  it('范围变化后要重新确认，不会自动导出新范围', async () => {
    const { host, click } = await mount();
    await click('此页和 1 个子页面');
    api.mockImplementationOnce(async () => ({ status: 409 }));
    await click('导出');
    await vi.waitFor(() => expect(host.textContent).toContain(noteExportSettingsZh.scopeChanged));
    expect(calls('previewExportScope')).toHaveLength(2);
    expect(calls('getNotesForExport')).toHaveLength(1);
    expect(delivery).not.toHaveBeenCalled();
  });

  it('导出中不会重复请求；切换账号或卸载后丢弃迟到结果', async () => {
    for (const leave of [() => (userState.id = 'other'), () => cleanup()]) {
      userState.id = 'test';
      api.mockClear();
      const { button, click } = await mount();
      await click('此页和 1 个子页面');
      let resolve!: (value: any) => void;
      api.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
      await click('导出');
      button('导出').click();
      await settle();
      expect(calls('getNotesForExport')).toHaveLength(1);
      leave();
      await settle();
      resolve({ status: 200, data: { notes: pages } });
      await settle();
      expect(delivery).not.toHaveBeenCalled();
      expect(recordOperation).not.toHaveBeenCalled();
      cleanup();
      cleanup = () => {};
    }
  });
});
