// 隔离存档，验证轻笺菜单 → 庄园指南 → 图鉴奖励、背包两条入口。
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';
import { manorModel } from '@lightnote/shared/manor';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:15173';
const browser = await chromium.launch({ channel: 'chromium' });
try {
  for (const [width, height, density] of [[1440, 800, 'standard'], [390, 844, 'compact'], [320, 568, 'comfortable']]) {
    const mobile = width < 700;
    const page = await browser.newPage({
      ...(mobile ? devices['Pixel 7'] : {}),
      viewport: { width, height },
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(8000);
    try {
      await page.goto(origin + '/e2e/manor-live.html?scenario=guide-rewards&controls=hidden&density=' + density +
        (mobile ? '&renderProfile=mobile&theme=night' : ''));
      const frame = page.frameLocator('iframe');
      const el = selector => frame.locator(selector);
      const size = () => el('#dialog').evaluate(d => [d.offsetWidth, d.offsetHeight]);
      await el('[data-action=manor-menu]:visible').click();
      await page.locator('[data-action=rules]').click();
      await el('.book-tabs').waitFor();
      const bounds = await size();
      assert.equal(await el('.book-tabs button').count(), mobile ? 6 : 7);
      await el('.book-foot').click();
      for (const filter of ['all', 'once', 'multi', 'flower']) {
        await el(`.book-filter [data-filter=${filter}]`).click();
        const expected = Object.values(manorModel.CROPS).filter(c => filter === 'all' || c.type === filter);
        assert.deepEqual(await el('.book-scroll tbody th').evaluateAll(rows => rows.map(r => r.firstChild.textContent)),
          expected.map(c => c.name));
        assert.deepEqual(await size(), bounds);
      }
      await el('.book-foot').click();
      for (const tab of ['fish', 'tank', 'facilities', 'points', 'collection']) {
        await el(`.book-tabs [data-tab=${tab}]`).click();
        assert.deepEqual(await size(), bounds);
      }
      await el('.book-foot').click();
      await el('[data-reward=streak-100]').waitFor();
      const rewardSize = await size();
      assert.ok(await el('[data-reward=dex-30]').isDisabled());
      for (const id of ['streak-100', 'week-all']) {
        await el(`[data-reward=${id}]`).dblclick();
        await el(`[data-reward=${id}]:disabled`).filter({ hasText: '已领取' }).waitFor();
        assert.deepEqual(await size(), rewardSize);
      }
      assert.equal(await el('[data-stock=moonorchid] b').innerText(), '× 1');
      await el('.dialog-close').click();
      assert.equal(await el('.book-tabs [aria-pressed=true]').getAttribute('data-tab'), 'collection');
      await el('.dialog-close').click();
      await el('[data-dock=bag]').click();
      await el('[data-action=growth-gifts]').click();
      assert.ok(await el('[data-reward=week-all]').isDisabled());
      assert.equal(await el('[data-stock=moonorchid] b').innerText(), '× 1');
      await page.keyboard.press('Escape');
      await el('.inventory-dialog').waitFor();
      assert.deepEqual(errors, []);
      console.log(width, density, '指南与稀有种子通过');
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
