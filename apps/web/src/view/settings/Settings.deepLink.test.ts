import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { getFeatureShortcut } from '@/config/featureShortcuts';
import { resolveSettingsAndInventoryRedirect } from '@/router/settingsNavigation';

const emptyView = { render: () => null };

function testRouter(mobile = false) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/source', component: emptyView },
      { path: '/growth', name: 'growth', component: emptyView },
      { path: '/settings', name: 'settings', component: emptyView },
      { path: '/browser-extension', name: 'browserExtensionLanding', component: emptyView },
    ],
  });
  router.beforeEach((to) => resolveSettingsAndInventoryRedirect(to, mobile));
  return router;
}

describe('设置与背包旧入口', () => {
  it.each([
    ['/settings?section=ai', 'ai'],
    ['/settings?section=ai&panel=usage', 'ai'],
    ['/settings?section=points', 'points'],
    ['/growth?section=rewards&reward=ledger', 'points'],
    ['/growth?section=rewards&reward=center', 'points'],
  ])('%s 首次挂载即打开 %s 明细，返回原入口', async (link, inventoryTab) => {
    const router = testRouter();
    await router.push('/source');
    await router.push(link + '&renderProfile=mobile');
    expect(router.currentRoute.value).toMatchObject({
      name: 'growth',
      query: { section: 'rewards', reward: 'inventory', inventoryTab, renderProfile: 'mobile' },
    });
    const returned = new Promise<void>((resolve) => {
      const stop = router.afterEach(() => { stop(); resolve(); });
    });
    router.back();
    await returned;
    expect(router.currentRoute.value.path).toBe('/source');
  });

  it('例行任务链接直达通用的今日简报，保留渲染配置', async () => {
    const router = testRouter(true);
    await router.push('/settings?section=ai&panel=routines&renderProfile=mobile');
    expect(router.currentRoute.value.query).toEqual({
      section: 'general', focus: 'daily-brief', renderProfile: 'mobile',
    });
  });

  it('旧书签栏链接进浏览器收集，智能体内部工具页仍使用原面板参数', async () => {
    const router = testRouter();
    await router.push('/settings?lang=en-US#set-quicksave');
    expect(router.currentRoute.value.query).toEqual({ section: 'agent', panel: 'browser', lang: 'en-US' });
    await router.replace('/settings?section=agent&panel=tools');
    expect(router.currentRoute.value.query).toEqual({ section: 'agent', panel: 'tools' });
  });

  it.each([
    [false, 'settings', { section: 'agent', panel: 'browser' }],
    [true, 'browserExtensionLanding', {}],
  ])('浏览器收集的搜索入口按端型导航（移动端 %s）', async (mobile, name, query) => {
    const router = testRouter(mobile);
    await router.push(getFeatureShortcut('browser-capture')!.route);
    expect(router.currentRoute.value).toMatchObject({ name, query });
  });
});
