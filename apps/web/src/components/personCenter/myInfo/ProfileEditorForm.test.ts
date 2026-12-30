import { createApp, nextTick, reactive, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { MEMBER_CHAT_BUBBLE_ID, SUMMIT_CHAT_BUBBLE_ID } from '@lightnote/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import zhCN from '@/i18n/locales/zh-CN';

const actions = vi.hoisted(() => ({
  update: vi.fn(),
  saveCommunity: vi.fn(),
  loadCommunity: vi.fn(),
  closeProfile: vi.fn(),
  alert: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
  loadShop: vi.fn(),
  loadTasks: vi.fn(),
  buy: vi.fn(),
  claim: vi.fn(),
  equipFrame: vi.fn(),
  equipBackground: vi.fn(),
  equipBubble: vi.fn(),
  render: vi.fn(),
}));
const user = reactive({
  id: 'profile-test',
  role: 'user',
  alias: '山间拾光',
  headPicture: '',
  adminContext: null as null | { subjectUserId: string },
});
const bookmark = reactive({ isShowLogin: false });
const ownProfile = ref<any>(null);
const ownError = ref(false);
const growth = ref<any>(null);
const shop = ref<any>(null);
const shopError = ref(false);
const dashboard = ref<any>(null);

vi.mock('@/store', () => ({ useUserStore: () => user, bookmarkStore: () => bookmark }));
vi.mock('@/api/userApi', () => ({ default: { updateUserInfo: actions.update } }));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@/composables/useMobileLayout', () => ({ useMobileLayout: () => ref(false) }));
vi.mock('@/utils/appearancePrewarm', () => ({ scheduleAppearancePrewarm: () => () => {} }));
vi.mock('@/composables/useGrowth', () => ({
  useGrowth: () => ({
    growth,
    shop,
    shopError,
    shopLoading: ref(false),
    dashboard,
    load: vi.fn(),
    loadGrowthTasks: actions.loadTasks,
    loadShop: actions.loadShop,
    loadDashboard: vi.fn(),
    buyItem: actions.buy,
    claimAchievement: actions.claim,
    equipFrame: actions.equipFrame,
    equipBackground: actions.equipBackground,
    equipChatBubble: actions.equipBubble,
  }),
}));
vi.mock('@/composables/useCommunityChatProfile', () => ({
  useCommunityChatProfile: () => ({
    ownProfile,
    ownError,
    loadOwnProfile: actions.loadCommunity,
    closeProfile: actions.closeProfile,
    saveOwnProfile: actions.saveCommunity,
  }),
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: actions.alert } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: actions.success, warning: actions.warning, error: actions.error },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));
vi.mock('@/components/growth/ProfileBackgroundArt.vue', () => ({
  default: { props: ['backgroundId'], template: '<i :data-background="backgroundId ?? \'default\'" />' },
}));
vi.mock('@/components/growth/AvatarFramePreview.vue', () => ({
  default: { props: ['frameId'], template: '<i :data-frame="frameId" />' },
}));
vi.mock('@/config/builtinAvatars', () => ({
  BUILTIN_AVATARS: [
    {
      id: 'mountain-fox',
      nameKey: 'myInfo.builtinAvatarNames.mountainFox',
      descriptionKey: 'myInfo.builtinAvatarDescriptions.mountainFox',
    },
  ],
  builtinAvatarPreviewStyle: () => ({}),
  renderBuiltinAvatar: actions.render,
}));

const { default: ProfileEditorForm } = await import('./ProfileEditorForm.vue');
let cleanup: (() => void) | undefined;
const flush = async () => {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
};
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  return { promise: new Promise<T>((done) => (resolve = done)), resolve };
};
const conflict = { response: { status: 409, data: { data: { code: 'COMMUNITY_PROFILE_CONFLICT' } } } };
const equips = (key: string) => async (id: string | null) => {
  shop.value[key] = id;
  return { status: 200, data: { ok: true, equipped: id } };
};

beforeEach(() => {
  vi.resetAllMocks();
  HTMLElement.prototype.scrollTo = vi.fn();
  Object.assign(user, {
    id: 'profile-test',
    role: 'user',
    alias: '山间拾光',
    headPicture: '',
    adminContext: null,
  });
  bookmark.isShowLogin = false;
  ownError.value = false;
  shopError.value = false;
  dashboard.value = { achievements: [] };
  growth.value = { level: 7, name: '探花', memberActive: false, equippedFrame: 'frame_mint', equippedBackground: null };
  shop.value = {
    economyVersion: 'v1',
    points: 1000,
    level: 7,
    purchaseEnabled: true,
    memberActive: false,
    summitOwned: false,
    equippedFrame: 'frame_mint',
    equippedBackground: null,
    equippedChatBubble: null,
    items: [
      { id: 'background_coast', effect: 'background', cost: 1000, minLevel: 0, owned: true },
      { id: 'background_sky', effect: 'background', cost: 800, minLevel: 0, owned: false },
      { id: 'background_stars', effect: 'background', cost: 1500, minLevel: 0, owned: false },
    ],
    frames: [
      { id: 'frame_mint', effect: 'frame', rarity: 'basic', cost: 80, minLevel: 0, acquisition: 'shop', owned: true },
      { id: 'frame_moonstone', effect: 'frame', rarity: 'basic', cost: 240, minLevel: 0, acquisition: 'shop', owned: true },
      { id: 'frame_galaxy', effect: 'frame', rarity: 'legendary', cost: 900, minLevel: 9, acquisition: 'shop', owned: false },
      { id: 'frame_member_sail', name: '金舟渡月', effect: 'frame', rarity: 'legendary', cost: null, minLevel: 0, acquisition: 'membership', owned: false },
    ],
  };
  ownProfile.value = { bio: '原有简介', revision: 1, featuredAchievementKeys: ['a'], publicPreview: { communityId: 'ln_demo' } };
  actions.loadCommunity.mockImplementation(async () => ownProfile.value);
  actions.update.mockResolvedValue({ status: 200 });
  actions.saveCommunity.mockImplementation(async (input) => {
    ownProfile.value = { ...ownProfile.value, bio: input.bio, revision: ownProfile.value.revision + 1 };
    return ownProfile.value;
  });
  actions.equipFrame.mockImplementation(equips('equippedFrame'));
  actions.equipBackground.mockImplementation(equips('equippedBackground'));
  actions.equipBubble.mockImplementation(equips('equippedChatBubble'));
  actions.render.mockResolvedValue('new-fox-avatar');
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
});

async function mount(initialTab?: 'avatar' | 'frame' | 'background' | 'bubble') {
  const host = document.createElement('div');
  document.body.append(host);
  const onClose = vi.fn(),
    onSaved = vi.fn(),
    onNavigate = vi.fn();
  const app = createApp(ProfileEditorForm, { initialTab, onClose, onSaved, onNavigate });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.directive('auto-scrollbar', {});
  const instance = app.mount(host) as unknown as { requestClose: (onStay?: () => void) => void };
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  await flush();
  const name = () => host.querySelector<HTMLInputElement>('.is-name input')!;
  const bio = () => host.querySelector<HTMLTextAreaElement>('.is-bio textarea')!;
  const bar = () => host.querySelector<HTMLElement>('.save-bar.is-open');
  const find = (label: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button, [role="tab"]')].find((element) =>
      [element.textContent?.replace(/\s/g, ''), element.getAttribute('aria-label')].includes(label),
    );
  const option = (label: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('.appearance-option')].find(
      (element) => element.querySelector('strong')?.textContent === label,
    );
  const click = async (label: string) => {
    const element = find(label);
    if (!element) throw Error(`找不到按钮：${label}`);
    element.click();
    await flush();
  };
  const pick = async (label: string) => {
    const element = option(label);
    if (!element) throw Error(`找不到装扮：${label}`);
    element.click();
    await flush();
  };
  const type = async (element: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    element.value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
  };
  return { host, instance, name, bio, bar, find, option, click, pick, type, onClose, onSaved, onNavigate };
}

describe('编辑资料：统一保存', () => {
  it('昵称、简介、头像和装扮合并成一次保存，保存后留在页面', async () => {
    const { host, name, bio, bar, click, pick, type, onSaved, onClose } = await mount();
    expect(bar()).toBeNull();
    await type(name(), '新名字');
    expect(name().value).toBe('新名字');
    expect(bar()!.textContent).toContain('修改了昵称');
    await type(bio(), '新的简介');
    await click('山野向导狐');
    await click('背景');
    await pick('落日海岸');
    expect(host.querySelector('.editor-stage [data-background="background_coast"]')).not.toBeNull();
    expect(bar()!.textContent).toContain('修改了昵称、简介、头像、背景');
    expect(actions.update).not.toHaveBeenCalled();
    await click('保存');
    expect(actions.update.mock.calls.map(([input]) => input)).toEqual([
      { id: 'profile-test', alias: '新名字' },
      { id: 'profile-test', headPicture: 'new-fox-avatar' },
    ]);
    expect(actions.saveCommunity).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ bio: '新的简介', baseRevision: 1, featuredAchievementKeys: ['a'] }),
    );
    expect(actions.equipBackground).toHaveBeenCalledExactlyOnceWith('background_coast');
    expect(user.alias).toBe('新名字');
    expect(bar()).toBeNull();
    expect(actions.success).toHaveBeenCalledOnce();
    expect(actions.loadTasks).toHaveBeenCalledWith(true);
    expect(onSaved).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('昵称按字数限制为 20 个字，表情不会被截成半个；清空后不能保存', async () => {
    const { name, bar, find, type } = await mount();
    await type(name(), '😀'.repeat(21));
    expect(name().value).toBe('😀'.repeat(20));
    await type(name(), '   ');
    expect(bar()!.textContent).toContain('昵称不能为空');
    expect(find('保存')!.disabled).toBe(true);
  });

  it('一项失败时说明哪一项没保存，重试只写失败的那项', async () => {
    const { name, bar, click, pick, type } = await mount();
    await type(name(), '新名字');
    await click('头像框');
    await pick('月白');
    actions.equipFrame.mockResolvedValueOnce({ status: 200, data: { ok: false } });
    await click('保存');
    expect(bar()!.textContent).toContain('头像框没有保存上');
    expect(bar()!.textContent).toContain('其他修改已经保存');
    expect(actions.success).not.toHaveBeenCalled();
    await click('重试');
    expect(actions.update).toHaveBeenCalledOnce();
    expect(actions.equipFrame).toHaveBeenCalledTimes(2);
    expect(bar()).toBeNull();
  });

  it('还原会放弃全部未保存的修改', async () => {
    const { host, name, bio, bar, click, pick, type } = await mount();
    await type(name(), '新名字');
    await type(bio(), '新的简介');
    await click('头像框');
    await pick('不佩戴');
    await click('还原');
    expect([name().value, bio().value]).toEqual(['山间拾光', '原有简介']);
    expect(host.querySelector('.editor-stage [data-frame="frame_mint"]')).not.toBeNull();
    expect(bar()).toBeNull();
  });

  it('简介在别处改过时保留两份内容，由用户选择后按新版本保存', async () => {
    const { bio, bar, click, type } = await mount();
    await type(bio(), '我写的简介');
    actions.saveCommunity.mockRejectedValueOnce(conflict);
    actions.loadCommunity.mockImplementationOnce(async () => {
      ownProfile.value = { ...ownProfile.value, revision: 5, bio: '另一台设备的简介' };
      return ownProfile.value;
    });
    await click('保存');
    expect(bar()!.textContent).toContain('最新：另一台设备的简介');
    expect(bio().value).toBe('我写的简介');
    await click('保留我写的');
    await click('保存');
    expect(actions.saveCommunity).toHaveBeenLastCalledWith(
      expect.objectContaining({ bio: '我写的简介', baseRevision: 5 }),
    );
    expect(bar()).toBeNull();
  });

  it('冲突后读取失败可以重试，选用最新内容时不再写入', async () => {
    const { bio, bar, click, type } = await mount();
    await type(bio(), '我写的简介');
    actions.saveCommunity.mockRejectedValueOnce(conflict);
    actions.loadCommunity.mockImplementationOnce(async () => {
      ownError.value = true;
      throw new Error('offline');
    });
    await click('保存');
    expect(bio().value).toBe('我写的简介');
    actions.loadCommunity.mockImplementationOnce(async () => {
      ownError.value = false;
      ownProfile.value = { ...ownProfile.value, revision: 3, bio: '新版本' };
      return ownProfile.value;
    });
    await click('重试');
    await click('用最新的');
    expect(bio().value).toBe('新版本');
    expect(bar()).toBeNull();
    expect(actions.saveCommunity).toHaveBeenCalledOnce();
  });

  it('保存途中切换账号，不把旧账号的内容写给新账号', async () => {
    const { name, bio, click, type, onSaved, onClose } = await mount();
    await type(name(), '旧账号昵称');
    await type(bio(), '旧账号简介');
    const pending = deferred<{ status: number }>();
    actions.update.mockReturnValueOnce(pending.promise);
    await click('保存');
    Object.assign(user, { id: 'new-owner', alias: '新账号' });
    pending.resolve({ status: 200 });
    await flush();
    expect(user.alias).toBe('新账号');
    expect(actions.saveCommunity).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('关闭页面后忽略迟到的保存结果', async () => {
    const { name, click, type, onSaved } = await mount();
    await type(name(), '已离开');
    const pending = deferred<{ status: number }>();
    actions.update.mockReturnValueOnce(pending.promise);
    await click('保存');
    cleanup?.();
    cleanup = undefined;
    pending.resolve({ status: 200 });
    await flush();
    expect(onSaved).not.toHaveBeenCalled();
    expect(actions.success).not.toHaveBeenCalled();
  });
});

describe('编辑资料：装扮的获取', () => {
  it('试穿积分装扮不算修改；确认后只兑换一次并直接使用', async () => {
    const { host, instance, bar, click, pick, onClose, onSaved } = await mount('background');
    await pick('晴空来信');
    expect(host.querySelector('.editor-stage [data-background="background_sky"]')).not.toBeNull();
    expect(bar()!.textContent).toContain('兑换后永久拥有');
    instance.requestClose();
    expect(onClose).toHaveBeenCalledOnce();
    expect(actions.alert).not.toHaveBeenCalled();

    await click('800兑换并使用');
    expect(actions.buy).not.toHaveBeenCalled();
    actions.buy.mockImplementationOnce(async () => ({ status: 200, data: { ok: true } }));
    const { content, onOk } = actions.alert.mock.calls[0][0];
    expect(content).toContain('剩余 200 积分');
    await onOk();
    await flush();
    expect(actions.buy).toHaveBeenCalledExactlyOnceWith('background_sky', { economyVersion: 'v1', expectedCost: 800 });
    expect(actions.equipBackground).toHaveBeenCalledExactlyOnceWith('background_sky');
    expect(onSaved).toHaveBeenCalledOnce();
    expect(bar()).toBeNull();
  });

  it('兑换成功但没用上时改为保存，不会再扣一次积分', async () => {
    const { bar, click, pick } = await mount('background');
    await pick('晴空来信');
    await click('800兑换并使用');
    actions.buy.mockResolvedValueOnce({ status: 200, data: { ok: true } });
    actions.equipBackground.mockResolvedValueOnce({ status: 500 });
    await actions.alert.mock.calls[0][0].onOk();
    await flush();
    expect(actions.warning).toHaveBeenCalledOnce();
    expect(bar()!.textContent).toContain('背景换成「晴空来信」');
    await click('保存');
    expect(actions.buy).toHaveBeenCalledOnce();
    expect(bar()).toBeNull();
  });

  it('确认期间换了选择就不兑换；价格已变时不扣积分', async () => {
    const { click, pick } = await mount('background');
    await pick('晴空来信');
    await click('800兑换并使用');
    await pick('默认背景');
    await actions.alert.mock.calls[0][0].onOk();
    expect(actions.buy).not.toHaveBeenCalled();
    await pick('晴空来信');
    await click('800兑换并使用');
    actions.buy.mockResolvedValueOnce({ status: 409, data: { refresh: true } });
    await actions.alert.mock.calls[1][0].onOk();
    await flush();
    expect(actions.warning).toHaveBeenCalledOnce();
    expect(actions.equipBackground).not.toHaveBeenCalled();
  });

  it.each([
    ['background', '灵感之泉', '还差 500 积分', '去赚积分', '/growth?section=tasks'],
    ['background', '金舟渡月', '开通永久会员即可使用', '查看会员', '/membership'],
    ['frame', '金舟渡月', '开通永久会员即可使用', '查看会员', '/membership'],
    ['frame', '星河', 'Lv.9 可兑换，现在 Lv.7', '去升级', '/growth'],
  ] as const)('%s「%s」说明还缺什么，并给出去处', async (tab, name, hint, action, path) => {
    const { bar, click, pick, find, onNavigate } = await mount(tab);
    await pick(name);
    expect(bar()!.textContent).toContain(hint);
    expect(find('保存')).toBeUndefined();
    await click(action);
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith(path);
  });

  it('「凌云之巅」只看成就、不看会员；达成后领取并使用，也能换回默认', async () => {
    shop.value.memberActive = true;
    const achievement = { key: 'rank_streak', bubbleId: SUMMIT_CHAT_BUBBLE_ID, cur: 1, target: 4, claimable: false };
    dashboard.value = { achievements: [achievement] };
    const { bar, click, pick } = await mount('bubble');
    await pick('凌云之巅');
    expect(bar()!.textContent).toContain('已完成 1/4');
    dashboard.value = { achievements: [{ ...achievement, cur: 4, claimable: true }] };
    await flush();
    actions.claim.mockResolvedValueOnce({ status: 200, data: { ok: true } });
    await click('领取并使用');
    expect(actions.claim).toHaveBeenCalledExactlyOnceWith('rank_streak');
    expect(actions.equipBubble).toHaveBeenLastCalledWith(SUMMIT_CHAT_BUBBLE_ID);
    await pick('默认气泡');
    await click('保存');
    expect(actions.equipBubble).toHaveBeenLastCalledWith(null);
  });

  it('会员气泡只有会员能用', async () => {
    const { bar, find, click, pick } = await mount('bubble');
    await pick('金舟渡月');
    expect(find('查看会员')).toBeDefined();
    shop.value.memberActive = true;
    await flush();
    expect(bar()!.textContent).toContain('聊天气泡换成「金舟渡月」');
    await click('保存');
    expect(actions.equipBubble).toHaveBeenCalledExactlyOnceWith(MEMBER_CHAT_BUBBLE_ID);
  });

  it('装扮加载失败时可重试，昵称和头像仍能修改', async () => {
    shop.value = null;
    shopError.value = true;
    const { host, name, bar, click, type } = await mount('frame');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('装扮没有加载出来');
    actions.loadShop.mockClear();
    await click('重新加载');
    expect(actions.loadShop).toHaveBeenCalledOnce();
    await type(name(), '新名字');
    expect(bar()!.textContent).toContain('修改了昵称');
  });
});

describe('编辑资料：离开与权限', () => {
  it('有未保存修改时，关闭和跳转都先确认', async () => {
    const { instance, name, click, type, onClose, onNavigate } = await mount();
    await type(name(), '新名字');
    const onStay = vi.fn();
    instance.requestClose(onStay);
    await click('账号与安全');
    expect(onClose).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
    const [close, leave] = actions.alert.mock.calls.map(([options]) => options);
    expect(close.content).toContain('昵称还没保存');
    close.onCancel();
    expect(onStay).toHaveBeenCalledOnce();
    leave.onOk();
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith('/settings?section=account');
    close.onOk();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('游客不带入示例账号的装扮，只提供登录入口', async () => {
    Object.assign(user, { id: 'visitor', role: 'visitor', alias: '' });
    const { host, name, bio, find, click } = await mount('frame');
    expect(name().disabled).toBe(true);
    expect(bio()).toBeNull();
    expect(host.querySelector('.editor-stage [data-frame]')).toBeNull();
    expect(host.querySelector<HTMLButtonElement>('.appearance-option')!.disabled).toBe(true);
    expect(find('账号与安全')).toBeUndefined();
    await click('登录/注册');
    expect(bookmark.isShowLogin).toBe(true);
    expect(actions.loadCommunity).not.toHaveBeenCalled();
  });

  it('管理员代看时只读', async () => {
    user.adminContext = { subjectUserId: 'someone' };
    const { name, bar, option } = await mount('frame');
    expect(name().disabled).toBe(true);
    expect(option('月白')!.disabled).toBe(true);
    expect(bar()!.querySelector('button')).toBeNull();
  });
});
