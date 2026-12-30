import type { RouteRecordRaw } from 'vue-router';
import { ALL_ROLES } from '@/config/bookmarkCfg';

const communityChatRouter: RouteRecordRaw = {
  path: '/community/chat',
  alias: '/community-chat',
  name: 'communityChat',
  meta: {
    title: '聊天室',
    communityView: 'chat',
    roles: ALL_ROLES,
    mobileShell: 'community',
    mobileTopBar: false,
    mobileBottomNav: true,
  },
  component: () => import('@/view/communityChat/CommunityChat.vue'),
};

export default communityChatRouter;

export const communityRoutes: RouteRecordRaw[] = [
  {
    path: '/community/preferences',
    name: 'communityFeedPreferences',
    meta: { title: '社区设置', roles: ALL_ROLES, mobileShell: 'community', mobileTopBar: false, mobileBottomNav: true },
    component: () => import('@/view/community/CommunitySettings.vue'),
  },
  ...[
    ['/community/feed', 'communityFeed', 'feed'],
    ['/community/topics/:slug', 'communityTopic', 'feed'],
    ['/community/posts/:id', 'communityPost', 'detail'],
    ['/community/manage', 'communityManage', 'manage'],
    ['/community/moderation', 'communityModeration', 'moderation'],
    ['/community/people/:id', 'communityPublicProfile', 'profile'],
  ].map<RouteRecordRaw>(([path, name, feedMode]) => ({
    path,
    name,
    meta: {
      title: '社区',
      roles: ALL_ROLES,
      feedMode,
      mobileShell: 'community',
      mobileTopBar: false,
      mobileBottomNav: true,
    },
    component: () => import('@/view/community/CommunityFeed.vue'),
  })),
  {
    path: '/community',
    name: 'communityEntry',
    meta: { title: '社区', roles: ALL_ROLES, mobileShell: 'community', mobileTopBar: false, mobileBottomNav: true },
    // 身份守卫完成后再决定入口。保留原查询和锚点，整个切换只显示一次路由等待态。
    async beforeEnter(to) {
      // 路由表初始化时用户 Store 的请求依赖仍在加载，进入社区后再读取身份。
      const { default: useUserStore } = await import('@/store/useUser');
      return {
        name: useUserStore().adminContext ? 'communityFeed' : 'communityChat',
        query: to.query,
        hash: to.hash,
      };
    },
    component: communityChatRouter.component,
  },
  {
    path: '/community/profile',
    name: 'communityOwnProfile',
    meta: {
      title: '公开主页',
      feedMode: 'profile',
      roles: ALL_ROLES,
      mobileShell: 'community',
      mobileTopBar: false,
      mobileBottomNav: true,
    },
    component: () => import('@/view/community/CommunityFeed.vue'),
  },
];
