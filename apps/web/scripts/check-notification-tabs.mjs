import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

// Only the disposable notification fixture is used. No real notification is read or changed.
const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname));
const screenshotDir = process.env.LIGHTNOTE_SCREENSHOT_DIR;
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
async function fixture(params, width) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  const errors = [];
  page.setDefaultTimeout(6500);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(origin + '/e2e/notification-center.html?' + new URLSearchParams(params));
  if (!params.view) await page.locator('.nt-bell').click();
  await page.locator('.nt-item').first().waitFor();
  await page.waitForFunction(() => {
    const panel = document.querySelector('.notification-popover');
    return !panel || getComputedStyle(panel).transform === 'none';
  });
  return { page, errors };
}
async function geometry(page) {
  return page.locator('.nt-tabs').evaluate((el) => {
    const frame = (n) => {
      const { x, y, width, height } = n.getBoundingClientRect();
      return [x, y, width, height].map((v) => Math.round(v * 10) / 10);
    };
    const labels = [...el.querySelectorAll('.nt-tab-label')];
    return {
      labels: labels.map(frame),
      tabs: [...el.querySelectorAll('[role=tab]')].map(frame),
      toolbar: frame(el.closest('.nt-toolbar')),
      list: frame(document.querySelector('.nt-list')),
      popupOverflow: el.closest('.notification-popover') ? el.scrollWidth - el.clientWidth : 0,
      wrap: new Set(labels.map((n) => frame(n)[1])).size,
    };
  });
}
async function counts(params, width) {
  const { page, errors } = await fixture({ ...params, unread: 'off' }, width);
  const before = await geometry(page);
  const compact = !params.view;
  assert.equal(before.wrap, 1);
  assert.equal(before.popupOverflow, 0);
  assert.equal(before.tabs.length, compact ? (params.locale === 'zh-CN' ? 5 : 3) : 9);
  for (const count of [1, 9, 10, 99, 100, 0]) {
    await page.evaluate(
      (n) => window.dispatchEvent(new CustomEvent('fixture-notification-unread', { detail: n })),
      count,
    );
    const badges = page.locator('.nt-tab-badge');
    await page.waitForFunction(
      (n) => document.querySelectorAll('.nt-tab-badge').length === n,
      count ? (compact ? before.tabs.length - 1 : 6) : 0,
    );
    const labels = await badges.allTextContents();
    assert(labels.every((text) => text === (count > 99 ? '99+' : String(count))));
    assert.deepEqual(await geometry(page), before, JSON.stringify({ params, width, count }));
  }
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('fixture-notification-unread', { detail: 1 })));
  const mark = page.locator(compact ? '.nt-markall' : '.nt-page__markall');
  const save =
    screenshotDir && compact && params.locale === 'zh-CN' && params.density === 'medium' && params.theme === 'day';
  if (save) await page.locator('.notification-popover').screenshot({ path: join(screenshotDir, 'unread.png') });
  await mark.click();
  await page.locator('.nt-tab-badge').first().waitFor({ state: 'detached' });
  assert.deepEqual(await geometry(page), before);
  assert(await mark.isDisabled());
  if (save) await page.locator('.notification-popover').screenshot({ path: join(screenshotDir, 'all-read.png') });
  assert.deepEqual(errors, []);
  results.push({ ...params, width });
  await page.close();
}

async function checkDesktopPopover() {
  const { page, errors } = await fixture({ v1: '1', paging: '1' }, 1470);
  const popup = page.locator('.notification-popover');
  for (const [width, height, panelWidth, panelHeight] of [
    [1366, 648, 400, 440],
    [1399, 820, 400, 440],
    [1400, 820, 420, 500],
    [1470, 732, 420, 500],
    [1599, 780, 420, 500],
    [1600, 780, 450, 500],
    [1600, 812, 450, 560],
    [1799, 900, 450, 560],
    [1800, 900, 470, 560],
    [1920, 960, 470, 560],
    [2199, 960, 470, 560],
    [2200, 960, 480, 620],
    [2560, 1320, 480, 620],
    [3840, 2040, 480, 620],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => {
      const panel = document.querySelector('.notification-popover').getBoundingClientRect();
      const bell = document.querySelector('.nt-bell').getBoundingClientRect();
      return Math.abs(panel.right - bell.right) < 1;
    });
    const box = await popup.boundingBox();
    assert.deepEqual([box.width, box.height], [panelWidth, panelHeight]);
    assert(box.y + box.height < height);
    assert.equal((await geometry(page)).popupOverflow, 0);
    const footer = page.locator('.nt-open-page');
    const before = await footer.boundingBox();
    const scroll = await page.locator('.nt-list').evaluate((el) => {
      el.scrollTop = 80;
      return el.scrollTop;
    });
    assert(scroll > 0);
    assert.deepEqual(await footer.boundingBox(), before);
  }
  await page.setViewportSize({ width: 1920, height: 600 });
  assert((await popup.boundingBox()).height < 420, 'Short windows should limit popover height');
  await page.setViewportSize({ width: 1920, height: 960 });
  await page.getByRole('tab', { name: /成长/ }).click();
  await page.locator('[data-notification-id="example-3"]:only-child').waitFor();
  assert.equal(await page.locator('.nt-item').count(), 1);
  assert((await popup.boundingBox()).height < 300, 'One notification should not leave a full panel of empty space');
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkPopoverContent(locale, density, width) {
  const { page, errors } = await fixture({ readToggle: '1', locale, density }, width);
  const row = page.locator('[data-notification-id="preview-long"]');
  const title = row.locator('.nt-item-title');
  assert.equal(await row.locator('.nt-open').getAttribute('aria-label'), await title.innerText());
  assert(await title.evaluate((el) => el.scrollWidth > el.clientWidth), 'Expected a truncated long title');
  const text = await title.boundingBox();
  const actions = await row.locator('.nt-item-actions').boundingBox();
  const summary = await row.locator('.nt-item-content').boundingBox();
  assert(text.x + text.width <= actions.x, 'Title overlaps time or buttons');
  if (width < 1800) {
    assert(summary.y >= actions.y + actions.height && summary.x + summary.width > actions.x);
  } else {
    assert(summary.x + summary.width <= actions.x);
  }
  const before = await geometry(page);
  assert.equal(before.popupOverflow, 0);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('fixture-notification-unread', { detail: 100 })));
  await page.locator('.nt-tab-badge').filter({ hasText: '99+' }).first().waitFor();
  assert.deepEqual(await geometry(page), before);
  await page.locator('.nt-categories-more').click();
  await page.getByRole('menuitem', { name: /公开资源|Public resources/ }).click();
  await page.getByRole('tab', { name: /公开资源|Public resources/, selected: true }).waitFor();
  const after = await geometry(page);
  assert.equal(after.popupOverflow, 0);
  assert.deepEqual(after.tabs, before.tabs);
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkFollow(params, width) {
  const { page, errors } = await fixture({ v1: '1', follow: '1', ...params }, width);
  const url = page.url();
  const row = page.locator('[data-notification-id="example-0"]');
  const title = row.locator('.nt-open');
  assert.match(await title.innerText(), /小菠萝 关注了你/);
  assert(await row.evaluate((el) => el.classList.contains('unread')));
  await title.click();
  await page.locator('[data-notification-id="example-0"]:not(.unread)').waitFor();
  await title.press('Enter');
  assert.equal(page.url(), url);
  assert(await row.isVisible());
  assert.equal(await page.locator('.nt-detail, [role=dialog]').count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkMenuAndDelete(mobile) {
  const { page, errors } = await fixture(
    { v1: '1', ...(mobile ? { view: 'page', renderProfile: 'mobile' } : {}) },
    mobile ? 390 : 1280,
  );
  const row = page.locator('[data-notification-id="example-1"]');
  const more = row.locator('.nt-item-more');
  if (!mobile) {
    await more.press('Enter');
    await page.locator('[role=menuitem]:focus').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[role=menu]').waitFor({ state: 'hidden' });
    assert(await more.evaluate((el) => el === document.activeElement));
    const before = await geometry(page);
    await page.locator('.nt-categories-more').click();
    await page.getByRole('menuitem', { name: '公开资源' }).click();
    await page.getByRole('tab', { name: '公开资源', selected: true }).waitFor();
    const after = await geometry(page);
    assert.deepEqual(after.tabs, before.tabs, 'Moving a long category out of More shifted tab hit areas');
    assert.deepEqual(after.labels.slice(0, -1), before.labels.slice(0, -1));
    await page.locator('.nt-categories-more').click();
    await page.getByRole('menuitem', { name: '反馈' }).click();
    await page.getByText('暂无通知', { exact: true }).waitFor();
    assert(await page.locator('.nt-markall').isDisabled());
    await page.getByRole('tab', { name: '全部' }).click();
  } else {
    await page.locator('.nt-expand').click();
    await page.locator('.nt-category-grid button').first().waitFor();
    assert.equal(await page.locator('.nt-category-grid button').count(), 9);
    await page.locator('.nt-category-grid').getByText('反馈', { exact: true }).click();
    await page.getByText('暂无通知', { exact: true }).waitFor();
    await page.locator('.nt-state button').click();
  }
  for (const action of ['cancel', 'confirm']) {
    await more.click();
    await page.getByText('删除通知', { exact: true }).click();
    await page.locator('.bAlert').waitFor();
    assert.match(await page.locator('.bAlert').innerText(), /待办提醒.*整理本周读书笔记/);
    if (action === 'cancel') {
      if (mobile) await page.goBack();
      else await page.getByRole('button', { name: '取消', exact: true }).click();
      await page.locator('.bAlert').waitFor({ state: 'detached' });
      assert(await row.isVisible());
      assert.equal(await page.locator('body').getAttribute('data-delete-writes'), null);
    } else {
      await page.getByRole('button', { name: '删除', exact: true }).click();
      await row.waitFor({ state: 'detached' });
      assert.equal(await page.locator('body').getAttribute('data-delete-writes'), '1');
      assert.equal(await page.locator('.nt-item').count(), 6);
    }
  }
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkUnread(mobile) {
  const { page, errors } = await fixture(
    { v1: '1', paging: '1', view: 'page', ...(mobile ? { renderProfile: 'mobile' } : {}) },
    mobile ? 390 : 1440,
  );
  const toggle = page.getByRole('switch');
  await toggle.click();
  await page.waitForFunction(() => document.querySelectorAll('.nt-item.unread').length === 20);
  if (mobile) {
    await page.locator('.nt-item-more').first().click();
    await page.getByText('标记为已读', { exact: true }).click();
  } else await page.locator('.nt-read-state').first().click();
  await page.locator('[data-notification-id="example-0"]').waitFor({ state: 'detached' });
  for (let i = 0; i < 3; i++) {
    await page.locator('.nt-list').evaluate((el) => (el.scrollTop = el.scrollHeight));
    await page.waitForTimeout(150);
  }
  const ids = await page.locator('.nt-item').evaluateAll((rows) => rows.map((n) => n.dataset.notificationId));
  assert.deepEqual(ids, ['example-1', 'example-2', ...Array.from({ length: 23 }, (_, i) => 'example-' + (8 + i * 2))]);
  await page.getByRole('tab', { name: /反馈/ }).click();
  await page.locator('[data-notification-id="example-52"]').waitFor();
  await page.getByText('本分类标为已读', { exact: true }).click();
  await page.getByText('没有未读通知', { exact: true }).waitFor();
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  assert(await page.getByText('本类已读', { exact: true }).isDisabled());
  await page.locator('.nt-state button').click();
  await page.locator('[data-notification-id="example-0"]').waitFor();
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  assert.equal(await page.locator('.nt-item.unread').count(), 8);
  assert.deepEqual(errors, []);
  await page.close();
}

try {
  await checkDesktopPopover();
  for (const locale of ['zh-CN', 'en-US']) {
    for (const density of ['small', 'medium', 'large']) {
      for (const width of [1366, 1470, 1600, 1920, 2560]) await checkPopoverContent(locale, density, width);
    }
  }
  await checkFollow({}, 1280);
  await checkFollow({ view: 'page' }, 1440);
  await checkFollow({ view: 'page', renderProfile: 'mobile' }, 390);
  for (const mobile of [false, true]) {
    await checkMenuAndDelete(mobile);
    await checkUnread(mobile);
  }
  for (const theme of ['day', 'night']) {
    for (const locale of ['zh-CN', 'en-US']) {
      for (const density of ['small', 'medium', 'large']) {
        await counts({ theme, locale, density }, 1280);
        await counts({ theme, locale, density, view: 'page' }, 1440);
      }
      for (const width of [320, 390, 440])
        await counts({ theme, locale, view: 'page', renderProfile: 'mobile' }, width);
    }
  }
  console.log(
    'Notification filters, pagination, menus, confirmations and ' + results.length + ' layout combinations passed.',
  );
} finally {
  await browser.close();
}
