/** Real page/editors with in-memory APIs. Start the local Web dev server first. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://127.0.0.1:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname), 'Use the local fixture');
const output = process.env.TEMPLATE_TEST_OUTPUT || join(tmpdir(), 'light-note-template-manager');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ||
    (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined),
  headless: true,
});
const errors = [];
const results = [];
const visibleRows = {};
const flowsOnly = process.argv.includes('--flows-only');
const profiles = [
  ...['day', 'night'].flatMap((theme) =>
    ['small', 'medium', 'large'].map((density) => ({
      theme,
      density,
      width: 1440,
      count: 20,
    })),
  ),
  { theme: 'day', width: 1280 },
  { theme: 'day', width: 1920 },
  { theme: 'night', width: 768 },
  { theme: 'day', width: 1280, locale: 'en-US', long: 1 },
  ...[320, 390].flatMap((width) => ['day', 'night'].map((theme) => ({ width, theme }))),
  { theme: 'night', width: 390, locale: 'en-US', noDescription: 1 },
  { theme: 'night', width: 1440, type: 'markdown' },
  { theme: 'day', width: 390, type: 'markdown' },
];
async function open(options = {}) {
  const mobile = (options.width || 1440) < 768;
  const page = await browser.newPage({
    viewport: { width: options.width || 1440, height: mobile ? 844 : 1000 },
    hasTouch: mobile,
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(45000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      errors.push('Unexpected real API request: ' + new URL(route.request().url()).pathname);
      return route.abort();
    },
  );
  const url = new URL('/e2e/note-template-manager.html', origin);
  for (const [key, value] of Object.entries(options)) url.searchParams.set(key, String(value));
  if (mobile) url.searchParams.set('renderProfile', 'mobile');
  await page.goto(url.href);
  await page.locator('.note-template-list').waitFor();
  return page;
}
async function preview(page, mobile = false) {
  if (mobile) await page.locator('.note-template-list').getByText('每周复盘', { exact: true }).click();
  await page.locator('.note-template-preview__title-row h2').waitFor();
  await page.locator('.note-template-body').waitFor();
}
async function edit(page, mobile = false, english = false, markdown = false) {
  if (mobile) await page.getByRole('button', { name: english ? 'More' : '更多', exact: true }).click();
  await page.getByRole(mobile ? 'menuitem' : 'button', { name: english ? 'Edit' : '编辑', exact: true }).click();
  await page
    .locator(markdown ? '.cm-content[contenteditable="true"]' : '.note-editor-body:not([data-preparing])')
    .waitFor();
  await page.locator('.note-editor-runtime-skeleton').waitFor({ state: 'detached' });
  await page.locator('.note-editor-warmup').waitFor({ state: 'detached' });
}
async function geometry(page, panel, mobile) {
  const data = await page.evaluate((selector) => {
    const node = document.querySelector(selector);
    const main = document.querySelector('.note-template-manager__main');
    const n = node.getBoundingClientRect(),
      m = main.getBoundingClientRect();
    return {
      left: n.left - m.left,
      right: m.right - n.right,
      share: n.width / m.width,
      overflow: document.documentElement.scrollWidth > innerWidth,
      belowScreen: n.top >= innerHeight,
      workspaceShare: document.querySelector('.resource-page-shell').getBoundingClientRect().width / innerWidth,
    };
  }, panel);
  assert.equal(data.overflow, false, 'No horizontal page overflow');
  assert(data.workspaceShare > 0.95, 'The workspace fills the available page width');
  assert.equal(data.belowScreen, false, 'Content must be reachable in the viewport');
  if (!mobile) {
    assert(data.share > 0.85, 'Content uses the available right workspace width');
    assert(
      data.left >= 0 && data.right >= 0 && Math.abs(data.left - data.right) < 3,
      'Balanced narrow outside gutters',
    );
  }
  return data;
}

try {
  for (const profile of flowsOnly ? [] : profiles) {
    const page = await open(profile);
    const mobile = profile.width < 768,
      english = profile.locale === 'en-US';
    const id = [
      profile.width,
      profile.theme,
      profile.density || 'medium',
      profile.locale || 'zh-CN',
      profile.type || 'html',
    ].join('-');
    await preview(page, mobile);
    const before = await geometry(page, '.note-template-preview__content-card', mobile);
    if (profile.width === 1440 && profile.count === 20 && profile.theme === 'day') {
      visibleRows[profile.density] = await page.locator('.note-template-list__scroll').evaluate((root) => {
        const box = root.getBoundingClientRect();
        return [...root.querySelectorAll('.note-template-list__item')].filter((row) => {
          const item = row.getBoundingClientRect();
          return item.top >= box.top && item.bottom <= box.bottom;
        }).length;
      });
    }
    await page.screenshot({ path: join(output, 'preview-' + id + '.png') });
    await edit(page, mobile, english, profile.type === 'markdown');
    const after = await geometry(page, '.note-template-content-editor', mobile);
    if (mobile) {
      assert.equal(await page.evaluate(() => document.documentElement.dataset.density), 'standard');
      const submit = await page.getByRole('button', { name: english ? 'Save' : '保存', exact: true }).boundingBox();
      assert(submit && submit.y + submit.height <= 845, 'Mobile save action remains visible');
    }
    await page.screenshot({ path: join(output, 'edit-' + id + '.png') });
    results.push({ id, before, after });
    console.log('PASS profile ' + id);
    await page.close();
  }
  if (!flowsOnly) {
    assert(visibleRows.small > visibleRows.medium, 'Compact density shows more complete template rows');
    assert(visibleRows.medium >= visibleRows.large, 'Comfortable density retains readable capacity');
  }

  const page = await open();
  await preview(page);
  await page.screenshot({ path: join(output, 'preview-single.png') });
  await page.getByRole('button', { name: '更多', exact: true }).click();
  await page.getByRole('menuitem', { name: '复制模板', exact: true }).click();
  await page.waitForFunction(() =>
    document.querySelector('.note-template-preview__title-row h2')?.textContent?.includes('副本'),
  );
  await page.getByRole('button', { name: '更多', exact: true }).click();
  await page.getByRole('menuitem', { name: '删除', exact: true }).click();
  await page.locator('.bAlert').getByRole('button', { name: '删除', exact: true }).click();
  await page.waitForFunction(() => window.__templateManagerFixture.templates.size === 1);
  await preview(page);
  await edit(page);
  await page.screenshot({ path: join(output, 'edit-single.png') });
  const name = page.locator('.note-template-edit__fields input').nth(0);
  await name.fill('浏览器保存验收');
  await page.locator('.note-editor-body p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' 浏览器正文修改');
  await page.evaluate(() => window.__templateManagerFixture.setFailure('save-error'));
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByText('Fixture request failed', { exact: true }).waitFor();
  assert.equal(await name.inputValue(), '浏览器保存验收', 'Failed save retains the draft');
  await page.evaluate(() => window.__templateManagerFixture.setFailure(''));
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.waitForFunction(() => [...window.__templateManagerFixture.templates.values()][0].revision === 2);
  assert(
    await page.evaluate(() =>
      [...window.__templateManagerFixture.templates.values()][0].content.includes('浏览器正文修改'),
    ),
  );
  await name.fill('版本冲突验收');
  await page.evaluate(() => window.__templateManagerFixture.setFailure('conflict'));
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('dialog').getByText('发现更新冲突', { exact: true }).waitFor();
  await page.getByRole('dialog').getByRole('button', { name: '另存为副本', exact: true }).click();
  await page.waitForFunction(() =>
    document.querySelector('.note-template-preview__title-row h2')?.textContent?.includes('版本冲突验收'),
  );
  await edit(page);
  await page.locator('.note-template-edit__fields input').nth(0).fill('未保存修改');
  await page.getByRole('button', { name: '新建模板', exact: true }).click();
  await page.locator('.bAlert').getByText('放弃未保存的修改？', { exact: true }).waitFor();
  await page.locator('.bAlert').getByRole('button', { name: '取消', exact: true }).click();
  assert.equal(await page.locator('.note-template-edit__fields input').nth(0).inputValue(), '未保存修改');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.locator('.bAlert').getByRole('button', { name: '放弃修改', exact: true }).click();
  await page.locator('[data-fixture-note-library]').waitFor();
  await page.close();

  for (const state of ['empty', 'list-error', 'detail-error', 'slow']) {
    const p = await open({ state });
    if (state === 'empty') await p.locator('.note-template-manager__empty').waitFor();
    if (state.endsWith('error')) {
      const title = state === 'list-error' ? '模板列表加载失败' : '模板详情加载失败';
      await p.getByText(title, { exact: true }).waitFor();
      assert.equal(await p.locator('.note-template-preview__actions').count(), 0);
      await p.screenshot({ path: join(output, state + '.png') });
      await p.evaluate(() => window.__templateManagerFixture.setFailure(''));
      await p
        .locator(state === 'list-error' ? '.note-template-list__status' : '.note-template-preview__status')
        .getByRole('button')
        .click();
      await preview(p);
    }
    if (state === 'slow') {
      await p.locator('.note-template-list').getByRole('status').waitFor();
      assert.equal(
        await p.locator('.note-template-manager__empty').count(),
        0,
        'Loading does not show successful empty state',
      );
      await preview(p);
    }
    await p.close();
  }
  const limited = await open({ count: 20 });
  await preview(limited);
  assert.equal(await limited.getByRole('button', { name: '新建模板', exact: true }).isDisabled(), true);
  await limited.getByRole('button', { name: '更多', exact: true }).click();
  assert.equal(await limited.getByRole('menuitem', { name: '复制模板', exact: true }).isDisabled(), true);
  await limited.close();
  const saving = await open({ count: 2 });
  await preview(saving);
  await edit(saving);
  await saving.locator('.note-template-edit__fields input').nth(0).fill('保存中的模板');
  await saving.evaluate(() => window.__templateManagerFixture.setFailure('slow-save'));
  await saving.getByRole('button', { name: '保存', exact: true }).click();
  const second = saving.locator('.note-template-list__item').nth(1);
  assert.equal(await second.isDisabled(), true, 'Saving prevents selecting a different template');
  await second.evaluate((button) => button.click());
  assert.equal(await saving.locator('.note-template-edit__fields input').nth(0).inputValue(), '保存中的模板');
  await saving.waitForFunction(() => window.__templateManagerFixture.templates.get('fixture-1').revision === 2);
  assert.equal(await second.isDisabled(), false);
  assert.equal(await saving.evaluate(() => window.__templateManagerFixture.templates.get('fixture-2').revision), 1);
  await saving.close();
  const creation = await open({ state: 'empty' });
  await creation.getByRole('button', { name: '新建模板', exact: true }).first().click();
  await creation.getByRole('button', { name: /新建富文本模板/ }).click();
  await creation.locator('.note-editor-body:not([data-preparing])').waitFor();
  await creation.locator('.note-template-edit__fields input').nth(0).fill('新建模板验收');
  await creation.getByRole('button', { name: '保存', exact: true }).click();
  await creation.waitForFunction(() =>
    document.querySelector('.note-template-edit__header h2')?.textContent?.includes('编辑模板'),
  );
  assert.equal(await creation.locator('.note-template-edit__fields input').nth(0).inputValue(), '新建模板验收');
  assert.equal(await creation.evaluate(() => window.__templateManagerFixture.templates.size), 1);
  await creation.close();
  const use = await open();
  await preview(use);
  await use.getByRole('button', { name: '使用此模板', exact: true }).click();
  await use.locator('[data-fixture-note-create]').waitFor();
  assert.match(await use.evaluate(() => location.hash), /templateId=fixture-1/);
  await use.close();

  assert.deepEqual(errors, [], 'No page errors or real API calls');
  await writeFile(join(output, 'results.json'), JSON.stringify({ profiles: results, visibleRows, errors }, null, 2));
  console.log(
    JSON.stringify({
      passedProfiles: results.length,
      visibleRows,
      flows: 'create/copy/delete/use/save-failure/conflict/discard/limits/loading/empty/retry/save-switch',
      errors,
      output,
    }),
  );
} catch (error) {
  console.error(JSON.stringify({ pageErrors: errors }));
  throw error;
} finally {
  await browser.close();
}
