// 只在隔离存档中验证日记、账本与商店之间的阅读路径。
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:15173';
const key = 'manor-fixture:journal:manor-fixture-a';
const browser = await chromium.launch({ channel: 'chromium' });
try {
  for (const [width, height, density, dark] of [
    [1280, 720, 'standard', false],
    [390, 844, 'compact', true],
    [320, 568, 'comfortable', false],
    [844, 390, 'standard', true],
  ]) {
    const mobile = width < 900;
    const page = await browser.newPage({
      ...(mobile ? devices['Pixel 7'] : {}),
      viewport: { width, height },
      deviceScaleFactor: 1,
      colorScheme: dark ? 'dark' : 'light',
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.routeWebSocket(/vite-hmr|[?&]token=/, () => {});
    page.setDefaultTimeout(8000);
    const frame = page.frameLocator('iframe');
    const el = (s) => frame.locator(s).first();
    const click = (s) => el(s).click();
    const size = () => el('#dialog').evaluate((d) => [d.offsetWidth, d.offsetHeight]);
    const open = async () => {
      await el('.farm-plot').waitFor();
      if (!(await page.locator('[data-action=memories]').isVisible())) await click('[data-action=manor-menu]:visible');
      await page.locator('[data-action=memories]:visible').click();
      await el('.diary-dialog').waitFor();
    };
    await page.goto(
      origin + '/e2e/manor-live.html?scenario=journal&controls=hidden&density=' + density +
      (mobile ? '&renderProfile=mobile' : '') + (dark ? '&theme=night' : ''),
    );
    await open();
    const initial = await size();
    await click('[data-diary-entry="fish:whale"]');
    await el('.diary-photo .journal-object').evaluate((img) => {
      const frame = img.closest('.diary-photo');
      if (img.offsetHeight > frame.clientHeight || img.offsetWidth > frame.clientWidth) throw Error('纪念照越界');
    });
    await click('.diary-turn');
    assert.match(await el('.diary-photo').innerText(), /星辉催熟肥/);
    assert.deepEqual(await size(), initial);
    await page.keyboard.press('Escape');
    await el('.diary-turn[aria-expanded=false]').waitFor();
    if (await el('.diary-back').isVisible()) await click('.diary-back');
    await click('.diary-record[data-kind=facility]');
    await click('.diary-cost');
    await el('button[data-flow=expense][aria-pressed=true]').waitFor();
    assert.doesNotMatch(await el('.ledger-filters').innerText(), /[0-9]/);
    const summary = () => el('.ledger-dialog footer small').innerText();
    assert.equal(await summary(), '近 9 笔收支 · 收入 +88');
    const active = 'button[data-bill][aria-expanded=true]';
    assert.match(await el(active).innerText(), /建造海水过滤器\s*−240/);
    assert.deepEqual(await size(), initial);
    await click('.journal-switch');
    assert.match(await el('#diaryEntryTitle').innerText(), /海水过滤器/);
    await click('.journal-switch');
    await click('button[data-flow=income]');
    assert.equal(await summary(), '近 9 笔收支 · 收入 +88');
    await click('button[data-bill="0"]');
    assert.match(await el('.ledger-equation:visible').innerText(), /5 积分 × 8 份/);
    await click('.journal-paper [data-tab=sell-crops]');
    await el('nav [data-tab=sell-crops][aria-pressed=true]').waitFor();
    await el('[data-market-key=pea]').waitFor();
    await click('[data-market-key=pea]');
    await click('[data-cmd=trade]');
    await click('[data-cmd=trade]');
    await page.waitForFunction((k) => JSON.parse(sessionStorage.getItem(k)).state.crops.pea === 2, key);
    await click('.farm-shop-dialog .dialog-close[aria-label=返回账本]');
    await el('button[data-flow=income][aria-pressed=true]').waitFor();
    assert.equal(await summary(), '近 10 笔收支 · 收入 +94');
    assert.match(await el(active).innerText(), /胡萝卜/);
    assert.deepEqual(await size(), initial);

    // 模拟旧账滚出保留范围。没有原始账目时，不能按当前建造价推算历史支出。
    await page.evaluate((k) => {
      const save = JSON.parse(sessionStorage.getItem(k));
      save.state.ledger = [];
      save.state.crops = {};
      sessionStorage.setItem(k, JSON.stringify(save));
    }, key);
    await page.reload();
    await open();
    await click('.diary-record[data-kind=facility]');
    assert.equal(await el('.diary-cost').count(), 0);
    await click('.journal-switch');
    assert.match(await el('.journal-empty').innerText(), /还没有庄园收支/);
    assert.equal(await summary(), '仅记录庄园收支');
    await el('.journal-paper [data-tab=seeds]').waitFor();
    assert.deepEqual(await size(), initial);
    assert.deepEqual(errors, []);
    await page.close();
    console.log('庄园日记与积分账本通过', width, height, density);
  }
} finally {
  await browser.close();
}
