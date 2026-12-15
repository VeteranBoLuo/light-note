import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

// 真实页面 + 本地模拟身份／接口；导航验收不访问账号、数据库或第三方服务。
const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://127.0.0.1:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname), 'Use a local Vite server');
const output = process.env.LIGHTNOTE_NAVIGATION_SCREENSHOTS || path.join(os.tmpdir(), 'lightnote-profile-navigation');
mkdirSync(output, { recursive: true });
const nativeSource = readFileSync(
  new URL('../../android/app/src/main/java/top/boluo66/lightnote/MainActivity.java', import.meta.url),
  'utf8',
);
const nativeBack = JSON.parse(
  nativeSource
    .split('\n')
    .find((line) => line.includes('light-note-system-back'))
    .trim()
    .replace(/,$/, ''),
);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const errors = [];
const sections = new Set(
  (process.env.LIGHTNOTE_NAVIGATION_SECTIONS || 'entries,nested,direct,desktop,relations').split(','),
);
let scenarios = 0;
let currentCase = '';
let activePage;
const entries = [
  ['admin', 'personCenter.admin', '.admin-mobile-page', '.common-container-back'],
  ['server', 'personCenter.serverManagement', '.infra-shell', '.infra-back'],
  ['growth', 'growth.entry', '.growth-page', '.growth-mobile-back'],
  ['store', 'entitlementStore.entry', '.store-page', '.mobile-top-bar__back'],
  ['search', 'personCenter.resourceCenter', '.search-center-route', '.resource-center-topbar__back'],
  ['organize', 'organize.title', '.organize-center-route', '.mobile-top-bar__back'],
  ['settings', 'settings.title', '.settings-page', '.settings-back'],
  ['trash', 'trash.title', '.ptrash-shell', '.mobile-top-bar__back'],
  ['community-profile', 'community.feed.profile', '.community-feed', '.mobile-top-bar__back'],
  ['co-build', 'personCenter.coBuild', '.co-build-page', '.co-build-page .mobile-back'],
  ['opinions', 'personCenter.feedback', '.opinion-page', '.common-container-back'],
  ['help', 'personCenter.help', '.help-container', '.help-mobile-exit'],
  ['updates', 'personCenter.changelog', '.logs-container', '.mobile-changelog-nav__back'],
  [
    'profile',
    'personCenter.editProfile',
    '.mobile-profile-page',
    '.mobile-profile-page .profile-toolbar > button:first-child',
  ],
  ['campaign', 'autumn.entry', '.campaign-page', '.mobile-top-bar__back'],
];
async function open(
  theme,
  width = 390,
  density = 'medium',
  initial = '/workbenches?renderProfile=mobile',
  role = 'root',
) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  page.setDefaultTimeout(15_000);
  activePage = page;
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.route('**/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (!pathname.startsWith('/api/')) return route.continue();
    let result = { status: 503, data: null, msg: '本地导航夹具：服务暂不可用' };
    if (pathname === '/api/user/me')
      result = {
        status: 200,
        data: {
          id: 'navigation-fixture',
          userName: 'navigation-fixture',
          alias: '导航验收',
          role,
          email: '',
          headPicture: '',
          storageUsed: 0,
          preferences: { theme, lang: 'zh-CN', uiScale: density },
        },
      };
    if (pathname === '/api/common/getHelpConfig')
      result = {
        status: 200,
        data: [
          { id: 'one', title: '导航说明一', section: '入门', content: '<p>本地验收文章一</p>' },
          { id: 'two', title: '导航说明二', section: '入门', content: '<p>本地验收文章二</p>' },
        ],
      };
    if (pathname === '/api/search/global')
      result = {
        status: 200,
        data: {
          items: [{ id: 'navigation-note', type: 'note', title: '导航验收笔记' }],
          total: 1,
          summaryTotals: { note: 1 },
          tagOptions: [],
          popularTags: [],
          historyCount: 0,
        },
      };
    if (pathname === '/api/community/feed/capabilities') result = { status: 200, data: { feedEnabled: true } };
    if (pathname === '/api/community/topics') result = { status: 200, data: [] };
    if (pathname === '/api/community/profiles/options/me')
      result = { status: 200, data: { userPublicId: 'navigation-fixture', enabled: true } };
    if (pathname === '/api/community/profiles/navigation-fixture')
      result = {
        status: 200,
        data: {
          userPublicId: 'navigation-fixture',
          name: '导航验收',
          isOwn: true,
          followingCount: 1,
          followerCount: 0,
          achievements: [],
          allAchievements: [],
          posts: { items: [], nextCursor: null },
        },
      };
    if (pathname === '/api/community/relations') {
      const query = new URL(route.request().url()).searchParams;
      const kind = query.get('kind');
      const own = query.get('scope') === 'me' && !query.has('userPublicId');
      const profile = !query.has('scope') && query.get('userPublicId') === 'navigation-fixture';
      if (own || profile) {
        const items =
          kind === 'following'
            ? [{ name: '已关注的成员', userPublicId: '00000000-0000-4000-8000-000000000001', profileEnabled: true }]
            : [];
        result = {
          status: 200,
          data: kind === 'summary' ? { followingCount: 1, followerCount: 0 } : { items, nextCursor: null },
        };
      }
    }
    if (pathname === '/api/trash/list')
      result = {
        status: 200,
        data: {
          items: [{ id: 'fixture-note', resourceType: 'note', name: '导航验收资料', deletedAt: '2026-11-04 10:00:00' }],
          total: 1,
          trashTotal: 1,
          hasMore: false,
          nextCursor: null,
        },
      };
    if (pathname === '/api/support/campaign-entry' || pathname.startsWith('/api/support/campaigns/'))
      result = {
        status: 200,
        data: {
          campaignKey: 'navigation',
          campaignVersion: 1,
          title: '导航活动',
          description: '',
          serverNow: '2026-11-04T00:00:00Z',
          startsAt: '2026-11-01T00:00:00Z',
          endsAt: '2026-12-01T00:00:00Z',
          lifecycle: 'active',
          checkoutEnabled: false,
          themeKey: 'autumn-desk-v1',
          packages: [],
        },
      };
    await route.fulfill({ json: result });
  });
  await page.goto(origin + initial);
  await page.waitForFunction(() => document.querySelector('#app')?.__vue_app__);
  return page;
}
async function navigate(page, target) {
  // 必须取已挂载应用的实例；HMR 后重新 import 路由模块可能创建第二个 history 所有者。
  await page.evaluate(
    (target) => document.querySelector('#app').__vue_app__.config.globalProperties.$router.push(target),
    target,
  );
}
async function waitProfile(page) {
  await page.locator('.person-center-layout').waitFor();
}
async function enter(page, entry) {
  const label = await page.evaluate(
    (key) => document.querySelector('#app').__vue_app__.config.globalProperties.$t(key),
    entry[1],
  );
  const trigger = page.locator('.person-center-layout').getByText(label, { exact: true }).first();
  await trigger.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const router = document.querySelector('#app').__vue_app__.config.globalProperties.$router;
    const stop = router.beforeEach(() => {
      window.navigationSourceScrollTop = document.querySelector('.person-menu-scroll').scrollTop;
      stop();
    });
  });
  await trigger.click();
  await page.locator(entry[2]).waitFor();
  await page.locator(entry[3]).first().waitFor();
  return page.evaluate(() => window.navigationSourceScrollTop);
}
async function back(page, selector, native) {
  if (native) assert.equal(await page.evaluate(nativeBack), 'handled', 'Android must consume the page Back action');
  else await page.locator(selector).first().click();
}
async function leaveProfile(page, native, source) {
  await back(page, '.profile-back', native);
  await page.waitForURL(origin + source);
  await page.locator('.person-center-layout').waitFor({ state: 'detached' });
}
try {
  if (sections.has('relations')) {
    currentCase = 'visitor/profile';
    const guest = await open('day', 390, 'medium', '/personCenter?renderProfile=mobile', 'visitor');
    await waitProfile(guest);
    assert.equal(await guest.locator('.profile-social').count(), 0);
    await guest.getByText('共建轻笺', { exact: true }).waitFor();
    assert.equal(
      await guest.locator('.profile-cover').evaluate((node) => getComputedStyle(node).backgroundImage.includes('url(')),
      false,
    );
    await guest.close();
    scenarios++;
    for (const mobile of [true, false]) {
      currentCase = mobile ? 'mobile/relations' : 'desktop/relations';
      const page = await open(
        'day',
        mobile ? 390 : 1440,
        'medium',
        mobile ? '/personCenter?renderProfile=mobile' : '/co-build',
      );
      if (mobile) {
        await waitProfile(page);
        assert.equal(
          await page
            .locator('.profile-cover')
            .evaluate((node) => getComputedStyle(node).backgroundImage.includes('url(')),
          false,
        );
      }
      const menu = page.locator('.navigation-right-area .navigation-icon').last();
      // 桌面头像菜单进入社区主页后查看关系，移动端可在个人中心直接查看。
      if (!mobile) {
        await menu.hover();
        const label = await page.evaluate(() =>
          document.querySelector('#app').__vue_app__.config.globalProperties.$t('community.feed.profile'),
        );
        await page.locator('.profile-actions').getByRole('button', { name: label }).click();
        await page.waitForURL('**/community/profile');
      }
      const social = page.locator(mobile ? '.profile-social' : '.profile-statistics');
      const following = social.getByRole('button', { name: /1\s*关注$/ });
      await following.waitFor();
      await social.getByRole('button', { name: /0\s*关注者/ }).click();
      const dialog = page.getByRole('dialog').filter({ has: page.getByRole('tab') });
      await dialog.getByText('还没有关注者', { exact: true }).waitFor();
      await dialog.getByRole('tab', { name: /关注\s*1/ }).click();
      await dialog.getByText('已关注的成员', { exact: true }).waitFor();
      if (mobile) assert.equal(await page.evaluate(nativeBack), 'handled');
      else await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      await following.click();
      await dialog.getByText('已关注的成员', { exact: true }).click();
      await page.waitForURL('**/community/people/00000000-0000-4000-8000-000000000001');
      assert.equal(await dialog.count(), 0);
      await page.goBack();
      await following.waitFor();
      if (mobile) await page.locator('.profile-social__home').click();
      await page.waitForURL('**/community/profile');
      await page.close();
      scenarios++;
    }
  }

  if (sections.has('entries'))
    for (const theme of ['day', 'night']) {
      const page = await open(theme);
      for (const native of [false, true]) {
        for (const entry of entries) {
          currentCase = `${theme}/${native ? 'Android' : 'header'}/${entry[0]}`;
          const source = '/workbenches?renderProfile=mobile';
          await page.locator('.mobile-top-bar__profile').click();
          await waitProfile(page);
          const scrollTop = await enter(page, entry);
          // 服务器管理和帮助中心会积累多条站内历史，模块退出须跨过内部记录。
          if (entry[0] === 'server') {
            await page.locator('.infra-page__tabs button').nth(2).click();
            await page.locator('.infra-page__tabs button').nth(3).click();
          }
          if (entry[0] === 'help') {
            await navigate(page, '/help?article=one');
            await navigate(page, '/help?article=two');
          }
          if (!native && ['co-build', 'community-profile', 'server', 'campaign'].includes(entry[0]))
            await page.screenshot({ path: path.join(output, `${entry[0]}-${theme}.png`) });
          await back(page, entry[3], native);
          await waitProfile(page);
          await page.waitForFunction(
            (top) => Math.abs(document.querySelector('.person-menu-scroll').scrollTop - top) < 2,
            scrollTop,
          );
          await leaveProfile(page, native, source);
          scenarios++;
        }
      }
      console.log(`${theme}: personal-center entry round trips passed`);
      // 不同一级来源的 query 也必须原样保留。
      for (const source of ['/home?renderProfile=mobile&tag=kept', '/inbox?tab=todo&renderProfile=mobile']) {
        await navigate(page, source);
        await page.locator('.mobile-top-bar__profile').click();
        await waitProfile(page);
        await enter(page, entries[0]);
        await back(page, '.common-container-back', true);
        await waitProfile(page);
        await leaveProfile(page, true, source);
        scenarios++;
      }
      await page.close();
    }

  if (sections.has('nested'))
    for (const native of [false, true]) {
      currentCase = `${native ? 'Android' : 'header'}/nested-pages-and-selection`;
      const page = await open('day');
      await page.locator('.mobile-top-bar__profile').click();
      await waitProfile(page);
      // 设置子页先回设置目录，再退出到个人中心。
      await enter(
        page,
        entries.find((entry) => entry[0] === 'settings'),
      );
      await page.locator('.settings-index-row').first().click();
      await page.locator('.settings-subhead-back').waitFor();
      await back(page, '.settings-subhead-back', native);
      await page.locator('.settings-index').waitFor();
      await back(page, '.settings-back', native);
      await waitProfile(page);
      await enter(page, entries[0]);
      for (const [target, root, selector] of [
        ['/overview', '.admin-data-page', '.admin-data-page__back'],
        ['/userMg', '.mobile-user-page', '.common-container-back'],
        ['/userOpinion', '.mobile-user-opinion-page', '.common-container-back'],
        ['/securityCenterMobile', '.security-mobile-content', '.security-mobile-icon'],
      ]) {
        currentCase = `${native ? 'Android' : 'header'}/${target}`;
        await navigate(page, target);
        await page.locator(root).waitFor();
        await back(page, selector, native);
        await page.locator('.admin-mobile-page').waitFor();
        scenarios++;
      }
      await back(page, '.common-container-back', native);
      await waitProfile(page);
      await enter(
        page,
        entries.find((entry) => entry[0] === 'co-build'),
      );
      currentCase = `${native ? 'Android' : 'header'}/co-build/detail`;
      await navigate(page, '/co-build/navigation');
      await page.locator('.co-build-detail .mobile-back').waitFor();
      await back(page, '.co-build-detail .mobile-back', native);
      await page.locator('.co-build-page').waitFor();
      await back(page, '.co-build-page .mobile-back', native);
      await waitProfile(page);
      scenarios++;
      for (const [entryName, menu, labelKey, selection] of [
        [
          'search',
          '.resource-center-topbar__menu',
          'resourceCenter.viewAll',
          '.resource-center-topbar.is-selection-mode',
        ],
        ['trash', '.mobile-top-bar__action--auxiliary', 'trash.batchSelect', '.trash-page.is-mobile-batch'],
      ]) {
        currentCase = `${native ? 'Android' : 'header'}/${entryName}/selection`;
        const entry = entries.find((item) => item[0] === entryName);
        await enter(page, entry);
        if (entryName === 'trash') await page.locator('.trash-mobile-list').waitFor();
        await page.locator(menu).click();
        const label = await page.evaluate(
          (key) => document.querySelector('#app').__vue_app__.config.globalProperties.$t(key),
          labelKey,
        );
        await page.getByRole('menu').getByRole('menuitem', { name: label, exact: true }).click();
        // 资源中心的批量选择已移到结果工具栏，必须有可选的个人资源。
        if (entryName === 'search') await page.locator('.result-toolbar .b-batch-toggle').click();
        await page.locator(selection).waitFor();
        const previousUrl = page.url();
        await back(page, entry[3], native);
        await page.locator(selection).waitFor({ state: 'hidden' });
        assert.equal(page.url(), previousUrl, 'first Back cancels selection');
        if (entryName === 'search') {
          await back(page, entry[3], native);
          await page.locator('.result-toolbar').waitFor({ state: 'hidden' });
        }
        await back(page, entry[3], native);
        await waitProfile(page);
        scenarios++;
      }
      await leaveProfile(page, native, '/workbenches?renderProfile=mobile');
      await page.close();
    }

  // 直接打开二级页、包括在模块内继续浏览后退出，都不能把子页留在个人中心前一条历史中。
  if (sections.has('direct'))
    for (const [initial, selector, module] of [
      ['/admin', '.common-container-back'],
      ['/help', '.help-mobile-exit', 'help'],
      ['/serverManagement/overview', '.infra-back', 'server'],
    ]) {
      currentCase = `direct/${initial}`;
      const page = await open('night', 390, 'medium', initial + '?renderProfile=mobile');
      await page.locator(selector).waitFor();
      if (module === 'help') await navigate(page, '/help?article=two');
      if (module === 'server') await page.locator('.infra-page__tabs button').nth(2).click();
      await back(page, selector, true);
      await waitProfile(page);
      await leaveProfile(page, true, '/workbenches');
      scenarios++;
      await page.close();
    }

  // 桌面三档密度检查新增共享返回接入不影响原有页面外壳。
  if (sections.has('desktop'))
    for (const theme of ['day', 'night'])
      for (const density of ['small', 'medium', 'large']) {
        currentCase = `PC/${theme}/${density}`;
        const page = await open(theme, 1440, density, '/co-build');
        await page.locator('.co-build-page').waitFor();
        assert.equal(await page.locator('.mobile-top-bar').count(), 0);
        await page.screenshot({ path: path.join(output, `co-build-pc-${theme}-${density}.png`) });
        scenarios++;
        await page.close();
      }
  assert.deepEqual(errors, [], 'No uncaught page errors');
  console.log(JSON.stringify({ scenarios, errors, screenshots: output }));
} catch (error) {
  console.error(JSON.stringify({ failed: currentCase, url: activePage?.url(), errors }));
  const state =
    activePage && !activePage.isClosed()
      ? await activePage
          .evaluate(() => ({
            url: location.pathname + location.search,
            history: history.state,
            expectedScroll: window.navigationSourceScrollTop,
            actualScroll: document.querySelector('.person-menu-scroll')?.scrollTop,
          }))
          .catch(() => null)
      : null;
  console.error(JSON.stringify({ failed: currentCase, state, errors }));
  throw error;
} finally {
  await browser.close();
}
