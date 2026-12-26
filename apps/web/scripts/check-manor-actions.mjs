// 在隔离存档上走正式交互，检查结算、可见的动效、减弱动态效果与清理。
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:15173';
const key = 'manor-fixture:art:manor-fixture-a';
const browser = await chromium.launch({ channel: 'chromium' });
try {
  for (const [width, height, density] of [
    [1280, 720, 'standard'],
    [390, 844, 'compact'],
    [320, 640, 'comfortable'],
  ]) {
    const mobile = width < 700,
      reduced = width === 320;
    const page = await browser.newPage({
      ...(mobile ? devices['Pixel 7'] : {}),
      viewport: { width, height },
      deviceScaleFactor: 1,
      colorScheme: mobile ? 'dark' : 'light',
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    });
    const errors = [],
      assets = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (req) => {
      if (req.url().includes('farm/facility-')) assets.push(req.url());
    });
    // 共享开发服务有其他页面热更新时，保持本次隔离存档所在页面稳定。
    await page.routeWebSocket(/vite-hmr|[?&]token=/, () => {});
    if (reduced) await page.addInitScript(() => {
      if (window !== top) return;
      window.birdStartup = [];
      window.addEventListener('message', ({ data }) => {
        if (data?.type !== 'lightnote-manor') return;
        if (data.action === 'ready') window.birdStartup.push('ready');
        if (data.action === 'command' && data.payload?.action === 'deliverBirdSeed') window.birdStartup.push('delivery');
      });
    });
    page.setDefaultTimeout(8000);
    await page.goto(
      origin +
        '/e2e/manor-live.html?scenario=art&controls=hidden&density=' +
        density +
        (mobile ? '&renderProfile=mobile&theme=night' : ''),
    );

    await page.waitForFunction((k) => !!sessionStorage.getItem(k), key);
    if (reduced) {
      await page.frameLocator('iframe').locator('#birdSeedSpot').waitFor({ state: 'visible' });
      assert.deepEqual(await page.evaluate(() => window.birdStartup), ['ready', 'delivery'], '场景就绪后只送种一次');
    }
    await page.evaluate((k) => {
      const save = JSON.parse(sessionStorage.getItem(k)),
        s = save.state;
      Object.assign(s, {
        xp: 30000,
        wallet: 1200,
        water: 45,
        bait: 3,
        rainbowBait: 1,
        firstCompanionPending: null,
        crops: { lavender: 2, rosemary: 1, sunflower: 1 },
        composter: { purchasedAt: 0, level: 1, stock: 1, residue: 1, nextReady: s.now + 3 },
        beehive: { purchasedAt: 0, pollen: 0, lastPollinatedDay: null, pollinationsUsed: 0 },
        purifier: { level: 1, purchasedAt: 0, claimDay: null, claimedWater: 0 },
      });
      s.plots[1].next = s.now + 5;
      sessionStorage.setItem(k, JSON.stringify(save));
    }, key);
    await page.reload();
    const f = page.frameLocator('iframe'),
      el = (s) => f.locator(s).first(),
      click = async (s) => el(s).click(),
      a = (name, extra = '') => click('#dialog [data-action="' + name + '"]' + extra);
    const read = () => page.evaluate((k) => JSON.parse(sessionStorage.getItem(k)).state, key);

    const close = () => click('#dialog .dialog-close');
    await el('.farm-plot').waitFor();
    assert.equal(assets.length, 0, '不在首屏预取设施近景');
    // 记录短时节点，避免断言依赖某一帧截图或固定帧率。
    const body = el('body');
    await body.evaluate((node) => {
      window.effects = [];
      new MutationObserver((records) => {
        for (const { addedNodes } of records)
          for (const item of addedNodes) {
            if (
              !item.matches?.(
                '.fly-item,.machine-before,.machine-flare,.sow-grain,.fx-harvest-crop,.fx-uproot,.fx-drops,.fx-leap',
              )
            )
              continue;
            if (item.classList.contains('fx-uproot')) {
              // 在同一帧采样尾段，避免等待特定帧率或截屏时机。
              const crop = item.querySelector('img');
              const [motion] = crop.getAnimations();
              const start = motion.currentTime;
              window.uprootSamples = [0.75, 0.9, 0.99].map((t) => {
                motion.currentTime = motion.effect.getComputedTiming().endTime * t;
                return [crop.getBoundingClientRect().top, Number(getComputedStyle(crop).opacity)];
              });
              motion.currentTime = start;
              // 记录铲除全过程，动画结束后才读取样式会漏掉尾帧闪现。
              const plot = node.querySelector('.farm-plot[data-plot="2"]');
              window.sowFlash = false;
              const checkBadge = () => {
                const badge = plot.querySelector('.plot-badge.empty');
                if (badge && !plot.matches(':hover, :focus-visible') && Number(getComputedStyle(badge).opacity) > 0)
                  window.sowFlash = true;
                if (item.isConnected) requestAnimationFrame(checkBadge);
              };
              checkBadge();
            }
            if (item.getBoundingClientRect().width && getComputedStyle(item).visibility === 'visible')
              window.effects.push(...item.classList);
          }
      }).observe(node, { childList: true, subtree: true });
    });
    const checkEffects = async (...expected) => {
      const seen = await body.evaluate(() => window.effects.splice(0));
      if (reduced) assert.deepEqual(seen, []);
      else for (const effect of expected) assert.ok(seen.includes(effect), effect + ' 未出现，实际 ' + seen);
    };
    await click('#beehiveSpot');
    await a('hive-refill');
    await a('hive-refill-confirm');
    await el('[data-action=hive-pollinate]:enabled').waitFor();
    await checkEffects('fly-item');
    await a('hive-pollinate');
    await el('.pollination-target:disabled').waitFor();
    assert.equal((await read()).plots[1].pollinationPending, true);
    await checkEffects('fly-item');
    await close();
    await click('#beehiveSpot');
    await el('.pollination-target:disabled').waitFor();
    await close();
    await click('[data-dock=shop]');
    await a('shop-tab', '[data-tab=facilities]');
    await click('#dialog [data-market-key="purifier"]');
    await a('facility-open', '[data-facility=purifier]');
    await a('purifier-tier', '[data-tier="2"]');
    await a('purifier-upgrade');
    assert.ok(await el('[data-action=upgrade-confirm]').isDisabled());
    for (let i = 0; i < 4; i++) await a('upgrade-material', '[aria-pressed=false]');
    await a('upgrade-material', '[aria-pressed=true]');
    assert.ok(await el('[data-action=upgrade-confirm]').isDisabled());
    await a('upgrade-material', '[aria-pressed=false]');
    if (!mobile) {
      await page.context().setOffline(true);
      await a('upgrade-confirm');
      await el('[data-action=upgrade-confirm]:enabled').waitFor();
      assert.equal((await read()).purifier.level, 1);
      assert.equal(await f.locator('.machine-before,.machine-flare').count(), 0);
      await page.context().setOffline(false);
    }
    await a('upgrade-confirm');
    await el('#dialog .water-drops').waitFor();
    assert.equal((await read()).purifier.level, 2);
    await checkEffects('machine-before', 'machine-flare', 'fly-item');
    await a('machine-collect');
    await f.getByText('53 / 100 滴', { exact: true }).first().waitFor();
    assert.equal((await read()).water, 53);
    await checkEffects('fly-item');
    await close();
    assert.ok(assets.every((url) => url.includes('facility-garden-')), '仅商店柜台可用花园背景');
    assert.ok(assets.length <= 1);
    await click('[data-dock=shop]');
    await a('shop-tab', '[data-tab=facilities]');
    await click('#dialog [data-market-key=composter]');
    await a('facility-open', '[data-facility=composter]');
    const size = () => el('#dialog').evaluate((d) => [d.offsetWidth, d.offsetHeight]);
    const originalSize = await size();
    const before = await read();
    await a('compost-upgrade');
    assert.deepEqual(await size(), originalSize);
    await a('compost-upgrade-confirm');
    await el('[data-action=compost-collect]:enabled').waitFor();
    assert.equal((await read()).composter.level, 2);
    assert.equal((await read()).composter.nextReady, before.composter.nextReady);
    await checkEffects('machine-before', 'machine-flare');
    await a('compost-collect');
    await f.getByText('暂无可领肥料', { exact: true }).first().waitFor();
    assert.equal((await read()).fertilizers.eco, (before.fertilizers.eco || 0) + 1);
    assert.deepEqual(await size(), originalSize);
    await checkEffects('fly-item');
    await close();
    await click('[data-action=level]');
    const growthSize = await size();
    const growthTab = (tab) => a('growth-tab', '[data-tab="' + tab + '"]');
    const checkGrowth = async () => {
      assert.deepEqual(await size(), growthSize);
      assert.ok(await el('.gr-paper').evaluate((panel) => panel.clientWidth >= panel.scrollWidth && panel.clientHeight >= panel.scrollHeight));
    };
    await a('level-select', '[data-level="5"]');
    await growthTab('daily');
    await checkGrowth();
    const water = (await read()).water;
    await a('claim-all-daily-water');
    await el('[data-action="claim-all-daily-water"]:disabled').waitFor();
    await page.waitForFunction(([k, before]) => JSON.parse(sessionStorage.getItem(k)).state.water > before, [key, water]);
    assert.equal((await read()).water, water + 15);
    await checkEffects('fly-item');
    await growthTab('collections');
    await a('growth-medal', '[data-collection="coast"]');
    await checkGrowth();
    await a('collection-claim');
    await el('.gr-seals [aria-pressed=true] .gr-tick').waitFor();
    assert.ok(Object.hasOwn((await read()).rewards, 'collection-coast'));
    await checkEffects('fly-item');
    await growthTab('level');
    await checkGrowth();
    assert.equal(await el('.gr-stop[aria-pressed=true]').getAttribute('data-level'), '5');
    await a('level-claim');
    await el('.gr-stop[aria-pressed=true] .gr-dot').waitFor({ state: 'detached' });
    assert.ok(Object.hasOwn((await read()).rewards, 'level-5'));
    await checkEffects('fly-item');
    await checkGrowth();
    await a('level-claim-all');
    await el('.gr-stop .gr-dot').waitFor({ state: 'detached' });
    await el('#dialog .dialog-foot [data-action="bag"]').waitFor();
    assert.ok(Object.hasOwn((await read()).rewards, 'level-10'));
    await checkEffects('fly-item');
    assert.ok((await f.locator('.fly-item').count()) <= 9);
    await checkGrowth();
    await close();
    await click('.farm-plot[data-plot="0"]');
    await el('.farm-plot.harvest-settling').waitFor();
    await checkEffects('fx-harvest-crop');
    await click('.farm-plot[data-plot="2"]');
    await a('plant-seed', '[data-seed=radish]');
    await el('#modal').waitFor({ state: 'hidden' });
    assert.equal((await read()).plots[2].crop, 'radish');
    await checkEffects('sow-grain');
    const dryWater = (await read()).water;
    const shovel = '.dry-shovel[data-plot="2"]';
    await click(shovel);
    await a('close');
    assert.equal((await read()).plots[2].crop, 'radish');
    await click(shovel);
    await a('plot-remove-yes');
    await el('.farm-plot[data-plot="2"][data-state=empty]').waitFor();
    assert.equal((await read()).water, dryWater);
    assert.equal(await f.locator(shovel).count(), 0);
    await checkEffects('fx-uproot');
    await el('.fx-uproot').waitFor({ state: 'detached' });
    if (!mobile) {
      assert.equal(await body.evaluate(() => window.sowFlash), false, '未悬停时铲除尾帧不应闪现播种提示');
      await el('.farm-plot[data-plot="2"]').hover();
    }
    const sowBadge = el('.farm-plot[data-plot="2"] .plot-badge.empty');
    await sowBadge.evaluate((badge) => Promise.all(badge.getAnimations().map(animation => animation.finished)));
    assert.equal(await sowBadge.evaluate(badge => getComputedStyle(badge).opacity), '1');
    if (!reduced) {
      const [first, middle, last] = await body.evaluate(() => window.uprootSamples);
      assert.ok(first[0] >= middle[0] && middle[0] >= last[0], '植株离开后不回落');
      assert.ok(first[1] >= middle[1] && middle[1] >= last[1] && last[1] < 0.01, '淡出后不重现');
    }
    await click('.farm-plot[data-plot="2"]');
    await a('plant-seed', '[data-seed=radish]');
    await el('.farm-plot[data-plot="2"][data-state=dry]').waitFor();
    await click('.farm-plot[data-plot="2"]');
    await f.locator('#waterCount').filter({ hasText: String(dryWater - 5) }).waitFor();
    await el('.fx-can').waitFor({ state: 'detached' });
    assert.equal((await read()).water, dryWater - 5);
    await checkEffects('fx-drops');
    await click('.farm-plot[data-plot="2"]');
    await a('plot-remove');
    assert.match(await el('.uproot-summary').innerText(), /第 3 块地/);
    await a('close');
    assert.equal((await read()).plots[2].crop, 'radish');
    await click('.farm-plot[data-plot="2"]');
    await a('plot-remove');
    await a('plot-remove-yes');
    await el('.farm-plot[data-plot="2"][data-state=empty]').waitFor();
    await checkEffects('fx-uproot');
    await el('.fx-uproot').waitFor({ state: 'detached' });
    assert.ok(!(await read()).plots[2].crop);
    assert.equal(await el('.farm-plot[data-plot="2"]').evaluate((node) => node.inert), false);
    if (mobile) {
      await click('[data-action=area-bay]');
      await el('[data-manor-area=bay]').waitFor();
      await el('.manor-area-veil').waitFor({ state: 'hidden' });
    }
    // 鼠标从水域外移入后立即离开。采样实际绘制的浮漂，避免依赖某个固定帧率。
    const aim = await el('.pond-hit').evaluate(async hit => {
      const pond = hit.closest('#pondSpot'), svg = pond.querySelector('.pond-art');
      const bob = svg.querySelector('.sea-float');
      const position = () => bob.transform.baseVal.getItem(0).matrix.e;
      const start = position();
      const [x, y] = FarmStage.pier().center;
      const target = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
      hit.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: target.x, clientY: target.y }));
      hit.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
      const first = position();
      const steps = new Set([first]);
      for (let i = 0; i < 60 && Math.abs(position() - x) > .01; i++) {
        await new Promise(requestAnimationFrame);
        steps.add(position());
      }
      return { start, first, steps: steps.size, error: Math.abs(position() - x) };
    });
    assert.ok(aim.error < .01, '浮漂应停留在最后的水面落点');
    if (reduced) assert.equal(aim.steps, 1);
    else {
      assert.equal(aim.first, aim.start, '移入水面时浮漂不应瞬移');
      assert.ok(aim.steps > 2, '浮漂需要经过中间位置');
    }
    const beforeFishing = await read();
    await click('.bait-chest-hit');
    const boxSize = () => el('#dialog').evaluate((d) => [d.offsetWidth, d.offsetHeight]);
    const baitSize = await boxSize();
    for (const kind of ['herb', 'fruit', 'bait', 'rainbow']) {
      await a('preview-bait', '[data-kind="' + kind + '"]');
      assert.deepEqual(await boxSize(), baitSize);
      assert.ok(await el('#dialog .dialog-body').evaluate((n) => n.scrollHeight <= n.clientHeight));
    }
    assert.equal((await read()).preferredBait, beforeFishing.preferredBait, '预览不能更换装备');
    await a('select-bait');
    await el('#modal').waitFor({ state: 'hidden' });
    assert.equal((await read()).preferredBait, 'rainbow');
    if (mobile) {
      const point = await el('.rod-hit').evaluate((rod) => {
        const pt = rod.getPointAtLength(rod.getTotalLength() * 0.45).matrixTransform(rod.getScreenCTM());
        return [pt.x, pt.y];
      });
      await page.touchscreen.tap(...point);
    } else await el('.pond-hit').press('Enter');
    if (!reduced) {
      await el('#pondSpot[data-phase=cast]').waitFor();
      const line = el('.fishing-line');
      const start = await line.getAttribute('d');
      await line.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.notEqual(await line.getAttribute('d'), start);
    }
    const cue = el('#pondSpot[data-phase=bite] .reel-cue');
    await cue.waitFor();
    const bubble = await cue.boundingBox();
    assert.ok(bubble.x >= 0 && bubble.x + bubble.width <= width && bubble.y > 0 && bubble.y + bubble.height <= height);
    if (reduced) assert.equal(await cue.evaluate((node) => node.getAnimations().length), 0);
    if (mobile) {
      assert.ok(bubble.width >= 44 && bubble.height >= 44, '收钩提示应保留触控范围');
      await cue.tap({ position: { x: bubble.width / 2, y: 4 } });
    } else await page.keyboard.press('Space');
    await el('[data-choice=keep]').waitFor();
    assert.equal(await el('.reel-cue').count(), 0);
    assert.equal((await read()).rainbowBait, 1, '免费次数优先，不消耗已装备的彩虹鱼饵');
    assert.equal((await read()).freeUsed, beforeFishing.freeUsed + 1);
    await checkEffects('fx-leap');
    const fits = await el('.reveal-card').evaluate(
      (card) => card.scrollHeight <= card.clientHeight && card.scrollWidth <= card.clientWidth,
    );
    assert.ok(fits, `${width}px 视口下鱼获卡的操作应全部可见`);
    await click('[data-choice=keep]');
    await el('.catch-reveal').waitFor({ state: 'detached' });
    await checkEffects('fly-item');
    await el('.fly-item,.machine-before,.machine-flare,.sow-grain,.fx-panel,.particle').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
    console.log(width, '庄园动效通过');
    await page.close();
  }
} finally {
  await browser.close();
}
