import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, reactive, type App } from 'vue';
import { createI18n } from 'vue-i18n';
import zh from '@/i18n/locales/zh-CN';
import type { Summary, ArchiveFailure } from '@/api/memberServices';
import ArchiveDistribution from './ArchiveDistribution.vue';
import ArchiveIssues from './ArchiveIssues.vue';
import ServiceEvents from './ServiceEvents.vue';

const service = vi.hoisted(() => vi.fn());
vi.mock('@/api/memberServices', () => ({ membershipService: service }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: vi.fn() } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));
vi.mock('@/components/base/BasicComponents/BModal/BModalSheet.vue', () => ({
  default: { props: ['visible'], template: '<div v-if="visible"><slot/><slot name="footer"/></div>' },
}));

let app: App;
const host = document.createElement('div');
async function mount(instance: App) {
  app = instance;
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  await nextTick();
  await nextTick();
}
afterEach(() => {
  app.unmount();
  service.mockReset();
});
const failures: ArchiveFailure[] = [
  { reason: 'TIMEOUT', count: 15, automatic: 14, skipped: false, group: 'network' },
  { reason: 'AUTH_REQUIRED', count: 35, automatic: 31, skipped: false, group: 'access' },
];

it('已结束的未存档项与排队任务分开，全部完成后隐藏原因入口', async () => {
  const summary = reactive({
    counts: { archiveTotal: 264, archiveSaved: 214, archiveActive: 0, archiveWaiting: 0 },
    failures: [...failures],
  } as Summary);
  const explain = vi.fn();
  await mount(createApp(ArchiveDistribution, { summary, onExplain: explain }));
  const bar = host.querySelector('[role="img"]')!;
  expect(host.textContent).toContain('本轮已结束');
  expect(bar.children).toHaveLength(2);
  expect(bar.getAttribute('aria-label')).toContain('未存档 50 条，待处理 0 条');
  host.querySelector('button')!.click();
  expect(explain).toHaveBeenCalledOnce();
  summary.failures.shift();
  Object.assign(summary.counts, { archiveActive: 5, archiveWaiting: 10 });
  await nextTick();
  expect(bar.children).toHaveLength(3);
  expect(host.textContent).toContain('处理中 · 剩余 15 条');
  summary.failures = [];
  Object.assign(summary.counts, { archiveSaved: 264, archiveActive: 0, archiveWaiting: 0 });
  await nextTick();
  expect(bar.children).toHaveLength(1);
  expect(host.textContent).toContain('全部已存档');
  expect(host.querySelector('button')).toBeNull();
});

it('批量只提交服务端预览的临时失败，其他原因只能逐条重试', async () => {
  const refresh = vi.fn(async () => {});
  const targets = ['network1', 'network2', 'login'].map((id) => ({ id, version: 'v-' + id }));
  service.mockImplementation(async (action, body) => {
    if (action === 'retryArchives') return { ids: body.targets.map((t: { id: string }) => t.id) };
    const items = targets
      .map((retry, i) => ({
        ...failures[i === 2 ? 1 : 0],
        id: retry.id,
        title: retry.id,
        retry,
      }))
      .filter((x) => body.reasons.includes(x.reason));
    return { items, batch: items.filter((x) => x.group === 'network').map((x) => x.retry), more: false };
  });
  await mount(createApp(ArchiveIssues, { visible: true, failures, refresh }));
  const button = (label: string) =>
    Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes(label));
  button('重试 2 条')!.click();
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(service).toHaveBeenCalledWith('retryArchives', { targets: targets.slice(0, 2) });
  button('访问受限')!.click();
  await nextTick();
  await nextTick();
  expect(host.querySelectorAll('article')).toHaveLength(1);
  expect(button('重试 2 条')).toBeUndefined();
  host.querySelector('article button')!.dispatchEvent(new MouseEvent('click'));
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  expect(service).toHaveBeenCalledWith('retryArchives', { targets: [targets[2]] });
});

it('执行记录从具体失败原因进入单条重试，已排队时移除重试入口', async () => {
  const retry = { id: 'b', version: 'current' };
  const record = {
    service: 'archive',
    title: '导航',
    batch: 'one',
    outcome: 'TIMEOUT',
    count: 1,
    atTime: '2027-01-01 01:13:16',
  };
  service
    .mockResolvedValueOnce([{ ...record, retry }])
    .mockResolvedValueOnce({ ids: ['b'] })
    .mockResolvedValueOnce([{ ...record, queued: true }]);
  await mount(createApp(ServiceEvents, { visible: true, service: 'archive' }));
  expect(host.textContent).toContain('读取超时');
  host.querySelector<HTMLButtonElement>('article button')!.click();
  await vi.waitFor(() => expect(host.textContent).toContain('已排队'));
  expect(service).toHaveBeenCalledWith('retryArchives', { targets: [retry] });
  expect(host.querySelector('article button')).toBeNull();
});
