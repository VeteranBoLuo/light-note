/** Real routes with intercepted local fixtures; no account or external service is used. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname));
const output = '/tmp/ln-todo-attention';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const reports = [];
const errors = [];
const capacities = {};
const cases = [
  ...['day', 'night'].flatMap((theme) =>
    ['small', 'medium', 'large'].map((density) => ({ width: 1440, theme, density, lang: 'zh-CN' })),
  ),
  ...[320, 390].flatMap((width) =>
    ['day', 'night'].map((theme) => ({ width, theme, density: 'small', lang: 'zh-CN' })),
  ),
  { width: 1440, theme: 'day', density: 'medium', lang: 'en-US', initialView: 'calendar' },
  { width: 390, theme: 'night', density: 'large', lang: 'en-US', initialView: 'matrix' },
  {
    width: 1440,
    theme: 'night',
    density: 'medium',
    lang: 'zh-CN',
    initialView: 'agenda',
    direct: true,
    multiple: true,
  },
  { width: 390, theme: 'day', density: 'medium', lang: 'zh-CN', initialView: 'calendar', direct: true },
];

try {
  for (const config of cases) {
    const { width, theme, density, lang, initialView = 'list', direct = false, multiple = false } = config;
    const context = await browser.newContext({
      viewport: { width, height: 960 },
      timezoneId: 'Asia/Singapore',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.clock.install({ time: new Date('2026-11-04T04:00:00Z') });
      const makeItem = (id, extra = {}) => ({
        id,
        title: id,
        description: '',
        status: 'pending',
        priority: 1,
        planVersion: 2,
        checklist: [],
        resourceRefs: [],
        tags: [],
        listId: null,
        dueAt: null,
        startAt: null,
        occurrenceDate: null,
        createdAt: '2026-11-01 08:00:00',
        updatedAt: '2026-11-04 08:00:00',
        ...extra,
      });
      const items = [
        makeItem('today-task', {
          title: (lang === 'zh-CN'
            ? '整理轻笺待办工作区的跨端交互体验，逐项核对导航角标、任务筛选、提醒时间与长标题的显示，并在本周评审前完成全部问题的记录和确认'
            : 'Review the todo workspace across desktop and mobile, verify navigation badges, task filters and reminder times, then record and confirm every issue before this week’s review'
          ).repeat(2),
          description:
            lang === 'zh-CN'
              ? '核对标题换行、描述阅读、日期与操作按钮，确保各个端型都能清楚阅读。'
              : 'Check title wrapping, descriptions, dates and actions on every supported screen size.',
          dueAt: '2026-11-04 18:00:00',
        }),
        ...Array.from({ length: 12 }, (_, index) =>
          makeItem(`future-${index}`, {
            priority: index === 0 ? 0 : 1,
            tags: index === 0 ? [{ id: 'design', name: '设计' }] : [],
            title: lang === 'zh-CN' ? `后续安排 ${index + 1}` : `Upcoming task ${index + 1}`,
            dueAt: '2026-11-06 18:00:00',
          }),
        ),
        makeItem('reminder-only', {
          title: lang === 'zh-CN' ? '打卡' : 'Check in',
          reminder: {
            mode: 'once',
            version: 1,
            channels: ['in_app'],
            nextAt: '2026-11-04 18:35:00',
            once: { type: 'fixed_at', fixedAt: '2026-11-04 18:35:00' },
          },
        }),
        ...(multiple
          ? [
              makeItem('overdue-task', { title: '核对昨天的工作记录', dueAt: '2026-11-03 18:00:00' }),
              makeItem('scheduled-task', { title: '今天的全天安排', occurrenceDate: '2026-11-04' }),
              makeItem('scheduled-overdue-task', { title: '昨天未完成的全天安排', occurrenceDate: '2026-11-03' }),
            ]
          : []),
      ];
      const requests = [];
      let failNextList = false;
      const attentionIds = ['today-task', 'overdue-task', 'scheduled-task', 'scheduled-overdue-task'];
      const attentionCount = () =>
        items.filter((item) => attentionIds.includes(item.id) && item.status === 'pending').length;
      const expectedCount = attentionCount();
      function filtered(query) {
        return items.filter(
          (item) =>
            (!query.status || query.status === 'all' || item.status === query.status) &&
            (query.scope !== 'attention' || (attentionIds.includes(item.id) && item.status === 'pending')) &&
            (query.groupKey !== 'focus' || attentionIds.includes(item.id)) &&
            (query.groupKey !== 'unassigned' || !attentionIds.includes(item.id)) &&
            (query.priority == null || query.priority === '' || item.priority === query.priority) &&
            (!query.tagIds?.length || query.tagIds.every(id => item.tags.some(tag => tag.id === id))) &&
            (!query.keyword || item.title.includes(query.keyword)) &&
            (!query.ids || query.ids.includes(item.id)),
        );
      }
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        let query = {};
        try {
          query = route.request().postDataJSON() || {};
        } catch {}
        requests.push([url.pathname, query]);
        const pendingItems = items.filter((item) => item.status === 'pending');
        const pending = pendingItems.length;
        const overdue = pendingItems.filter((item) => item.dueAt && item.dueAt < '2026-11-04 12:00:00').length;
        const dueToday = pendingItems.filter((item) => item.dueAt?.startsWith('2026-11-04')).length;
        const dated = pendingItems.filter((item) => item.dueAt || item.occurrenceDate).length;
        const counts = {
          lists: [],
          overview: {
            allTotal: pending,
            attention: attentionCount(),
            overdue,
            today: dueToday,
            week: pendingItems.filter((item) => item.dueAt && item.dueAt >= '2026-11-02' && item.dueAt < '2026-11-09')
              .length,
            scheduled: dated,
          },
          navigationCounts: {
            pending: { allTotal: pending, attention: attentionCount(), unassigned: pending, overdue, today: dueToday },
          },
          groupCounts: {},
        };
        let data = {};
        let status = 200;
        if (url.pathname === '/api/user/me')
          data = {
            id: 'attention-fixture',
            userName: 'fixture',
            alias: '测试用户',
            role: 'user',
            preferences: { todoView: initialView, theme, lang, uiScale: density },
          };
        else if (url.pathname === '/api/bookmark/queryTagList') data = [{ id: 'design', name: '设计' }, { id: 'test', name: '测试' }];
        else if (url.pathname === '/api/inbox/count' || url.pathname === '/api/todo/count')
          data = {
            todoPendingTotal: pending,
            pendingTotal: pending,
            todoAttentionTotal: attentionCount(),
            todoOverdueTotal: overdue,
            todoDueTodayTotal: attentionCount() - overdue,
          };
        else if (url.pathname === '/api/todo/workspace') {
          const selected = filtered(query);
          const pendingTotal = selected.filter((item) => item.status === 'pending').length;
          const completedTotal = selected.length - pendingTotal;
          if (failNextList && query.scope === 'all' && query.status === 'pending') {
            failNextList = false;
            status = 500;
          } else
            data = {
              ...counts,
              total: selected.length,
              nextCursor: null,
              statusTotals: { pending: pendingTotal, completed: completedTotal, all: selected.length },
              ...(query.presentation === 'series'
                ? {
                    items: [],
                    groups: (query.scope === 'attention' ? ['all'] : ['focus', 'unassigned']).flatMap((key) => {
                      const count = filtered({ ...query, groupKey: key }).length;
                      return count ? [{ key, nodeCount: count, instanceCount: count }] : [];
                    }),
                  }
                : { items: selected }),
            };
        } else if (url.pathname === '/api/todo/workspace/group')
          data = {
            nodes: filtered(query).map((item) => ({ kind: 'item', key: `todo:${item.id}`, item })),
            total: filtered(query).length,
            nextCursor: null,
          };
        else if (url.pathname === '/api/todo/complete') {
          items.find((item) => item.id === query.id).status = 'completed';
          data = { affected: 1 };
        } else if (/query.*List|\/list$/.test(url.pathname)) data = [];
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ status, data, msg: '' }),
        });
      });
      await context.routeWebSocket('**/*', (socket) => socket.close());
      const entry = width >= 768 ? page.locator('#nav-todo-entry') : page.locator('.mobile-bottom-nav__item').nth(3);
      await page.goto(
        `${origin}/inbox?tab=todo${width < 768 ? '&renderProfile=mobile' : ''}${direct ? '&attention=1' : ''}`,
      );
      await entry.locator('[role="status"]').waitFor();
      const openAll = async () => {
        const request = page.waitForRequest((request) => {
          if (new URL(request.url()).pathname !== '/api/todo/workspace') return false;
          const query = request.postDataJSON();
          return query.scope === 'all' && query.status === 'pending' && query.presentation === 'series' &&
            query.sort === 'smart' && !query.keyword && query.listId === undefined;
        });
        await entry.click();
        await request;
        await page.waitForFunction(() => !new URL(location.href).searchParams.has('todoEntry'));
        await page.locator('.todo-attention-context').waitFor({ state: 'hidden' });
      };
      const verifyAll = async () => {
        const active = page.locator(width >= 768 ? '.todo-workspace-sidebar button.active' : '.mobile-todo-heading__scope');
        assert((await active.textContent()).includes(lang === 'zh-CN' ? '所有任务' : 'All tasks'));
        await page.getByText(items[1].title, { exact: true }).waitFor();
        if (attentionCount()) assert.equal(await page.locator('.todo-item__title').first().textContent(), items[0].title);
      };
      const selectAttention = async () => {
        if (width < 768) await page.locator('.mobile-todo-heading__scope').click();
        await page.locator('.todo-workspace-sidebar:visible button')
          .filter({ hasText: lang === 'zh-CN' ? '需关注' : 'Needs attention' }).click();
        await page.locator('.todo-attention-context').waitFor();
      };
      if (!direct) {
        await openAll();
        await verifyAll();
        await page.screenshot({ path: `${output}/${width}-${theme}-${density}-${lang}-all.png`, animations: 'disabled' });
        await selectAttention();
      }
      await page.locator('.todo-attention-context').waitFor();
      await page.waitForFunction(() => !new URL(location.href).searchParams.has('attention'));
      await page.waitForFunction((count) => document.querySelectorAll('.todo-item').length === count, expectedCount);
      assert.equal(await page.locator('.todo-item').count(), expectedCount);
      assert.equal(await page.locator('.todo-status-tabs').count(), 0, 'Attention only contains pending tasks');
      const deadline = page.locator('.todo-item').filter({ hasText: items[0].title }).locator('.todo-item__meta');
      assert.match(await deadline.textContent(), lang === 'zh-CN' ? /今天.*截止/u : /Today.*Due/u);
      if (multiple) {
        assert.match(
          await page
            .locator('.todo-item')
            .filter({ hasText: '今天的全天安排' })
            .locator('.todo-item__meta')
            .textContent(),
          /今天.*计划日期/u,
        );
        assert.match(
          await page
            .locator('.todo-item')
            .filter({ hasText: '昨天未完成的全天安排' })
            .locator('.todo-item__meta')
            .textContent(),
          /计划已逾期/u,
        );
      }
      const title = page.locator('.todo-item__title').first();
      const titleSize = await title.evaluate((node) => ({
        height: node.getBoundingClientRect().height,
        lineHeight: parseFloat(getComputedStyle(node).lineHeight),
        fullHeight: node.querySelector('.todo-item__title-text')?.scrollHeight ?? node.scrollHeight,
      }));
      assert(titleSize.height <= titleSize.lineHeight * 2 + 1, 'List titles use at most two lines');
      assert(titleSize.fullHeight > titleSize.height, 'Long title fixture must exercise truncation');
      assert.equal(
        await title.locator('..').evaluate((node) => {
          const content = node.cloneNode(true);
          content.querySelector('.todo-item__priority')?.remove();
          return content.textContent.trim();
        }),
        items[0].title,
        'Time status belongs in the time column',
      );
      assert(
        requests.some(
          ([path, query]) =>
            path === '/api/todo/workspace' && query.scope === 'attention' && query.status === 'pending',
        ),
      );
      assert(!requests.some(([path]) => /preference/i.test(path)), 'Attention entry must preserve the preferred view');
      if (width >= 768)
        assert(
          await page
            .locator('.todo-workspace-sidebar button.active')
            .textContent()
            .then((text) => text.includes(lang === 'zh-CN' ? '需关注' : 'Needs attention')),
        );
      else
        assert(
          await page.locator('html').evaluate((element) => element.classList.contains('light-note-mobile-rendering')),
        );
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert.deepEqual(
        await page
          .locator('.todo-item__meta .todo-time-text')
          .evaluateAll((nodes) =>
            nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent),
          ),
        [],
      );
      const label = `${width}-${theme}-${density}-${lang}${direct ? '-direct' : ''}`;
      await page.screenshot({ path: `${output}/${label}.png`, animations: 'disabled' });
      await title.click();
      const detailTitle = page.locator('.todo-preview h2');
      await detailTitle.waitFor();
      assert.equal(await detailTitle.textContent(), items[0].title);
      assert(
        await detailTitle.evaluate((node) => node.scrollHeight <= node.clientHeight + 1),
        'Details show the full title',
      );
      if (theme === 'day' && density === 'medium' && lang === 'zh-CN')
        await page.screenshot({ path: `${output}/detail-${width}.png`, animations: 'disabled' });
      await page.locator(width < 768 ? '.b-drawer-page-header .mobile-page-header__back:visible' : '.b-drawer-close:visible').first().click();
      await detailTitle.waitFor({ state: 'hidden' });

      // Re-enter on the same page after clearing the scope; old search must not hide the counted task.
      await openAll();
      await verifyAll();
      await page.locator('.todo-item').nth(1).waitFor();
      if (width === 1440 && theme === 'day' && lang === 'zh-CN')
        capacities[density] = await page.locator('.todo-item').evaluateAll(
          (nodes) =>
            nodes.filter((node) => {
              const panel = node.closest('.inbox-scroll').getBoundingClientRect();
              const box = node.getBoundingClientRect();
              return box.top >= panel.top && box.bottom <= panel.bottom;
            }).length,
        );
      if (width >= 768) {
        await page.locator('.todo-hero-search input').fill('no-match');
        await page.locator('.todo-hero-search input').press('Enter');
        await page.locator('.inbox-empty').waitFor();
        const empty = page.locator('.inbox-empty');
        assert.equal(await empty.locator('h2').textContent(), lang === 'zh-CN' ? '没有匹配的待办' : 'No matching tasks');
        await empty.locator('button').click();
        await verifyAll();
        assert.equal(await page.locator('.todo-hero-search input').inputValue(), '');
        // Leave a search applied for the navigation reset and failed entry checks below.
        await page.locator('.todo-hero-search input').fill('no-match');
        await page.locator('.todo-hero-search input').press('Enter');
        await empty.waitFor();
      }
      const checkFailure = width === 1440 && theme === 'day' && density === 'medium' && lang === 'zh-CN';
      if (checkFailure) failNextList = true;
      await openAll();
      if (checkFailure) {
        await page.locator('.inbox-error').waitFor();
        assert.equal(await page.locator('.todo-item').count(), 0, 'Failed scope entry must not display old tasks');
        await page.locator('.inbox-error button').click();
      }
      await verifyAll();

      // A failed refresh keeps the scope visible and permits an ordinary retry.
      if (checkFailure) {
        failNextList = true;
        await openAll();
        await page.locator('.inbox-error, .inbox-error-banner').first().waitFor();
        await page.locator('.inbox-error button, .inbox-error-banner button').first().click();
        await verifyAll();
        await page.waitForFunction(() => !document.querySelector('.inbox-error, .inbox-error-banner'));
      }
      await selectAttention();
      await page.waitForFunction((count) => document.querySelectorAll('.todo-item').length === count, expectedCount);
      for (let remaining = expectedCount; remaining > 0; remaining--) {
        await page.locator('.todo-item__main-check').first().click();
        await page.waitForFunction((count) => document.querySelectorAll('.todo-item').length === count, remaining - 1);
      }
      await page
        .getByRole('heading', { name: lang === 'zh-CN' ? '暂无需要关注的待办' : 'No tasks need attention' })
        .waitFor();
      await page.waitForFunction((desktop) => {
        const entry = document.querySelector(desktop ? '#nav-todo-entry' : '.mobile-bottom-nav__item:nth-child(4)');
        return !entry?.querySelector('[role="status"]');
      }, width >= 768);
      await page.screenshot({ path: `${output}/${label}-empty.png`, animations: 'disabled' });
      await openAll();
      await verifyAll();
      if (width < 768 && lang === 'zh-CN') {
        await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
        const toolbar = page.locator('.todo-controls-row');
        const status = await toolbar.locator('.todo-status-tabs').boundingBox();
        const filter = toolbar.locator('.todo-mobile-filter');
        const trigger = await filter.boundingBox();
        assert(Math.abs(status.y - trigger.y) < 2 && status.x + status.width <= trigger.x);
        const sheet = page.locator('.todo-filter-sheet');
        const apply = sheet.getByText('应用筛选');
        await filter.click();
        await sheet.getByText('低', { exact: true }).click();
        await sheet.locator('input').fill('设计');
        assert.equal(await sheet.locator('.tags button').count(), 1);
        await sheet.getByText('设计', { exact: true }).click();
        await apply.click();
        await page.waitForFunction(() => document.querySelectorAll('.todo-item').length === 1);
        assert.equal(await page.locator('.todo-item__title').textContent(), items[1].title);
        const applied = requests.findLast(([path, q]) => path === '/api/todo/workspace' && q.presentation === 'series')[1];
        assert.equal(applied.priority, 0);
        assert.deepEqual(applied.tagIds, ['design']);
        await filter.click();
        await sheet.getByText('重置').click();
        await page.locator('.b-drawer-close:visible').click();
        await sheet.waitFor({ state: 'hidden' });
        await filter.click();
        for (const label of ['低', '设计'])
          assert.equal(await sheet.getByRole('button', { name: label, exact: true }).getAttribute('aria-pressed'), 'true');
        await sheet.getByText('重置').click();
        await apply.click();
        await page.getByText(items[2].title, { exact: true }).waitFor();
        await selectAttention();
        await page.locator('.todo-day__overview').click();
        await page.locator('.todo-overview-sheet').waitFor();
        assert.equal(await page.locator('.todo-overview-sheet > div').count(), 4);
        assert((await page.locator('.inbox-scroll').boundingBox()).height > 0);
        await page.locator('.b-drawer-close:visible').click();
        await page.locator('.todo-overview-sheet').waitFor({ state: 'hidden' });
        await page.locator('.todo-workspace-toolbar__views').getByText('日历').click();
        const sixth = page.locator('.todo-calendar-daynum[aria-label="2026/11/6"]');
        await sixth.click();
        assert.equal(await sixth.getAttribute('aria-pressed'), 'true');
        assert.match(await page.locator('.todo-calendar-daylist header').innerText(), /11月6日/);
      }
      reports.push(label);
      console.log(label);
    } catch (error) {
      await page.screenshot({ path: `${output}/failure.png` });
      console.error((await page.locator('body').innerText()).slice(0, 1800));
      throw error;
    } finally {
      await context.close();
    }
  }
  assert.deepEqual(errors, []);
  assert(
    capacities.small > capacities.medium,
    `Compact density must show more complete rows: ${JSON.stringify(capacities)}`,
  );
  console.log(JSON.stringify({ cases: reports.length, output, capacities, errors }));
} finally {
  await browser.close();
}
