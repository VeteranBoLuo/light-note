// 只运行内存适配器中的虚构待办，不访问真实账号。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://127.0.0.1:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname));
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});

try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const rows = page.locator('.is-todo .result-item');
  const manage = page.locator('.manage-todos');
  const batch = page.locator('.b-batch-toggle');
  const undo = page.locator('.todo-undo-toast__undo');
  const button = (name) => page.getByRole('button', { name, exact: true });
  const action = () => page.evaluate(() => JSON.parse(document.documentElement.dataset.todoAction));
  async function visit(params, width = 1440) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(new URL('/e2e/search-todos.html?' + params, origin).href);
    await rows.first().waitFor();
    assert.equal(await manage.count(), 1);
  }

  await visit('onlyTodos');
  assert.equal(await batch.count(), 0);
  await button('标记完成').click();
  await undo.click();
  await button('标记完成').waitFor();
  assert.equal((await action()).url, '/api/todo/batch-status');
  await rows.nth(1).click();
  await button('恢复未完成').click();
  await rows.nth(1).getByText('未完成', { exact: true }).or(rows.nth(1).getByText('已逾期')).waitFor();
  assert.equal((await action()).url, '/api/todo/reopen');
  await button('删除待办').click();
  await button('取消').click();
  assert.equal(await rows.count(), 4);
  await button('删除待办').click();
  await button('删除').click();
  await rows.nth(3).waitFor({ state: 'detached' });
  assert.deepEqual((await action()).ids, ['todo-1']);
  await undo.click();
  await rows.nth(3).waitFor();

  await visit('theme=night&density=large');
  await batch.click();
  await page.locator('.is-note .result-item').click();
  await rows.first().click();
  await button('打开待办').waitFor();
  assert.equal(await rows.locator('[role="checkbox"],input[type="checkbox"]').count(), 0);
  assert.equal(await page.locator('.result-item--selected').count(), 1);
  await page.locator('.scope-tab.todo').click();
  await page.locator('.is-note .result-item').waitFor({ state: 'detached' });
  await page.locator('.scope-tab.all').click();
  await page.locator('.is-note .result-item--selected').waitFor();
  await batch.click();
  await page.locator('.scope-tab.todo').click();
  await page.locator('.desktop-result-controls .manage-todos').waitFor();
  assert.equal(await batch.count(), 0);

  await visit('workspace&density=small');
  await page.locator('.search-header-input input').fill('项目');
  await manage.click();
  const search = page.locator('.todo-hero-search input');
  await search.waitFor();
  assert.equal(await search.inputValue(), '项目');

  await visit('type=todo&renderProfile=mobile&theme=night', 390);
  await rows.nth(2).click();
  await button('删除待办').click();
  await page.getByRole('radio', { checked: true, name: /仅本次/ }).waitFor();
  await button('删除本次').click();
  await undo.waitFor();
  assert.deepEqual(await action(), { url: '/api/todo/v2/delete', ids: ['todo-2'], scope: 'current' });
  await undo.click();
  await rows.nth(3).waitFor();
  await rows.nth(2).click();
  await button('删除待办').click();
  await page.getByRole('radio', { name: /整个系列/ }).last().click();
  await button('删除整个系列').click();
  await rows.nth(3).waitFor({ state: 'detached' });
  assert.equal((await action()).scope, 'series');
  assert.equal(await undo.count(), 0);
  await visit('renderProfile=mobile', 390);
  await page.locator('.result-toolbar .is-icon-only').click();
  await page.locator('.result-item--list').first().waitFor();
  await batch.click();
  await rows.first().click();
  await button('标记完成').click();
  await undo.waitFor();
  const toast = await page.locator('.todo-undo-toast').boundingBox();
  const bar = await page.locator('.resource-batch-action-bar--mobile').boundingBox();
  assert.ok(toast.y + toast.height <= bar.y, '撤销提示不遮挡资料批量栏');
  await undo.click();

  assert.deepEqual(errors, []);
  console.log('资源中心待办入口、批量隔离、单项操作、撤销与系列删除通过');
} finally {
  await browser.close();
}
