import { createApp, nextTick } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import Members from './CommunityBlockedMembers.vue';

const mocks = vi.hoisted(() => ({ list: vi.fn(), unblock: vi.fn() }));
vi.mock('@/store', () => ({ useUserStore: () => ({ id: 'viewer', role: 'user' }) }));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string, params?: { count: number }) => params ? String(params.count) : key }),
}));
vi.mock('@/api/communityChatApi', () => ({
  getCommunityChatBlocks: mocks.list,
  unblockCommunityChatUser: mocks.unblock,
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));

let cleanup: () => void;
afterEach(() => cleanup?.());

it('keeps blocked users collapsed until requested and removes the control after the last unblock', async () => {
  mocks.list.mockResolvedValue({ data: { items: [{ id: 'one', displayName: '小满' }] } });
  mocks.unblock.mockResolvedValue({});
  const onUnblocked = vi.fn();
  const host = document.createElement('div');
  const app = createApp(Members, { sidebar: true, onUnblocked });
  app.mount(host);
  cleanup = () => app.unmount();
  const toggle = () => host.querySelector<HTMLButtonElement>('button[aria-expanded]');
  await vi.waitFor(() => expect(toggle()?.getAttribute('aria-expanded')).toBe('false'));
  expect(host.textContent).not.toContain('小满');
  toggle()!.click();
  await nextTick();
  expect(host.textContent).toContain('小满');
  host.querySelector<HTMLButtonElement>('.blocked-member-row button')!.click();
  await vi.waitFor(() => expect(onUnblocked).toHaveBeenCalledOnce());
  expect(mocks.unblock).toHaveBeenCalledWith('one');
  expect(toggle()).toBeNull();
  expect(host.textContent).toContain('0');
});
