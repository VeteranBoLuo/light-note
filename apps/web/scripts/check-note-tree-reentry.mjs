import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const origin = process.env.RANGE_TEST_ORIGIN || 'http://127.0.0.1:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname));
const output = join(tmpdir(), 'lightnote-note-tree-reentry');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});

try {
  for (const [mobile, theme, density] of [
    [false, 'day', 'small'], [false, 'night', 'large'],
    [true, 'day', 'small'], [true, 'night', 'large'],
  ]) {
    const profile = `${mobile ? 'mobile' : 'desktop'}-${theme}-${density}`;
    const page = await browser.newPage({ viewport: mobile ? { width: 393, height: 852 } : { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const navigate = (path) => page.evaluate((path) => window.batchEntryFixture.router.push(path), path);
    const reads = () => page.evaluate(() => window.batchEntryFixture.treeReads);
    const row = (id) => page.locator(`.note-tree-row[data-note-tree-node-id="${id}"]`);

    try {
      await page.goto(`${origin}/e2e/batch-entry.html?module=notes&tree&noteScope&treeReentry&theme=${theme}${mobile ? '&renderProfile=mobile' : ''}`);
      await page.locator('.note-sort-item').first().waitFor();
      await page.evaluate(async (density) => {
        (await import('/src/composables/useUiDensity.ts')).applyUiDensity(density, false);
      }, density);
      if (mobile) {
        // Simulate an expanded branch remembered from a wider viewport.
        await page.evaluate(async () => {
          (await import('/src/store/noteWorkspace.ts')).default().expandedIds = new Set(['1', '2']);
        });
      } else {
        await row('1').locator('.note-tree-toggle[aria-expanded="false"]').click();
        await row('3').waitFor();
      }

      await navigate('/home');
      await page.evaluate(() => {
        window.batchEntryFixture.createRecipe();
        window.batchEntryFixture.treeReads.length = 0;
      });
      if (mobile) {
        await navigate('/noteLibrary');
        await page.locator('.note-sort-item').first().waitFor();
        assert.deepEqual(await reads(), [], `${profile}: keep the closed directory idle`);
        await page.locator('.note-mobile-directory').click();
        await page.locator('.note-drawer-directory-list').getByText('菜谱', { exact: true }).waitFor();
      } else {
        await page.locator('#nav-note-entry').click();
        await row('99').getByText('菜谱', { exact: true }).waitFor();
        await row('3').waitFor({ state: 'detached' });
        for (const control of ['.note-tree-toggle', '.note-tree-title']) {
          assert.equal(await row('1').locator(control).getAttribute('aria-expanded'), 'true', profile);
        }
      }
      assert.deepEqual(await reads(), mobile ? [{ parentId: null, depth: 1 }] : [
        { parentId: null, depth: 1 }, { parentId: '1', depth: 1 },
      ], profile);
      await page.screenshot({ path: join(output, `${profile}.png`) });
      if (mobile) await page.locator('.b-drawer-close').click();

      const beforeDetail = await reads();
      if (!mobile) {
        await navigate('/noteLibrary?preview=8');
        await page.locator('.note-readonly-preview').getByRole('heading', { name: '设计资料 8' }).waitFor();
        assert.deepEqual(await reads(), beforeDetail, `${profile}: previewing the note`);
      }
      await navigate('/noteLibrary/8');
      await page.locator('.note-container [data-reuse-resource-id="8"]').waitFor({ state: 'attached' });
      assert.deepEqual(await reads(), beforeDetail, `${profile}: opening the note`);
      await navigate('/noteLibrary');
      await page.locator('.note-sort-item').first().waitFor();
      assert.deepEqual(await reads(), beforeDetail, `${profile}: returning from the note`);
      assert.deepEqual(errors, [], profile);
      console.log(`${profile}: directory revalidated, note detail and return added zero directory reads`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
