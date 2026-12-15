import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname));
const output = '/tmp/lightnote-density-workspaces';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const cases = [
  ['notes', '/noteLibrary', '.note-workspace-shell'],
  ['bookmarks', '/home', '.bookmark-main-panel'],
  ['files', '/cloudSpace', '.field-list'],
  ['todo', '/inbox?tab=todo', '.inbox-content'],
  ['search-home', '/search', '.search-shelf'],
  ['search', '/search?browse=1', '.result-panel'],
  ['organize', '/organize', '.governance-summary'],
  ['workbench', '/workbenches', '.workbenches-container, .mobile-today'],
  ['settings', '/settings', '.settings-page'],
  ['toolbox', '/toolbox?view=catalog', '.toolbox-home'],
];
async function checkResourceTabs(page) {
  const geometry = () => page.evaluate(() => {
    const bounds = element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return [x, y, width, height];
    };
    const header = [...document.querySelectorAll(
      '.resource-page-header h1, .section-nav-item, .resource-center-topbar, .scope-tabs, #search-center-input, #mobile-search-page-input',
    )].map(bounds);
    const tabs = [...document.querySelectorAll('.scope-tab')].map(button => {
      const [x, y, width, height] = bounds(button);
      const badge = button.querySelector('small').getBoundingClientRect();
      // A narrow strip may scroll horizontally to reveal the next tab.
      const left = x + button.parentElement.scrollLeft;
      return [left, y, width, height, badge.x - x + badge.width / 2, badge.y + badge.height / 2];
    });
    return { header, tabs };
  });
  await page.evaluate(async () => { await document.fonts.ready; });
  const initial = await geometry();
  assert.equal(initial.tabs.length, 5);
  for (const type of ['bookmark', 'note', 'file', 'todo', 'all']) {
    await page.locator(`.scope-tab.${type}`).click();
    await page.locator(`.scope-tab.${type}[aria-pressed="true"]`).waitFor();
    assert.deepEqual(await geometry(), initial, `Selecting ${type} shifted resource tabs`);
  }
  await page.locator('.result-item').first().waitFor();
  assert.deepEqual(await geometry(), initial, 'Loading search results shifted resource tabs');
}

try {
  for (const width of [1440, 900, 390].filter(
    (width) => !process.env.DENSITY_WIDTHS || process.env.DENSITY_WIDTHS.split(',').includes(String(width)),
  )) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    for (const [name, path, selector] of cases.filter(
      ([name]) => !process.env.DENSITY_MODULES || process.env.DENSITY_MODULES.split(',').includes(name),
    )) {
      await page.goto(`${origin}${path}${path.includes('?') ? '&' : '?'}${width < 1200 ? 'renderProfile=mobile' : ''}`);
      await page.locator(selector).first().waitFor({ state: 'visible', timeout: 15000 });
      for (const theme of ['day', 'night']) {
        let standardRootDisplay;
        for (const density of ['medium', 'small', 'large']) {
          await page.evaluate(
            async ({ density, theme }) => {
              const { default: useUserStore } = await import('/src/store/useUser.ts');
              const user = useUserStore();
              user.preferences.uiScale = density;
              user.preferences.theme = theme;
            },
            { density, theme },
          );
          await page.waitForTimeout(350);
          const state = await page.evaluate(() => ({
            density: document.documentElement.dataset.density,
            zoom: getComputedStyle(document.documentElement).zoom,
            rootDisplay: getComputedStyle(document.documentElement).display,
            overflow: document.documentElement.scrollWidth - innerWidth,
          }));
          assert.equal(state.zoom, '1');
          if (density === 'medium') standardRootDisplay = state.rootDisplay;
          assert.equal(
            state.rootDisplay,
            standardRootDisplay,
            'Density must not apply component display rules to html',
          );
          assert.equal(
            state.density,
            width < 1200 ? 'standard' : { medium: 'standard', small: 'compact', large: 'comfortable' }[density],
            `${name} ${width}`,
          );
          assert.ok(state.overflow <= 2, `${name}/${width}/${density} page overflow ${state.overflow}`);
          if (name === 'search') {
            const badge = await page.locator('.scope-tab.active small').boundingBox();
            assert(badge && badge.height <= 22 && badge.width >= badge.height - 1, 'Search count must stay compact');
            await checkResourceTabs(page);
          }
          if (name === 'organize') {
            const metrics = page.locator('.governance-summary__metric');
            assert.equal(await metrics.count(), 4);
            const first = await metrics.first().boundingBox();
            const last = await metrics.last().boundingBox();
            assert.equal(first.y === last.y, width > 920, 'Task cards need two rows on small screens');
            if (width >= 768 && state.density === 'standard') {
              assert.equal((await page.locator('.organize-nav-item.active').boundingBox()).height, 34);
            }
          }
          if (density !== 'medium')
            await page.screenshot({ path: `${output}/${name}-${width}-${theme}-${density}.png` });
        }
      }
      console.log(`PASS ${name} ${width}: three densities, two themes`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
