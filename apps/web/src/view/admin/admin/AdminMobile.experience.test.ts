import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import AdminDataPage from '@/components/admin/AdminDataPage.vue';
import { getMobilePageBack } from '@/composables/useMobileTopBar';

vi.mock('@/store', () => ({ bookmarkStore: () => ({ isMobile: true }) }));

const source = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

const adminMobileSource = source('src/view/admin/admin/AdminMobile.vue');
const adminDesktopSource = source('src/view/admin/admin/Admin.vue');
const userMobileSource = source('src/view/admin/components/userMg/UserMgMobile.vue');
const adminPageSource = source('src/components/admin/AdminDataPage.vue');
const adminRouterSource = source('src/router/modules/admin.ts');
const dateFilterSources = [
  source('src/view/admin/components/operationLog/OperationLog.vue'),
  source('src/view/admin/components/apiLog/ApiLog.vue'),
  source('src/view/admin/components/adminAudit/AdminAudit.vue'),
  source('src/view/admin/components/notificationCenter/EmailDeliveryPanel.vue'),
];

describe('mobile admin experience', () => {
  it('管理壳只复用轻量快照读取角标，不再触发完整总览聚合', () => {
    for (const shellSource of [adminDesktopSource, adminMobileSource]) {
      expect(shellSource).toContain('getAdminOverviewSnapshot(true)');
      expect(shellSource).not.toContain("'/api/common/getAdminOverview'");
    }
  });

  it('uses equal-width quick entries and grouped cards instead of the legacy flat phone menu', () => {
    expect(adminMobileSource).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))');
    expect(adminMobileSource).toMatch(/\.admin-mobile-quick-entry\.b_btn\s*\{[\s\S]*?width:\s*100%;/);
    expect(adminMobileSource).toContain('admin-mobile-group__items');
    expect(adminMobileSource).toContain('<BButton');
    expect(adminMobileSource).not.toContain('PhoneMenu');
  });

  it('virtualizes users and automatically loads the next cursor page without a load-more button', () => {
    expect(userMobileSource).toContain('<BVirtualList');
    expect(userMobileSource).toContain('@load-more="loadMore"');
    expect(userMobileSource).toContain(':item-height="112"');
    expect(userMobileSource).not.toContain('mobile-user-load-more');
  });

  it('uses one controlled date-range picker across every admin log surface', () => {
    for (const pageSource of dateFilterSources) {
      expect(pageSource).toContain('<DateRangePicker');
      expect(pageSource).not.toContain('type="date"');
    }
  });

  it('移动后台页头和系统返回共用页面动作，离开页面后解除绑定', async () => {
    const backAction = vi.fn();
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/admin/details', name: 'details', component: AdminDataPage }],
    });
    await router.push('/admin/details');
    const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': { common: { back: '返回' } } } });
    const app = createApp(AdminDataPage, { title: '权限管理', backAction }).use(router).use(i18n);
    const host = document.createElement('div');
    app.mount(host);
    try {
      expect(host.querySelector('header h1')?.textContent).toBe('权限管理');
      host.querySelector<HTMLButtonElement>('header button[aria-label="返回"]')?.click();
      expect(backAction).toHaveBeenCalledTimes(1);
      getMobilePageBack('details')?.();
      expect(backAction).toHaveBeenCalledTimes(2);
    } finally {
      app.unmount();
    }
    expect(getMobilePageBack('details')).toBeNull();
  });

  it('keeps the scroll layout, shared controls and community moderation route', () => {
    expect(adminPageSource).toContain("'is-scroll-layout': layout === 'scroll'");
    expect(adminPageSource).not.toMatch(/<button\b/);
    expect(adminRouterSource).not.toContain("path: 'communityChatAccess'");
    expect(adminRouterSource).toContain("path: 'communityChatModeration'");
  });
});
