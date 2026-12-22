import { RouteRecordRaw } from 'vue-router';
import { ALL_ROLES } from '@/config/bookmarkCfg.ts';

const statusRouter: RouteRecordRaw[] = [
  {
    path: '/:catchAll(.*)',
    name: 'not-found',
    meta: {
      roles: ALL_ROLES,
    },
    component: () => import('@/components/base/PageResponse/StatusPage.vue'),
  },
  {
    path: '/403',
    name: 'not-role',
    props: { forbidden: true },
    meta: {
      roles: ALL_ROLES,
    },
    component: () => import('@/components/base/PageResponse/StatusPage.vue'),
  },
];

export default statusRouter;
