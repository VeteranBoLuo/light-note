import { RouteRecordRaw } from 'vue-router';
import { ALL_ROLES } from '@/config/bookmarkCfg.ts';
import { isLatestNavigation } from '@/utils/routePending';
import { resolveTagSpaceEntryId } from '@/utils/tagSpaceNavigation';
import { resolveViewportDeviceType } from '@/config/responsive';

export function resolveBookmarkManagementEntry(
  to: { query?: Record<string, unknown> },
  viewportWidth = typeof window === 'undefined' ? 1440 : window.innerWidth,
  coarsePointer =
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches),
) {
  if (resolveViewportDeviceType(viewportWidth, coarsePointer) !== 'desktop') return true;
  // 不写 replace：沿用原跳转方式，否则会顶掉来源页，后退时跳过它。
  return {
    name: 'home',
    query: { ...(to.query || {}), mode: 'manage' },
  };
}

const manageRouter: RouteRecordRaw = {
  meta: {
    title: '数据管理',
    keepAlive: true,
    requireAuth: true,
    roles: ALL_ROLES,
  },
  path: '/manage',
  name: 'manage',
  children: [
    {
      path: 'tagMg',
      name: 'tagMg',
      component: () => import('@/components/tagSpace/TagSpaceEntry.vue'),
      beforeEnter: async (to) => {
        if (String(to.query.create || '') === '1') return true;
        try {
          const entryId = await resolveTagSpaceEntryId();
          // 查询期间用户可能已改去别处，此时不再重定向。
          if (!isLatestNavigation(to)) return true;
          if (!entryId) {
            to.meta.tagEntryResult = 'empty';
            return true;
          }
          return { name: 'tagDetail', params: { id: entryId } };
        } catch {
          to.meta.tagEntryResult = 'error';
          return true;
        }
      },
      // 移动端作为资料区第四个页签(书签/笔记/云空间/标签),走统一移动壳
      meta: {
        // 游客可只读预览共享游客账号的示例标签；写操作由页面 blockGuestWrite 与后端 ensureNotVisitor 拦截
        roles: ALL_ROLES,
        mobileShell: 'resources',
        mobileTopSwitcher: true,
        mobileBottomNav: true,
      },
    },
    {
      name: 'tagEditMg',
      path: 'editTag/:id',
      redirect: (to) =>
        String(to.params.id) === 'add'
          ? { name: 'tagMg', query: { create: '1' } }
          : { name: 'tagDetail', params: { id: to.params.id }, query: { edit: '1' } },
    },
    {
      path: 'bookmarkMg',
      name: 'bookmarkMg',
      component: () => import('@/view/manage/BookmarkMg.vue'),
      beforeEnter: (to) => resolveBookmarkManagementEntry(to),
      meta: {
        mobileShell: 'resources',
        mobileTopSwitcher: false,
        mobileBottomNav: true,
      },
    },
    {
      name: 'bookmarkEditMg',
      path: 'editBookmark/:id',
      component: () => import('@/view/manage/BookmarkEditMg.vue'),
    },
    {
      name: 'bookmarkEditMgAddByTag',
      path: 'editBookmark/add/:tagId', // 新增时，自动关联tag
      component: () => import('@/view/manage/BookmarkEditMg.vue'),
    },
  ],
};

export default manageRouter;
