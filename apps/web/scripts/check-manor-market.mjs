// 只使用 e2e 的隔离庄园存档。用正式的模型结算，检查报价、库存与弹框几何尺寸。
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chromium' });
const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:15173';
const key = 'manor-fixture:art:manor-fixture-a';
try {
  for (const [width, height, density, dark] of [
    [1440, 800, 'standard', false],
    [1024, 640, 'comfortable', true],
    [390, 844, 'compact', true],
    [320, 568, 'comfortable', false],
    [844, 390, 'standard', true],
  ]) {
    const mobile = width < 700 || height < 500;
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
    await page.goto(
      origin +
        '/e2e/manor-live.html?scenario=art&controls=hidden&density=' +
        density +
        (mobile ? '&renderProfile=mobile' : '') +
        (dark ? '&theme=night' : ''),
    );
    await page.waitForFunction((k) => !!sessionStorage.getItem(k), key);
    await page.evaluate((k) => {
      const save = JSON.parse(sessionStorage.getItem(k));
      Object.assign(save.state, {
        firstCompanionPending: null,
        wallet: 1204,
        xp: 30000,
        bait: 0,
        crops: { radish: 7, lavender: 2 },
      });
      sessionStorage.setItem(k, JSON.stringify(save));
    }, key);
    await page.reload();
    const f = page.frameLocator('iframe');
    const el = (s) => f.locator(s).first();
    const read = () => page.evaluate((k) => JSON.parse(sessionStorage.getItem(k)).state, key);
    const click = (s) => el(s).click();
    const act = (cmd) => click('[data-cmd="' + cmd + '"]');
    const pick = (id) => click('[data-market-key="' + id + '"]');
    const tab = (id) => click('#dialog nav [data-tab="' + id + '"]');
    const trade = async () => {
      const original = await el('[data-cmd=trade]').elementHandle();
      await act('trade');
      await original.waitForElementState('hidden');
    };
    await click('.farm-plot[data-plot="2"]');
    await click('#dialog [data-action=shop-tab][data-plot="2"]');
    await pick('tomato');
    await trade();
    await click('#dialog .pay [data-action=dialog-back]');
    assert.match(await el('#dialog .care-tags').innerText(), /第 3 块地/);
    await click('#dialog .dialog-close');
    await click('[data-dock=bag]');
    await click('#dialog [data-action=bag-tab][data-tab=crops]');
    await click('#dialog [data-action=shop-tab][data-tab=sell-crops]');
    await el('nav [data-tab=sell-crops][aria-pressed=true]').waitFor();
    await click('#dialog .dialog-close');
    await click('[data-dock=shop]');
    await act('mode:buy');
    const box = () => el('#dialog').evaluate((d) => [d.offsetWidth, d.offsetHeight]);
    const initial = await box();
    const check = async () => {
      assert.deepEqual(await box(), initial);
      const clipped = await el('#dialog').evaluate((d) =>
        [...d.querySelectorAll('.counter, .trade, .dialog-body, .pay, header, nav, .facts')]
          .filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)
          .map((e) => [e.className, e.clientWidth, e.scrollWidth, e.clientHeight, e.scrollHeight]),
      );
      assert.deepEqual(clipped, [], width + ' ' + (await el('.counter').innerText()));
    };
    await check();
    const first = await read();
    await pick('radish');
    await act('qty:5');
    await trade();
    assert.equal((await read()).seeds.radish, first.seeds.radish + 5);
    assert.equal((await read()).wallet, 1190);
    await check();
    await pick('corn');
    await tab('aquatic');
    const bait = await el('[data-market-key=bait]').innerText();
    assert.match(bait, /8\s*积分 \/ 份/);
    assert.doesNotMatch(bait, /10 份/);
    assert.match(await el('[data-cmd=trade]').innerText(), /购买 1 份/);
    await act('qty:10');
    assert.match(await el('[data-cmd=trade]').innerText(), /购买 10 份/);
    await trade();
    assert.equal((await read()).bait, 10);
    assert.equal((await read()).wallet, 1114);
    await pick('fry');
    for (let n = 1; n <= 2; n++) {
      await trade();
      await check();
      assert.equal((await read()).fish.length, first.fish.length + n);
      await act('cancel');
    }
    assert.ok(await el('[data-cmd=trade]').isDisabled());
    await tab('seeds');
    assert.equal(await el('[data-market-key=corn]').getAttribute('aria-pressed'), 'true');
    if (mobile) {
      await tab('facilities');
      await pick('purifier');
    } else {
      await click('#dialog .dialog-close');
      await click('#purifierSpot');
      await click('#dialog [data-action=facility-shop]');
      await el('[data-market-key=purifier][aria-pressed=true]').waitFor();
    }
    await trade();
    await act('cancel');
    assert.equal((await read()).wallet, 1066);
    await trade();
    await trade();
    await check();
    assert.equal((await read()).wallet, 826);
    assert.ok((await read()).purifier);
    await act('mode:sell');
    await pick('radish');
    await act('plus');
    await trade();
    assert.equal((await read()).crops.radish, 7);
    await trade();
    assert.equal((await read()).crops.radish, 5);
    assert.equal((await read()).wallet, 832);
    await act('bulk');
    await trade();
    assert.equal((await read()).wallet, 853);
    await check();
    await tab('sell-fish');
    await pick('moonjelly');
    await check();
    await trade();
    await trade();
    const sold = await read(),
      receipt = sold.buybacks[0];
    assert.equal(receipt.fish.kind, 'moonjelly');
    await act('mode:buyback');
    await check();
    await trade();
    assert.equal((await read()).wallet, sold.wallet - receipt.buybackPoints);
    assert.ok((await read()).fish.some((x) => x.id === receipt.fish.id));
    await act('mode:sell');
    await act('bulk');
    await check();
    assert.match(await el('.counter').innerText(), /无法赎回/);
    await trade();
    assert.equal((await read()).buybacks.length, 10);
    assert.deepEqual((await read()).fishSlots, first.fishSlots);
    await act('mode:buyback');
    await check();
    await act('mode:buy');
    await tab('facilities');
    await pick('beehive');
    const beforeBuild = (await read()).wallet;
    await trade();
    await trade();
    assert.equal((await read()).wallet, beforeBuild - 160);
    assert.ok((await read()).beehive);
    // 旧回执按原价赎回，过期记录离柜。低等级与低余额都能选中预览。
    await page.evaluate((k) => {
      const save = JSON.parse(sessionStorage.getItem(k));
      delete save.state.buybacks[0].buybackPoints;
      for (const receipt of save.state.buybacks.slice(1)) receipt.soldAt -= 25;
      save.state.wallet = save.state.buybacks[0].points;
      save.state.xp = 0;
      sessionStorage.setItem(k, JSON.stringify(save));
    }, key);
    await page.reload();
    await click('[data-dock=shop]');
    await tab('facilities');
    await pick('composter');
    assert.match(await el('.counter').innerText(), /尚未解锁/);
    await check();
    await act('mode:buyback');
    assert.equal(await f.locator('.receipt[data-market-key]').count(), 1);
    assert.match(await el('.counter').innerText(), /免手续费/);
    await trade();
    assert.equal((await read()).wallet, 0);
    await act('mode:buy');
    await tab('seeds');
    await pick('radish');
    assert.ok(await el('[data-cmd=trade]').isDisabled());
    assert.match(await el('.counter').innerText(), /积分不足/);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, density, '商店交易及布局通过');
  }
} finally {
  await browser.close();
}
