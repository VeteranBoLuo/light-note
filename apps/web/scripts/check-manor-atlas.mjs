// 使用庄园正式 iframe 和隔离账号，检查外框、浏览位置、延迟加载与钓获交接。
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chromium' });
const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:15173';
try {
  for (const [width, height, density, night] of [
    [1280, 720, 'standard', false],
    [1024, 640, 'compact', true],
    [1440, 900, 'comfortable', false],
    [390, 844, 'standard', true],
    [320, 568, 'standard', false],
    [844, 390, 'standard', false],
  ]) {
    const mobile = width < 900;
    const page = await browser.newPage({
      ...(mobile ? devices['Pixel 7'] : {}),
      viewport: { width, height },
      colorScheme: night ? 'dark' : 'light',
      deviceScaleFactor: 1,
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
    });
    const failures = [];
    page.on('pageerror', (e) => failures.push(e.message));
    await page.routeWebSocket(/vite-hmr|[?&]token=/, () => {});
    await page.goto(origin + '/e2e/manor-live.html?scenario=atlas-known&controls=hidden&density=' +
      density + (mobile ? '&renderProfile=mobile' : '') + (night ? '&theme=night' : ''));
    page.setDefaultTimeout(12000);
    const frame = page.frameLocator('iframe');
    const el = (s) => frame.locator(s).first();
    const click = (s) => el(s).click();
    const category = (key) => click('.spec-tabs [data-kind="' + key + '"]');
    const bounds = async () => Promise.all(['#dialog', '.dialog-close', '.dialog-foot'].map((s) => el(s).boundingBox()));
    const grid = el('.atlas-grid');
    const offset = () => grid.evaluate((node) => node.scrollTop);
    await click('[data-dock="atlas"]');
    await grid.waitFor();
    const initial = await bounds();
    const stable = async () => assert.deepEqual(await bounds(), initial, width + ' 切换时画框或操作区发生位移');
    await category('fish');
    await stable();
    assert.ok(await grid.locator('[data-catalog-href]').count(), '屏外原画仍应按需加载');
    const top = await grid.evaluate((node) => {
      node.scrollTop = node.scrollHeight / 2;
      return node.scrollTop;
    });
    assert.ok(top > 0);
    await category('creature');
    await click('.spec-ranks [data-rank="3"]');
    await stable();
    assert.ok(await grid.locator('.atlas-card').count());
    assert.equal(await grid.locator('.atlas-card:not([data-rank="3"])').count(), 0);
    await click('.atlas-card');
    await el('.spec-notes').waitFor();
    await stable();
    await click('.spec-steps button:last-child');
    await stable();
    await click('.dialog-close');
    assert.equal(await el('.spec-ranks [data-rank="3"]').getAttribute('aria-pressed'), 'true');
    await category('fish');
    assert.equal(await offset(), top);
    const visible = await grid.evaluate((node) => [...node.children].find((card) =>
      card.offsetTop >= node.scrollTop && card.offsetTop < node.scrollTop + node.clientHeight)?.dataset.species);
    await click('.atlas-card[data-species="' + visible + '"]');
    const beforeBack = await el('#dialog').evaluate((node) => node.dataset.family);
    assert.equal(beforeBack, 'atlas-page');
    await click('.dialog-foot [data-action="atlas"]');
    assert.equal(await offset(), top);
    for (const name of ['crops', 'wildlife', 'missing']) {
      await category(name);
      await stable();
      await click(name === 'crops' ? '.atlas-card[data-crop="carrot"]' : '.atlas-card');
      await stable();
      if (name === 'crops') assert.equal(await frame.locator('.spec-stages img').count(), 3);
      if (name === 'wildlife') await click('[data-action="wildlife-greet"]');
      await click('.dialog-close');
    }
    await click('[data-action="collections"]');
    await stable();
    await click('.dialog-close');
    await grid.waitFor();
    await click('.dialog-close');

    // 以固定结果触发实际揭晓流程，不依赖随机出鱼，也不写入账号资产。
    let previous;
    for (const kind of ['clown', 'moonjelly']) {
      await el('body').evaluate((_, kind) => {
        const fish = state.fish.find((f) => f.kind === kind);
        void revealCaught({ fish, discovered: true }, null);
      }, kind);
      const paper = el('.reveal-paper');
      await paper.waitFor();
      await paper.evaluate((node) => Promise.all(node.parentNode.getAnimations().map((a) => a.finished)));
      const card = await el('.reveal-card').boundingBox();
      if (previous) assert.deepEqual(card, previous);
      previous = card;
      assert.ok(await paper.evaluate((n) => n.scrollWidth <= n.clientWidth && n.scrollHeight <= n.clientHeight), '钓获需完整显示');
      await click('.reveal-book');
      const target = el('.spec-arrival');
      await target.waitFor();
      assert.equal(await target.getAttribute('data-kind'), kind);
      assert.ok(await target.evaluate((n) => {
        const b = n.getBoundingClientRect(), g = n.parentElement.getBoundingClientRect();
        return b.top >= g.top && b.bottom <= g.bottom;
      }), '应直接定位到本次钓获');
      await click('.dialog-close');
    }
    assert.deepEqual(failures, []);
    await page.close();
    console.log(width, height, density, '图鉴与钓获通过');
  }
} finally {
  await browser.close();
}
