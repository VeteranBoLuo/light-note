import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { dataExportZh } from '@/i18n/locales/dataExport';
import { dataRestoreZh } from '@/i18n/locales/dataRestore';
import { restoreRequest } from '@/utils/dataRestore/request';
const api = vi.hoisted(() => vi.fn());
vi.mock('@/http/request', () => ({ apiBasePost: api }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/utils/androidBridge', () => ({ isLightNoteAndroidApp: () => false, postAndroidMessage: vi.fn() }));
vi.mock('@/components/base/BasicComponents/BModal/BModalSheet.vue', () => ({
  default: { props: ['visible'], template: '<section v-if="visible"><slot/><slot name="footer"/></section>' },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<i />' } }));
const { default: Control } = await import('./DataExportControl.vue');
let cleanup = () => {};
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
};
afterEach(() => {
  cleanup();
  api.mockReset();
  localStorage.clear();
});
function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const owner = ref('u');
  const app = createApp({ setup: () => () => h(Control, { owner: owner.value }) });
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh',
      messages: { zh: { dataExport: dataExportZh, dataRestore: dataRestoreZh, common: { loading: '加载中', cancel: '取消' } } },
    }),
  );
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  const click = async (text: string) => {
    const b = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
    expect(b).toBeTruthy();
    b!.click();
    await flush();
  };
  return { host, owner, click };
}
const result = (data: unknown) => ({ status: 200, data });
const task = (status = 'running') => ({
  id: 't',
  status,
  stage: 'notes',
  total: 3,
  completed: 1,
  failed: 0,
  options: { types: ['notes', 'bookmarks'], noteFormat: 'html', includeImages: true },
  expiresAt: new Date(Date.now() + (status === 'expired' ? -1 : 1) * 86400000).toISOString(),
  canDownload: status === 'completed',
});
const summary = (lastBackup: unknown = null, extra: Record<string, unknown> = {}) => ({
  notes: 2,
  bookmarks: 1,
  files: 0,
  fileBytes: 0,
  filesFit: true,
  lastBackup,
  ...extra,
});
/** 按接口路径返回：latest 走传入的任务，summary 走清单，其余交给 handlers。 */
function routes(latest: unknown, handlers: Record<string, unknown> = {}, sum: unknown = summary()) {
  api.mockImplementation(async (url: string) => {
    const action = url.split('/').pop()!;
    if (action in handlers) return result(handlers[action]);
    if (action === 'summary') return result(sum);
    if (action === 'latest') return result(latest);
    return result(null);
  });
}
const calls = (action: string) => api.mock.calls.filter(([u]) => u.endsWith('/' + action));
describe('data backup panel', () => {
  it('distinguishes pending and unavailable counts from a confirmed empty account', async () => {
    let rejectSummary!: (reason: Error) => void;
    api.mockResolvedValueOnce(result(null)).mockImplementationOnce(
      () => new Promise((_, reject) => { rejectSummary = reject; }),
    );
    const { host, click } = mount();
    await flush();
    expect(host.textContent).toContain(dataExportZh.reading);
    expect(host.textContent).not.toContain('共 0 项资料');
    rejectSummary(new Error('offline'));
    await flush();
    expect(host.textContent).toContain(dataExportZh.summaryFailed);
    expect([...host.querySelectorAll('.backup-includes .include-text b')].map((el) => el.textContent)).toEqual([
      dataExportZh.notes, dataExportZh.bookmarks, dataExportZh.files,
    ]);
    expect(host.textContent).not.toContain(dataExportZh.chip.never);
    api.mockResolvedValueOnce(result(summary(null, { notes: 0, bookmarks: 0 })));
    await click(dataExportZh.reload);
    expect(host.textContent).toContain('共 0 项资料');
    expect(host.textContent).toContain(dataExportZh.chip.never);
    expect(calls('latest')).toHaveLength(1);
  });
  it('hands the chosen backup to the restore window, and only for the owner', async () => {
    routes(null);
    const { host, owner, click } = mount();
    await flush();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const open = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    await click(dataRestoreZh.pick);
    expect(open).toHaveBeenCalledTimes(1);
    const file = new File(['PK'], '轻笺备份.zip', { type: 'application/zip' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await flush();
    expect(restoreRequest.value).toBe(file);
    restoreRequest.value = null;
    owner.value = '';
    await flush();
    expect(host.querySelector<HTMLButtonElement>('.backup-restore button')!.disabled).toBe(true);
  });
  it('keeps downloads available when counts are unavailable', async () => {
    routes(task('completed'), {}, null);
    const { host } = mount();
    await flush();
    expect(host.textContent).toContain(dataExportZh.downloadBackup);
    expect(host.textContent).toContain(dataExportZh.summaryFailed);
  });
  it('retries loading the latest status before reporting no backup history', async () => {
    api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(result(summary()));
    const { host, click } = mount();
    await flush();
    expect(host.textContent).not.toContain(dataExportZh.chip.never);
    api.mockResolvedValueOnce(result(task()));
    await click(dataExportZh.reload);
    expect(host.textContent).toContain(dataExportZh.cancelBackup);
    expect(calls('summary')).toHaveLength(1);
  });
  it('asks before changing what is backed up on retry', async () => {
    const failed = { ...task('failed'), options: { ...task().options, types: ['files'] } };
    routes(failed, {}, summary(null, { files: 2, filesFit: false }));
    const { host, click } = mount();
    await flush();
    await click(dataExportZh.retry);
    expect(host.textContent).toContain(dataExportZh.start);
    expect(calls('create')).toHaveLength(0);
  });
  it('backs up everything in one click and remembers the preset', async () => {
    routes(null, { create: task() });
    const { host, click } = mount();
    await flush();
    expect(host.textContent).toContain('还没有备份过');
    expect(host.textContent).toContain('共 3 项资料');
    await click('备份笔记、书签和文件');
    expect(calls('create')[0][1]).toMatchObject({
      types: ['notes', 'bookmarks', 'files'],
      noteFormat: 'original',
      includeImages: true,
    });
    expect(host.textContent).toContain('备份中');
    expect(JSON.parse(localStorage.getItem('light-note:data-export:u')!).types).toEqual([
      'notes',
      'bookmarks',
      'files',
    ]);
  });
  it('customizes content from the existing dialog, including single-type exports', async () => {
    routes(null);
    const { host, click } = mount();
    await flush();
    await click('选择备份内容');
    const checkbox = (label: string) =>
      [...host.querySelectorAll<HTMLElement>('[role=checkbox]')].find(
        (element) => element.textContent?.trim().startsWith(label),
      )!;
    expect(checkbox('笔记').getAttribute('aria-checked')).toBe('true');
    expect(checkbox('文件').getAttribute('aria-checked')).toBe('true');
    expect(checkbox('资料提取表')).toBeUndefined();
    expect(host.textContent).toContain('已选 3 项');
    checkbox('文件').click();
    await flush();
    expect(checkbox('笔记').textContent).toContain(dataExportZh.noteHintWithoutFiles);
    await click('Markdown');
    expect(host.textContent).toContain(dataExportZh.formatHint.markdown);
    host.querySelector<HTMLElement>('[role=switch]')!.click();
    checkbox('书签').click();
    await flush();
    expect(host.textContent).toContain('已选 2 项');
    checkbox('笔记').click();
    await flush();
    expect(host.querySelector('[role=radiogroup]')).toBeNull();
    expect(host.textContent).toContain(dataExportZh.chooseOne);
    expect([...host.querySelectorAll('button')].find((b) => b.textContent?.includes('开始备份'))?.disabled).toBe(true);
    checkbox('笔记').click();
    await flush();
    await click('开始备份');
    expect(calls('create')[0][1]).toMatchObject({ types: ['notes'], noteFormat: 'markdown', includeImages: false });
  });
  it('opens the options with an empty result instead of a download', async () => {
    routes(null, { create: { empty: true } });
    const { host, click } = mount();
    await flush();
    await click('备份笔记、书签和文件');
    expect(host.textContent).toContain('所选内容为空');
    expect(host.textContent).not.toContain('下载备份');
  });
  it('restores a running backup and cancels it', async () => {
    routes(task(), { cancel: task('cancelled') });
    const { host, click } = mount();
    await flush();
    expect(host.textContent).toContain('备份进度 1 / 3 项');
    await click('取消备份');
    expect(host.textContent).toContain('还没有备份过');
  });
  it('offers the download while the file is kept and the last backup after it expires', async () => {
    routes(task('completed'));
    const first = mount();
    await flush();
    expect(first.host.textContent).toContain('已完成');
    expect(first.host.textContent).toContain('下载备份');
    cleanup();

    routes(
      task('expired'),
      {},
      summary({ at: '2026-10-28T08:00:00.000Z', total: 3, types: ['notes'], status: 'completed', count: 1 }),
    );
    const second = mount();
    await flush();
    expect(second.host.textContent).toContain('上次备份');
    expect(second.host.textContent).toContain('（自定义内容）');
    expect(second.host.textContent).toContain('再备份一次');
  });
  it('reloads the summary once a running backup finishes', async () => {
    let latest: unknown = task();
    api.mockImplementation(async (url: string) => {
      if (url.endsWith('/summary')) return result(summary());
      return result(latest);
    });
    vi.useFakeTimers();
    try {
      const { host } = mount();
      await flush();
      expect(calls('summary')).toHaveLength(1);
      latest = task('completed');
      await vi.advanceTimersByTimeAsync(3100);
      await flush();
      expect(host.textContent).toContain('已完成');
      expect(calls('summary')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it('leaves files out of one-click backup when they cannot be packed at once', async () => {
    routes(null, { create: task() }, summary(null, { files: 1616, fileBytes: 12 * 1024 ** 3, filesFit: false }));
    const { host, click } = mount();
    await flush();
    expect(host.textContent).toContain('超过单次备份上限');
    expect(host.textContent).toContain('去云空间');
    await click('选择备份内容');
    const files = [...host.querySelectorAll<HTMLElement>('[role=checkbox]')].find(
      (el) => el.textContent?.trim().startsWith('文件'),
    )!;
    expect(files.getAttribute('aria-checked')).toBe('false');
    expect(files.getAttribute('aria-disabled')).toBe('true');
    expect(files.textContent).toContain('超过单次备份上限');
    expect(host.textContent).not.toContain(dataExportZh.noteHintWithoutFiles);
    await click('取消');
    await click('备份笔记和书签');
    expect(calls('create')[0][1]).toMatchObject({ types: ['notes', 'bookmarks'], noteFormat: 'original' });
  });
  it('ignores a late response after switching accounts', async () => {
    let resolve!: (v: any) => void;
    api
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            resolve = r;
          }),
      )
      .mockResolvedValue(result(null));
    const { owner, host } = mount();
    owner.value = 'other';
    await flush();
    resolve(result(task('completed')));
    await flush();
    expect(host.textContent).not.toContain('下载备份');
  });
});
