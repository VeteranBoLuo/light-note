import type { RouteRecordRaw } from 'vue-router';
import { ALL_ROLES } from '@/config/bookmarkCfg';

const opinionsRouter: RouteRecordRaw = {
  path: '/opinions',
  name: 'opinions',
  meta: {
    keepAlive: true,
    requireAuth: true,
    roles: ALL_ROLES,
  },
  component: () => import('@/components/personCenter/opinions/OpinionsPage.vue'),
};

export default opinionsRouter;
