import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.LIGHTNOTE_TRASH_SCREENSHOTS || path.join(os.tmpdir(), 'lightnote-trash-review');
fs.mkdirSync(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const errors = [];
const capacities = [];
let scenarios = 0;
const requests = (page) =>
  page.evaluate(() => window.trashFixture.calls.filter((call) => call.url.endsWith('/trash/list')));
const scroll = (page) => page.locator('.trash-mobile-scroll, .table-body').first();

async function open(width, params = {}, height = 900) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'warning' && /intlify|Vue warn/.test(message.text())) errors.push(message.text());
  });
  await page.route(origin + '/api/**', (route) => route.abort());
  await page.goto(
    origin +
      '/e2e/trash.html?' +
      new URLSearchParams({ ...params, ...(width < 768 ? { renderProfile: 'mobile' } : {}) }),
  );
  await page.locator('.trash-loading-area[aria-busy="false"]').waitFor();
  await page.locator('.trash-name, .trash-empty-state').first().waitFor();
  return page;
}
async function fits(page) {
  const layout = await page.evaluate(() => ({
    width: innerWidth,
    bodyWidth: document.documentElement.scrollWidth,
    shell: document.querySelector('.trash-shell').getBoundingClientRect().toJSON(),
    toolbar: document.querySelector('.trash-toolbar').getBoundingClientRect().toJSON(),
  }));
  assert(layout.bodyWidth <= layout.width + 1, JSON.stringify(layout));
  assert(layout.shell.right <= layout.width + 1 && layout.toolbar.right <= layout.width + 1, JSON.stringify(layout));
  assert.equal(await page.getByText('下滑自动继续加载', { exact: true }).count(), 0);
}
async function screenshot(page, name) {
  await page.screenshot({ path: path.join(output, name + '.png'), animations: 'disabled' });
}
async function finishList(page) {
  for (let index = 0; index < 12; index++) {
    const before = (await requests(page)).length;
    await scroll(page).evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await page.waitForFunction(
      (before) =>
        window.trashFixture.calls.filter((call) => call.url.endsWith('/trash/list')).length > before ||
        Array.from(document.querySelectorAll('.is-complete')).some((element) =>
          element.textContent.includes('已全部显示'),
        ),
      before,
    );
    await page.waitForFunction(
      () => !document.querySelector('.table-loading, .trash-mobile-scroll .b-loading-inline[style=""]'),
    );
    if (await page.locator('.is-complete').count()) break;
  }
  await scroll(page).evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await page.locator('.trash-name').filter({ hasText: '最后一项 777.pdf' }).waitFor();
  const calls = await requests(page);
  assert.deepEqual(
    calls.map((call) => call.data.cursor),
    [null, '100', '200', '300', '400', '500', '600', '700'],
  );
  const capacityCalls = await page.evaluate(
    () => window.trashFixture.calls.filter((call) => call.url.endsWith('/trash/fileSize')).length,
  );
  assert.equal(capacityCalls, 1);
}

try {
  for (const width of [1440, 390, 320]) {
    for (const theme of ['day', 'night']) {
      for (const density of width === 1440 ? ['small', 'standard', 'large'] : ['large']) {
        const page = await open(width, { theme, density }, width === 1440 ? 900 : 844);
        await fits(page);
        const name = width + '-' + theme + '-' + density;
        if (width === 1440) {
          const metrics = await page.evaluate(() => {
            const rect = document.querySelector('.table-body').getBoundingClientRect();
            const rows = [...document.querySelectorAll('.table-row')].map((row) => row.getBoundingClientRect());
            return { count: rows.filter((row) => row.top >= rect.top && row.bottom <= rect.bottom).length };
          });
          capacities.push({ theme, density, count: metrics.count });
        }
        await screenshot(page, name);
        scenarios++;
        await page.close();
      }
    }
  }
  for (const theme of ['day', 'night']) {
    const values = capacities.filter((value) => value.theme === theme);
    assert(
      values.find((value) => value.density === 'small').count >
        values.find((value) => value.density === 'standard').count,
      JSON.stringify(values),
    );
    assert(
      values.find((value) => value.density === 'standard').count >=
        values.find((value) => value.density === 'large').count,
      JSON.stringify(values),
    );
  }
  for (const width of [768, 1280]) {
    const page = await open(width);
    await fits(page);
    await page.close();
    scenarios++;
  }
  for (const width of [1440, 390]) {
    const page = await open(width, {}, 844);
    if (width === 1440) {
      await page.locator('.table-row .b-checkbox').first().click();
      await page.locator('.trash-batch-bar').waitFor();
    } else {
      const before = await page.locator('.trash-toolbar').boundingBox();
      await page.locator('.mobile-top-bar__action--auxiliary').click();
      await page.locator('.mobile-page-actions__item').filter({ hasText: '批量操作' }).click();
      await page.locator('.trash-mobile-batch-bar').waitFor();
      await page.locator('.mobile-list-row').first().click();
      const after = await page.locator('.trash-toolbar').boundingBox();
      assert.equal(before.y, after.y);
      assert.equal(before.height, after.height);
    }
    await screenshot(page, width + '-batch');
    await finishList(page);
    assert(
      (await page.locator(width === 1440 ? '.trash-batch-bar' : '.mobile-page-header__title').textContent()).includes('1'),
    );
    const last = await page.locator('.trash-name').filter({ hasText: '最后一项 777.pdf' }).boundingBox();
    const bar = await page.locator(width === 1440 ? '.trash-batch-bar' : '.trash-mobile-batch-bar').boundingBox();
    assert(last.bottom === undefined ? last.y + last.height <= bar.y + 1 : last.bottom <= bar.y + 1);
    await screenshot(page, width + '-end');
    await page.close();
    scenarios++;
  }
  for (const width of [1440, 390]) {
    const page = await open(width);
    const before = await page.locator('.trash-toolbar').boundingBox();
    await page.getByRole('tab', { name: '笔记', exact: true }).click();
    await page.locator('.trash-name').filter({ hasText: '产品调研记录' }).waitFor();
    await page.getByPlaceholder('搜索已删除内容').fill('不存在的资料');
    await page.locator('.trash-empty-state').filter({ hasText: '没有找到匹配的内容' }).waitFor();
    const after = await page.locator('.trash-toolbar').boundingBox();
    assert.equal(before.y, after.y);
    assert.equal(before.height, after.height);
    assert(
      (await page.locator(width < 768 ? '.trash-mobile-summary' : '.resource-page-heading p').textContent()).includes(
        '777',
      ),
    );
    await screenshot(page, width + '-no-results');
    await page.getByRole('button', { name: '清除筛选', exact: true }).click();
    await page.locator('.trash-name').first().waitFor();
    await page.close();
    scenarios++;
  }
  for (const width of [1440, 390]) {
    const page = await open(width, { state: 'append-error' });
    await scroll(page).evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await page.locator('.trash-list-feedback').filter({ hasText: '后续内容加载失败' }).waitFor();
    assert.equal((await requests(page)).length, 2);
    await screenshot(page, width + '-append-error');
    await page.locator('.trash-list-feedback .b_btn').click();
    await page.waitForFunction(
      () => window.trashFixture.calls.filter((call) => call.url.endsWith('/trash/list')).length === 3,
    );
    await page.waitForFunction(
      () => !document.querySelector('.trash-list-feedback')?.textContent.includes('后续内容加载失败'),
    );
    const calls = await requests(page);
    assert.equal(calls[1].data.cursor, calls[2].data.cursor);
    await page.close();
    scenarios++;
  }
  for (const width of [1440, 390]) {
    const page = await open(width, { state: 'error' });
    assert((await page.locator('.trash-empty-state').textContent()).includes('加载失败'));
    await page.locator('.trash-empty-state .b_btn').click();
    await page.locator('.trash-name').first().waitFor();
    await page.close();
    scenarios++;
  }
  for (const state of ['empty', 'few']) {
    for (const width of [1440, 390]) {
      const page = await open(width, { state, theme: 'night' });
      await fits(page);
      if (state === 'empty') assert((await page.locator('.trash-empty-state').textContent()).includes('回收站为空'));
      await screenshot(page, width + '-' + state);
      await page.close();
      scenarios++;
    }
  }
  for (const width of [1440, 320]) {
    const page = await open(width, { locale: 'en-US', theme: 'night', finite: '1' });
    await fits(page);
    if (width < 768) {
      await page.locator('.mobile-top-bar__action--auxiliary').click();
      await page.locator('.mobile-page-actions__item').filter({ hasText: 'Select items' }).click();
      await page.locator('.trash-mobile-batch-bar').waitFor();
      const buttons = await page
        .locator('.trash-mobile-batch-bar button')
        .evaluateAll((nodes) => nodes.map((node) => ({ scroll: node.scrollWidth, client: node.clientWidth })));
      assert(
        buttons.every((item) => item.scroll <= item.client + 1),
        JSON.stringify(buttons),
      );
    }
    await screenshot(page, width + '-english');
    await page.close();
    scenarios++;
  }
  const details = await open(390);
  await details.locator('.mobile-list-row').nth(1).click();
  await details.locator('.trash-item-details').waitFor();
  const text = await details.locator('.trash-item-details').textContent();
  assert(text.includes('ff392acb3913ff27f32cf3851884b1dc8f5e5338.webp'));
  assert(text.includes('2026-11-04 00:58:34'));
  await screenshot(details, '390-item-details');
  await details.close();
  scenarios++;
  for (const width of [1440, 390]) {
    const page = await open(width);
    const openAction = async (action) => {
      if (width < 768) {
        await page.locator('.mobile-list-row').first().click();
        await page
          .locator('.mobile-page-actions__item')
          .filter({ hasText: action === 'restore' ? '恢复' : '彻底删除' })
          .click();
      } else
        await page
          .locator('.table-row .trash-' + (action === 'restore' ? 'restore' : 'delete'))
          .first()
          .click();
      await page.locator('.bAlert').waitFor();
    };
    await openAction('restore');
    await page.locator('.bAlert .b_btn').first().click();
    await page.locator('.bAlert').waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => window.trashFixture.calls.filter((call) => call.url.endsWith('/trash/restore')).length),
      0,
    );
    await openAction('restore');
    await page.locator('.bAlert .b_btn').last().click();
    await page.waitForFunction(() =>
      document.querySelector('.trash-mobile-summary, .resource-page-heading p')?.textContent.includes('776'),
    );
    await openAction('delete');
    assert.equal(await page.locator('.bAlert .danger_btn').count(), 1);
    await screenshot(page, width + '-delete-confirm');
    await page.locator('.bAlert .b_btn').last().click();
    await page.waitForFunction(() =>
      document.querySelector('.trash-mobile-summary, .resource-page-heading p')?.textContent.includes('775'),
    );
    await page.close();
    scenarios++;
  }
  for (const width of [1440, 390]) {
    for (const theme of ['day', 'night']) {
      const page = await open(width, { state: 'delete-outcome-unknown', theme, density: 'small' });
      if (width < 768) {
        await page.locator('.mobile-list-row').first().click();
        await page.locator('.mobile-page-actions__item').filter({ hasText: '彻底删除' }).click();
      } else {
        await page.locator('.table-row .trash-delete').first().click();
      }
      await page.locator('.bAlert .b_btn').last().click();
      const warning = page.getByText('暂时无法确认是否已删除。请先查看刷新后的列表，再决定是否重试。', { exact: true });
      await warning.waitFor();
      assert.equal(await page.locator('.b-message-error').count(), 0);
      await page.waitForFunction(() =>
        document.querySelector('.trash-mobile-summary, .resource-page-heading p')?.textContent.includes('776'),
      );
      await fits(page);
      await screenshot(page, `${width}-${theme}-delete-outcome-unknown`);
      await page.close();
      scenarios++;
    }
  }
  for (const width of [1440, 390]) {
    const page = await open(width);
    await page.getByPlaceholder('搜索已删除内容').fill('不存在的资料');
    await page.locator('.trash-empty-state').filter({ hasText: '没有找到匹配的内容' }).waitFor();
    if (width < 768) {
      await page.locator('.mobile-top-bar__action--auxiliary').click();
      await page.locator('.mobile-page-actions__item').filter({ hasText: '全部恢复' }).click();
    } else await page.getByRole('button', { name: '全部恢复', exact: true }).click();
    await page.locator('.bAlert').waitFor();
    assert((await page.locator('.bAlert').textContent()).includes('777'));
    await page.locator('.bAlert .b_btn').last().click();
    await page.waitForFunction(() =>
      document.querySelector('.trash-mobile-summary, .resource-page-heading p')?.textContent.includes('0'),
    );
    assert.equal(
      await page.evaluate(
        () => window.trashFixture.calls.filter((call) => call.url.endsWith('/trash/restoreAll')).length,
      ),
      1,
    );
    await page.close();
    scenarios++;
  }
  assert.deepEqual(errors, []);
  const report = { scenarios, capacities, output, errors };
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
