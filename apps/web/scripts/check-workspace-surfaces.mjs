/** Browser regression for the real workspace routes. Requires local Web/API demo data.
 * Uses an isolated guest profile: no saved account, edits, AI calls or production URLs.
 * CHROME_PATH can select the locally installed browser; screenshots stay outside the repo.
 */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
const origin = process.env.WORKSPACE_TEST_ORIGIN || 'http://localhost:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname), 'Use a local preview');
const output = process.env.WORKSPACE_TEST_OUTPUT || join(tmpdir(), 'light-note-workspace-surfaces');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined),
  headless: true,
});
const cases = [
  { name: 'bookmarks', stat: '.filter-all-count', statToken: '--workspace-purple-stat', path: '/home', canvas: '.bookmark-main-panel', content: '.card-body', nav: '.filter-all-entry.active' },
  { name: 'notes', stat: '.note-count-chip', statToken: '--workspace-note-stat', path: '/noteLibrary', canvas: '.note-workspace-shell', content: '.note-card', nav: '.note-tree-root.is-browse-scope' },
  { name: 'files', stat: '.cloud-folder-row--all .cloud-folder-row__count', statToken: '--workspace-file-stat', path: '/cloudSpace', lightCanvas: 'white', canvas: '.field-list', content: '.file-card, .field-item', nav: '.cloud-folder-row.is-current' },
  { name: 'todo', path: '/inbox?tab=todo', lightCanvas: 'white', canvas: '.inbox-content', content: '.todo-summary-card, .todo-item', nav: '.todo-workspace-sidebar button.active' },
  { name: 'tags', lightCanvas: 'white', path: '/tag/surface-fixture', canvas: '.tag-space-main', content: '.tag-content', nav: '.tag-directory-row.is-active' },
  { name: 'resources', path: '/search', lightCanvas: 'white', canvas: '.result-panel', content: '.result-item:not(.result-item--inspected):not(.result-item--selected)', nav: '.scope-tab.active small' },
  { name: 'workshop', path: '/toolbox?view=catalog', lightCanvas: 'white', canvas: '.toolbox-home', content: '.toolbox-tool-card', nav: '.toolbox-group-filter .b-chip--selected' },
];
const failures = [], results = [];
function luminance(rgb) {
  const c = rgb.slice(0, 3).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
}
function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
// Switching from discovery to results must keep the same live, focused input.
async function checkResourceEntry(page) {
  await page.locator('.shelf-card').first().waitFor();
  const tabs = page.locator('.resource-center-section-bar .section-nav-item');
  const desktop = await tabs.first().isVisible();
  if (desktop) {
    const positions = () => page.locator('.resource-page-header h1, .section-nav-item').evaluateAll(elements =>
      elements.map(el => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x, y, width, height];
      }),
    );
    const initial = await positions();
    await tabs.last().click();
    await page.locator('.organize-sidebar').waitFor();
    assert.deepEqual(await positions(), initial, 'Switching to Organize moved the title or tabs');
    await tabs.first().click();
    await page.locator('.shelf-card').first().waitFor();
    assert.deepEqual(await positions(), initial, 'Returning to Search moved the title or tabs');
  }
  await page.locator('.shelf-card').first().click();
  const drawer = page.locator('.is-settled .resource-inspector-drawer');
  await drawer.waitFor();
  const bounds = await drawer.boundingBox();
  assert(Math.abs(bounds.y + bounds.height - page.viewportSize().height) < 1, 'Drawer must reach viewport bottom');
  if (desktop) assert.equal(bounds.y, 0, 'Desktop inspector must fill viewport height');
  else assert(bounds.y > 0, 'Mobile inspector must stay a bottom sheet');
  await drawer.locator('.b-drawer-body').evaluate(el => { el.scrollTop = el.scrollHeight; });
  const lastAction = await drawer.locator('.resource-inspector-actions button').last().boundingBox();
  assert(lastAction.y + lastAction.height <= bounds.y + bounds.height, 'Last action must be reachable');
  await drawer.locator('.b-drawer-close').click();
  await page.locator('.resource-inspector-drawer').waitFor({ state: 'hidden' });
  const field = page.locator('#search-center-input, #mobile-search-page-input');
  const before = await field.boundingBox();
  await field.fill('ln-empty-regression-592a64');
  await page.locator('.result-panel .empty-state').waitFor();
  const after = await field.boundingBox();
  assert.equal(after.x, before.x);
  assert.equal(after.y, before.y);
  assert(await field.evaluate(el => el === document.activeElement));
  const home = page.locator(desktop ? '.return-home button' : '.resource-center-topbar__back');
  await page.locator('.scope-tab.bookmark').click();
  await page.locator(desktop ? '.reset-results' : '.mobile-clear-filters').click();
  await page.locator('.scope-tab.all.active').waitFor();
  assert.equal(await field.inputValue(), 'ln-empty-regression-592a64', 'Clearing filters must preserve the keyword');
  await home.click();
  await page.locator('.search-shelf .browse').click();
  await page.locator('.result-item').first().waitFor();
  assert.equal(await field.inputValue(), '');
}

// Preview and batch selection have independent meanings even while hovering.
async function checkResourceCards(page, contentColor) {
  const preview = page.locator('.result-item--inspected');
  const other = page.locator('.result-item:not(.result-item--inspected)').first();
  const surface = locator => locator.evaluate(el => {
    const style = getComputedStyle(el);
    return { fill: style.backgroundColor, border: style.borderTopColor };
  });
  const initial = await preview.boundingBox();
  const next = await other.boundingBox();
  assert(next.y >= initial.y + initial.height, 'Illustrated results must stack without overlapping');
  await other.hover();
  await page.waitForTimeout(250);
  assert.notEqual((await surface(other)).border, (await surface(preview)).border, 'Hover must not imply preview');
  const toggle = page.locator('.select-visible-btn');
  const button = await toggle.boundingBox();
  const scope = page.locator('.search-header .public-search-scope');
  const row = await (await scope.isVisible() ? scope : page.locator('.desktop-result-controls .view-switch')).boundingBox();
  assert(button.y < row.y + row.height && button.y + button.height > row.y, 'Batch toggle must share a toolbar row');
  await toggle.click();
  await other.locator('.result-click-area').click();
  await page.waitForTimeout(250);
  assert.equal((await surface(preview)).fill, contentColor, 'Preview alone must not appear selected');
  assert.notEqual((await surface(other)).fill, contentColor, 'Checked resource needs selection fill');
  assert.deepEqual(await preview.boundingBox(), initial, 'Batch controls must not displace preview');
  await toggle.click();
  await page.mouse.move(0, 0);
}

try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 900, height: 1100 }, { width: 390, height: 844 }].filter(v => !process.env.WORKSPACE_TEST_WIDTH || v.width === Number(process.env.WORKSPACE_TEST_WIDTH))) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
    const page = await context.newPage();
    // TagSpace's independent API may be unavailable in a local server checkout.
    // Exercise the actual TagDetail component with explicit, non-personal contract fixtures.
    const tag = { id: 'surface-fixture', name: 'Surface review', description: 'Workspace visual fixture', iconUrl: '', sort: 0, createTime: null, lastActivityTime: null, counts: { bookmark: 1, note: 0, file: 0, total: 1 }, previewResources: [] };
    const fixture = async (route, data) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 200, data }) });
    await page.route('**/bookmark/getTagSpace', route => fixture(route, { tag, relatedTags: [] }));
    await page.route('**/bookmark/queryTagSpaces', route => fixture(route, { items: [tag], total: 1, page: 1, pageSize: 40, hasMore: false, filter: 'all', sort: 'default', keyword: '', includeEmpty: true, facets: { all: 1, bookmark: 1, note: 0, file: 0, empty: 0 }, overview: { tagTotal: 1, activeTagTotal: 1, emptyTagTotal: 0, covered: { bookmark: 1, note: 0, file: 0 } } }));
    await page.route('**/bookmark/queryTagSpaceResources', route => fixture(route, { items: [{ id: 'surface-resource', type: 'bookmark', title: 'Surface example', description: 'Non-personal browser fixture', url: 'https://example.com', iconUrl: '', fileType: '', fileSize: 0, folderName: '', createTime: null, updateTime: null, addedTime: null, tags: [] }], total: 1, page: 1, pageSize: 40, hasMore: false, keyword: '', type: 'all', sort: 'updated' }));

    let headerAction;
    for (const item of cases.filter(c => !process.env.WORKSPACE_TEST_MODULE || c.name === process.env.WORKSPACE_TEST_MODULE)) {
      const id = `${item.name}-${viewport.width}`;
      try {
        const url = new URL(item.path, origin);
        if (viewport.width < 1200) url.searchParams.set('renderProfile', 'mobile');
        await page.goto(url.toString());
        if (item.name === 'resources') await checkResourceEntry(page);
        await page.mouse.move(0, 0);
        await page.locator(item.canvas).first().waitFor({ state: 'attached', timeout: 15000 });
        await page.locator(item.content).first().waitFor({ state: 'attached', timeout: 15000 });
        for (const theme of ['day', 'night']) {
          await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
          // Existing controls animate colors; assert the settled surface, not an intermediate frame.
          await page.waitForTimeout(500);
          if (viewport.width === 1440 && ['bookmarks', 'notes', 'files', 'todo', 'tags'].includes(item.name)) {
            const measure = () => page.locator('.workspace-header-action').evaluate(button => {
              const { x, y, width, height } = button.getBoundingClientRect();
              const icon = button.querySelector('.btn-icon').getBoundingClientRect();
              return { x, y, width, height, iconX: icon.x, iconWidth: icon.width, gap: getComputedStyle(button).columnGap };
            });
            const current = await measure();
            headerAction ??= current;
            assert.deepEqual(current, headerAction, id + '/' + theme + ': header action shifted');
            if (item.name === 'bookmarks' && theme === 'day') {
              const modes = page.locator('.bookmark-modes button');
              for (const index of [1, 0]) {
                await modes.nth(index).click();
                await page.locator(`.bookmark-modes button:nth-child(${index + 1})[aria-pressed="true"]`).waitFor();
                assert.deepEqual(await measure(), headerAction, 'Bookmark mode changed header action');
              }
            }
          }
          // 卡片视图的外层透明，列表视图才绘制工作区底色。两种视图共用同一上传入口。
          if (item.name === 'files' && viewport.width >= 768) {
            const views = page.locator('.cloud-view-toggle button');
            const upload = page.locator('.upload-action');
            const initial = await upload.boundingBox();
            await views.first().click();
            await page.locator('.file-card').first().waitFor();
            assert.equal(await page.locator('.field-list').evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
            assert.equal(await page.locator('.file-card').first().evaluate(el => getComputedStyle(el).backgroundColor),
              theme === 'day' ? 'rgb(255, 255, 255)' : 'rgb(46, 48, 56)');
            assert.deepEqual(await upload.boundingBox(), initial, 'Card view moved upload');
            await views.last().click();
            await page.locator('.field-list--table .field-item').first().waitFor();
            assert.deepEqual(await upload.boundingBox(), initial, 'List view moved upload');
            await page.mouse.move(0, 0);
          }
          const checks = await page.evaluate(({ canvas, content, nav }) => {
            const read = (selector) => [...document.querySelectorAll(selector)].filter(e => e.getBoundingClientRect().width > 0).map(e => {
              const c = getComputedStyle(e);
              return { background: c.backgroundColor, image: c.backgroundImage, color: c.color, border: c.borderTopColor };
            });
            return { canvas: read(canvas), content: read(content), nav: read(nav) };
          }, item);
          const expected = theme === 'day' ? [item.lightCanvas === 'white' ? 'rgb(255, 255, 255)' : 'rgb(246, 247, 251)', 'rgb(255, 255, 255)'] : ['rgb(37, 39, 46)', 'rgb(46, 48, 56)'];
          if (viewport.width < 768 && ['bookmarks', 'notes'].includes(item.name)) {
            expected[0] = 'rgba(0, 0, 0, 0)';
          }
          for (const [role, color] of [['canvas', expected[0]], ['content', expected[1]]]) {
            assert(checks[role].length, `${id}: missing visible ${role}`);
            for (const c of checks[role]) {
              assert.equal(c.background, color, `${id}/${theme}/${role}`);
              assert.equal(c.image, 'none', `${id}/${theme}/${role}: tinted image`);
            }
          }
          for (const n of checks.nav) {
            const rgb = s => s.match(/[\d.]+/g).map(Number);
            assert(contrast(rgb(n.color), rgb(n.background)) >= 4.5, `${id}/${theme}: navigation contrast ${JSON.stringify(n)}`);
          }
          if (item.stat) {
            const borders = await page.evaluate(({ nav, statToken }) => {
              const probe = document.createElement('span');
              probe.style.color = 'var(' + statToken + ')';
              document.body.append(probe);
              const expected = getComputedStyle(probe).color;
              probe.remove();
              return [...document.querySelectorAll(nav)].filter(e => e.getBoundingClientRect().width > 0).map(e => ({ actual: getComputedStyle(e).borderTopColor, expected }));
            }, item);
            for (const border of borders) assert.equal(border.actual, border.expected, id + '/' + theme + '/stat-border');
            const stats = await page.evaluate(({ stat, statToken }) => {
              const probe = document.createElement('span');
              probe.style.color = 'var(' + statToken + ')';
              document.body.append(probe);
              const expected = getComputedStyle(probe).color;
              probe.remove();
              return [...document.querySelectorAll(stat)].filter(e => e.getBoundingClientRect().width > 0).map(e => ({ actual: getComputedStyle(e).color, expected }));
            }, item);
            for (const stat of stats) assert.equal(stat.actual, stat.expected, id + '/' + theme + '/stat');
          }
          await page.screenshot({ path: join(output, `${id}-${theme}.png`) });
          if (item.name === 'resources' && viewport.width === 1440) await checkResourceCards(page, expected[1]);
          results.push({ id, theme, checks });
        }
      } catch (error) {
        await page.screenshot({ path: join(output, `${id}-failure.png`) }).catch(() => {});
        failures.push(`${id}: ${error.message} (url=${page.url()})`);
        console.error(failures.at(-1));
      }
      console.log(id, failures.at(-1)?.startsWith(id + ':') ? 'FAIL' : 'PASS');
    }
    await context.close();
  }
} finally { await browser.close(); }
await writeFile(join(output, 'results.json'), JSON.stringify({ results, failures }, null, 2));
console.log(`Screenshots and computed colors: ${output}`);
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
