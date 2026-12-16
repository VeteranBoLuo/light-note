import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname));
const output = process.env.LIGHTNOTE_VISUAL_OUTPUT || '/tmp/lightnote-cloud-upload-scroll';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const results = [];
const settle = (page) => page.waitForTimeout(200);
const snapshot = (page) =>
  page.locator('[data-mobile-resource-scroll]').evaluate((scroller) => {
    const viewport = scroller.getBoundingClientRect();
    const rows = [...scroller.querySelectorAll('.file-card,.field-item')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.bottom > viewport.top + 1 && rect.top < viewport.bottom;
      })
      .map((element) => ({
        name: element.querySelector('.file-card-name,.file-name')?.textContent?.trim(),
        top: element.getBoundingClientRect().top - viewport.top,
      }));
    return { top: scroller.scrollTop, rows };
  });
async function scroll(page, top) {
  await page.locator('[data-mobile-resource-scroll]').evaluate((element, value) => {
    element.scrollTop = value === 'end' ? element.scrollHeight : value;
  }, top);
  await settle(page);
}
async function upload(page, name, count = 1) {
  const total = await page.evaluate(() => window.cloudFixtureStore.fileTotal);
  // 模拟用户从全局入口打开选择器；每次打开绑定当前身份和会话。
  const choosing = page.waitForEvent('filechooser');
  await page.evaluate(async () => {
    (await import('/src/store/cloudUpload.ts')).default().openPicker(null);
  });
  await (
    await choosing
  ).setFiles(
    Array.from({ length: count }, (_, index) => ({
      name: count === 1 ? name : `${index}-${name}`,
      mimeType: 'application/zip',
      buffer: Buffer.from('cloud scroll fixture'),
    })),
  );
  await page.waitForFunction((expected) => window.cloudFixtureStore.fileTotal === expected, total + count);
  await page
    .locator('.cloud-upload-feedback .upload-receipt')
    .getByRole('status')
    .filter({ hasText: `已上传 ${count} 个文件` })
    .waitFor();
  await page
    .locator('.upload-receipt')
    .getByRole('button', { name: /^(关闭|Close)$/ })
    .click();
  await page.locator('.upload-receipt').waitFor({ state: 'hidden' });
  await settle(page);
}
async function dropFile(target, name) {
  await target.evaluate(async (element, name) => {
    const data = new DataTransfer();
    data.items.add(new File(['fixture'], name, { type: 'application/pdf' }));
    for (const type of ['dragenter', 'dragover', 'drop']) {
      const event = new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true });
      element.dispatchEvent(event);
      if (type !== 'dragenter' && !event.defaultPrevented) {
        throw new Error(`${name}: browser default not prevented for ${type}`);
      }
      await Promise.resolve();
    }
  }, name);
}

async function assertNoUploadsSince(page, start) {
  await settle(page);
  const uploads = await page.evaluate((start) => window.__cloudBatchFixture.requests.slice(start)
    .filter(({ url }) => /\/(checkFileNames|uploadFiles|confirmUpload)$/.test(url)).map(({ url }) => url), start);
  assert.deepEqual(uploads, []);
}

async function checkInlineRenameDrop(page) {
  await scroll(page, 0);
  const row = page.locator('.field-item').first();
  await row.hover();
  await row.locator('.handle-btn .file-more-button').last().click();
  await page.getByRole('menuitem', { name: '重命名' }).click();
  const start = await page.evaluate(() => window.__cloudBatchFixture.requests.length);
  await dropFile(row.locator('.edit-file-input input'), 'rename.pdf');
  await dropFile(page.locator('.cloud-folder-row--all'), 'rename-folder.pdf');
  await assertNoUploadsSince(page, start);
}

async function checkCloudPasteAndDrop(page) {
  const total = await page.evaluate(() => window.cloudFixtureStore.fileTotal);
  const start = await page.evaluate(() => window.__cloudBatchFixture.requests.length);
  const paste = (where) => page.evaluate((where) => {
    const data = new DataTransfer();
    data.items.add(new File(['fixture'], where + '.pdf', { type: 'application/pdf' }));
    const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    if (where === 'opening') window.__cloudBatchFixture.openQuickCapture();
    if (where === 'handled') event.preventDefault();
    const target = where === 'focus' ? document.activeElement :
      where === 'form' ? document.querySelector('.file-capture') : document.body;
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }, where);
  // 预览是独立全屏层，键盘焦点可能仍在背后的文件卡片。
  await page.locator('.file-card').first().click();
  const preview = page.locator('.fullscreen-preview');
  await preview.waitFor();
  await paste('body');
  await dropFile(preview, 'preview-content.pdf');
  await dropFile(page.locator('.cloud-container'), 'preview.pdf');
  await preview.locator('.header-close-btn').click();
  await preview.waitFor({ state: 'hidden' });

  // 同时覆盖桌面弹窗、移动抽屉和焦点落回 body 的情况。
  const mobile = page.viewportSize().width < 768;
  await page.locator(mobile ? '.mobile-folder-trigger' : '.cloud-folder-create').click();
  const dialog = page.locator('[role="dialog"]').filter({
    has: page.locator(mobile ? '.mobile-cloud-folder-drawer' : '.cloud-folder-editor'),
  });
  await dialog.waitFor();
  await paste('focus');
  await dropFile(dialog, 'dialog.pdf');
  await dropFile(page.locator(mobile ? '.b-drawer-mask' : '.mask-container').first(), 'backdrop.pdf');
  await dropFile(page.locator(mobile ? '.cloud-container' : '.cloud-folder-row--all'), 'behind-dialog.pdf');
  await page.evaluate(() => document.activeElement?.blur());
  await paste('body');
  await dialog.locator('.b-drawer-close,.modal-close').click();
  await dialog.waitFor({ state: 'hidden' });

  if (mobile) await page.locator('.mobile-cloud-search-toggle').click();
  const search = page.locator(mobile ? '.mobile-cloud-search input' : '.cloud-search-action input');
  await search.focus();
  await dropFile(search, 'search.pdf');
  for (const where of ['focus', 'body']) assert.equal(await paste(where), false, 'Leave native paste to the input');
  await search.blur();
  if (mobile) await page.locator('.mobile-cloud-search-toggle').click();

  // 弹窗正在异步加载时不能触发底层上传。加载后分别覆盖标题栏、抽屉、空白处和表单。
  await paste('opening');
  const shell = page.locator('.quick-capture-shell');
  await shell.locator('.file-capture__dropzone').waitFor();
  await page.waitForFunction(() => document.activeElement?.closest('.quick-capture-shell') != null);
  for (const where of ['focus', 'body', 'form']) assert.equal(await paste(where), true);
  await shell.locator('.file-list__item').nth(2).waitFor();
  assert.equal(await shell.locator('.file-list__item').count(), 3);
  await dropFile(shell, 'outside-dropzone.pdf');
  await dropFile(shell.locator('.file-capture__dropzone'), 'draft.pdf');
  await shell.locator('.file-list__item').nth(3).waitFor();
  assert.equal(await shell.locator('.file-list__item').count(), 4);
  await shell.locator('.modal-close,.b-drawer-close').click();
  await shell.waitFor({ state: 'hidden' });
  await paste('handled');
  await dropFile(page.locator('body'), 'page-background.pdf');
  const textDropAllowed = await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '普通文字');
    return ['dragover', 'drop'].every((type) =>
      document.body.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true })),
    );
  });
  assert.equal(textDropAllowed, true);
  await assertNoUploadsSince(page, start);
  await paste('direct');
  await page.waitForFunction((n) => window.cloudFixtureStore.fileTotal === n + 1, total);
  assert.equal(await page.evaluate(() => window.__cloudBatchFixture.files[0].fileName), 'direct.pdf');
  await dropFile(page.locator('.file-card').first(), 'direct-drop.pdf');
  await page.waitForFunction((n) => window.cloudFixtureStore.fileTotal === n + 2, total);
  assert.equal(await page.evaluate(() => window.__cloudBatchFixture.files[0].fileName), 'direct-drop.pdf');
}
try {
  for (const view of ['table', 'card']) {
    for (const width of [1280, 390]) {
      for (const theme of ['day', 'night']) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        const errors = [];
        let puts = 0;
        page.on('pageerror', (error) => errors.push(error.message));
        await page.route('**/*', (route) => {
          const url = new URL(route.request().url());
          if (url.origin !== origin) return route.abort();
          if (url.pathname.startsWith('/__cloud-upload-fixture__/')) {
            assert.equal(route.request().method(), 'PUT');
            puts++;
            return route.fulfill({ status: 200, body: '' });
          }
          return route.continue();
        });
        await page.goto(
          `${origin}/e2e/cloud-scroll.html?view=${view}&theme=${theme}&count=240&paged&renderProfile=${width < 768 ? 'mobile' : 'desktop'}`,
        );
        await page.locator('.file-card,.field-item').first().waitFor();
        await page.evaluate(async () => {
          window.cloudFixtureStore = (await import('/src/store/cloudSpace.ts')).default();
        });
        for (const density of width < 768 ? ['medium'] : ['medium', 'small', 'large']) {
          await page.evaluate(async (density) => {
            (await import('/src/composables/useUiDensity.ts')).applyUiDensity(density, innerWidth < 768);
          }, density);
          await settle(page);
          await scroll(page, 0);
          const name = `顶部上传-${density}.zip`;
          await upload(page, name);
          const atTop = await snapshot(page);
          assert.equal(atTop.top, 0, `${view}/${width}/${density}: stays at top`);
          assert.equal(atTop.rows[0]?.name, name, 'new file immediately visible');
          await page.screenshot({ path: `${output}/${view}-${width}-${theme}-${density}-top.png` });

          // 加载多页后选取第二页的阅读锚点，避免只验首屏。
          if ((await page.evaluate(() => window.cloudFixtureStore.filePage)) < 3) {
            await scroll(page, 'end');
            await page.waitForFunction(() => window.cloudFixtureStore.filePage >= 2);
            await scroll(page, 'end');
            await page.waitForFunction(() => window.cloudFixtureStore.filePage >= 3);
          }
          await scroll(
            page,
            await page.locator('[data-mobile-resource-scroll]').evaluate((element) => element.scrollHeight * 0.6),
          );
          const before = await snapshot(page);
          const pagesBefore = await page.evaluate(() => window.cloudFixtureStore.filePage);
          assert(before.top > 0);
          await upload(page, `浏览中上传-${density}.zip`);
          const after = await snapshot(page);
          const same = after.rows.find((row) => row.name === before.rows[0].name);
          assert(same, `${view}/${width}/${density}: reading file remains visible`);
          assert(
            Math.abs(same.top - before.rows[0].top) <= 2,
            `${view}/${width}/${density}: reading offset ${before.rows[0].top} -> ${same.top}`,
          );
          assert(await page.evaluate((pages) => window.cloudFixtureStore.filePage >= pages, pagesBefore));
          await page.screenshot({ path: `${output}/${view}-${width}-${theme}-${density}-reading.png` });
          await upload(page, `批量上传-${density}.zip`, 4);
          const afterBatch = await snapshot(page);
          const batchAnchor = afterBatch.rows.find((row) => row.name === after.rows[0].name);
          assert(
            batchAnchor && Math.abs(batchAnchor.top - after.rows[0].top) <= 2,
            `${view}/${width}/${density}: batch upload preserves reading position`,
          );
          results.push({
            view,
            width,
            theme,
            density,
            atTop: atTop.top,
            readingOffsetDelta: same.top - before.rows[0].top,
          });
          console.log('PASS upload scroll', view, width, theme, density);
        }
        assert.equal(puts, width < 768 ? 6 : 18);
        if (view === 'card') {
          await checkCloudPasteAndDrop(page);
          assert.equal(puts, width < 768 ? 8 : 20);
          console.log('PASS cloud paste and drop', width, theme);
        } else if (width >= 768) {
          await checkInlineRenameDrop(page);
          assert.equal(puts, 18);
          console.log('PASS inline rename drop', width, theme);
        }
        assert.deepEqual(errors, []);
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
  await writeFile(`${output}/results.json`, JSON.stringify(results, null, 2));
}
