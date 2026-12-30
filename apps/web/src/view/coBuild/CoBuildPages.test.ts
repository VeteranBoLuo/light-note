import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createRouter, createWebHistory, RouterView } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import zh from '@/i18n/locales/zh-CN';
import type { FeatureBoardItem, FeatureRequestDetail, FeatureRequestItem } from '@/api/featureRequestApi';

const mocks = vi.hoisted(() => ({
  board: vi.fn(),
  mine: vi.fn(),
  admin: vi.fn(),
  detail: vi.fn(),
  vote: vi.fn(),
  progress: vi.fn(),
  review: vi.fn(),
  merge: vi.fn(),
  addition: vi.fn(),
  scene: vi.fn(),
  deleteUpdate: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  confirm: vi.fn(),
  auth: vi.fn(),
  contact: vi.fn(),
}));
vi.mock('@/store', async () => {
  const { reactive } = await import('vue');
  const user = reactive({ id: '', role: 'user', headPicture: '' });
  const bookmark = reactive({ isMobile: false, isDesktop: true, isTablet: false, openAuthModal: mocks.auth });
  return { useUserStore: () => user, bookmarkStore: () => bookmark };
});
vi.mock('@/api/featureRequestApi', () => ({
  getFeatureRequestBoard: mocks.board,
  listMyFeatureRequests: mocks.mine,
  listAdminFeatureRequests: mocks.admin,
  getFeatureRequestDetail: mocks.detail,
  toggleFeatureRequestVote: mocks.vote,
  updateFeatureRequestProgress: mocks.progress,
  reviewFeatureRequest: mocks.review,
  mergeFeatureRequest: mocks.merge,
  addFeatureRequestUpdate: mocks.addition,
  addFeatureSceneNote: mocks.scene,
  deleteFeatureRequestUpdate: mocks.deleteUpdate,
}));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@/api/communityDirectApi', () => ({ getDirectContact: mocks.contact }));
vi.mock('@/composables/useCommunityChatUnread', () => ({
  useCommunityChatUnread: () => ({ restoreDirectConversationOnOpen: vi.fn() }),
}));
vi.mock('@/composables/useMobileTopBar', () => ({ useMobileTopBar: vi.fn() }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: mocks.success, error: mocks.error },
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: mocks.confirm } }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<i />' } }));
vi.mock('./FeatureRequestFormModal.vue', () => ({
  default: {
    props: ['visible', 'mode'],
    emits: ['saved', 'update:visible'],
    template:
      '<div v-if="visible" class="form-stub" :data-mode="mode"><button @click="$emit(\'saved\')">模拟保存</button></div>',
  },
}));
vi.mock('@/components/base/BasicComponents/BActionMenu.vue', () => ({
  default: {
    props: ['items', 'disabled'],
    emits: ['select'],
    template:
      '<div><slot/><button v-for="item in items" :key="item.key" :disabled="disabled" @click="$emit(\'select\', item.key)">{{ item.label }}</button></div>',
  },
}));

import CoBuildDetail from './CoBuildDetail.vue';
import CoBuildPage from './CoBuildPage.vue';
import { bookmarkStore, useUserStore } from '@/store';

const ok = (data: unknown = {}) => ({ status: 200, data });
const row = (id: string, input: Partial<FeatureBoardItem> = {}): FeatureBoardItem => ({
  id,
  title: `建议${id}`,
  content: `建议${id}的正文`,
  category: 'note',
  sourceType: 'user',
  progressStatus: 'evaluating',
  voteCount: 3,
  viewerIsOwner: 0,
  viewerVoted: 0,
  releasedAt: null,
  ...input,
});
const board = (...items: FeatureBoardItem[]) => ok({ items });
const request = (id: string, input: Partial<FeatureRequestItem> = {}) => ({
  ...entry(id),
  moderationStatus: 'pending_review',
  ...input,
});
function entry(id: string, input: Partial<FeatureRequestDetail> = {}): FeatureRequestDetail {
  return {
    id,
    title: `建议${id}`,
    content: `建议${id}的完整正文`,
    category: 'note',
    sourceType: 'user',
    showIdentity: false,
    moderationStatus: 'published',
    progressStatus: 'evaluating',
    voteCount: 3,
    createTime: '2026-11-02 10:00:00',
    updateTime: '2026-12-08 10:00:00',
    viewerIsOwner: false,
    viewerVoted: false,
    updates: [],
    sceneNotes: [],
    ...input,
  };
}
function rejection(status: number, message = '服务端说明') {
  const config = {} as InternalAxiosRequestConfig;
  const response = { status, data: {}, statusText: '', headers: {}, config } as AxiosResponse;
  return new AxiosError(message, undefined, config, null, response);
}
function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((done) => (resolve = done));
  return { promise, resolve };
}
async function settle() {
  for (let index = 0; index < 8; index++) {
    await Promise.resolve();
    await nextTick();
  }
}

let cleanup: (() => void) | undefined;
async function mount(path = '/co-build', from = '/home') {
  window.history.replaceState(null, '', '/');
  const host = document.createElement('div');
  document.body.append(host);
  const blank = { render: () => h('div') };
  const router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/co-build', component: CoBuildPage },
      { path: '/co-build/:id', component: CoBuildDetail },
      { path: '/:rest(.*)*', component: blank },
    ],
  });
  await router.push(from);
  await router.push(path);
  const app = createApp({ render: () => h(RouterView) });
  app.use(router);
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.directive('auto-scrollbar', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    router.options.history.destroy();
  };
  await settle();
  return { host, router, path: () => router.currentRoute.value.fullPath };
}
const find = <T extends HTMLElement = HTMLElement>(host: HTMLElement, selector: string, text: string) =>
  [...host.querySelectorAll<T>(selector)].find((item) => item.textContent?.trim().startsWith(text));
function button(host: HTMLElement, text: string) {
  const match = find<HTMLButtonElement>(host, 'button', text);
  expect(match, `按钮 ${text}`).toBeDefined();
  return match!;
}
const voteButton = (host: HTMLElement, title = '建议a') =>
  host.querySelector<HTMLButtonElement>(`button[aria-pressed][aria-label*="「${title}」"]`)!;
const textarea = (host: HTMLElement) => host.querySelector<HTMLTextAreaElement>('textarea')!;
async function type(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}
async function search(host: HTMLElement, keyword: string) {
  await type(host.querySelector<HTMLInputElement>('input[inputmode="search"]')!, keyword);
  await vi.advanceTimersByTimeAsync(300);
  await settle();
}
function act(role: 'visitor' | 'user' | 'root') {
  Object.assign(useUserStore(), { role });
}

let account = 0;
beforeEach(() => {
  vi.resetAllMocks();
  // 列表状态按账号保存在页面之外，每个用例换一个账号。
  Object.assign(useUserStore(), { id: `account-${++account}`, role: 'user' });
  Object.assign(bookmarkStore(), { isMobile: false, isDesktop: true, isTablet: false });
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn() as typeof Element.prototype.scrollTo;
  mocks.board.mockResolvedValue(board(row('a')));
  mocks.mine.mockResolvedValue(ok({ items: [], total: 0 }));
  mocks.admin.mockResolvedValue(ok({ items: [], total: 0, counts: { pending: 0, public: 0, closed: 0 } }));
  mocks.detail.mockImplementation((id: string) => Promise.resolve(ok(entry(id))));
  mocks.vote.mockResolvedValue(ok({ voted: true, voteCount: 4 }));
  mocks.contact.mockResolvedValue(ok({ userPublicId: 'developer' }));
  for (const mock of [mocks.progress, mocks.review, mocks.merge, mocks.addition, mocks.scene, mocks.deleteUpdate])
    mock.mockResolvedValue(ok());
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('共建首页', () => {
  it('没有支持记录显示 0，支持后刷新计数，快速切回时忽略迟到的列表', async () => {
    const mine = ok({ items: [request('mine')], total: 1, counts: { mine: 1, supported: 0 } });
    mocks.mine.mockResolvedValueOnce(mine);
    const { host } = await mount();
    const supported = find(host, '[role="tab"]', '我支持的')!;
    expect(supported.textContent).toContain('0');
    voteButton(host).click();
    await settle();
    expect(supported.textContent).toContain('1');
    const delayed = deferred();
    mocks.mine
      .mockReturnValueOnce(delayed.promise)
      .mockResolvedValueOnce(ok({ items: [request('mine')], total: 1, counts: { mine: 1, supported: 1 } }));
    supported.click();
    await settle();
    expect(mocks.mine).toHaveBeenLastCalledWith({ scope: 'supported', currentPage: 1, pageSize: 40 });
    find(host, '[role="tab"]', '我提出的')!.click();
    await settle();
    delayed.resolve(ok({ items: [request('late')], total: 1, counts: { mine: 0, supported: 1 } }));
    await settle();
    expect(host.querySelector('.co-build-request')?.textContent).toContain('建议mine');
    expect(find(host, '[role="tab"]', '我提出的')?.textContent).toContain('1');
  });

  it('联系开发者直接打开对应私聊，重复点击只查询一次', async () => {
    const pending = deferred();
    mocks.contact.mockReturnValueOnce(pending.promise);
    const { host, path } = await mount();
    const contact = button(host, '想直接聊聊');
    contact.click();
    contact.click();
    await settle();
    expect(mocks.contact).toHaveBeenCalledTimes(1);
    pending.resolve(ok({ userPublicId: 'developer' }));
    await vi.waitFor(() => expect(path()).toBe('/community/chat?peer=developer&from=co-build'));
  });

  it('联系失败后可以重试，访客先登录', async () => {
    mocks.contact.mockRejectedValueOnce(new Error('offline'));
    const { host, path } = await mount();
    button(host, '想直接聊聊').click();
    await settle();
    expect(mocks.error).toHaveBeenCalledOnce();
    expect(button(host, '想直接聊聊').disabled).toBe(false);
    expect(path()).toBe('/co-build');
    act('visitor');
    await settle();
    button(host, '想直接聊聊').click();
    expect(mocks.auth).toHaveBeenCalledWith('登录', 'co_build');
    expect(mocks.contact).toHaveBeenCalledTimes(1);
  });

  it('还没做的在前，已上线只列标题，较早的和暂不考虑先收起', async () => {
    const done = Array.from({ length: 10 }, (_, index) =>
      row(`r${index}`, { progressStatus: 'released', content: null, releasedAt: `2026-12-${20 - index} 10:00:00` }),
    );
    mocks.board.mockResolvedValue(board(row('a'), ...done, row('no', { progressStatus: 'declined', content: null })));
    const { host } = await mount();
    expect(host.querySelectorAll('article')).toHaveLength(1);
    expect(host.querySelectorAll('button[aria-pressed]')).toHaveLength(1);
    const earlier = button(host, '更早的 2 项');
    expect(earlier.getAttribute('aria-expanded')).toBe('false');
    earlier.click();
    await settle();
    expect(button(host, '收起').getAttribute('aria-expanded')).toBe('true');
    expect(button(host, '暂不考虑 1 项').getAttribute('aria-expanded')).toBe('false');
  });

  it('投票立即更新，不打开详情，重复点击只提交一次', async () => {
    const pending = deferred();
    mocks.vote.mockReturnValueOnce(pending.promise);
    const { host, path } = await mount();
    voteButton(host).click();
    voteButton(host).click();
    await settle();
    expect(mocks.vote).toHaveBeenCalledTimes(1);
    expect(voteButton(host).getAttribute('aria-pressed')).toBe('true');
    expect(path()).toBe('/co-build');
    pending.resolve(ok({ voted: true, voteCount: 9 }));
    await settle();
    expect(voteButton(host).textContent).toContain('9');
    find<HTMLAnchorElement>(host, 'article a', '建议a')!.click();
    await vi.waitFor(() => expect(path()).toBe('/co-build/a'));
  });

  it('投票失败时还原；已经有结果的建议说明原因并取回最新状态', async () => {
    const { host } = await mount();
    mocks.vote.mockRejectedValueOnce(new Error('offline'));
    voteButton(host).click();
    await settle();
    expect(voteButton(host).getAttribute('aria-pressed')).toBe('false');
    expect(voteButton(host).textContent).toContain('3');
    expect(mocks.error).not.toHaveBeenCalled();
    mocks.vote.mockRejectedValueOnce(rejection(409, '这条建议已经上线，不再投票'));
    mocks.board.mockResolvedValue(board(row('a', { progressStatus: 'released', releasedAt: '2026-12-20 10:00:00' })));
    voteButton(host).click();
    await settle();
    expect(mocks.error).toHaveBeenCalledWith('这条建议已经上线，不再投票');
    expect(host.querySelector('button[aria-pressed]')).toBeNull();
  });

  it('投票时正在读取的旧结果不能盖掉这次投票', async () => {
    vi.useFakeTimers();
    const { host } = await mount();
    const stale = deferred();
    mocks.board.mockReturnValueOnce(stale.promise);
    await search(host, '建议');
    mocks.board.mockResolvedValue(board(row('a', { viewerVoted: 1, voteCount: 4 })));
    voteButton(host).click();
    await settle();
    stale.resolve(board(row('a')));
    await settle();
    expect(voteButton(host).getAttribute('aria-pressed')).toBe('true');
    expect(voteButton(host).textContent).toContain('4');
  });

  it('只显示最后一次搜索的结果，清空后立即回到完整看板', async () => {
    vi.useFakeTimers();
    const { host } = await mount();
    const old = deferred();
    mocks.board.mockReturnValueOnce(old.promise);
    await search(host, '旧');
    expect(host.textContent).toContain('建议a');
    mocks.board.mockResolvedValueOnce(board(row('new')));
    await search(host, '新');
    expect(mocks.board).toHaveBeenLastCalledWith('新');
    old.resolve(board(row('old')));
    await settle();
    expect(host.textContent).toContain('建议new');
    expect(host.textContent).not.toContain('建议old');
    mocks.board.mockResolvedValueOnce(board());
    await search(host, '没有');
    expect(host.textContent).toContain('没有找到相关建议');
    await search(host, '');
    expect(host.textContent).toContain('建议a');
    expect(host.textContent).toContain('接下来做什么');
  });

  it('空看板和读取失败分开显示，刷新失败时保留原来的内容', async () => {
    mocks.board.mockResolvedValueOnce({ status: 500 }).mockResolvedValueOnce(board());
    const { host } = await mount();
    expect(host.textContent).toContain('建议没有加载出来');
    expect(host.textContent).not.toContain('还没有公开的建议');
    button(host, '重新加载').click();
    await settle();
    expect(host.textContent).toContain('还没有公开的建议');
    expect(host.textContent).not.toContain('建议没有加载出来');

    cleanup!();
    Object.assign(useUserStore(), { id: `account-${++account}` });
    const next = await mount();
    mocks.board.mockRejectedValueOnce(new Error('offline'));
    button(next.host, '提建议').click();
    await settle();
    button(next.host, '模拟保存').click();
    await settle();
    expect(next.host.textContent).toContain('建议没有加载出来');
    expect(next.host.textContent).toContain('建议a');
  });

  it('访客投票和提建议先登录，登录后回到当前页', async () => {
    act('visitor');
    const { host } = await mount();
    voteButton(host).click();
    expect(mocks.auth).toHaveBeenCalledWith('登录', 'co_build_vote', '/co-build');
    button(host, '登录或注册').click();
    expect(mocks.auth).toHaveBeenLastCalledWith('登录', 'co_build', '/co-build');
    expect(mocks.vote).not.toHaveBeenCalled();
    expect(mocks.mine).not.toHaveBeenCalled();
  });

  it('身份降级后立即移除管理入口和未公开内容，迟到的结果也不显示', async () => {
    act('root');
    mocks.admin.mockResolvedValue(ok({ items: [request('private')], total: 1 }));
    const { host, router } = await mount();
    expect(host.textContent).toContain('建议private');
    const late = deferred();
    mocks.admin.mockReturnValue(late.promise);
    await router.push('/co-build?view=all');
    await settle();
    Object.assign(useUserStore(), { id: '', role: 'visitor' });
    await settle();
    late.resolve(ok({ items: [request('private')], total: 1 }));
    await settle();
    expect(host.textContent).not.toContain('建议private');
    expect(host.textContent).not.toContain('全部建议');
    expect(host.textContent).not.toContain('发布规划');
    expect(host.textContent).toContain('接下来做什么');
  });

  it('从详情返回时保留搜索和投票结果，重新进入时从头开始', async () => {
    const { host, router, path } = await mount();
    mocks.board.mockResolvedValue(board(row('b')));
    await type(host.querySelector<HTMLInputElement>('input[inputmode="search"]')!, '标签');
    await vi.waitFor(() => expect(host.textContent).toContain('搜索结果'));
    find<HTMLAnchorElement>(host, 'article a', '建议b')!.click();
    await vi.waitFor(() => expect(path()).toBe('/co-build/b'));
    await settle();
    mocks.board.mockResolvedValue(board(row('b', { viewerVoted: 1, voteCount: 4 })));
    voteButton(host, '建议b').click();
    await settle();
    button(host, '共建轻笺').click();
    await vi.waitFor(() => expect(path()).toBe('/co-build'));
    await settle();
    expect(host.querySelector<HTMLInputElement>('input[inputmode="search"]')!.value).toBe('标签');
    expect(voteButton(host, '建议b').getAttribute('aria-pressed')).toBe('true');
    await router.push('/home');
    await router.push('/co-build');
    await settle();
    expect(host.querySelector<HTMLInputElement>('input[inputmode="search"]')!.value).toBe('');
    expect(host.textContent).toContain('接下来做什么');
  });

  it('手机上「我的建议」单独一页，提交后带过去；普通用户打不开管理页', async () => {
    Object.assign(bookmarkStore(), { isMobile: true, isDesktop: false });
    const { host, router, path } = await mount();
    expect(mocks.mine).not.toHaveBeenCalled();
    button(host, '提建议').click();
    await settle();
    expect(host.querySelector<HTMLElement>('.form-stub')?.dataset.mode).toBe('user');
    mocks.mine.mockResolvedValue(ok({ items: [request('mine')], total: 1 }));
    button(host, '模拟保存').click();
    await vi.waitFor(() => expect(path()).toBe('/co-build?view=mine'));
    await settle();
    expect(host.textContent).toContain('建议mine');
    expect(host.textContent).toContain('等待审核');
    await router.push('/co-build?view=all');
    await settle();
    expect(host.textContent).toContain('接下来做什么');
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it('全部建议先看待审核，没有时直接看已公开', async () => {
    act('root');
    const { host } = await mount('/co-build?view=all');
    expect(mocks.admin).toHaveBeenLastCalledWith(
      expect.objectContaining({ filters: { group: 'public', keyword: '' } }),
    );
    find(host, '[role="tab"]', '未公开与隐藏')!.click();
    await settle();
    expect(mocks.admin).toHaveBeenLastCalledWith(
      expect.objectContaining({ currentPage: 1, filters: { group: 'closed', keyword: '' } }),
    );
    expect(host.textContent).toContain('这里还没有建议');
  });
});

describe('建议详情', () => {
  it('开发者选好进度、答复和链接后一次保存，失败时保留草稿', async () => {
    act('root');
    mocks.detail.mockImplementation((id: string) => Promise.resolve(ok({ ...entry(id), followerCount: 12 })));
    const { host } = await mount('/co-build/a');
    expect(button(host, '保存').disabled).toBe(true);
    find(host, '[role="radio"]', '已上线')!.click();
    await settle();
    await type(textarea(host), '可以搜到了');
    expect(host.textContent).toContain('会通知 12 人');
    expect(mocks.progress).not.toHaveBeenCalled();
    mocks.progress.mockRejectedValueOnce(rejection(409, '建议已被处理'));
    button(host, '保存').click();
    await settle();
    expect(mocks.error).toHaveBeenCalledWith('建议已被处理');
    expect(textarea(host).value).toBe('可以搜到了');
    button(host, '保存').click();
    await settle();
    expect(mocks.progress).toHaveBeenLastCalledWith('a', {
      progressStatus: 'released',
      reply: '可以搜到了',
      releaseUrl: '/updateLogs',
    });
    expect(textarea(host).value).toBe('');
    expect(mocks.detail).toHaveBeenCalledTimes(2);
  });

  it('投票和开发者保存互斥，完成后都恢复可用', async () => {
    act('root');
    const { host } = await mount('/co-build/a');
    await type(textarea(host), '答复');
    const voting = deferred();
    mocks.vote.mockReturnValueOnce(voting.promise);
    voteButton(host).click();
    await settle();
    expect(button(host, '保存').disabled).toBe(true);
    voting.resolve(ok({ voted: true, voteCount: 4 }));
    await settle();
    expect(button(host, '保存').disabled).toBe(false);
    const saving = deferred();
    mocks.progress.mockReturnValueOnce(saving.promise);
    button(host, '保存').click();
    await settle();
    voteButton(host).click();
    await settle();
    expect(mocks.vote).toHaveBeenCalledTimes(1);
    saving.resolve(ok());
    await settle();
    voteButton(host).click();
    expect(mocks.vote).toHaveBeenCalledTimes(2);
  });

  it('提出者在审核前和公开后都能补充说明，有结果后不再提供', async () => {
    mocks.detail.mockImplementation((id: string) => {
      const states: Record<string, Partial<FeatureRequestDetail>> = {
        a: { moderationStatus: 'pending_review' },
        b: { moderationStatus: 'merged', mergedTo: { id: 'c', title: '建议c' } },
        c: { progressStatus: 'released' },
      };
      return Promise.resolve(ok(entry(id, { viewerIsOwner: true, ...states[id] })));
    });
    const { host, router, path } = await mount('/co-build/a');
    expect(host.querySelector('button[aria-pressed]')).toBeNull();
    expect(host.textContent).toContain('审核前仅你和开发者可见，通过后随建议公开');
    await type(textarea(host), '这是补充后的场景');
    button(host, '发送').click();
    await settle();
    expect(mocks.addition).toHaveBeenCalledWith('a', '这是补充后的场景');
    expect(textarea(host).value).toBe('');
    await router.push('/co-build/d');
    await settle();
    expect(host.textContent).toContain('会公开显示在这条建议下');
    // 提出者没有投票也会收到进展，不再说「支持后」。
    expect(host.querySelector('.co-build-band__support')!.textContent).toContain('有进展会通知你');
    await router.push('/co-build/b');
    await settle();
    expect(host.querySelector('textarea')).toBeNull();
    button(host, '去看看').click();
    await vi.waitFor(() => expect(path()).toBe('/co-build/c'));
    await settle();
    expect(host.querySelector('textarea')).toBeNull();
  });

  it('其他人写自己的场景，发送失败时保留内容；访客看不到输入框', async () => {
    const { host } = await mount('/co-build/a');
    expect(host.textContent).toContain('说说你的场景');
    await type(textarea(host), '通勤时用手机查');
    mocks.scene.mockRejectedValueOnce(rejection(409, '最多写 5 条'));
    button(host, '发送').click();
    await settle();
    expect(mocks.error).toHaveBeenCalledWith('最多写 5 条');
    expect(textarea(host).value).toBe('通勤时用手机查');
    mocks.detail.mockResolvedValueOnce(
      ok(entry('a', { sceneNotes: [{ id: 'n', content: '通勤时用手机查', createTime: '2026-12-20 10:00:00' }] })),
    );
    button(host, '发送').click();
    await settle();
    expect(mocks.scene).toHaveBeenLastCalledWith('a', '通勤时用手机查');
    expect(textarea(host).value).toBe('');
    expect(host.textContent).toContain('通勤时用手机查');
    act('visitor');
    await settle();
    expect(host.querySelector('textarea')).toBeNull();
  });

  it('切换建议时旧内容还在但不能操作，迟到的结果不覆盖新建议', async () => {
    const { host, router } = await mount('/co-build/a');
    const late = deferred();
    mocks.detail.mockImplementation((id: string) => (id === 'b' ? late.promise : Promise.resolve(ok(entry(id)))));
    await router.push('/co-build/b');
    await settle();
    expect(host.querySelector('h1')?.textContent).toBe('建议a');
    voteButton(host).click();
    expect(mocks.vote).not.toHaveBeenCalled();
    await router.push('/co-build/c');
    await settle();
    late.resolve(ok(entry('b')));
    await settle();
    expect(host.querySelector('h1')?.textContent).toBe('建议c');
  });

  it('合并确认只对打开确认时的建议生效', async () => {
    act('root');
    mocks.board.mockResolvedValue(board(row('a'), row('target')));
    const { host, router } = await mount('/co-build/a');
    button(host, '合并到另一条').click();
    await settle();
    expect(find(host, '[role="radio"]', '建议a')).toBeUndefined();
    find(host, '[role="radio"]', '建议target')!.click();
    await settle();
    button(host, '合并').click();
    const { onOk } = mocks.confirm.mock.calls[0][0];
    await router.push('/co-build/b');
    await settle();
    await onOk();
    expect(mocks.merge).not.toHaveBeenCalled();

    await router.push('/co-build/a');
    await settle();
    await onOk();
    await settle();
    expect(mocks.merge).toHaveBeenCalledWith('a', 'target');
  });

  it('开发者确认后才删除记录，删除后重新读取', async () => {
    act('root');
    mocks.detail.mockResolvedValue(
      ok(
        entry('a', {
          progressStatus: 'planned',
          updates: [
            {
              id: 's',
              type: 'status_change',
              toStatus: 'evaluating',
              actorType: 'developer',
              createTime: '2026-12-01',
            },
            { id: 'r', type: 'developer_reply', content: '写错了', actorType: 'developer', createTime: '2026-12-02' },
          ],
        }),
      ),
    );
    const { host } = await mount('/co-build/a');
    host.querySelector<HTMLButtonElement>('[aria-label="删除这条内容"]')!.click();
    expect(mocks.deleteUpdate).not.toHaveBeenCalled();
    await mocks.confirm.mock.calls[0][0].onOk();
    expect(mocks.deleteUpdate).toHaveBeenCalledWith('a', 'r');
    expect(mocks.detail).toHaveBeenCalledTimes(2);
    host.querySelector<HTMLButtonElement>('[aria-label="删除「评估中」这条记录"]')!.click();
    expect(mocks.confirm).toHaveBeenLastCalledWith(expect.objectContaining({ title: '删除「评估中」这条记录？' }));
  });

  it('临时失败时保留内容并可重试，不误报不存在', async () => {
    const { host } = await mount('/co-build/a');
    mocks.detail.mockRejectedValueOnce(new Error('offline'));
    await type(textarea(host), '补一个场景');
    button(host, '发送').click();
    await settle();
    expect(host.querySelector('h1')?.textContent).toBe('建议a');
    expect(host.textContent).toContain('建议没有加载出来');
    expect(host.textContent).not.toContain('这条建议不存在');
    button(host, '重新加载').click();
    await settle();
    expect(host.textContent).not.toContain('建议没有加载出来');
  });

  it('不存在或没有公开的建议给出说明，桌面从别处进来也能回到看板', async () => {
    mocks.detail.mockRejectedValue(rejection(404));
    const { host, path } = await mount('/co-build/gone', '/notifications');
    expect(host.textContent).toContain('这条建议不存在，或还没有公开');
    expect(host.querySelector('textarea')).toBeNull();
    button(host, '共建轻笺').click();
    await vi.waitFor(() => expect(path()).toBe('/co-build'));
    await settle();
    // 离开详情时不会再用空编号读取一次。
    expect(mocks.detail).toHaveBeenCalledTimes(1);
  });
});
