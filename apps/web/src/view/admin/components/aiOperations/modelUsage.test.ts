import { afterEach, expect, it, vi } from 'vitest';
import { createApp, ref, nextTick } from 'vue';
import { costSlices, usageDays, useModelUsage } from './modelUsage';

const root = ref('owner');
const request = vi.fn();
vi.mock('./assistantRoot', () => ({ useAssistantRoot: () => root }));
vi.mock('./centers', () => ({ centerRequest: (...args: unknown[]) => request(...args) }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/composables/useMobileLayout', () => ({ useMobileLayout: () => ref(false) }));
vi.mock('@/utils/mobileOverlayHistory', () => ({ closeCurrentMobileOverlayThen: vi.fn() }));
const id = '259835e3-e8e4-4ccb-9dd2-a6b1e8a5b663';
let app: ReturnType<typeof createApp>;
function mount() {
  let view!: ReturnType<typeof useModelUsage>;
  app = createApp({
    setup() {
      view = useModelUsage();
      return () => null;
    },
  });
  app.mount(document.createElement('div'));
  return view;
}
afterEach(() => {
  app?.unmount();
  request.mockReset();
  root.value = 'owner';
});

it('过期筛选和被撤销账号的查询，即使较晚返回也不覆盖新结果', async () => {
  const old = Promise.withResolvers<unknown>(),
    detail = Promise.withResolvers<unknown>();
  request
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce({ amount: 7 })
    .mockResolvedValueOnce({ items: [], summary: { calls: 11 } })
    .mockResolvedValueOnce({ amount: 8 })
    .mockReturnValueOnce(detail.promise);
  const view = mount();
  view.days.value = '90';
  await nextTick();
  old.resolve({ summary: { calls: 1 } });
  await nextTick();
  expect(view.data.value?.summary.calls).toBe(11);
  expect(view.balance.value?.amount).toBe(8);
  const opening = view.open(id);
  root.value = '';
  expect(view.data.value).toBeNull();
  expect(view.balance.value).toBeNull();
  detail.resolve({ detail: { id } });
  await opening;
  expect(view.detail.value).toBeNull();
  expect(request).toHaveBeenCalledTimes(5);
});
it('余额查询故障保留账本，翻页遇到拒绝立即清空，重复点翻页只发一次', async () => {
  request
    .mockResolvedValueOnce({ items: [{ id }], next: 'cursor' })
    .mockRejectedValueOnce({ status: 503 })
    .mockRejectedValueOnce({ status: 403 });
  const view = mount();
  await nextTick();
  await nextTick();
  expect(view.data.value?.items[0].id).toBe(id);
  expect(view.balance.value).toBeNull();
  await Promise.all([view.more(), view.more()]);
  expect(request).toHaveBeenCalledTimes(3);
  expect(view.data.value).toBeNull();
  expect(view.failed.value).toBe(true);
});
it('无本人 Root 权限时不会探测余额或执行号', async () => {
  root.value = '';
  const view = mount();
  await view.open(id);
  view.load();
  await view.more();
  expect(request).not.toHaveBeenCalled();
});
it('图表保留零值并只合并有历史价格的费用', () => {
  expect(usageDays([{ id: '1', calls: 0 }])[0].percent).toBe(0);
  const series = [5, 4, 3, 2, 1, 99].map((cost, i) => ({
    id: String(i),
    label: String(i),
    cost,
    priced: i === 5 ? 0 : 1,
  }));
  expect(costSlices(series).map((s) => s.cost)).toEqual([5, 4, 3, 3]);
});
