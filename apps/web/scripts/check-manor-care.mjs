// 在隔离存档中检查作物详情、照料、复收和选种，使用正式的庄园模型。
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
      const s = save.state;
      Object.assign(s, {
        xp: 30000,
        water: 45,
        firstCompanionPending: null,
        crops: {},
        fertilizers: { rabbit: 0, eco: 1, nourish: 4, fertile: 0, legend: 2 },
        beehive: { purchasedAt: 0, pollen: 4, lastPollinatedDay: null, pollinationsUsed: 0 },
      });
      function plant(i, crop, done, hours) {
        Object.assign(s.plots[i], {
          crop,
          done,
          planted: s.now - 26,
          watered: s.now - 26,
          wateredRound: null,
          next: s.now + hours,
          accel: 0,
          pollinated: false,
          pollinationPending: false,
        });
      }
      plant(0, 'strawberry', 0, 5.66);
      plant(1, 'blueberry', 1, 18);
      plant(2, 'tomato', 1, 4);
      plant(3, 'moonorchid', 3, -1);
      plant(4, 'radish', 0, 3);
      plant(5, 'radish', 0, 3);
      Object.assign(s.plots[5], { watered: null, next: null });
      sessionStorage.setItem(k, JSON.stringify(save));
    }, key);
    await page.reload();
    const f = page.frameLocator('iframe');
    const el = (s) => f.locator(s).first();
    const read = () => page.evaluate((k) => JSON.parse(sessionStorage.getItem(k)).state, key);
    const act = (id, extra = '') => el('#dialog [data-action="' + id + '"]' + extra).click();
    const plot = (i) => el('.farm-plot[data-plot="' + i + '"]').click();
    const tab = (mode) => act('care-tab', '[data-mode="' + mode + '"]');
    const size = () => el('#dialog').evaluate((d) => [d.offsetWidth, d.offsetHeight]);
    let box;
    const check = async (name) => {
      if (process.env.CAPTURE) {
        await page.waitForTimeout(360);
        await page.screenshot({ path: process.env.CAPTURE + '/' + width + '-care-' + name + '.jpg', quality: 89 });
      }
      assert.deepEqual(await size(), box);
      const overflow = await el('.care-view').evaluate((r) =>
        [
          ...r.querySelectorAll(
            '.care-display,.care-scenic,.care-info,.care-note,.care-controls,.care-feed,.care-estimate,.care-count,.care-clock,button',
          ),
        ]
          .filter((e) => e.scrollHeight > e.clientHeight + 3 || e.scrollWidth > e.clientWidth + 3)
          .map((e) => [
            e.className,
            e.innerText.slice(0, 15),
            e.scrollHeight - e.clientHeight,
            e.scrollWidth - e.clientWidth,
          ]),
      );
      assert.deepEqual(overflow, [], width + ' ' + name + ' 内容越界');
    };
    try {
      await el('#modal').evaluate((root) => {
        window.careFlights = 0;
        let lastTrack;
        new MutationObserver((records) => {
          const track = root.querySelector('.care-track');
          if (track && track !== lastTrack) {
            lastTrack = track;
            const trackWidth = track.getBoundingClientRect().width;
            const ratio = (selector) =>
              Math.round((100 * track.querySelector(selector).getBoundingClientRect().width) / trackWidth);
            window.careStart = {
              actual: ratio('b'),
              preview: ratio('i'),
              moving: track.getAnimations({ subtree: true }).some((a) => a.transitionProperty === 'transform'),
            };
          }
          for (const r of records)
            for (const node of r.addedNodes) {
              if (node.matches?.('.fly-item') && r.target.matches?.('.fx-panel')) window.careFlights++;
            }
        }).observe(root, { childList: true, subtree: true });
      });
      const start = () => el('.care-track').evaluate(() => window.careStart);
      await el('.dry-shovel[data-plot="5"]').click();
      assert.deepEqual(await start(), { actual: 0, preview: 0, moving: false }, '待浇水作物铲除首帧应为空');
      box = await size();
      await check('shovel');
      await act('close');
      await plot(0);
      const initial = await start();
      assert.equal(initial.moving, false, '打开详情时进度条不应回退');
      assert.equal(initial.actual + '%', await el('.care-phase span').innerText());
      assert.ok(initial.actual > 0 && initial.preview > initial.actual);
      const feedLayout = () =>
        el('.care-info').evaluate((panel) =>
          [...panel.querySelectorAll('.care-choice button,.care-count,.care-estimate,.care-actions button')].map(
            (e) => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight],
          ),
        );
      const stocked = await feedLayout();
      await act('care-kind', '[data-kind=rabbit]');
      assert.equal(await el('.care-estimate').innerText(), '请选择有库存的肥料');
      assert.deepEqual(await feedLayout(), stocked, '切到无库存肥料时布局应保持不变');
      await check('depleted');
      await act('care-kind', '[data-kind=nourish]');
      assert.deepEqual(await feedLayout(), stocked, '切回有库存肥料时布局应保持不变');
      await check('start');
      const image = await el('.care-art img').elementHandle();
      await tab('bee');
      await check('bee');
      assert.ok(await image.evaluate((img) => img.isConnected));
      await act('care-pollinate');
      await el('.care-output em').waitFor();
      assert.equal((await read()).beehive.pollen, 3);
      assert.equal(await el('[data-action=care-pollinate]').isDisabled(), true);
      await tab('feed');
      const sack = await el('.care-choice img').elementHandle();
      await act('care-count', '[data-step="1"]');
      await act('care-count', '[data-step="-1"]');
      await act('care-count', '[data-step=max]');
      assert.ok(await sack.evaluate((img) => img.isConnected));
      assert.equal(await el('.care-count b').innerText(), '3');
      assert.match(await el('.care-estimate').innerText(), /部分生效/);
      await check('max');
      await act('care-apply');
      await el('[data-action=care-harvest]').waitFor();
      assert.equal((await read()).fertilizers.nourish, 1);
      await check('ripe');
      await act('care-harvest');
      await el('#modal').waitFor({ state: 'hidden' });
      const s = await read();
      assert.equal(s.crops.strawberry, 2);
      assert.equal(s.plots[0].done, 1);
      assert.equal(s.plots[0].pollinationPending, false);
      await plot(1);
      await tab('water');
      await check('water');
      await act('care-many');
      await check('many');
      await act('care-toggle', '[data-index="2"]');
      await act('care-refill');
      await el('[data-action=care-refill]:disabled').waitFor();
      assert.equal((await read()).water, 39);
      assert.equal((await read()).plots[2].wateredRound, null);
      await act('plot-remove');
      await check('remove');
      await act('care-cancel');
      await act('close');
      await plot(3);
      await check('bloom');
      await act('close');
      await plot(4);
      await act('care-kind', '[data-kind=legend]');
      await act('care-apply');
      await el('[data-action=care-apply]:disabled').waitFor();
      await check('limit');
      assert.equal((await read()).plots[4].accel, 2);
      assert.equal(await el('#modal').evaluate(() => window.careFlights), width === 320 ? 0 : 4);
      await act('close');
      assert.equal(await f.locator('.fx-panel').count(), 0);
      if (width === 390 || width === 1440) {
        await page.evaluate((k) => {
          const save = JSON.parse(sessionStorage.getItem(k)),
            s = save.state;
          s.water = 0;
          s.fertilizers = {};
          s.beehive = null;
          sessionStorage.setItem(k, JSON.stringify(save));
        }, key);
        // 等待手机关闭弹框的历史回退完成，避免打断刷新。
        if (mobile) await page.waitForFunction(() => !history.state?.__lnMobileOverlayId);
        await page.reload();
        await plot(2);
        await check('empty');
        await tab('bee');
        await el('[data-action=facility-open][data-facility=beehive]').waitFor();
        await tab('water');
        await check('dry');
        await act('water-short');
        await el('.confirmation-dialog').waitFor();
      }
      assert.deepEqual(errors, []);
      console.log(width, density, '作物详情通过');
    } catch (error) {
      console.log(errors, await el('#dialog').innerText());
      throw error;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
