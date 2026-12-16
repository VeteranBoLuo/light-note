/**
 * 后台导航的数据与高亮解析。
 *
 * 从 Admin.vue 抽出来是为了能直接测：菜单本身是「哪些模块存在、归在哪一类、
 * 点了去哪」的事实表，出错的表现是入口消失或指错地方，比样式更该被锁住。
 */

export type AdminNavItem = {
  id: string;
  title: string;
  /** 后台子路由只给 id（拼成 /admin/{id}）；跨外壳的入口给绝对路径 */
  path?: string;
  /** 独立顶级路由不在 /admin 外壳内，点击会整页切换 */
  external?: boolean;
  badge?: number;
  badgeHint?: string;
};

export type AdminNavEntry =
  | { kind: 'item'; key: string; icon: string; item: AdminNavItem }
  | { kind: 'group'; key: string; title: string; icon: string; items: AdminNavItem[] };

export type AdminNavIcons = {
  overview: string;
  action: string;
  user: string;
  ai: string;
  growth: string;
  log: string;
  security: string;
  tool: string;
  server: string;
};

export type AdminNavInput = {
  icons: AdminNavIcons;
  pendingOpinion: number;
  pendingSecurity: number;
  pendingModeration: number;
  /** 国际化标题由调用方注入，菜单事实层不直接依赖 i18n 实例。 */
  actionCenterTitle: string;
  adminAuditTitle: string;
  productInsightsTitle: string;
  adminGovernanceTitle: string;
  communityModerationTitle: string;
  supportManagementTitle: string;
  manorManagementTitle?: string;
  assistantTitle?: string;
  capabilityTitle?: string;
  usageTitle?: string;
  evaluationTitle?: string;
  agentAccessTitle?: string;
};

/** 跨外壳入口：这些是独立顶级路由，路径不能按 /admin/{id} 拼 */
const EXTERNAL_PATHS: Record<string, string> = {
  knowledgeBase: '/knowledgeBase',
  notificationCenter: '/notificationCenter',
  securityCenter: '/securityCenter',
  serverManagement: '/serverManagement',
};

/**
 * 分组导航。此前是 14 项纯平铺，且 14 项里 6 项共用 icon.userCenter.log、3 项共用 sql，
 * 图标不携带任何信息还会误导（总览和 api 日志长得一样）。可用图标只有 9 个，
 * 所以改成「图标标类别、文字标条目」：每组一个语义正确的图标，组内条目不再挂重复图标。
 *
 * 安全中心 / 通知中心 / 知识库也列进来。它们是独立顶级路由，此前只能从主导航的管理
 * 下拉进入，进了 /admin 就再也看不到入口——后台实际被切成 4 座互不相连的孤岛。
 *
 * 只有一项的类别不给组头（「总览 / 系统总览」这种重复标题白占一行），直接作顶层条目。
 */
export function buildAdminNav({
  icons,
  pendingOpinion,
  pendingSecurity,
  pendingModeration,
  actionCenterTitle,
  adminAuditTitle,
  productInsightsTitle,
  adminGovernanceTitle,
  communityModerationTitle,
  supportManagementTitle,
  manorManagementTitle = '庄园管理',
  assistantTitle,
  capabilityTitle,
  usageTitle,
  evaluationTitle,
  agentAccessTitle = 'MCP 接入管理',
}: AdminNavInput): AdminNavEntry[] {
  return [
    {
      kind: 'item',
      key: 'overview',
      icon: icons.overview,
      item: { id: 'overview', title: '总览' },
    },
    {
      kind: 'item',
      key: 'action',
      icon: icons.action,
      item: { id: 'actionCenter', title: actionCenterTitle },
    },
    {
      kind: 'group',
      key: 'user',
      title: '用户',
      icon: icons.user,
      items: [
        { id: 'userMg', title: '用户管理' },
        {
          id: 'userOpinion',
          title: '用户反馈',
          badge: pendingOpinion,
          badgeHint: `${pendingOpinion} 条反馈待处理`,
        },
      ],
    },
    {
      // 日志紧跟用户：排查问题时「看某个用户 → 翻他的操作/接口日志」是最常走的一条线，
      // 中间隔着 AI 与增长运营会让这段来回跨半屏。
      kind: 'group',
      key: 'log',
      title: '日志',
      icon: icons.log,
      items: [
        { id: 'operationLog', title: '操作日志' },
        { id: 'adminAudit', title: adminAuditTitle },
        { id: 'apiLog', title: 'API 日志' },
        { id: 'logCleanup', title: '日志清理' },
      ],
    },
    {
      kind: 'group',
      key: 'ai',
      title: 'AI',
      icon: icons.ai,
      items: [
        { id: 'agentLog', title: 'AI 运行中心' },
        ...(assistantTitle ? [{ id: 'assistantAdmin', title: assistantTitle }] : []),
        ...(assistantTitle && capabilityTitle ? [{ id: 'aiCapabilities', title: capabilityTitle }] : []),
        ...(assistantTitle && usageTitle ? [{ id: 'aiUsage', title: usageTitle }] : []),
        ...(assistantTitle && evaluationTitle ? [{ id: 'aiEvaluations', title: evaluationTitle }] : []),
        { id: 'agentAccess', title: agentAccessTitle },
        { id: 'knowledgeBase', title: 'AI 知识库', path: EXTERNAL_PATHS.knowledgeBase, external: true },
      ],
    },
    {
      kind: 'group',
      key: 'growth',
      title: '增长运营',
      icon: icons.growth,
      items: [
        { id: 'productInsights', title: productInsightsTitle },
        { id: 'conversion', title: '转化漏斗' },
        { id: 'supportManagement', title: supportManagementTitle },
        { id: 'pointsOps', title: '积分运营' },
        { id: 'manorManagement', title: manorManagementTitle },
        {
          id: 'communityChatModeration',
          title: communityModerationTitle,
          badge: pendingModeration,
          badgeHint: `${pendingModeration} 条消息举报待处理`,
        },
        { id: 'notificationCenter', title: '通知中心', path: EXTERNAL_PATHS.notificationCenter, external: true },
      ],
    },
    {
      kind: 'item',
      key: 'security',
      icon: icons.security,
      item: {
        id: 'securityCenter',
        title: '安全中心',
        path: EXTERNAL_PATHS.securityCenter,
        external: true,
        badge: pendingSecurity,
        badgeHint: `${pendingSecurity} 个高危事件未处理`,
      },
    },
    {
      kind: 'group',
      key: 'tool',
      title: '工具',
      icon: icons.tool,
      items: [
        { id: 'adminGovernance', title: adminGovernanceTitle },
        { id: 'resourceGovernance', title: '资源治理' },
      ],
    },
    {
      kind: 'item',
      key: 'server',
      icon: icons.server,
      item: {
        id: 'serverManagement',
        title: '服务器管理',
        path: EXTERNAL_PATHS.serverManagement,
        external: true,
      },
    },
  ];
}

/**
 * 当前高亮项。跨外壳路由有自己的子路径（如 /securityCenter/events），
 * 取末段会得到 'events' 这种匹配不上任何菜单项的值，所以按前缀判定。
 */
export function resolveActiveNavId(path: string): string {
  for (const [id, prefix] of Object.entries(EXTERNAL_PATHS)) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return id;
  }
  const last = path.split('/').filter(Boolean).pop();
  // /admin 本身会重定向到 /admin/overview，重定向完成前先高亮总览
  return !last || last === 'admin' ? 'overview' : last;
}

/** 菜单项的目标路径。后台子路由拼 /admin/{id}，跨外壳的用自带绝对路径。 */
export function adminNavTarget(item: AdminNavItem): string {
  return item.path || `/admin/${item.id}`;
}

/**
 * 移动端能到达的模块 → 手机专用路径。
 *
 * 手机后台是另一套扁平路由（App.vue 的 phoneReplaceMap 把 /admin/xxx 换成 /xxx），
 * 不在这张表里的模块在手机上**没有路由**，列进菜单会点出 404。
 *
 * 故意不收录：
 * - pointsOps：无手机路由，且发放积分是需要核对的写操作，不适合在手机上顺手做。
 * - serverManagement：移动个人中心已有独立入口，手机后台不重复展示。
 */
const MOBILE_PATHS: Record<string, string> = {
  manorManagement:'/manorManagement',
  overview: '/overview',
  actionCenter: '/actionCenter',
  userMg: '/userMg',
  userOpinion: '/userOpinion',
  agentLog: '/agentLog',
  assistantAdmin: '/assistantAdmin',
  aiCapabilities: '/aiCapabilities',
  aiUsage: '/aiUsage',
  aiEvaluations: '/aiEvaluations',
  agentAccess: '/agentAccess',
  knowledgeBase: '/knowledgeBase',
  productInsights: '/productInsights',
  conversion: '/conversion',
  supportManagement: '/supportManagement',
  communityChatModeration: '/communityChatModeration',
  notificationCenter: '/notificationCenter',
  operationLog: '/operationLog',
  adminAudit: '/adminAudit',
  apiLog: '/apiLog',
  logCleanup: '/logCleanup',
  securityCenter: '/securityCenterMobile',
  resourceGovernance: '/resourceGovernance',
  adminGovernance: '/adminGovernance',
};

export type AdminMobileMenuItem = AdminNavItem & { url: string };

export type AdminMobileMenuGroup = {
  key: string;
  title: string;
  icon: string;
  standalone: boolean;
  items: AdminMobileMenuItem[];
};

/**
 * 手机后台菜单。和桌面共用 buildAdminNav 的标题与分组顺序，避免两端漂移——
 * 此前两份菜单各写各的，手机端少 4 个模块、还留着「api日志」这种没统一过的写法。
 * 输出保留组标题和图标的结构，手机端才能把「常用入口」与业务分组做出明确层级，
 * 而不是退化为一串无差别的灰色行。
 */
export function buildAdminMobileMenu(input: AdminNavInput): AdminMobileMenuGroup[] {
  return buildAdminNav(input)
    .map((entry) => {
      const items = entry.kind === 'item' ? [entry.item] : entry.items;
      const mobileItems = items
        .filter((item) => MOBILE_PATHS[item.id])
        .map((item) => ({ ...item, url: MOBILE_PATHS[item.id] }));
      return {
        key: entry.key,
        title: entry.kind === 'item' ? entry.item.title : entry.title,
        icon: entry.icon,
        standalone: entry.kind === 'item',
        items: mobileItems,
      };
    })
    .filter((group) => group.items.length > 0);
}
