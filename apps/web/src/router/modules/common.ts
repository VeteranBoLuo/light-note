import { RouteRecordRaw } from 'vue-router';
import { ALL_ROLES, RoleEnum } from '@/config/bookmarkCfg.ts';
import { inventoryRoute } from '@/utils/inventoryNavigation';

const commonRouter: RouteRecordRaw[] = [
  {
    meta: { title: '知识庄园', keepAlive: false, requireAuth: true, mobileTopBar: false, mobileBottomNav: false, roles: [RoleEnum.Root, RoleEnum.USER, RoleEnum.TEST] },
    // Keep direct app entry separate from the /manor/ static scene directory.
    path: '/knowledge-manor', name: 'knowledgeManor', component: () => import('@/view/manor/KnowledgeManor.vue'),
  },
  {
    meta: {
      title: '帮助文档',
      keepAlive: true,
      requireAuth: true,
      roles: ALL_ROLES,
    },
    path: '/help',
    name: 'help',
    component: () => import('@/components/personCenter/help/HelpMg.vue'),
  },
  {
    meta: {
      keepAlive: true,
      requireAuth: true,
      roles: ALL_ROLES,
      seoIndexable: true,
      canonicalPath: '/updateLogs',
    },
    path: '/updateLogs',
    name: 'updateLogs',
    component: () => import('@/components/personCenter/UpdateLogs.vue'),
  },
  {
    meta: { title: '编辑更新日志', keepAlive: false, requireAuth: true, roles: [RoleEnum.Root] },
    path: '/updateLogs/edit/:id?',
    name: 'updateLogEdit',
    component: () => import('@/components/personCenter/UpdateLogEditor.vue'),
  },
  {
    meta: {
      title: '设置',
      keepAlive: true,
      requireAuth: true,
      roles: ALL_ROLES,
    },
    path: '/settings',
    name: 'settings',
    component: () => import('@/view/settings/Settings.vue'),
  },
  {
    meta: {
      title: 'AI 用量与计费',
      keepAlive: true,
      requireAuth: true,
      roles: [RoleEnum.Root, RoleEnum.USER, RoleEnum.TEST],
    },
    path: '/ai-usage',
    name: 'aiUsage',
    redirect: (to) => inventoryRoute('ai', to.query),
  },
  {
    meta: {
      title: '积分明细',
      keepAlive: true,
      requireAuth: true,
      roles: [RoleEnum.Root, RoleEnum.USER, RoleEnum.TEST],
    },
    path: '/points-usage',
    name: 'pointsUsage',
    redirect: (to) => inventoryRoute('points', to.query),
  },
  {
    meta: {
      title: '成长中心',
      keepAlive: true,
      requireAuth: true,
      roles: ALL_ROLES,
    },
    path: '/growth',
    name: 'growth',
    component: () => import('@/view/growth/GrowthPage.vue'),
  },
  {
    // 年度报告：手机全屏沉浸，隐藏顶栏与底栏；游客不开放。
    meta: {
      title: '年度报告',
      keepAlive: false,
      requireAuth: true,
      mobileTopBar: false,
      mobileBottomNav: false,
      roles: [RoleEnum.Root, RoleEnum.USER, RoleEnum.TEST],
    },
    path: '/growth/annual/:year(\\d{4})',
    name: 'annualReport',
    component: () => import('@/view/growth/AnnualReportPage.vue'),
  },
  {
    meta: { title: '会员中心', requireAuth: true, roles: ALL_ROLES },
    path: '/membership', name: 'membership', component: () => import('@/view/membership/MembershipCenter.vue'),
  },
  {
    meta: { title: '自动整理', requireAuth: true, roles: [RoleEnum.Root, RoleEnum.USER, RoleEnum.TEST] },
    path: '/membership/automation',
    name: 'membershipAutomation',
    redirect: to => ({ name: 'membership', query: { ...to.query, tab: to.query.tab || 'overview' }, hash: to.hash }),
  },
  {
    meta: { title: '自动标签', requireAuth: true, roles: [RoleEnum.Root, RoleEnum.USER, RoleEnum.TEST] },
    path: '/membership/auto-tags',
    name: 'membershipAutoTags',
    component: () => import('@/view/membership/AutoTags.vue'),
  },
  {
    meta: {
      title: '资源商店',
      keepAlive: true,
      requireAuth: true,
      roles: ALL_ROLES,
    },
    path: '/store',
    name: 'entitlementStore',
    component: () => import('@/view/entitlementStore/EntitlementStore.vue'),
  },
  {
    meta: {
      title: '资源商店',
      requireAuth: true,
      roles: ALL_ROLES,
    },
    path: '/support',
    name: 'support',
    // 原「支持轻笺」赞助页已下线，旧链接只回到资源商店。
    redirect: { name: 'entitlementStore' },
  },
  {
    meta: { title: '秋日活动', requireAuth: true, roles: ALL_ROLES },
    path: '/campaign/:campaignKey', name: 'campaign',
    component: () => import('@/view/campaign/CampaignPage.vue'),
  },
];

export default commonRouter;
