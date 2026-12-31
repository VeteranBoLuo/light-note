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
        birdSeedDay: s.calendarDay ?? Math.floor(s.now / 24),
        birdSeedPickedDay: null,
        poopDay: null,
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
    const cursorOf = selector => el(selector).evaluate(node => getComputedStyle(node).cursor);
    const defaultCursor = await cursorOf('body');
    if (!mobile) {
      assert.match(defaultCursor, /\/cursors\/hand-[^"]+\.svg"\) 15 3, pointer/, '庄园常态使用食指，热点在指尖');
      assert.equal(await cursorOf('.garden-scene'), defaultCursor);
      assert.equal(await cursorOf('#beehiveSpot'), defaultCursor);
      assert.match(await cursorOf('.pond-hit'), /\/cursors\/fishing-rod-/);
    }
    const compostSpot = el('#composterSpot');
    const steam = (target = el('#composterSpot .fixture-art')) => target.evaluate(art => {
      return ['::before', '::after'].map(pseudo => {
        const style = getComputedStyle(art, pseudo);
        return style.content === 'none' ? 'absent' : style.animationName === 'none' ? 'still' : 'moving';
      });
    });
    assert.match(await compostSpot.getAttribute('aria-label'), /1 份肥料可领，堆肥中/);
    assert.deepEqual(await steam(), Array(2).fill(reduced ? 'still' : 'moving'));
    assert.equal(assets.length, 0, '不在首屏预取设施近景');
    // 首次拾取、收获等操作只更新前景。同一视口下底图即使命中缓存，重新加载也可能闪空。
    const backdrop = el('.garden-backdrop');
    await backdrop.evaluate(async img => {
      await img.decode();
      window.backdropLoads = 0;
      img.addEventListener('load', () => window.backdropLoads++);
    });
    const gifts = await read();
    for (const id of ['#birdSeedSpot', '#poopSpot']) {
      await el(id).waitFor();
      await el(id + ' img').evaluate((img) => img.decode());
      const hit = await el(id).boundingBox();
      assert.ok(hit.width >= 43.9 && hit.height >= 43.9, id + ' 触控范围至少 44px');
      await click(id);
      await el(id).waitFor({ state: 'hidden' });
      assert.ok(await el('#toast').isHidden(), '拾取后不弹出顶部提示');
    }
    const collected = await read();
    assert.equal(collected.seeds.radish, (gifts.seeds.radish || 0) + 1);
    assert.equal(collected.fertilizers.rabbit, (gifts.fertilizers.rabbit || 0) + 1);
    // 记录短时节点，避免断言依赖某一帧截图或固定帧率。
    const body = el('body');
    await body.evaluate((node) => {
      window.effects = [];
      new MutationObserver((records) => {
        for (const { addedNodes } of records)
          for (const item of addedNodes) {
            if (
              !item.matches?.(
                '.fly-item,.machine-before,.machine-flare,.sow-grain,.fx-harvest-crop,.fx-uproot,.fx-drops,.fx-leap,.purifier-splash,.compost-lid',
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
    if (!mobile) assert.equal(await cursorOf('#dialog [data-action=hive-refill]'), defaultCursor);
    const hiveBees = f.locator('#dialog .machine .facility-bees img');
    assert.equal(await hiveBees.count(), 1);
    assert.equal(await hiveBees.first().evaluate(bee => getComputedStyle(bee).animationName === 'none'), reduced);
    const size = () => el('#dialog').evaluate((d) => [d.offsetWidth, d.offsetHeight]);
    const hiveSize = await size();
    await a('hive-refill');
    assert.deepEqual(await size(), hiveSize, '补充花粉和授粉使用相同外框');
    await a('hive-refill-confirm');
    await el('[data-action=hive-pollinate]:enabled').waitFor();
    assert.equal(await hiveBees.count(), 2);
    await checkEffects('fly-item');
    await a('hive-pollinate');
    await el('.pollination-target:disabled').waitFor();
    assert.ok(await el('.pollination-target:disabled').evaluate(card => {
      const bounds = card.getBoundingClientRect();
      return ['strong', 'small', '.pollen-bonus'].every(selector => {
        const rect = card.querySelector(selector).getBoundingClientRect();
        return rect.top > bounds.top && rect.bottom < bounds.bottom;
      });
    }), '已授粉卡片的名称、地块号和加成均在边框内');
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
    await checkEffects('purifier-splash', 'fly-item');
    await close();
    assert.ok(assets.every((url) => url.includes('facility-garden-')), '仅商店柜台可用花园背景');
    assert.ok(assets.length <= 1);
    await click('[data-dock=shop]');
    await a('shop-tab', '[data-tab=facilities]');
    await click('#dialog [data-market-key=composter]');
    await a('facility-open', '[data-facility=composter]');
    assert.ok(await el('[data-compost-clock]').isVisible(), '详情保留本批时间');
    assert.deepEqual(await steam(el('#dialog .machine')), Array(2).fill(reduced ? 'still' : 'moving'));
    const originalSize = await size();
    const before = await read();
    await a('compost-upgrade');
    assert.deepEqual(await size(), originalSize);
    await a('compost-upgrade-confirm');
    await el('[data-action=compost-collect]:enabled').waitFor();
    assert.equal((await read()).composter.level, 2);
    assert.equal((await read()).composter.nextReady, before.composter.nextReady);
    await checkEffects('machine-before', 'machine-flare');
    const beforeCollect = await el('#toast').textContent();
    await a('compost-collect');
    await f.getByText('暂无可领肥料', { exact: true }).first().waitFor();
    assert.equal((await read()).fertilizers.eco, (before.fertilizers.eco || 0) + 1);
    assert.equal(await el('#toast').textContent(), beforeCollect, '收肥不覆盖已有提示');
    assert.deepEqual(await size(), originalSize);
    await checkEffects('fly-item');
    await close();
    assert.ok(await el('#composterSpot .fixture-state').isHidden(), '下一批堆肥期间不显示场景倒计时');
    assert.deepEqual(await steam(), Array(2).fill(reduced ? 'still' : 'moving'));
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
    // 实际命中的光标必须能解码，高清图和普通图占用相同的屏幕尺寸。
    async function plotCursor(index) {
      const plot = el(`.farm-plot[data-plot="${index}"]`);
      await plot.hover();
      return plot.evaluate(async plot => {
        const r = plot.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const cursor = () => getComputedStyle(hit).cursor;
        const deadline = performance.now() + 3000;
        while (!cursor().includes('url(') && performance.now() < deadline)
          await new Promise(requestAnimationFrame);
        const style = cursor();
        const sources = [...style.matchAll(/url\("([^"]+)"\)(?:\s+([\d.]+)(?:dppx|x))?/g)];
        if (!sources.length) throw new Error(plot.dataset.state + ' 应使用浏览器原生光标');
        const sizes = await Promise.all(sources.map(async ([, src, scale = '1']) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          return Math.max(image.naturalWidth, image.naturalHeight) / Number(scale);
        }));
        if (sizes.some(size => size > 48 || size !== sizes[0])) throw new Error('光标过大或不同倍率尺寸不一致');
        if (plot.dataset.cursor && !sources.some(([, , scale]) => Number(scale) >= 2))
          throw new Error('农具缺少高分屏光标');
        return style;
      });
    }
    let seedCursor;
    if (!mobile) {
      const empty = el('.farm-plot[data-plot="2"]');
      const beforeHover = await empty.evaluate(plot => getComputedStyle(plot).cursor);
      const hand = await plotCursor(0);
      seedCursor = await plotCursor(2);
      assert.ok(beforeHover === seedCursor, '指向空地前就应备好种子袋');
      assert.equal(hand.slice(hand.lastIndexOf(')')), seedCursor.slice(seedCursor.lastIndexOf(')')), '手套与种子袋热点一致');
      // 从土面向上一步移入背景，停在原先给高株作物留出的区域，不等下一次移动。
      const soil = await empty.locator('.soil-hl polygon').boundingBox();
      await page.mouse.move(soil.x + soil.width / 2, soil.y - 8);
      const leftSoil = await empty.evaluate(plot => {
        const r = plot.querySelector('.soil-hl polygon').getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top - 8);
        return !plot.matches(':hover') && getComputedStyle(hit).cursor === getComputedStyle(document.body).cursor;
      });
      assert.ok(leftSoil, '移出土面应立即恢复庄园默认光标');
      await empty.hover();
      await el('.farm-plot[data-plot="0"]').hover();
      assert.equal(await empty.locator('.plot-badge.empty').evaluate(b => getComputedStyle(b).opacity), '0', '进入采摘地时播种提示应已退场');
      const growing = await plotCursor(1);
      assert.equal(growing, defaultCursor, '普通地块和背景沿用同一食指');
      assert.equal(new Set([hand, seedCursor, growing]).size, 3, '收获、播种和生长中的光标应各自独立');
      assert.ok(await plotCursor(0) === hand && await plotCursor(2) === seedCursor, '跨地块移动后应恢复同一光标');
    }
    await click('.farm-plot[data-plot="0"]');
    await el('.farm-plot.harvest-settling').waitFor();
    await checkEffects('fx-harvest-crop', 'compost-lid');
    assert.equal((await read()).composter.residue, before.composter.residue + 1);
    await el('.compost-lid').waitFor({ state: 'detached' });
    assert.equal(await backdrop.evaluate(() => window.backdropLoads), 0, '拾取和收获不应重新加载场景底图');
    await click('.farm-plot[data-plot="2"]');
    await a('plant-seed', '[data-seed=radish]');
    await el('#modal').waitFor({ state: 'hidden' });
    assert.equal((await read()).plots[2].crop, 'radish');
    assert.equal(await el('.farm-plot[data-plot="2"] .plot-badge.dry').textContent(), '浇水 5滴');
    assert.equal(await f.locator('.float-text').filter({ hasText: '首浇' }).count(), 0);
    await checkEffects('sow-grain');
    if (!mobile) assert.ok(await plotCursor(2) !== seedCursor, '播种后应切换到原生水壶光标');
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
    // 鼠标从水域外移入后立即离开。采样实际绘制的准星，避免依赖某个固定帧率。
    const aim = await el('.pond-hit').evaluate(async hit => {
      const pond = hit.closest('#pondSpot'), svg = pond.querySelector('.pond-art');
      const bob = svg.querySelector('.sea-float');
      const idle = bob.getAttribute('transform');
      const position = () => Number(svg.querySelector('.aim-ring').getAttribute('cx'));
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
      return { still: idle === bob.getAttribute('transform'), start, first, steps: steps.size, error: Math.abs(position() - x) };
    });
    assert.ok(aim.still, '瞄准时鱼漂应始终垂在竿尖下方');
    assert.ok(aim.error < .01, '准星应停留在最后的水面落点');
    if (reduced) assert.equal(aim.steps, 1);
    else {
      assert.equal(aim.first, aim.start, '移入水面时准星不应瞬移');
      assert.ok(aim.steps > 2, '准星需要经过中间位置');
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
    await el('#pondSpot[data-phase=bite] .fishing-water').waitFor();
    assert.equal(await el('.reel-cue').count(), 0);
    if (mobile) {
      const water = await el('.pond-art').evaluate(svg => {
        const p = new DOMPoint(...FarmStage.pier().center).matrixTransform(svg.getScreenCTM());
        return [p.x, p.y];
      });
      await page.touchscreen.tap(...water);
    } else await page.keyboard.press('Space');
    await el('[data-choice=keep]').waitFor();
    assert.equal(await el('.fishing-water').count(), 0);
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
