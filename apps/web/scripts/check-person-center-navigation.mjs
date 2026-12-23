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
  (process.env.LIGHTNOTE_NAVIGATION_SECTIONS || 'entries,nested,direct,desktop,relations,headers').split(','),
);
let scenarios = 0;
let currentCase = '';
let activePage;
const pageBack = '.mobile-page-header__back';
const entries = [
  ['admin', 'personCenter.admin', '.admin-mobile-page', pageBack],
  ['server', 'personCenter.serverManagement', '.infra-shell', pageBack],
  ['growth', 'growth.entry', '.growth-page', pageBack],
  ['membership', 'membership.center', '.membership-page', pageBack],
  ['store', 'entitlementStore.entry', '.store-page', pageBack],
  ['search', 'personCenter.resourceCenter', '.search-center-route', '.resource-center-topbar__back'],
  ['organize', 'organize.title', '.organize-center-route', pageBack],
  ['settings', 'settings.title', '.settings-page', pageBack],
  ['trash', 'trash.title', '.ptrash-shell', pageBack],
  ['community-profile', 'community.feed.profile', '.community-feed', pageBack],
  ['co-build', 'personCenter.coBuild', '.co-build-page', pageBack],
  ['opinions', 'personCenter.feedback', '.opinion-page', pageBack],
  ['help', 'personCenter.help', '.help-center', pageBack],
  ['updates', 'personCenter.changelog', '.logs-container', pageBack],
  ['profile', 'personCenter.editProfile', '.mobile-profile-page', pageBack],
  ['campaign', 'autumn.entry', '.campaign-page', pageBack],
];
async function open(
  theme,
  width = 390,
  density = 'medium',
  initial = '/workbenches?renderProfile=mobile',
  role = 'root',
  lang = 'zh-CN',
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
          preferences: { theme, lang, uiScale: density },
        },
      };
    if (pathname === '/api/common/getHelpConfig')
      result = {
        status: 200,
        data: [
          { id: 'one', title: '导航说明一', helpSection: '入门', content: '<p>本地验收文章一</p>' },
          { id: 'two', title: '导航说明二', helpSection: '入门', content: '<p>本地验收文章二</p>' },
        ],
      };
    if (pathname === '/api/common/searchHelp')
      result = {
        status: 200,
        data: {
          terms: ['导航说明'],
          items: ['one', 'two'].map((id) => ({ id, heading: '', excerpt: '本地验收文章' })),
        },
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
  await back(page, pageBack, native);
  await page.waitForURL(origin + source);
  await page.locator('.person-center-layout').waitFor({ state: 'detached' });
}
// 同一视口连续换页，检查实际可点击区域、标题中点，以及不对称动作区是否挤压标题。
async function headerGeometry(page) {
  const headers = page.locator('.mobile-page-header:visible');
  await headers.first().waitFor();
  await page.evaluate(() =>
    document.fonts.ready.then(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    ),
  );
  assert.equal(await headers.count(), 1, currentCase);
  const { back, titleCenter, readable, separated } = await headers.evaluate((header) => {
    const back = header.querySelector('.mobile-page-header__back').getBoundingClientRect();
    const title = (header.querySelector('h1 button') || header.querySelector('h1')).getBoundingClientRect();
    const actions = header.querySelector('.mobile-page-header__actions').getBoundingClientRect();
    return {
      back: [back.left, back.top, back.width, back.height],
      titleCenter: (title.left + title.right) / 2,
      readable: title.width > 0 && title.height > 0 && header.querySelector('h1').textContent.trim().length > 0,
      separated: back.right <= title.left && title.right <= actions.left && actions.right <= innerWidth,
    };
  });
  assert(back[2] >= 44 && back[3] >= 44, currentCase);
  assert(readable && separated, currentCase);
  assert(Math.abs(titleCenter - page.viewportSize().width / 2) < 0.5, currentCase);
  return back;
}

try {
  if (sections.has('headers')) {
    for (const [width, theme, lang] of [
      [390, 'day', 'zh-CN'],
      [320, 'night', 'en-US'],
      [767, 'day', 'zh-CN'],
    ]) {
      const page = await open(theme, width, 'medium', '/personCenter?renderProfile=mobile', 'root', lang);
      await waitProfile(page);
      if (width === 767) await page.setViewportSize({ width, height: 390 });
      currentCase = `header/${width}/personCenter`;
      const baseline = await headerGeometry(page);
      for (const path of [
        '/settings',
        '/settings?section=appearance',
        '/co-build',
        '/co-build/navigation',
        '/campaign/navigation',
        '/growth',
        '/growth?section=rewards&reward=inventory',
        '/notifications',
        '/help',
        '/myInfo',
        '/updateLogs',
        '/opinions',
        '/overview',
        '/securityCenterMobile',
        '/serverManagement/overview',
        '/serverManagement/diagnostics',
        '/toolbox/tasks',
        '/toolbox/forms',
        '/toolbox/translation',
        '/toolbox/local-cutout',
        '/toolbox/image_watermark_remover',
        '/search/publications',
        '/manage/editBookmark/add',
        '/public-resources/fixture',
        '/community/profile',
        '/membership',
        '/store',
        '/organize',
        '/todo/new',
        '/manage/bookmarkMg',
        '/noteLibrary/templates',
        '/ptrash',
      ]) {
        currentCase = `header/${width}${path}`;
        await navigate(page, path);
        assert.deepEqual(await headerGeometry(page), baseline, currentCase);
        if (path === '/campaign/navigation') {
          // 活动页的商务按钮样式不能给公共返回键加底色或描边。
          const transparent = await page.locator(pageBack + ':visible').evaluate((button) => {
            const style = getComputedStyle(button);
            return (
              style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
              (style.borderTopWidth === '0px' || style.borderTopColor === 'rgba(0, 0, 0, 0)')
            );
          });
          assert(transparent, currentCase);
        }
        scenarios++;
      }
      await page.close();
    }
  }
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
            const search = page.locator('.help-mobile__search input');
            const results = page.locator('.help-mobile__row.is-article');
            await search.fill('导航说明');
            await results.nth(1).waitFor();
            await results.first().click();
            await page.locator('.help-article').waitFor();
            await back(page, entry[3], native);
            await results.nth(1).waitFor();
            assert.equal(await search.inputValue(), '导航说明');
            await page.goForward();
            await page.locator('.help-article').waitFor();
            await page.goBack();
            await results.nth(1).waitFor();
            await search.fill('');
            // 文章逐级返回到帮助首页，再从首页退出模块。
            await navigate(page, '/help?article=one');
            await navigate(page, '/help?article=two');
            await back(page, entry[3], native);
            await page.waitForURL('**/help?article=one*');
            await back(page, entry[3], native);
            await search.waitFor();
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
        await back(page, pageBack, true);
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
      await page.locator('.settings-index').waitFor({ state: 'hidden' });
      await back(page, pageBack, native);
      await page.locator('.settings-index').waitFor();
      await back(page, pageBack, native);
      await waitProfile(page);
      await enter(page, entries[0]);
      for (const [target, root, selector] of [
        ['/overview', '.admin-data-page', pageBack],
        ['/userMg', '.mobile-user-page', pageBack],
        ['/userOpinion', '.mobile-user-opinion-page', pageBack],
        ['/securityCenterMobile', '.security-mobile-content', pageBack],
      ]) {
        currentCase = `${native ? 'Android' : 'header'}/${target}`;
        await navigate(page, target);
        await page.locator(root).waitFor();
        await back(page, selector, native);
        await page.locator('.admin-mobile-page').waitFor();
        scenarios++;
      }
      await back(page, pageBack, native);
      await waitProfile(page);
      await enter(
        page,
        entries.find((entry) => entry[0] === 'co-build'),
      );
      currentCase = `${native ? 'Android' : 'header'}/co-build/detail`;
      await navigate(page, '/co-build/navigation');
      await page.locator('.co-build-detail').waitFor();
      await back(page, pageBack, native);
      await page.locator('.co-build-page').waitFor();
      await back(page, pageBack, native);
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
      ['/admin', pageBack],
      ['/membership', pageBack],
      ['/help', pageBack, 'help'],
      ['/serverManagement/overview', pageBack, 'server'],
    ]) {
      currentCase = `direct/${initial}`;
      const page = await open('night', 390, 'medium', initial + '?renderProfile=mobile');
      await page.locator(selector).waitFor();
      if (module === 'help') {
        await navigate(page, '/help?article=two');
        await page.locator('.help-article').waitFor();
        await back(page, selector, true);
        await page.locator('.help-mobile__search').waitFor();
      }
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
        const source = '/co-build?from=profile#list';
        const page = await open(theme, 1440, density, source);
        await page.locator('.co-build-page').waitFor();
        assert.equal(await page.locator('.mobile-top-bar').count(), 0);
        await page.screenshot({ path: path.join(output, `co-build-pc-${theme}-${density}.png`) });
        const avatar = page.locator('.navigation-right-area .navigation-icon').last();
        await avatar.hover();
        const menu = page.locator('.user-center-popover');
        await menu.locator('.user-top .points-balance-summary').waitFor();
        await menu.locator('.user-top .ai-quota-summary').waitFor();
        assert.equal(await menu.getByRole('button', { name: /浅色|深色|中文/ }).count(), 0);
        await menu.getByRole('button', { name: '会员中心', exact: true }).click();
        await page.locator('.membership-page').getByRole('button', { name: '返回', exact: true }).click();
        await page.waitForURL(origin + source);
        await avatar.hover();
        await menu.getByRole('button', { name: '设置', exact: true }).click();
        await page.locator('#set-theme').waitFor();
        await page.locator('[data-pref="lang"]').waitFor();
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
