import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:15173';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// 夹具内只放一个住客。记录画布实际提交的网格中心，收回后 DOM 节点消失仍能跟踪。
function observeTank() {
  const trace = { centers: [], emptyFrames: 0, splashes: 0, flyingFish: 0, showedPlaceholder: false };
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
      if (node.matches?.('.fly-item') && node.querySelector('.fish-art')) trace.flyingFish++;
      if (node.matches?.('.tank-resident') && !trace.centers.length && getComputedStyle(node).opacity !== '0') {
        trace.showedPlaceholder = true;
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
}

// 只修改本页夹具，验证跨视图操作最终写回的个体和数量。
async function checkManagement(page, frame, mobile) {
  const key = 'manor-fixture:art:manor-fixture-a';
  await page.evaluate(key => {
    const save = JSON.parse(sessionStorage.getItem(key)), s = save.state;
    const id = kind => s.fish.find(f => f.kind === kind).id;
    s.fishSlots = ['clown', 'sawfish', 'ribboneel', 'batfish', 'arowana', 'ray']
      .map((kind, i) => ({ fishId: id(kind), started: s.now - [55, 10, 21, 37, 115, 43][i] }));
    s.showSlots = ['moonjelly', 'starfish', 'octopus'].map(kind => ({ fishId: id(kind) }));
    s.firstCompanionPending = null;
    sessionStorage.setItem(key, JSON.stringify(save));
  }, key);
  const read = () => page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).state, key);
  const fertilizer = s => Object.values(s.fertilizers).reduce((a, b) => a + b, 0);
  const initial = await read();
  await page.reload({ waitUntil: 'domcontentloaded' });
  // 菜园与海湾共用顶栏。切换住客类型只换列表，从观赏页直接定位到完整管理页的观赏位。
  const quick = frame.locator('#tankProduction');
  const dialog = frame.locator('#dialog.farm-dialog');
  const quickSize = () => quick.evaluate(node => [node.clientWidth, node.clientHeight, node.offsetTop]);
  await frame.locator('#gameHud [data-dock="farm"]').click();
  await quick.waitFor();
  const anchor = await quickSize();
  assert.equal(await quick.getByRole('progressbar').count(), 6);
  await quick.getByRole('tab', { name: /观赏/ }).click();
  assert.deepEqual(await quickSize(), anchor);
  assert.equal(await quick.locator('[data-action="collect"]').count(), 0);
  await quick.getByRole('button', { name: '管理住客' }).click();
  await dialog.waitFor();
  assert.ok(await quick.isHidden());
  assert.match(await dialog.locator('.berths [aria-pressed=true]').innerText(), /月光水母/);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await frame.locator('#tankSpot .aquarium-hit').click();
  await quick.getByRole('button', { name: '管理住客' }).click();
  const op = name => dialog.locator('[data-op="' + name + '"]').first();
  const click = name => op(name).click();
  const dimensions = () => dialog.evaluate(node => [node.clientWidth, node.clientHeight]);
  const size = await dimensions();
  assert.equal(await dialog.locator('.berths .tile').count(), 9);
  assert.match(await op('collect').textContent(), /×3/);
  await click('change');
  assert.deepEqual(await dimensions(), size);
  assert.match(await dialog.locator('.notice').textContent(), /自动收肥 1 份.*进度将清零/);
  await click('cancel');
  assert.deepEqual((await read()).fishSlots, initial.fishSlots);
  await click('change');
  const chosenId = async () => Number((await dialog.locator('.tile[aria-pressed=true]').getAttribute('data-op')).slice(4));
  const next = await chosenId();
  await click('place');
  await op('recall').waitFor();
  const replaced = await read();
  assert.equal(replaced.fishSlots[0].fishId, next);
  assert.equal(fertilizer(replaced), fertilizer(initial) + 1);
  await click('recall');
  await click('commit');
  await dialog.locator('.hole').waitFor();
  const previous = await frame.locator('#toast').textContent();
  await click('collect');
  await op('fill').waitFor();
  assert.equal(await frame.locator('#toast').textContent(), previous, '管理住客收肥不重复弹出提示');
  await click('fill');
  await dialog.locator('.hole').waitFor({ state: 'detached' });
  const filled = await read();
  assert.equal(fertilizer(filled), fertilizer(initial) + 3);
  assert.deepEqual(filled.fishSlots.slice(1).map(x => x.fishId), initial.fishSlots.slice(1).map(x => x.fishId));
  await click('wait');
  assert.deepEqual(await dimensions(), size);
  assert.ok(await dialog.locator('.scroll [data-catalog-href]').count() > 0, '屏外图应按需加载');
  await click('filter-show');
  const visitor = await chosenId();
  await click('assign');
  assert.equal(await op('slot-0').isDisabled(), true);
  await click('slot-6');
  await click('place');
  await op('recall').waitFor();
  assert.equal((await read()).showSlots[0].fishId, visitor);
  await click('wait');
  await click('filter-fish');
  await dialog.getByRole('searchbox').fill('青鳞鱼');
  assert.equal(await dialog.locator('.tile .qty').textContent(), '×2');
  const released = await chosenId();
  await click('release');
  await click('commit');
  await dialog.locator('.qty').waitFor({ state: 'detached' });
  const one = await read();
  assert.equal(one.fish.some(f => f.id === released), false);
  assert.equal(one.fish.filter(f => f.kind === 'blue').length, 1);
  assert.equal(fertilizer(one), fertilizer(filled) + 1);
  await click('sell');
  await page.keyboard.press('Escape');
  await op('sell').waitFor();
  assert.equal((await read()).wallet, one.wallet);
  await click('sell');
  await click('commit');
  await op('clear').waitFor();
  assert.ok((await read()).wallet > one.wallet);
  assert.deepEqual(await dimensions(), size);
  console.log(mobile ? 'mobile' : 'desktop', '换位、补位、收肥、同种单只交易与弹框尺寸验证通过');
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
      await page.routeWebSocket(/vite-hmr|[?&]token=/, () => {});
      page.setDefaultTimeout(45000);
      await page.goto(origin + '/e2e/manor-live.html?scenario=art&controls=hidden' +
        (mobile ? '&renderProfile=mobile&theme=night&density=comfortable' : '&theme=day&density=compact'),
        { waitUntil: 'domcontentloaded' });
      await frame.locator('.farm-plot').first().waitFor();
      if (!reduced) {
        await checkManagement(page, frame, mobile);
        await page.evaluate(() => sessionStorage.removeItem('manor-fixture:art:manor-fixture-a'));
        await page.reload({ waitUntil: 'domcontentloaded' });
        await frame.locator('.farm-plot').first().waitFor();
      }
      const kind = mobile ? 'ram' : 'sanddollar';
      // 刷新时在夹具读取之前设置空舱，防止上一页的异步写入恢复首钓揭晓卡。
      await page.addInitScript(kind => {
        if (window.top !== window || new URLSearchParams(location.search).get('scenario') !== 'art') return;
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
      assert.equal(await frame.locator('.tank-swim-canvas').count(), 0, '空舱首次加载不创建游动画布');
      const scene = page.frames().find(f => f.parentFrame());
      await scene.evaluate(observeTank);
      await frame.locator('#dialog [data-op="wait"]').click();
      await frame.locator('#dialog [data-op="assign"]').click();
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

      // 不经水面，直接从玻璃内划过实际住客。随后仍能点开管理并收回。
      const rect = await frame.locator('#tankSpot').boundingBox();
      // 减少动态模式只绘制静帧，不保证有巡游采样框。
      const [cx, cy] = reduced ? [.5, .65] : await resident.evaluate(el => {
        const [l, t, r, b] = JSON.parse(el.dataset.bodyBox);
        return [(l+r)/2, (t+b)/2];
      });
      const x = rect.x + cx*rect.width, y = rect.y + cy*rect.height;
      if (reduced) assert.ok(await frame.locator('.aquarium-life').isHidden());
      const step = rect.width * .035;
      if (mobile) {
        const client = await context.newCDPSession(page);
        for (const i of [-2, -1, 0, 1, 2]) {
          await client.send('Input.dispatchTouchEvent', {
            type: i === -2 ? 'touchStart' : 'touchMove', touchPoints: [{ x:x+i*step, y }],
          });
        }
        await client.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
        await client.detach();
      } else {
        await page.mouse.move(x-2*step, y);
        await page.mouse.down();
        await page.mouse.move(x+2*step, y, {steps:4});
        await page.mouse.up();
      }
      assert.ok(await frame.locator('#tankProduction').isHidden(), '划过玻璃不应误开管理');
      assert.equal(await resident.getAttribute('data-reaction'), reduced ? null : 'dash');
      await manage();
      await frame.locator('#dialog [data-op="recall"]').click();
      await frame.locator('#dialog [data-op="commit"]').click();
      await resident.waitFor({ state: 'detached' });
      await scene.evaluate(() => { window.tankTrace.centers.length = 0; });
      await close();
      if (!reduced) {
        await scene.waitForFunction(() => window.tankTrace.centers.length >= 4);
        await scene.evaluate(() => render());
        await scene.waitForFunction(top => {
          const trace = window.tankTrace;
          return trace.emptyFrames > 0 && trace.centers.at(-1) <= top + .04;
        }, entry[0]);
        // 末帧清屏后仍须连续保持空舱，不应靠逐帧重复清屏维持。
        const empty = await scene.evaluate(async () => {
          const count = window.tankTrace.centers.length;
          for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
          return [window.tankTrace.emptyFrames, window.tankTrace.centers.length - count];
        });
        assert.deepEqual(empty, [1, 0], '最后一位离舱只清屏一次，不再提交网格');
        const exit = await scene.evaluate(() => window.tankTrace.centers);
        assert.ok(exit[0] > exit.at(-1) + .05, '住客应从当前位置向上离开');
        assert.equal(await scene.evaluate(() => window.tankTrace.lastAbove), true, '收回时全身越过原画水面才可消失');
      } else assert.equal(await scene.evaluate(() => window.tankTrace.centers.length), 0);
      assert.equal(await scene.evaluate(() => window.tankTrace.splashes), reduced ? 0 : 1);
      // 从鱼获卡直接放入空舱，只有舱内住客入水，不能再飞出一份相同的鱼获。
      await page.goto(origin + '/e2e/manor-live.html?scenario=atlas-empty&controls=hidden' +
        (mobile ? '&renderProfile=mobile&theme=night' : ''));
      if (mobile) await frame.locator('[data-action="area-bay"]').click();
      await frame.locator('.bait-chest-hit').click();
      await frame.locator('[data-action="cast-bait"]').click();
      // 现行钓鱼要等咬钩再收线，超时会逃跑。多轮鱼只在停下后再拉。
      const reel = frame.locator('#pondSpot:is([data-phase="bite"],[data-phase="rest"]) .pond-hit');
      const place = frame.locator('[data-choice="place"]');
      for (let round = 0; round < 4; round++) {
        await reel.or(place).first().waitFor({timeout:12000});
        if (await place.isVisible()) break;
        await reel.press('Space');
        await reel.waitFor({state:'hidden',timeout:5000});
      }
      await place.waitFor({timeout:12000});
      const bay = page.frames().find(f => f.parentFrame());
      await bay.evaluate(observeTank);
      await place.click();
      await bay.waitForFunction(still => window.tankTrace.centers.length > 0 &&
        (still || !!document.querySelector('.tank-resident')?.dataset.bodyBox), reduced);
      assert.equal(await frame.locator('.tank-resident').count(), 1);
      assert.equal(await bay.evaluate(() => window.tankTrace.flyingFish), 0);
      assert.equal(await bay.evaluate(() => window.tankTrace.splashes), reduced ? 0 : 1);
      console.log(profile, kind, '进出舱与鱼获直接入住验证通过');
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
