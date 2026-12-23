import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { installRoutePending } from '@/utils/routePending';
import { resolveTagSpaceEntryId } from '@/utils/tagSpaceNavigation';
import manageRouter, { resolveBookmarkManagementEntry } from './manage';

vi.mock('@/utils/tagSpaceNavigation', () => ({
  resolveTagSpaceEntryId: vi.fn(),
}));

describe('书签管理兼容入口', () => {
  it('桌面端在路由提交前进入书签页管理模式并保留查询参数', () => {
    expect(resolveBookmarkManagementEntry({ query: { snapshot: 'bookmark-1' } }, 1440)).toEqual({
      name: 'home',
      query: { snapshot: 'bookmark-1', mode: 'manage' },
    });
  });

  it('移动端继续使用原书签管理页面', () => {
    expect(resolveBookmarkManagementEntry({ query: {} }, 390)).toBe(true);
  });

  it('平板继续使用原独立管理页，只在真正桌面合并浏览与管理', () => {
    expect(resolveBookmarkManagementEntry({ query: {} }, 1024)).toBe(true);
    expect(resolveBookmarkManagementEntry({ query: {} }, 1280, true)).toBe(true);
    expect(resolveBookmarkManagementEntry({ query: {} }, 1280, false)).toEqual({
      name: 'home',
      query: { mode: 'manage' },
    });
  });

  it('兼容守卫只挂在书签管理路由，不影响书签编辑页', () => {
    const bookmarkManagement = manageRouter.children?.find((route) => route.name === 'bookmarkMg');
    const bookmarkEditor = manageRouter.children?.find((route) => route.name === 'bookmarkEditMg');

    expect(typeof bookmarkManagement?.beforeEnter).toBe('function');
    expect(bookmarkEditor?.beforeEnter).toBeUndefined();
  });
});

describe('标签入口', () => {
  afterEach(() => vi.mocked(resolveTagSpaceEntryId).mockReset());

  const page = { render: () => null };

  async function setup(from = '/') {
    let resolveEntry!: (id: string) => void;
    vi.mocked(resolveTagSpaceEntryId).mockReturnValue(new Promise((resolve) => (resolveEntry = resolve)));
    const tagEntry = manageRouter.children!.find((route) => route.name === 'tagMg')!;
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'home', component: page },
        { path: '/inbox', name: 'inbox', component: page },
        { path: '/tag/:id', name: 'tagDetail', component: page },
        { ...tagEntry, path: '/manage/tagMg', component: page },
      ],
    });
    installRoutePending(router);
    await router.push('/');
    if (from !== '/') await router.push(from);
    const navigation = router.push('/manage/tagMg');
    await vi.waitFor(() => expect(resolveTagSpaceEntryId).toHaveBeenCalled());
    const finish = async () => {
      resolveEntry('tag-1');
      await navigation;
    };
    return { router, finish };
  }

  it('查到标签后直接进入该标签', async () => {
    const { router, finish } = await setup();
    await finish();
    expect(router.currentRoute.value.fullPath).toBe('/tag/tag-1');
  });

  it('从标签后退会回到来源页', async () => {
    const { router, finish } = await setup('/inbox');
    await finish();
    router.back();
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('inbox'));
  });

  it('等待时改去别的页面，晚到的标签不会把人拉回来', async () => {
    const { router, finish } = await setup();
    await router.push('/inbox');
    await finish();
    expect(router.currentRoute.value.name).toBe('inbox');
  });

  it('等待时点回当前页，晚到的标签不会再跳走', async () => {
    const { router, finish } = await setup();
    await router.push('/');
    await finish();
    expect(router.currentRoute.value.name).toBe('home');
  });

  it('等待时再次点标签，仍会进入标签', async () => {
    const { router, finish } = await setup();
    const again = router.push('/manage/tagMg');
    await finish();
    await again;
    expect(router.currentRoute.value.fullPath).toBe('/tag/tag-1');
  });
});
