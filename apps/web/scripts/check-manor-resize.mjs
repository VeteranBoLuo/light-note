// 使用隔离存档和真实浏览器历史，验证跨断点重排不会重启游戏或重放交易。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:15173';
const browser = await chromium.launch({ channel: 'chromium' });
try {
  for (const [width, height, targetWidth, targetHeight, density] of [
    [390, 844, 844, 390, 'compact'],
    [320, 568, 568, 320, 'comfortable'],
    [1024, 768, 768, 1024, 'standard'],
    [1440, 810, 699, 732, 'comfortable'],
  ]) {
    const mobile = width < 768;
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(8000);
    await page.routeWebSocket(/vite-hmr|[?&]token=/, () => {});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const scene = page.frameLocator('iframe');
    const el = selector => scene.locator(selector).first();
    const click = selector => el(selector).click();
    const rotate = async (width, height) => {
      await page.setViewportSize({ width, height });
      await el('body').evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    await page.goto(origin + '/e2e/manor-live.html?scenario=market&controls=hidden&role=test&history=browser&density=' +
      density + (mobile ? '&renderProfile=mobile&theme=night' : ''));
    await el('.garden-scene').waitFor();
    let navigations = 0;
    page.on('framenavigated', frame => {
      if (frame.url().includes('/manor/index.html')) navigations++;
    });
    const revision = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('manor-fixture:market:manor-fixture-a')).revision);
    await click('[data-dock=shop]');
    await click('[data-market-key=tomato]');
    await click('[data-cmd="qty:5"]');
    const before = await revision();
    const trade = el('[data-cmd=trade]');
    const quote = await trade.innerText();
    assert.match(quote, /购买 5 包/);
    for (const [w, h] of [[targetWidth, targetHeight], [width, height]]) {
      await rotate(w, h);
      assert.ok(await trade.isVisible(), '旋转时商店不能关闭');
      assert.equal((await trade.innerText()).replace(/\s/g, ''), quote.replace(/\s/g, ''));
    }
    assert.equal(await revision(), before);
    await click('#dialog .dialog-close');
    await click('[data-dock=farm]');
    const tank = el('#tankProduction');
    await tank.getByRole('tab', { name: /观赏/ }).click();
    await rotate(targetWidth, targetHeight);
    assert.ok(await tank.getByRole('tab', { name: /观赏/, selected: true }).isVisible());
    await click('#tankProduction [data-action=production-close]');
    await click('#gameHud [data-action=level]:visible');
    await click('[data-action=growth-tab][data-tab=daily]');
    assert.ok(await el('[data-action=complete-daily]').evaluate(button => {
      const rect = button.getBoundingClientRect();
      const paper = button.closest('.gr-paper').getBoundingClientRect();
      return rect.top >= paper.top && rect.bottom <= paper.bottom &&
        button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }), '去完成应完整可点');
    await click('#dialog .dialog-close');
    await rotate(width, height);
    if (mobile) {
      await click('[data-action=manor-menu]:visible');
      const settings = page.locator('[data-action=reminder-settings]');
      await settings.click();
      await page.locator('.manor-back').waitFor();
      await page.goBack();
      await settings.waitFor();
      await page.goBack();
      await page.locator('.manor-settings-modal').waitFor({ state: 'hidden' });
      assert.equal(new URL(page.url()).hash, '#/knowledge-manor');
    }
    assert.equal(navigations, 0);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, height, density, '跨屏与浮层回归通过');
  }
} finally {
  await browser.close();
}
