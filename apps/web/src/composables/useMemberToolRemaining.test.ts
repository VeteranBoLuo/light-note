import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { effectScope, reactive, ref } from 'vue';
import { useMemberToolRemaining } from './useMemberToolRemaining';

const read = vi.hoisted(() => vi.fn());
vi.mock('@/api/membershipApi', () => ({ getMembershipCenter: read }));
vi.mock('@/store', () => ({ useUserStore: () => user }));
const user = reactive({ id: 'a', role: 'user', adminContext: false, visitorWorkspace: false });
const center = (resource: number) => ({ active: true, remaining: { resource } });
const scopes: ReturnType<typeof effectScope>[] = [];
function subscribe(enabled = ref(true)) {
  const scope = effectScope();
  scopes.push(scope);
  return scope.run(() => useMemberToolRemaining('resource', () => enabled.value))!;
}

beforeEach(() => {
  Object.assign(user, { id: 'a', role: 'user', adminContext: false, visitorWorkspace: false });
  read.mockReset().mockResolvedValue(center(8));
});
afterEach(() => scopes.splice(0).forEach((scope) => scope.stop()));

it.each([1, 2])('%i 个面板初始化和回答结算各读取一次，旧请求不能回写', async (count) => {
  let finish!: (result: ReturnType<typeof center>) => void;
  read.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const panels = Array.from({ length: count }, () => subscribe());
  expect(read).toHaveBeenCalledTimes(1);
  await panels[0].refresh();
  expect(read).toHaveBeenCalledTimes(2);
  finish(center(9));
  await new Promise((resolve) => setTimeout(resolve, 0));
  for (const panel of panels) expect(panel.remaining.value).toBe(8);
  read.mockRejectedValueOnce(new Error('offline'));
  await panels[0].refresh();
  for (const panel of panels) expect(panel.remaining.value).toBe(8);
  for (const panel of panels) expect(panel.unavailable.value).toBe(true);
  read.mockResolvedValueOnce(center(7));
  await panels[0].refresh();
  for (const panel of panels) expect(panel.remaining.value).toBe(7);
  for (const panel of panels) expect(panel.unavailable.value).toBe(false);
  expect(read).toHaveBeenCalledTimes(4);
});

it('切号、预览与退出期间不复用旧请求，恢复后只通知仍启用的面板', async () => {
  let finish!: (result: ReturnType<typeof center>) => void;
  read.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const visible = ref(true);
  const inspector = subscribe(visible);
  const drawer = subscribe();
  user.id = 'b';
  expect(read).toHaveBeenCalledTimes(2);
  await vi.waitFor(() => expect(inspector.remaining.value).toBe(8));
  user.adminContext = true;
  expect(drawer.remaining.value).toBeNull();
  user.id = '';
  user.adminContext = false;
  user.visitorWorkspace = true;
  user.id = 'a';
  await inspector.refresh();
  expect(read).toHaveBeenCalledTimes(2);
  user.visitorWorkspace = false;
  expect(read).toHaveBeenCalledTimes(3);
  visible.value = false;
  finish(center(99));
  await vi.waitFor(() => expect(drawer.remaining.value).toBe(8));
  expect(inspector.remaining.value).toBeNull();
  scopes[1].stop();
  await inspector.refresh();
  expect(read).toHaveBeenCalledTimes(3);
  visible.value = true;
  expect(read).toHaveBeenCalledTimes(4);
});
