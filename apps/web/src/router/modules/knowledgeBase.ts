import { RouteRecordRaw } from 'vue-router';
import { RoleEnum } from '@/config/bookmarkCfg.ts';

const knowledgeBaseRouter: RouteRecordRaw = {
  meta: {
    title: 'AI 知识库',
    localeSection: 'admin',
    requireAuth: true,
    roles: [RoleEnum.Root],
  },
  path: '/knowledgeBase',
  name: 'knowledgeBase',
  component: () => import('@/view/knowledgeBase/KnowledgeBase.vue'),
};

export default knowledgeBaseRouter;
