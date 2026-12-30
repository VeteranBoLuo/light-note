// 只使用 e2e 的隔离庄园存档。用正式的模型结算，检查播种、背包交易、换位和弹框尺寸。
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
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(String(width))) continue;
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
        seeds: Object.fromEntries(
          'radish carrot corn tomato lavender strawberry blueberry sunflower potato tea grape cucumber pumpkin lettuce eggplant pepper watermelon pea moonorchid'
            .split(' ')
            .map((k) => [k, 5]),
        ),
        fertilizers: { ...save.state.fertilizers, eco: 3, legend: 1 },
        firstCompanionPending: null,
        wallet: 1204,
        xp: 30000,
        bait: 0,
        crops: { radish: 7, lavender: 2 },
      });
      save.state.plots[0].next = save.state.now + 6;
      save.state.plots[2].lastCrop = 'strawberry';
      save.state.fishSlots = save.state.fish
        .filter((f) => ['clown', 'guppy', 'pearl', 'arowana', 'neon', 'blue'].includes(f.kind))
        .slice(0, 6)
        .map((f) => ({ fishId: f.id, started: save.state.now }));
      sessionStorage.setItem(k, JSON.stringify(save));
    }, key);
    await page.reload();
    const f = page.frameLocator('iframe');
    const el = (s) => f.locator(s).first();
    const read = () => page.evaluate((k) => JSON.parse(sessionStorage.getItem(k)).state, key);
    const click = (s) => el(s).click();
    const tab = (id) => click('[data-action=bag-tab][data-tab="' + id + '"]');
    const pick = (id) => click('[data-bag-item="' + id + '"]');
    const act = (op) => click('[data-inv="' + op + '"]');
    const plot = (i) => click('.farm-plot[data-plot="' + i + '"]');
    const snap = async (name) => {
      if (process.env.CAPTURE) {
        await page.waitForTimeout(500);
        await page.screenshot({ path: process.env.CAPTURE + '/' + width + '-' + name + '.jpg', quality: 88 });
      }
    };
    const size = () => el('#dialog').evaluate((d) => [d.offsetWidth, d.offsetHeight]);
    let box;
    const check = async (name) => {
      await snap(name);
      const problems = await el('#dialog').evaluate((d) =>
        [
          ...d.querySelectorAll(
            '.dialog-body,.sat-shelf,.sat-layout,.sat-summary,.sat-detail,.sat-actions,.sat-btn,.sat-facts,.sat-slot,.sat-caption,.sat-art,.sat-display',
          ),
        ]
          .filter((e) => e.scrollHeight > e.clientHeight + 3 || e.scrollWidth > e.clientWidth + 3)
          .map((e) => [
            e.className,
            e.scrollWidth - e.clientWidth,
            e.scrollHeight - e.clientHeight,
            e.innerText.slice(0, 25),
          ]),
      );
      assert.deepEqual(problems, [], width + ' ' + name + ' 背包内容越界');
      assert.deepEqual(await size(), box);
    };
    try {
      await click('[data-dock=bag]');
      await el('.sat-layout').waitFor();
      box = await size();
      await check('seed');
      await pick('strawberry');
      await click('[data-action=seed-select]:not([data-single])');
      await plot(3);
      await el('.farm-plot[data-plot="3"][data-state=dry]').waitFor();
      await plot(6);
      await el('.farm-plot[data-plot="6"][data-state=dry]').waitFor();
      await snap('multi');
      await click('[data-action=tool-cancel]');
      assert.equal((await read()).seeds.strawberry, 3);
      await plot(2);
      await el('[data-action=plant-seed][data-seed=strawberry]').waitFor();
      await check('picker');
      await click('[data-filter=flower]');
      await pick('lavender');
      await check('flower');
      await click('[data-action=plant-seed]');
      await el('#modal').waitFor({ state: 'hidden' });
      assert.equal((await read()).plots[2].crop, 'lavender');
      await snap('field');
      await click('[data-dock=bag]');
      await tab('crops');
      await check('crop');
      await pick('radish');
      await act('sell');
      await act('plus');
      await check('sale');
      await act('commit');
      await el('[data-inv=sell]').waitFor();
      assert.equal((await read()).crops.radish, 5);
      await tab('fish');
      await check('fish');
      await pick('sanddollar');
      assert.ok(await el('[data-inv=sell]').isEnabled());
      await pick('moonjelly');
      await act('place');
      await el('.sat-facts').filter({ hasText: '1 / 3' }).waitFor();
      await check('jelly');
      await pick('ray');
      await act('swap');
      await check('swap');
      await act('place');
      await el('[data-bag-item]').waitFor();
      const after = await read();
      assert.equal(after.fish.find((f) => f.id === after.fishSlots[0].fishId).kind, 'ray');
      await tab('fert');
      await check('fert');
      await click('[data-action=fert-select]');
      await plot(0);
      await el('#farmToolMode').waitFor({ state: 'hidden' });
      assert.equal((await read()).fertilizers.eco, 2);
      await click('[data-dock=bag]');
      await tab('seeds');
      await pick('radish');
      await click('[data-action=seed-select][data-single=true]');
      await plot(4);
      await el('.farm-plot[data-plot="4"][data-state=dry]').waitFor();
      await el('#farmToolMode').waitFor({ state: 'hidden' });
      assert.equal((await read()).seeds.radish, 4);
      if (width === 320 || width === 1440) {
        // 从空地选种应先落在该地，再逐块点选；缺水不拦播种，也不自动消耗水。
        await page.evaluate((k) => {
          const save = JSON.parse(sessionStorage.getItem(k));
          // 固定后三块为空地，其他地块已有作物。
          const plots = save.state.plots;
          save.state.plots = plots.map((p, i) => (i >= 5 ? plots[5] : p.crop ? p : plots[4]));
          Object.assign(save.state, { seeds: { radish: 2, carrot: 1, tomato: 3 }, water: 0 });
          sessionStorage.setItem(k, JSON.stringify(save));
        }, key);
        await page.reload();
        await plot(6);
        const repeat = '[data-action=plant-repeat]';
        await pick('carrot');
        assert.ok(await el(repeat).isDisabled(), '只剩一包不能连播');
        await pick('radish');
        await check('repeat');
        await click(repeat);
        await el('#farmToolMode').waitFor({ state: 'visible' });
        const first = await read();
        assert.equal(first.plots[6].crop, 'radish');
        assert.equal(first.plots[6].watered, null);
        assert.equal(first.seeds.radish, 1);
        await plot(6);
        assert.equal((await read()).seeds.radish, 1, '重复点已种地块不扣种子');
        await plot(7);
        await el('#farmToolMode').waitFor({ state: 'hidden' });
        const second = await read();
        assert.equal(second.plots[7].crop, 'radish');
        assert.equal(second.seeds.radish || 0, 0);
        assert.equal(second.water, 0);
        await plot(5);
        await pick('tomato');
        assert.ok(await el(repeat).isDisabled(), '只剩一块空地不能连播');
        assert.ok(await el('[data-action=plant-seed]').isEnabled());
        await page.evaluate((k) => {
          const save = JSON.parse(sessionStorage.getItem(k));
          Object.assign(save.state, { seeds: {}, crops: {}, fertilizers: {}, water: 0 });
          sessionStorage.setItem(k, JSON.stringify(save));
        }, key);
        await page.reload();
        await plot(5);
        await el('.sat-empty').waitFor();
        await check('empty');
        await click('[data-action=shop-tab][data-tab=seeds]');
        await el('#dialog.farm-shop-dialog').waitFor();
        await page.goto(
          origin +
            '/e2e/manor-live.html?scenario=first&controls=hidden&density=' +
            density +
            (mobile ? '&renderProfile=mobile' : ''),
        );
        await click('[data-action=guide-adopt]');
        await plot(0);
        await el('[data-action=plant-seed][data-seed=radish]').waitFor();
        assert.equal(await f.locator('[data-action=plant-repeat]').count(), 0, '新手引导只教单块播种');
        const regularBox = box;
        box = await size();
        assert.ok(box[0] <= regularBox[0] && box[1] < regularBox[1], '首次选种使用紧凑弹框');
        await click('.dialog-close');
        await plot(0);
        await check('guide');
        await click('[data-action=plant-seed]');
        await el('.farm-plot[data-plot="0"][data-state=dry]').waitFor();
        await plot(0);
        await el('.farm-plot[data-plot="0"][data-state=growing]').waitFor();
      }
      assert.deepEqual(errors, []);
      console.log(width, density, '背包通过');
    } catch (e) {
      console.log('error', width, errors, e.message.slice(0, 600));
      await snap('error');
      process.exitCode = 1;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
