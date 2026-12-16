import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:5173';
const out = path.join(os.tmpdir(), 'lightnote-growth-claim-review');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const errors = [];
let checked = 0;
try {
  for (const panel of ['workbench', 'growth', 'tasks', 'assets']) {
    const claimSelector = { workbench: '.claim-button', growth: '.today-panel__claim', tasks: '.growth-claim-all', assets: '.reward-summary .growth-claim-all' }[panel];
    const signinSelector = panel === 'workbench' ? '.checkin-button' : '.today-quest__action';
    for (const width of [1440, 390, 320])
      for (const theme of ['day', 'night']) {
        if (panel === 'assets' && width === 1440) continue;
        const densities = width === 1440 ? ['small', 'standard', 'large'] : ['standard'];
        for (const density of densities) {
          const scenarios =
            width === 320
              ? ['mixed']
              : width === 1440
                ? ['water', 'signin', 'mixed']
                : ['water', 'signin', 'mixed', 'partial', 'full', 'empty', 'failure'];
          if (panel === 'tasks' && density === 'standard' && width !== 320) scenarios.push('stage');
          for (const scenario of scenarios) {
            if (!['workbench', 'growth'].includes(panel) && scenario === 'signin') continue; // 签到入口只在成长概览与工作台。
            const page = await browser.newPage({ viewport: { width, height: 1000 }, deviceScaleFactor: 1 });
            page.on('pageerror', (error) => errors.push(`${panel}/${scenario}: ${error}`));
            // 夹具使用内存状态，避免开发服务热更新在签到和领取之间重置场景。
            await page.routeWebSocket(/.*/, () => {});
            // 仅拦截真正的 API 路径，不能拦截 Vite 的 /src/api/ 模块。
            await page.route(`${origin}/api/**`, (route) => route.abort());
            await page.goto(
              `${origin}/e2e/growth-claim.html?panel=${panel}&scenario=${scenario}&theme=${theme}&density=${density}${width < 600 ? '&renderProfile=mobile' : ''}`,
            );
            await page.waitForFunction(() => Boolean(window.growthClaimFixture));
            const claim = page.locator(claimSelector);
            if (['full', 'empty'].includes(scenario)) {
              await page.waitForFunction(() =>
                window.growthClaimFixture.calls.some((url) => url.endsWith('/growth/claimable')),
              );
              assert.equal(await claim.count(), 0, `${panel}/${scenario}: unexpected claim action`);
            } else {
              await claim.waitFor();
              if (panel === 'assets') {
                assert((await claim.boundingBox()).height >= 36, 'asset card claim action');
              } else if (width < 600 && panel !== 'workbench') {
                assert((await claim.boundingBox()).height >= 44, 'mobile claim action');
                if (panel === 'tasks') {
                  const tabs = page.locator('.growth-task-tabs-scroll');
                  await tabs.waitFor();
                  assert(await tabs.evaluate((el) => el.scrollWidth <= el.clientWidth), 'mobile task counters fit');
                } else {
                  assert((await page.locator('.today-calendar__btn').boundingBox()).height >= 32, 'calendar action');
                  if (scenario === 'signin') {
                    assert((await page.locator(signinSelector).boundingBox()).height >= 44, 'mobile check-in');
                  }
                }
              }
              if (scenario === 'signin') {
                await page.locator(signinSelector).evaluate((element) => {
                  element.click();
                  element.click();
                });
                await page.waitForFunction(() => window.growthClaimFixture.snapshot().signed);
                await page.waitForFunction(
                  () => window.growthClaimFixture.calls.filter((url) => url.endsWith('/growth/claimable')).length >= 2,
                );
                await page.waitForFunction(() =>
                  document.querySelector('.claim-button,.today-panel__claim')?.textContent.includes('1'),
                );
                assert.equal(
                  await page.evaluate(
                    () => window.growthClaimFixture.calls.filter((url) => url.endsWith('/growth/checkin')).length,
                  ),
                  1,
                );
                if (panel === 'growth') assert.equal(await page.locator('.today-track .is-ready').count(), 0);
              }
              if (scenario === 'stage') {
                await page.locator('.dq-claim').click();
                const stage = page.locator('.claim-receipt');
                await stage.waitFor();
                assert.match(await stage.innerText(), /已领取日常任务奖励/);
                assert.match(await stage.innerText(), /积分 \+15/);
                assert.equal(await stage.getByRole('button').count(), 1);
                assert(await claim.isVisible(), 'remaining water can still be claimed');
              }
              await claim.evaluate((element) => {
                element.click();
                element.click();
              });
              if (scenario === 'failure') {
                await page.waitForFunction(() =>
                  window.growthClaimFixture.calls.some((url) => url.endsWith('/growth/claimAll')),
                );
                await page.waitForFunction((selector) => !document.querySelector(selector)?.disabled, claimSelector);
                assert.equal(await claim.count(), 1);
                assert.equal(await page.locator('.claim-receipt').count(), 0);
                await page.getByText('领取未完成，请稍后重试', { exact: true }).first().waitFor();
              } else {
                const receipt = page.locator('.claim-receipt');
                await receipt.filter({ hasText: /水滴/ }).waitFor();
                await receipt.evaluate((element) =>
                  Promise.all(
                    element.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => {})),
                  ),
                );
                assert.match(await receipt.innerText(), new RegExp(`水滴 \\+${scenario === 'partial' ? 2 : 20}`));
                // 连续签到和领取只保留一份最新结果，奖励本身不可点击。
                assert.equal(await receipt.getByRole('button').count(), 1);
                assert.equal(await receipt.getByRole('button', { name: '关闭' }).count(), 1);
                if (scenario === 'signin') assert.equal(await page.locator('.inline-receipt').count(), 0);
                assert.equal(await page.locator('.b-message-success').filter({ hasText: /已领取|水滴/ }).count(), 0);
                if (panel === 'assets') {
                  await page.getByText('签到奖励', { exact: true }).first().waitFor();
                  assert.equal(await page.locator('.lr-state[role="alert"]').count(), 0);
                }
                if (scenario === 'partial') assert.match(await receipt.innerText(), /剩余 18 滴/);
                assert.equal(await claim.count(), 0, `${panel}/${scenario}: already claimed action remained`);
                assert.equal(
                  await page.evaluate(
                    () => window.growthClaimFixture.calls.filter((url) => url.endsWith('/growth/claimAll')).length,
                  ),
                  1,
                );
                const bounds = await receipt.evaluate((element) => {
                  const rect = element.getBoundingClientRect();
                  return {
                    left: rect.left,
                    right: rect.right,
                    scroll: element.scrollWidth,
                    client: element.clientWidth,
                  };
                });
                assert(
                  bounds.left >= 0 && bounds.right <= width + 1,
                  `${panel}/${scenario}/${width}: receipt outside viewport ${JSON.stringify(bounds)}`,
                );
                assert(
                  bounds.scroll <= bounds.client + 1,
                  `${panel}/${scenario}/${width}: receipt clipped ${JSON.stringify(bounds)}`,
                );
                const snapshot = await page.evaluate(() => window.growthClaimFixture.snapshot());
                assert.equal(snapshot.claimable.count, 0);
                assert.equal(snapshot.claimable.manor.water, 0);
                if (scenario === 'partial') assert.equal(snapshot.claimable.manor.pending, 18);
                if (scenario === 'mixed') {
                  const text = await page.locator('body').innerText();
                  if (['workbench', 'growth'].includes(panel)) assert.match(text, /131 EXP/);
                  if (['growth', 'assets'].includes(panel)) assert(text.includes('360'), 'balance did not refresh after mixed reward');
                }
                await page.screenshot({
                  path: path.join(out, `${panel}-${width}-${theme}-${density}-${scenario}.png`),
                  fullPage: false,
                });
                if (scenario === 'mixed') {
                  const status = receipt.getByRole('status');
                  assert.match(await status.innerText(), /已领取 3 项/);
                  assert.match(await status.innerText(), /成长任务 ×1、成就 ×1、庄园水滴 ×1/);
                  assert.equal(await status.getByRole('button').count(), 0);
                  await receipt.getByRole('button', { name: '关闭' }).click();
                  await receipt.waitFor({ state: 'detached' });
                }
                if (scenario === 'water' && density === 'standard') {
                  await page.evaluate(
                    (p) => window.growthClaimFixture.visit(p),
                    panel === 'workbench' ? '/growth' : '/workbenches',
                  );
                  await page.locator(panel === 'workbench' ? '.today-panel' : '.growth-card').waitFor();
                  assert.equal(
                    await page.locator('.claim-button,.today-panel__claim').count(),
                    0,
                    'other entry retained old claim state',
                  );
                  if (panel === 'growth')
                    assert.match(await page.locator('[data-attention]').innerText(), /暂无可领水滴/);
                }
              }
            }
            checked += 1;
            await page.close();
          }
        }
      }
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checked, screenshots: out, pageErrors: errors.length }));
} finally {
  await browser.close();
}
