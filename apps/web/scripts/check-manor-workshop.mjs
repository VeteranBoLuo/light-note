import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://127.0.0.1:5173';
const fixture = 'manor-fixture:art:manor-fixture-a';
const browser = await chromium.launch({ channel: 'chromium' });
try {
  for (const [width, height] of [[1280, 720], [390, 844], [320, 640]]) {
    const mobile = width < 700;
    const page = await browser.newPage({
      ...(mobile ? devices['Pixel 7'] : {}),
      viewport: { width, height }, deviceScaleFactor: 1,
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
    });
    const scene = page.frameLocator('iframe');
    const dialog = scene.locator('#dialog');
    const action = name => dialog.locator(`[data-action="${name}"]`).click();
    const saved = () => page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).state, fixture);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let closeups = 0;
    page.on('request', request => { if (request.url().includes('/farm/workshop-bay-')) closeups++; });
    await page.goto(origin + '/e2e/manor-live.html?controls=hidden&scenario=art' + (mobile ? '&renderProfile=mobile' : ''));
    await page.waitForFunction(key => sessionStorage.getItem(key), fixture);
    await page.evaluate(key => {
      const save = JSON.parse(sessionStorage.getItem(key));
      Object.assign(save.state, {
        firstCompanionPending: null, xp: 3050, water: 60, bait: 1,
        crops: { corn: 2, tomato: 3, lettuce: 1 }, craftedBait: { fruit: 0, herb: 0 },
        workshop: { purchasedAt: 1, job: null, nextJobId: 1 },
        purifier: { level: 1, purchasedAt: 1, claimDay: null, claimedWater: 0 },
      });
      sessionStorage.setItem(key, JSON.stringify(save));
    }, fixture);

    const site = scene.locator('#workshopSpot');
    async function enterBay() {
      await page.reload();
      await scene.locator('.farm-plot').first().waitFor();
      if (mobile) await scene.locator('[data-action="area-bay"]').click();
      await site.waitFor();
    }
    const open = () => scene.locator(mobile ? '#workshopSpot .fixture-state' : '#workshopSpot .fixture-hit').click();
    await enterBay();
    assert.doesNotMatch(await site.getAttribute('aria-label'), /待领/);
    if (mobile) {
      await scene.locator('#purifierSpot .purifier-state').filter({ hasText: '待领' }).click();
      await page.waitForFunction(key => JSON.parse(sessionStorage.getItem(key)).state.water === 66, fixture);
    }
    assert.equal(closeups, 0, '进入庄园和海湾不应加载工坊近景');
    await open();
    await dialog.getByText('定向研制', { exact: true }).click();
    await dialog.getByText('草木觅贝饵', { exact: true }).first().click();
    const more = dialog.getByRole('button', { name: '增加一份' });
    await more.click();
    assert.ok(await dialog.getByRole('button', { name: '材料不足' }).isDisabled());
    await dialog.getByText('果香引鱼饵', { exact: true }).first().click();
    await more.click();
    await action('workshop-refill');
    await action('manual-craft');
    await action('workshop-continue');
    assert.equal((await saved()).crops.corn, 1);
    assert.ok(await dialog.locator('.dialog-body').evaluate(body => {
      const bottom = body.getBoundingClientRect().bottom;
      return [body.querySelector('.counter'), body.querySelector('.go')].every(el => el.getBoundingClientRect().bottom <= bottom);
    }), '未滚动时，数量和制作按钮应同时可见');
    await action('craft-start');
    await dialog.getByText('正在研制').waitFor();
    assert.match(await dialog.locator('[data-craft-clock]').innerText(), /还需/);
    const panelSteam = await dialog.locator('.mill i').first().evaluate(el => getComputedStyle(el).animationName);
    const { workshop: { job }, bait, crops } = await saved();
    assert.deepEqual([job.count, job.readyAt - job.started, bait, crops.tomato], [2, 2, 0, 1]);
    await dialog.getByRole('button', { name: '回到庄园' }).click();
    assert.match(await site.getAttribute('aria-label'), /研制中/);
    assert.equal(await site.locator('.fixture-state').textContent(), '研制中');
    const sceneSteam = () => site.locator('.fixture-art').evaluate(el => getComputedStyle(el, '::before').animationName);
    if (width === 320) {
      assert.equal(panelSteam, 'none');
      assert.equal(await sceneSteam(), 'none');
    } else {
      assert.notEqual(panelSteam, 'none');
      assert.notEqual(await sceneSteam(), 'none');
      assert.notEqual(await sceneSteam(), panelSteam, '场景与工坊近景的蒸汽轨迹应独立');
    }
    await open();
    await dialog.getByText('正在研制').waitFor();
    assert.equal(closeups, 1, '同一次入场再次打开工坊应复用近景');

    // 仅把隔离夹具的时钟推进到刚才这批的完成时间，领取仍走正式命令。
    await page.evaluate(key => {
      const save = JSON.parse(sessionStorage.getItem(key));
      save.state.now = save.state.workshop.job.readyAt;
      sessionStorage.setItem(key, JSON.stringify(save));
    }, fixture);
    await enterBay();
    assert.match(await site.getAttribute('aria-label'), /果香引鱼饵\s*2 份待领/);
    assert.equal(await sceneSteam(), 'none');
    await open();
    await action('craft-collect');
    await dialog.getByText('已收进鱼饵箱').waitFor();
    assert.doesNotMatch(await site.getAttribute('aria-label'), /待领/);
    await action('workshop-continue');
    const result = await saved();
    assert.equal(result.workshop.job, null);
    assert.equal(result.craftedBait.fruit, 2);
    assert.deepEqual(errors, []);
    console.log(width, height, '诱饵工坊验证通过');
    await page.close();
  }
} finally { await browser.close(); }
