import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// 夹具内只放一个住客。记录画布实际提交的网格中心，收回后 DOM 节点消失仍能跟踪。
function observeTank() {
  const trace = { centers: [], emptyFrames: 0, splashes: 0, showedPlaceholder: false };
  window.tankTrace = trace;
  const { glassPolygon, waterSurface } = FarmStage.cal().aquarium;
  const outline = [...glassPolygon, ...waterSurface];
  const xs = outline.map(([x]) => x), ys = outline.map(([, y]) => y);
  const left = Math.min(...xs), topEdge = Math.min(...ys);
  const width = Math.max(...xs) - left, height = Math.max(...ys) - topEdge;
  const surface = waterSurface.map(([x, y]) => [(y - topEdge) / height, (x - left) / width]);
  const gl = WebGLRenderingContext.prototype, clear = gl.clear, bufferData = gl.bufferData;
  gl.clear = function (mask) {
    if ((mask & this.COLOR_BUFFER_BIT) && this.canvas.matches('.tank-swim-canvas')) trace.emptyFrames++;
    return clear.apply(this, arguments);
  };
  gl.bufferData = function (target, data) {
    if (target === this.ARRAY_BUFFER && this.canvas.matches('.tank-swim-canvas') && data instanceof Float32Array) {
      let top = Infinity, bottom = -Infinity, minX = Infinity, maxX = -Infinity;
      for (let i = 1; i < data.length; i += 6) {
        top = Math.min(top, data[i]);
        bottom = Math.max(bottom, data[i]);
        minX = Math.min(minX, data[i - 1]);
        maxX = Math.max(maxX, data[i - 1]);
      }
      const water = GardenHabitat.bodyInterval(surface, (minX + maxX) / 2, 0, 0);
      const art = this.canvas.parentElement.querySelector('.aquarium-art').getBoundingClientRect();
      const canvas = this.canvas.getBoundingClientRect();
      const visibleAbove = water && bottom < water.left && art.top + top * art.height >= canvas.top &&
        getComputedStyle(this.canvas).clipPath === 'none';
      if (!trace.centers.length) trace.firstAbove = visibleAbove;
      trace.lastAbove = visibleAbove;
      trace.centers.push((top + bottom) / 2);
      trace.emptyFrames = 0;
    }
    return bufferData.apply(this, arguments);
  };
  new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.classList?.contains('tank-splash')) trace.splashes++;
      if (node.matches?.('.tank-resident') && !trace.centers.length && getComputedStyle(node).opacity !== '0') {
        trace.showedPlaceholder = true;
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
}

try {
  for (const profile of ['desktop', 'mobile', 'reduced']) {
    const mobile = profile === 'mobile', reduced = profile === 'reduced';
    const context = await browser.newContext({
      ...(mobile ? devices['Pixel 7'] : {}), deviceScaleFactor: 1,
      viewport: mobile ? { width: 390, height: 796 } : { width: 1200, height: 800 },
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    });
    try {
      const page = await context.newPage(), frame = page.frameLocator('iframe');
      page.setDefaultTimeout(45000);
      await page.goto(origin + '/e2e/manor-live.html?scenario=art&controls=hidden' +
        (mobile ? '&renderProfile=mobile&theme=night&density=comfortable' : '&theme=day&density=compact'),
        { waitUntil: 'domcontentloaded' });
      await frame.locator('.farm-plot').first().waitFor();
      const kind = mobile ? 'ram' : 'sanddollar';
      await page.evaluate(kind => {
        const key = 'manor-fixture:art:manor-fixture-a', save = JSON.parse(sessionStorage.getItem(key));
        save.state.fish = save.state.fish.filter(fish => fish.kind === kind);
        save.state.fishSlots.fill(null);
        save.state.showSlots.fill(null);
        save.state.firstCompanionPending = null;
        sessionStorage.setItem(key, JSON.stringify(save));
      }, kind);
      await page.reload({ waitUntil: 'domcontentloaded' });
      if (mobile) await frame.locator('[data-action="area-bay"]').click();
      const manage = async () => {
        await frame.locator('#tankSpot .aquarium-hit').click();
        await frame.locator('#tankProduction [data-action="farm"]').click();
      };
      const close = () => frame.locator('#dialog .dialog-close').click();
      await manage();
      const scene = page.frames().find(f => f.parentFrame());
      await scene.evaluate(observeTank);
      await frame.locator(mobile ? '#dialog [data-action="assign"]' : '#dialog [data-action="assign-show"]').click();
      const resident = frame.locator('.tank-resident[data-motion-ready="true"]');
      await resident.waitFor({ state: 'attached' });
      assert.equal(await resident.evaluate(el => getComputedStyle(el).opacity), '0');
      assert.equal(await scene.evaluate(() => window.tankTrace.showedPlaceholder), false);
      assert.equal(await scene.evaluate(() => window.tankTrace.centers.length), 0);
      await close();
      await scene.waitForFunction(() => window.tankTrace.centers.length > 0);
      if (!reduced) {
        await scene.evaluate(() => render());
        await scene.waitForFunction(() => !!document.querySelector('.tank-resident')?.dataset.bodyBox);
      }
      const entry = await scene.evaluate(() => window.tankTrace.centers.slice());
      assert.equal(await scene.evaluate(() => window.tankTrace.splashes), reduced ? 0 : 1);
      if (!reduced) {
        assert.equal(await scene.evaluate(() => window.tankTrace.firstAbove), true, '第一帧必须全身可见于原画水面上方');
        assert.ok(entry.at(-1) > entry[0] + .05, '住客应从水面向下进入');
      }

      await manage();
      await frame.locator('#dialog [data-action="unplace"]').click();
      await resident.waitFor({ state: 'detached' });
      await scene.evaluate(() => { window.tankTrace.centers.length = 0; });
      await close();
      if (!reduced) {
        await scene.waitForFunction(() => window.tankTrace.centers.length >= 4);
        await scene.evaluate(() => render());
        await scene.waitForFunction(top => {
          const trace = window.tankTrace;
          return trace.emptyFrames >= 3 && trace.centers.at(-1) <= top + .04;
        }, entry[0]);
        const exit = await scene.evaluate(() => window.tankTrace.centers);
        assert.ok(exit[0] > exit.at(-1) + .05, '住客应从当前位置向上离开');
        assert.equal(await scene.evaluate(() => window.tankTrace.lastAbove), true, '收回时全身越过原画水面才可消失');
      } else assert.equal(await scene.evaluate(() => window.tankTrace.centers.length), 0);
      assert.equal(await scene.evaluate(() => window.tankTrace.splashes), reduced ? 0 : 1);
      console.log(profile, kind, '进出舱验证通过');
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
