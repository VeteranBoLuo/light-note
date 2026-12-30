import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const mocks = vi.hoisted(() => ({
  user: null as any,
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  refreshUnread: vi.fn(),
  refreshCommunityUnread: vi.fn(),
  resetCommunityUnread: vi.fn(),
}));

vi.mock('@/store', () => ({ useUserStore: () => mocks.user }));

vi.mock('@/api/communityChatApi', () => ({
  getCommunityChatNotificationSettings: mocks.getSettings,
  updateCommunityChatNotificationSettings: mocks.updateSettings,
}));

vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: mocks.success, open: mocks.success, error: mocks.error },
}));

vi.mock('@/composables/useNotification', () => ({
  useNotification: () => ({ refreshUnread: mocks.refreshUnread }),
}));

vi.mock('@/composables/useCommunityChatUnread', () => ({
  useCommunityChatUnread: () => ({
    refresh: mocks.refreshCommunityUnread,
    reset: mocks.resetCommunityUnread,
  }),
}));

const { default: CommunityChatNotificationSettingsPanel } =
  await import('./CommunityChatNotificationSettingsPanel.vue');

let cleanup: (() => void) | undefined;

const settings = (enabled: boolean, level = 'mentions') => ({
  enabled,
  level,
  defaultEnabled: true,
  replyCountsAsMention: true,
  channels: {
    inApp: { available: true, enabled },
    browser: { available: false, enabled: false },
    android: { available: false, enabled: false },
  },
});

async function flushAsync() {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
}

async function mountPanel(compact = false, sidebar = false) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(CommunityChatNotificationSettingsPanel, { compact, sidebar });
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      messages: { 'zh-CN': zhCN },
    }),
  );
  app.component('OriginalIcon', { template: '<span aria-hidden="true" />' });
  app.mount(host);
  await flushAsync();
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user = reactive({ id: 'alice', role: 'user', adminContext: null, preferences: {} });
  mocks.getSettings.mockResolvedValue({ data: settings(true) });
  mocks.updateSettings.mockImplementation(async (payload) => ({ data: settings(payload.enabled, payload.level) }));
  mocks.refreshUnread.mockResolvedValue(undefined);
  mocks.refreshCommunityUnread.mockResolvedValue(null);
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('CommunityChatNotificationSettingsPanel', () => {
  it('首次进入默认开启管理员和提及档的站内提醒', async () => {
    const host = await mountPanel();

    expect(host.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
    expect(host.textContent).toContain('管理员、回复和@我');
    expect(host.textContent).toContain(zhCN.communityChat.notifications.levelMentionsDescription);
    expect(host.querySelector('.community-notification-settings__thumb')).toBeNull();
    expect(host.textContent).toContain('仅成员回复或@我');
    expect(host.querySelectorAll('.community-notification-settings__dot')).toHaveLength(4);
    expect(host.querySelectorAll('.community-notification-settings__option.is-current')).toHaveLength(1);
    expect(host.querySelector('.community-notification-settings__channels span')?.classList.contains('is-active')).toBe(
      true,
    );
  });

  it('关闭时明确说明聊天室角标与定向通知都不显示，但仍可主动查看聊天历史', async () => {
    mocks.getSettings.mockResolvedValueOnce({ data: settings(false) });
    const host = await mountPanel();

    expect(host.textContent).toContain(zhCN.communityChat.notifications.disabledLabel);
    expect(host.textContent).toContain('聊天室入口不显示未读提醒');
    expect(host.textContent).toContain('仍可在聊天室查看消息');
    expect(host.textContent).toContain('PC / 移动端通知中心：不发送');
    expect(host.textContent).not.toContain('PC / 移动端通知中心：回复或提及');
    expect(host.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false');
    expect(host.querySelector('.community-notification-settings__channels span')?.classList.contains('is-active')).toBe(
      false,
    );
  });

  it('用户主动关闭后保存选择并立即展示关闭语义', async () => {
    const host = await mountPanel();

    (host.querySelector('[role="switch"]') as HTMLElement | null)?.click();
    await flushAsync();

    expect(mocks.updateSettings).toHaveBeenCalledWith({ enabled: false, level: 'mentions' });
    expect(mocks.refreshUnread).toHaveBeenCalledTimes(1);
    expect(mocks.refreshCommunityUnread).toHaveBeenCalledTimes(1);
    expect(mocks.resetCommunityUnread).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain(zhCN.communityChat.notifications.disabledLabel);
    expect(host.querySelector('.community-notification-settings__channels span')?.classList.contains('is-active')).toBe(
      false,
    );
  });

  it('可单独选择仅提及档并提交新的四档枚举值', async () => {
    const host = await mountPanel();
    const mentionsOnly = Array.from(host.querySelectorAll<HTMLElement>('[role="radio"]')).find((item) =>
      item.textContent?.includes('仅成员回复或@我'),
    );
    mentionsOnly?.click();
    await flushAsync();

    expect(mocks.updateSettings).toHaveBeenCalledWith({ enabled: true, level: 'mentions_only' });
    expect(host.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toContain(
      '仅成员回复或@我',
    );
  });

  it('选择全部消息时明确区分角标范围与通知中心投递范围', async () => {
    mocks.getSettings.mockResolvedValueOnce({ data: settings(true, 'all') });
    const host = await mountPanel(true);

    expect(host.textContent).toContain('选择哪些消息会在聊天室入口显示未读提醒');
    expect(host.textContent).toContain('只有符合所选范围的回复和提到你的消息才会进入通知中心');
    expect(host.textContent).toContain('所有新消息');
    expect(host.textContent).toContain('所有新消息都会显示未读提醒');
    expect(host.textContent).toContain('通知中心只接收所选范围内的回复和提到你的消息');
  });

  it('紧凑模式展示角标和通知中心提醒结果', async () => {
    const host = await mountPanel(true);

    expect(host.querySelector('.community-notification-settings')?.classList.contains('is-compact')).toBe(true);
    expect(host.querySelector('.community-notification-settings__compact-results')).not.toBeNull();
    expect(host.querySelectorAll('.community-notification-settings__compact-result')).toHaveLength(2);
    expect(host.querySelector('.community-notification-settings__compact-summary')).toBeNull();
    expect(host.querySelector('.community-notification-settings__compact-meta')).toBeNull();
    expect(host.querySelector('.community-notification-settings__explanation')).toBeNull();
    expect(host.querySelector('.community-notification-settings__channels')).toBeNull();
    expect(host.querySelector('.community-notification-settings__hint')).toBeNull();
    expect(host.textContent).toContain(zhCN.communityChat.notifications.compactDescription);
    expect(host.textContent).toContain(zhCN.communityChat.notifications.levelMentionsDescription);
  });

  it('紧凑模式关闭总开关后明确显示通知中心不发送', async () => {
    mocks.getSettings.mockResolvedValueOnce({ data: settings(false) });
    const host = await mountPanel(true);

    expect(host.textContent).toContain('未读提醒已关闭');
    expect(host.textContent).toContain('通知中心不接收聊天室消息');
    expect(host.textContent).not.toContain('通知中心只接收所选范围内的回复和提到你的消息');
  });
});

it('shows the root-only subscription and rolls back failed saves', async () => {
  mocks.user.role = 'root';
  mocks.getSettings.mockResolvedValue({ data: { ...settings(true), rootAllMessages: true } });
  mocks.updateSettings.mockRejectedValue(new Error('offline'));
  const host = await mountPanel();
  const toggle = host.querySelector('[aria-label="订阅聊天室全部新消息"]') as HTMLElement;
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  toggle.click();
  await flushAsync();
  expect(mocks.updateSettings).toHaveBeenCalledWith({ enabled: true, level: 'mentions', rootAllMessages: false });
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  expect(host.textContent).toContain('保存失败，已恢复原设置');
  mocks.user.role = 'user';
  await flushAsync();
  expect(host.querySelector('[aria-label="订阅聊天室全部新消息"]')).toBeNull();
});
it('never displays the privileged switch to an ordinary user even if a response contains it', async () => {
  mocks.getSettings.mockResolvedValue({ data: { ...settings(true), rootAllMessages: true } });
  const host = await mountPanel();
  expect(host.querySelector('[aria-label="订阅聊天室全部新消息"]')).toBeNull();
});

describe('社区设置弹窗', () => {
  it('角标范围和通知中心说明同步变化，关闭再开启保留原选择', async () => {
    const host = await mountPanel(true, true);
    const master = host.querySelector<HTMLElement>('[role="switch"]')!;
    const options = () => host.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(options()).toHaveLength(4);
    expect(host.textContent).toContain(zhCN.community.feed.chatCenter_mentions);
    options()[3].click();
    await flushAsync();
    expect(host.textContent).toContain(zhCN.community.feed.chatCenter_all);
    await vi.waitFor(() => expect(master.hasAttribute('aria-disabled')).toBe(false));
    master.click();
    await flushAsync();
    expect(options()).toHaveLength(0);
    expect(host.textContent).toContain(zhCN.communityChat.notifications.disabledCompactDescription);
    await vi.waitFor(() => expect(master.hasAttribute('aria-disabled')).toBe(false));
    master.click();
    await flushAsync();
    expect(options()[3].getAttribute('aria-checked')).toBe('true');
  });

  it('管理员全量订阅和全站通知关闭优先于一般范围说明', async () => {
    mocks.user.role = 'root';
    mocks.getSettings.mockResolvedValueOnce({ data: { ...settings(true), rootAllMessages: true } });
    const host = await mountPanel(true, true);
    expect(host.textContent).toContain(zhCN.communityChat.notifications.rootAllMessagesChannel);
    mocks.user.preferences.notificationsInApp = false;
    await nextTick();
    expect(host.textContent).toContain(zhCN.community.feed.chatCenterPaused);
    expect(host.textContent).not.toContain(zhCN.communityChat.notifications.rootAllMessagesChannel);
  });
});
