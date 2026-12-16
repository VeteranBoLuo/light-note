import { describe, expect, it } from 'vitest';
import {
  adminNavTarget,
  buildAdminMobileMenu,
  buildAdminNav,
  resolveActiveNavId,
  type AdminNavEntry,
} from './adminNav';
import { createMemoryHistory, createRouter } from 'vue-router';
import { RoleEnum } from '@/config/bookmarkCfg';
import adminRouter from '@/router/modules/admin';
import knowledgeBase from '@/router/modules/knowledgeBase';

/**
 * 手机端常驻菜单应覆盖的路由。取自 router/modules/admin.ts 的顶级（扁平）路由
 * 与 securityCenter.ts 的 /securityCenterMobile；专业诊断深链不计入常驻菜单。
 */
const MOBILE_ROUTES = new Set([
  '/manorManagement',
  '/overview',
  '/actionCenter',
  '/apiLog',
  '/operationLog',
  '/adminAudit',
  '/userMg',
  '/userOpinion',
  '/resourceGovernance',
  '/communityChatModeration',
  '/agentLog',
  '/agentAccess',
  '/knowledgeBase',
  '/productInsights',
  '/conversion',
  '/supportManagement',
  '/logCleanup',
  '/securityCenterMobile',
  '/notificationCenter',
  '/adminGovernance',
]);

const ICONS = {
  overview: 'i-overview',
  action: 'i-action',
  user: 'i-user',
  ai: 'i-ai',
  growth: 'i-growth',
  log: 'i-log',
  security: 'i-security',
  tool: 'i-tool',
  server: 'i-server',
};

function nav(pendingOpinion = 0, pendingSecurity = 0, pendingModeration = 0, assistantTitle?: string) {
  return buildAdminNav({
    icons: ICONS,
    pendingOpinion,
    pendingSecurity,
    pendingModeration,
    assistantTitle,
    capabilityTitle:'AI 能力中心',
    usageTitle: '模型与用量',
    evaluationTitle:'AI 评测中心',
    actionCenterTitle: '待处理中心',
    adminAuditTitle: '管理员操作审计',
    productInsightsTitle: '产品运营分析',
    adminGovernanceTitle: '运行策略与权限',
    communityModerationTitle: '消息审核',
    supportManagementTitle: '资源商店订单',
  });
}

/** 摊平成条目列表，方便断言「某个模块有入口」 */
function allItems(entries: AdminNavEntry[]) {
  return entries.flatMap((entry) => (entry.kind === 'item' ? [entry.item] : entry.items));
}

describe('后台导航菜单', () => {
  it('覆盖常驻后台模块，智能体接入紧接 AI 运行中心', () => {
    const ids = allItems(nav()).map((item) => item.id);
    // 后台子路由与跨外壳入口统一由一个配置维护；独立任务系列诊断只保留专业深链。
    expect(ids).toEqual(
      expect.arrayContaining([
        'overview',
        'actionCenter',
        'userMg',
        'userOpinion',
        'agentLog',
        'productInsights',
        'conversion',
        'supportManagement',
        'pointsOps',
        'communityChatModeration',
        'operationLog',
        'adminAudit',
        'apiLog',
        'logCleanup',
        'resourceGovernance',
        'adminGovernance',
      ]),
    );
    // 独立顶级路由统一从后台侧栏进入，服务器管理固定放在最底部。
    expect(ids).toEqual(
      expect.arrayContaining(['knowledgeBase', 'notificationCenter', 'securityCenter', 'serverManagement']),
    );
    expect(ids).toContain('manorManagement');
    expect(ids).toHaveLength(22);
    expect(new Set(ids).size).toBe(22);
    expect(ids[ids.indexOf('agentLog') + 1]).toBe('agentAccess');
    expect(ids.at(-1)).toBe('serverManagement');
  });

  it('跨外壳的入口给绝对路径并标记 external，后台子路由拼 /admin/{id}', () => {
    const items = allItems(nav());
    const external = items.filter((item) => item.external);
    expect(external.map((item) => item.id).sort()).toEqual([
      'knowledgeBase',
      'notificationCenter',
      'securityCenter',
      'serverManagement',
    ]);
    for (const item of external) {
      expect(item.path?.startsWith('/')).toBe(true);
      expect(item.path?.startsWith('/admin/')).toBe(false);
      expect(adminNavTarget(item)).toBe(item.path);
    }
    const internal = items.filter((item) => !item.external);
    for (const item of internal) {
      expect(adminNavTarget(item)).toBe(`/admin/${item.id}`);
    }
  });

  it('待处理为 0 时不出角标，有待处理才出，并带可读说明', () => {
    const quiet = allItems(nav(0, 0, 0));
    expect(quiet.every((item) => !item.badge)).toBe(true);

    const busy = allItems(nav(3, 12, 7));
    const opinion = busy.find((item) => item.id === 'userOpinion');
    const security = busy.find((item) => item.id === 'securityCenter');
    const moderation = busy.find((item) => item.id === 'communityChatModeration');
    expect(opinion?.badge).toBe(3);
    expect(opinion?.badgeHint).toContain('3 条反馈待处理');
    expect(security?.badge).toBe(12);
    expect(security?.badgeHint).toContain('12 个高危事件未处理');
    expect(moderation?.badge).toBe(7);
    expect(moderation?.badgeHint).toContain('7 条消息举报待处理');
  });

  /*
   * 顺序是有意的：日志紧跟用户,「看某个用户 → 翻他的操作/接口日志」是排查时最常走的
   * 一条线,中间隔着 AI 与增长运营会让这段来回跨半屏。原来 arrayContaining 只管
   * 「在不在」不管「在哪」,顺序被改了测试也不会响。
   */
  it('分组顺序固定：日志排在用户之后、AI 之前', () => {
    expect(nav().map((entry) => entry.key)).toEqual([
      'overview',
      'action',
      'user',
      'log',
      'ai',
      'growth',
      'security',
      'tool',
      'server',
    ]);
  });

  it('手机菜单的分组顺序与桌面一致', () => {
    const groups = buildAdminMobileMenu({
      icons: ICONS,
      pendingOpinion: 0,
      pendingSecurity: 0,
      pendingModeration: 0,
      actionCenterTitle: '待处理中心',
      adminAuditTitle: '管理员操作审计',
      productInsightsTitle: '产品运营分析',
      adminGovernanceTitle: '运行策略与权限',
      communityModerationTitle: '消息审核',
      supportManagementTitle: '资源商店订单',
    });

    expect(groups.map((group) => group.items[0].id)).toEqual([
      'overview',
      'actionCenter',
      'userMg',
      'operationLog',
      'agentLog',
      'productInsights',
      'securityCenter',
      'adminGovernance',
    ]);
  });

  it('只有一项的类别不给组头，多项的才分组', () => {
    const entries = nav();
    const standalone = entries.filter((entry) => entry.kind === 'item');
    expect(standalone.map((entry) => entry.key)).toEqual(['overview', 'action', 'security', 'server']);
    for (const entry of entries) {
      if (entry.kind === 'group') expect(entry.items.length).toBeGreaterThan(1);
    }
  });

  it('每个分组一个图标，不复用同一个图标充数', () => {
    const icons = nav().map((entry) => entry.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('菜单不显示代码标识', () => {
    const titles = allItems(nav()).map((item) => item.title);
    expect(titles.some((title) => /^[a-z][a-zA-Z]+$/.test(title))).toBe(false);
  });
});

describe('resolveActiveNavId', () => {
  it('后台子路由取末段', () => {
    expect(resolveActiveNavId('/admin/userMg')).toBe('userMg');
    expect(resolveActiveNavId('/admin/logCleanup')).toBe('logCleanup');
  });

  it('/admin 本身高亮总览（重定向完成前不该没有高亮）', () => {
    expect(resolveActiveNavId('/admin')).toBe('overview');
    expect(resolveActiveNavId('/admin/')).toBe('overview');
  });

  it('跨外壳路由按前缀判定，带子路径也能高亮对应项', () => {
    expect(resolveActiveNavId('/securityCenter')).toBe('securityCenter');
    // 取末段会得到 'events'，匹配不上任何菜单项
    expect(resolveActiveNavId('/securityCenter/events')).toBe('securityCenter');
    expect(resolveActiveNavId('/securityCenter/ips')).toBe('securityCenter');
    expect(resolveActiveNavId('/notificationCenter')).toBe('notificationCenter');
    expect(resolveActiveNavId('/knowledgeBase')).toBe('knowledgeBase');
    expect(resolveActiveNavId('/serverManagement/services')).toBe('serverManagement');
  });

  it('前缀判定不误伤同前缀的其他路径', () => {
    expect(resolveActiveNavId('/securityCenterOther')).not.toBe('securityCenter');
  });

  it('高亮项都能在菜单里找到（避免菜单项与路由解析对不上）', () => {
    const ids = new Set(allItems(nav()).map((item) => item.id));
    for (const path of [
      '/admin/overview',
      '/admin/actionCenter',
      '/admin/communityChatModeration',
      '/securityCenter/events',
      '/notificationCenter',
      '/knowledgeBase',
      '/serverManagement/events',
    ]) {
      expect(ids.has(resolveActiveNavId(path))).toBe(true);
    }
  });

  it('日志白名单入口已移除，旧地址在两端都转到 API 日志', () => {
    const ids = allItems(nav()).map((item) => item.id);
    expect(ids).not.toContain('logExclude');
    const desktopShell = adminRouter.find((route) => route.path === '/admin');
    expect(desktopShell?.children?.find((route) => route.path === 'logExclude')?.redirect).toBe('/admin/apiLog');
    expect(adminRouter.find((route) => route.path === 'logExclude')?.redirect).toBe('/apiLog');
  });

  it('独立任务系列诊断保留深链路由，但不再伪装成所有待办的常驻模块', () => {
    const ids = new Set(allItems(nav()).map((item) => item.id));
    const desktopShell = adminRouter.find((route) => route.path === '/admin');
    expect(desktopShell?.children?.some((route) => route.path === 'todoPlanDiagnostics')).toBe(true);
    expect(adminRouter.some((route) => route.path === 'todoPlanDiagnostics')).toBe(true);
    expect(ids.has('todoPlanDiagnostics')).toBe(false);
  });
});

describe('手机后台菜单', () => {
  const mobile = () =>
    buildAdminMobileMenu({
      icons: ICONS,
      pendingOpinion: 0,
      pendingSecurity: 0,
      pendingModeration: 0,
      actionCenterTitle: '待处理中心',
      adminAuditTitle: '管理员操作审计',
      productInsightsTitle: '产品运营分析',
      adminGovernanceTitle: '运行策略与权限',
      communityModerationTitle: '消息审核',
      supportManagementTitle: '资源商店订单',
    });

  it('每一项都指向真实存在的手机路由（点出 404 是最糟的菜单 bug）', () => {
    const items = mobile().flatMap((group) => group.items);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(MOBILE_ROUTES.has(item.url), `${item.title} 指向了不存在的手机路由 ${item.url}`).toBe(true);
    }
  });

  it('凡是手机常驻模块都进菜单，不漏', () => {
    const urls = new Set(
      mobile()
        .flatMap((group) => group.items)
        .map((item) => item.url),
    );
    for (const route of MOBILE_ROUTES) {
      expect(urls.has(route), `手机上有 ${route} 却没有菜单入口`).toBe(true);
    }
  });

  it('标题与桌面一致，不各写一套', () => {
    const desktop = new Map(allItems(nav()).map((item) => [item.id, item.title]));
    for (const item of mobile().flatMap((group) => group.items)) {
      expect(item.title).toBe(desktop.get(item.id));
    }
  });

  it('手机支持独立知识库，仍排除不适用的模块', () => {
    const ids = mobile()
      .flatMap((group) => group.items)
      .map((item) => item.id);
    expect(ids).toContain('knowledgeBase');
    expect(ids).not.toContain('pointsOps');
  });

  it('按桌面的分组顺序输出，空组不留下来', () => {
    const groups = mobile();
    expect(groups.every((group) => group.items.length > 0)).toBe(true);
    expect(groups[0].items[0].id).toBe('overview');
  });
});

describe('社区治理后台路由', () => {
  it('只保留消息审核，社区准入在桌面与移动端都已移除', () => {
    const desktopShell = adminRouter.find((route) => route.path === '/admin');
    expect(desktopShell?.children?.some((route) => route.path === 'communityChatAccess')).toBe(false);
    expect(desktopShell?.children?.some((route) => route.path === 'communityChatModeration')).toBe(true);

    const mobileRoute = adminRouter.find((route) => route.path === 'communityChatAccess');
    expect(mobileRoute).toBeFalsy();

    const moderationMobileRoute = adminRouter.find((route) => route.path === 'communityChatModeration');
    expect(moderationMobileRoute).toBeTruthy();
    expect(moderationMobileRoute?.meta?.requireAuth).toBe(true);
    expect(moderationMobileRoute?.meta?.roles).toHaveLength(1);
  });
});

it('仅本人 Root 获得官方助手管理入口，外部 MCP 仍有独立入口', () => {
  const ids = (title?: string) => allItems(nav(0, 0, 0, title)).map((item) => item.id);
  expect(ids()).not.toContain('assistantAdmin');
  const root = ids('Assistant');
  const i = root.indexOf('agentLog');
  expect(root.slice(i, i + 6)).toEqual([
    'agentLog',
    'assistantAdmin',
    'aiCapabilities',
    'aiUsage',
    'aiEvaluations',
    'agentAccess',
  ]);
  for (const id of ['aiCapabilities', 'aiUsage', 'aiEvaluations']) {
    expect(ids()).not.toContain(id);
    expect(adminRouter.find((r) => r.path === id)?.meta?.roles).toHaveLength(1);
    expect(adminRouter.find((r) => r.path === '/admin')?.children?.some((r) => r.path === id)).toBe(true);
  }
  expect(adminRouter.find((r) => r.path === 'assistantAdmin')?.meta?.roles).toHaveLength(1);
  expect(adminRouter.find((r) => r.path === '/admin')?.children?.some((r) => r.path === 'assistantAdmin')).toBe(true);
});

it('M12 旧反馈链接在桌面和手机回到运行中心，七个管理入口保留本人 Root 路由限制', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', children: [...adminRouter, knowledgeBase] }],
  });
  const visited: string[] = [];
  // 在加载业务组件之前检查重定向后的实际目标与继承的权限。
  router.beforeEach((to) => {
    expect(to.meta).toMatchObject({ requireAuth: true, roles: [RoleEnum.Root] });
    visited.push(to.path);
    return false;
  });
  for (const prefix of ['/admin/', '/']) {
    await router.push(prefix + 'aiFeedback');
    expect(visited.at(-1)).toBe(prefix + 'agentLog');
    for (const id of ['agentLog', 'assistantAdmin', 'aiCapabilities', 'aiUsage', 'aiEvaluations', 'agentAccess']) {
      await router.push(prefix + id);
      expect(visited.at(-1)).toBe(prefix + id);
    }
  }
  await router.push('/knowledgeBase');
  expect(visited.at(-1)).toBe('/knowledgeBase');
});
