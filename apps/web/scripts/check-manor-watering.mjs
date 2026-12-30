import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:15173';
const key = 'manor-fixture:daily-claimed:manor-fixture-a';
const browser = await chromium.launch({ channel: 'chromium' });
try {
  for (const [width, height, density, theme] of [
    [1440, 800, 'standard', 'day'], [390, 844, 'compact', 'night'], [320, 568, 'comfortable', 'day'],
  ]) {
    const mobile = width < 700;
    const page = await browser.newPage({
      ...(mobile ? devices['Pixel 7'] : {}), viewport: { width, height }, deviceScaleFactor: 1,
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(10000);
    await page.routeWebSocket(/vite-hmr|[?&]token=/, () => {});
    const f = page.frameLocator('iframe');
    const el = selector => f.locator(selector).first();
    const click = selector => el(selector).click();
    const plot = i => click('.farm-plot[data-plot="' + i + '"]');
    const waterBadge = i => el('.farm-plot[data-plot="' + i + '"] .plot-badge.dry');
    const act = name => click('#dialog [data-action="' + name + '"]');
    const waitWater = water => page.waitForFunction(([k,n]) => JSON.parse(sessionStorage.getItem(k)).state.water === n, [key,water]);
    const read = () => page.evaluate(k => JSON.parse(sessionStorage.getItem(k)).state, key);
    const capture = async name => {
      if (process.env.CAPTURE) {
        await page.waitForTimeout(360);
        await page.screenshot({ path: process.env.CAPTURE + '/' + width + '-' + name + '.jpg', quality: 88 });
      }
    };
    try {
      await page.goto(origin+'/e2e/manor-live.html?scenario=daily-claimed&controls=hidden&density='+density+
        '&theme='+theme+(mobile?'&renderProfile=mobile':''));
      await page.waitForFunction(k => !!sessionStorage.getItem(k), key);
      await page.evaluate(k => {
        const save = JSON.parse(sessionStorage.getItem(k)), s = save.state;
        Object.assign(s, { water:14, xp:35000, firstCompanionPending:null, discoveryGuide:null,
          seeds:{ pineapple:2, rice:2, cotton:2, greenbean:2 } });
        ['pineapple','rice','cotton'].forEach((crop,i) => Object.assign(s.plots[i],
          { crop, planted:s.now, watered:null, next:null, done:0 }));
        Object.assign(s.plots[3], { crop:'greenbean', planted:s.now-11, watered:s.now-11,
          done:1, next:s.now+9, wateredRound:null });
        sessionStorage.setItem(k,JSON.stringify(save));
      }, key);
      await page.reload();
      assert.equal(await waterBadge(0).textContent(), '浇水 10滴');
      assert.equal(await waterBadge(1).textContent(), '浇水 8滴');
      await click('[data-action=daily]');
      await el('[data-action=pour-dry]').waitFor();
      assert.match(await el('#dialog .gr-note').innerText(), /消耗 14 滴/);
      await capture('daily');
      await act('pour-dry');
      await waitWater(0);
      await el('.farm-plot[data-plot="0"] .plot-timer').waitFor();
      assert.equal(await waterBadge(1).textContent(), '浇水 8滴', '水桶空了仍显示首浇用量');
      assert.deepEqual((await read()).plots.slice(0,3).map(p=>p.watered!==null),[true,false,true]);
      await plot(4);
      await click('[data-bag-item=rice]');
      assert.match(await el('.seed-cost').innerText(),/首浇 8 滴/);
      const box = () => el('#dialog').evaluate(d=>[d.offsetWidth,d.offsetHeight]);
      const size = await box();
      await click('[data-bag-item=cotton]');
      assert.match(await el('.seed-cost').innerText(),/首浇 4 滴/);
      assert.deepEqual(await box(),size);
      await capture('picker');
      await click('#dialog .dialog-close');
      await click('[data-dock=shop]');
      await click('[data-market-key=pineapple]');
      assert.match(await el('.counter').innerText(),/首浇 10 滴/);
      await capture('shop');
      await click('#dialog .dialog-close');

      // 模拟新的一批任务水滴。复收缺水时只领水，不能抢浇待浇地块。
      if (mobile) await page.waitForFunction(()=>!history.state?.__lnMobileOverlayId);
      await page.evaluate(k=>{
        const save = JSON.parse(sessionStorage.getItem(k));
        save.state.dailyWaterClaims = [0,0,0];
        sessionStorage.setItem(k,JSON.stringify(save));
      },key);
      await page.reload();
      await plot(3);
      await click('[data-mode=water]');
      await capture('refill');
      await act('water-short');
      await act('claim-water-pour');
      await waitWater(20);
      assert.equal(await waterBadge(1).textContent(), '浇水 8滴');
      await plot(3);
      await click('[data-mode=water]');
      await act('care-refill');
      await waitWater(17);
      const s = await read();
      assert.equal(s.plots[1].watered,null);
      assert.equal(s.plots[3].wateredRound,1);
      // 点第 2 块地领取并首浇时，不能代浇排在前面的第 1 块。
      await click('#dialog .dialog-close');
      if (mobile) await page.waitForFunction(()=>!history.state?.__lnMobileOverlayId);
      await page.evaluate(k=>{
        const save = JSON.parse(sessionStorage.getItem(k));
        save.state.water = 6;
        save.state.dailyWaterClaims = [0,0,0];
        Object.assign(save.state.plots[0], { watered:null, next:null });
        sessionStorage.setItem(k,JSON.stringify(save));
      },key);
      await page.reload();
      assert.equal(await waterBadge(1).textContent(), '浇水 8滴', '缺水时田沿仍显示总用量');
      await plot(1);
      await el('[data-action=claim-water-pour][data-plot="1"]').waitFor();
      assert.match(await el('#dialog').innerText(),/水稻首浇 8 滴，还差 2 滴/);
      await capture('claim');
      await act('claim-water-pour');
      await waitWater(18);
      assert.equal(await waterBadge(0).textContent(), '浇水 10滴');
      assert.deepEqual((await read()).plots.slice(0,2).map(p=>p.watered!==null),[false,true]);
      assert.deepEqual(errors,[]);
      console.log(width, density, '混种首浇、选种、商店、领取与补水通过');
    } catch (error) {
      console.log(errors, (await el('#dialog').innerText({timeout:1000}).catch(()=>'' )).slice(0,250));
      await capture('failed');
      throw error;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
