import { describe, expect, it } from 'vitest';
import router from './index';

describe('官网与应用入口路由', () => {
  it('根路径稳定匹配官网 Landing，不执行设备或偏好重定向', () => {
    const resolved = router.resolve('/');
    expect(resolved.name).toBe('landing');
    expect(resolved.matched.map((record) => record.name)).toEqual(['appShell', 'landing']);
    expect(resolved.matched.at(-1)?.beforeEnter).toBeUndefined();
    expect(resolved.meta.seoIndexable).toBe(true);
    expect(resolved.meta.canonicalPath).toBe('/');
  });

  it('只有官网与下载页用整页滚动，离开后恢复固定外壳', async () => {
    const root = document.documentElement;
    await router.push('/');
    expect(root.classList.contains('document-scroll')).toBe(true);
    await router.push('/browser-extension');
    expect(root.classList.contains('document-scroll')).toBe(false);
    expect(router.resolve('/download/android').meta.documentScroll).toBe(true);
    expect(router.getRoutes().filter((record) => record.meta.documentScroll)).toHaveLength(2);
  });

  it('保留独立 /app 稳定应用入口，并将旧 /landing 规范化到根路径', () => {
    expect(router.resolve('/app').name).toBe('appEntry');
    const legacyLanding = router.getRoutes().find((record) => record.name === 'legacyLanding');
    expect(legacyLanding?.redirect).toBe('/');
  });

  it('浏览器扩展介绍页允许公开访问并使用独立 canonical', () => {
    const resolved = router.resolve('/browser-extension');
    expect(resolved.name).toBe('browserExtensionLanding');
    expect(resolved.meta.publicStandalone).toBe(true);
    expect(resolved.meta.seoIndexable).toBe(true);
    expect(resolved.meta.canonicalPath).toBe('/browser-extension');
  });

  it('用户通知使用独立页面路由，且不挂移动端主导航壳', () => {
    const resolved = router.resolve('/notifications');
    expect(resolved.name).toBe('notifications');
    expect(resolved.meta.requireAuth).toBe(true);
    expect(resolved.meta.mobileTopSwitcher).not.toBe(true);
    expect(resolved.meta.mobileBottomNav).not.toBe(true);
  });

  it('移动端新建待办使用独立页面路由，不挂底部主导航', () => {
    const resolved = router.resolve('/todo/new');
    expect(resolved.name).toBe('todoCreate');
    expect(resolved.meta.requireAuth).toBe(true);
    expect(resolved.meta.mobileBottomNav).not.toBe(true);
  });

  it('社区客厅使用独立路由并占据移动底栏第五位', () => {
    const resolved = router.resolve('/community-chat');
    expect(resolved.name).toBe('communityChat');
    expect(resolved.meta.mobileShell).toBe('community');
    expect(resolved.meta.mobileTopBar).toBe(false);
    expect(resolved.meta.mobileBottomNav).toBe(true);
    expect(resolved.meta.roles).toContain('visitor');
  });

  it('知识工坊仅首页显示移动底栏，工作台与任务页保留工坊壳语义', () => {
    const home = router.resolve('/toolbox');
    const workbench = router.resolve('/toolbox/material_to_note');
    const task = router.resolve('/toolbox/task/job-1');
    expect(home.name).toBe('toolboxHome');
    expect(workbench.name).toBe('toolboxWorkbench');
    expect(task.name).toBe('toolboxTask');
    for (const resolved of [home, workbench, task]) {
      expect(resolved.meta.requireAuth).toBe(true);
      expect(resolved.meta.mobileShell).toBe('toolbox');
    }
    expect(home.meta.mobileBottomNav).toBe(true);
    expect(workbench.meta.mobileBottomNav).toBe(false);
    expect(task.meta.mobileBottomNav).toBe(false);
  });

  it('旧支持页链接只回到资源商店，不再打开历史赞助', () => {
    const redirect = router.getRoutes().find((record) => record.name === 'support')?.redirect;
    expect(redirect).toEqual({ name: 'entitlementStore' });
  });

  it('AI 用量保留独立页，桌面 AI 设置深链接留在设置壳内', () => {
    const resolved = router.resolve('/ai-usage');
    expect(resolved.name).toBe('aiUsage');
    expect(resolved.meta.requireAuth).toBe(true);
    expect(resolved.meta.roles).not.toContain('visitor');

    const settings = router.resolve('/settings?section=ai');
    expect(settings.name).toBe('settings');
    expect(settings.query.section).toBe('ai');
    expect(router.getRoutes().find((record) => record.name === 'settings')?.beforeEnter).toBeUndefined();
  });

  it('积分明细旧路径保留命名入口与认证声明，并重定向到背包', () => {
    const resolved = router.resolve('/points-usage');
    expect(resolved.name).toBe('pointsUsage');
    expect(resolved.meta.requireAuth).toBe(true);
    expect(resolved.meta.roles).not.toContain('visitor');
    const redirect = router.getRoutes().find((record) => record.name === 'pointsUsage')?.redirect;
    expect(typeof redirect).toBe('function');
  });

  it('标签列表与详情对游客开放只读预览', () => {
    const index = router.resolve('/manage/tagMg');
    const detail = router.resolve('/tag/tag-1');
    expect(index.name).toBe('tagMg');
    expect(detail.name).toBe('tagDetail');
    expect(index.meta.roles).toContain('visitor');
    expect(detail.meta.roles).toContain('visitor');
    expect(detail.meta.mobileShell).toBe('resources');
    expect(detail.meta.mobileTopSwitcher).toBe(true);
    expect(detail.meta.mobileBottomNav).toBe(true);
  });

  it('笔记分享使用独立只读页面，并显式隔离登录探测、AI 与搜索引擎收录', () => {
    const resolved = router.resolve('/share/note?page=child#token=secret');
    expect(resolved.name).toBe('noteShare');
    expect(resolved.meta.publicStandalone).toBe(true);
    expect(resolved.meta.seoIndexable).toBe(false);
    expect(resolved.meta.mobileTopBar).toBe(false);
    expect(resolved.path).toBe('/share/note');
    expect(router.resolve('/share/note/leaked-token').name).not.toBe('noteShare');
  });
});
