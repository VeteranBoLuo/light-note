import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.LIGHTNOTE_CO_BUILD_SCREENSHOTS || path.join(os.tmpdir(), 'lightnote-co-build-review');
// 可只跑名称含某个词的场景，例如 `node scripts/check-co-build.mjs detail`；用「!」排除，例如 `'!board,detail,form'`。
const filter = process.argv[2] || '';
const words = filter.replace(/^!/, '').split(',').filter(Boolean);
const selected = (name) => !words.length || words.some((word) => name.startsWith(word)) !== filter.startsWith('!');
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
// 桌面与手机各用一个上下文，页面之间共用模块缓存；验收数据都在各自页面的内存里，互不影响。
const contexts = await Promise.all([false, true].map((hasTouch) => browser.newContext({ hasTouch })));
fs.mkdirSync(output, { recursive: true });
const errors = [];
const scenarios = [];

async function open(width = 1440, params = {}, height = 900) {
  const mobile = width < 768;
  const page = await contexts[mobile ? 1 : 0].newPage();
  await page.setViewportSize({ width, height });
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(30_000);
  page.on('pageerror', (error) => errors.push(String(error)));
  // 仅拦截真实 API 地址，不能误拦 Vite 的 /src/api/ 模块导入。
  await page.route(`${origin}/api/**`, (route) => route.abort());
  const query = new URLSearchParams({ ...params, ...(mobile ? { renderProfile: 'mobile' } : {}) });
  await page.goto(`${origin}/e2e/co-build.html?${query}`);
  await page
    .locator(
      '.co-build-page h2, .co-build-admin__row, .co-build-request, .co-build-detail h1, .co-build-missing, .is-danger',
    )
    .first()
    .waitFor();
  return page;
}
const scenario = (name, run) => {
  if (selected(name)) scenarios.push({ name, run });
};
const calls = (page, endpoint) =>
  page.evaluate((endpoint) => window.coBuildFixture.calls.filter((call) => call.url.endsWith(endpoint)), endpoint);
const waitLocation = (page, expected) =>
  page.waitForFunction((value) => window.coBuildFixture.router.currentRoute.value.fullPath === value, expected);
const go = (page, to) => page.evaluate((to) => window.coBuildFixture.router.push(to).then(() => {}), to);
const back = (page) => page.evaluate(() => window.coBuildFixture.router.back());
const shot = async (page, name) => {
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(output, `${name}.png`) });
};
const rect = (page, selector) => page.locator(selector).first().boundingBox();
const near = (a, b, message) => assert(Math.abs(a - b) <= 1, `${message}: ${a} / ${b}`);

/** 外框负责描边和底色；里面的输入控件聚焦后仍要透明，否则会盖住外框圆角。 */
async function assertBareInput(page, selector) {
  await page.locator(selector).focus();
  await page.waitForTimeout(300);
  const style = await page.locator(selector).evaluate((el) => {
    const { backgroundColor, borderTopWidth, boxShadow, outlineColor, outlineStyle } = getComputedStyle(el);
    return {
      backgroundColor,
      borderTopWidth,
      boxShadow,
      outline: outlineStyle === 'none' ? 'transparent' : outlineColor,
    };
  });
  assert.equal(style.backgroundColor, 'rgba(0, 0, 0, 0)', `${selector} covers its frame`);
  assert.equal(style.borderTopWidth, '0px');
  assert.equal(style.boxShadow, 'none');
  assert.match(style.outline, /^(transparent|rgba\(0, 0, 0, 0\))$/);
}

/** 滚动容器没有横向滚动，文字不越出所在的栏。 */
async function assertFits(page) {
  const problems = await page.evaluate(() => {
    const scrollers = [document.documentElement, ...document.querySelectorAll('#app *, .co-build-form-modal *')]
      .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
      .filter((el) => el === document.documentElement || /auto|scroll/.test(getComputedStyle(el).overflowX))
      .map((el) => `${el.className}: ${el.scrollWidth} > ${el.clientWidth}`);
    const outside = [];
    for (const column of document.querySelectorAll(
      '.co-build-hero, .co-build-band, .co-build-main, .co-build-rail, .co-build-sheet, .co-build-mobile-list, .co-build-mobile-admin, .co-build-dock, .mobile-page-header, .co-build-admin-panel, .co-build-composer, .co-build-form, .co-build-form__footer',
    )) {
      const bounds = column.getBoundingClientRect();
      const walker = document.createTreeWalker(column, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const parent = node.parentElement;
        if (!node.data.trim() || !parent.checkVisibility({ visibilityProperty: true })) continue;
        const style = getComputedStyle(parent);
        // 仅读屏可见的标签和单行省略是有意裁切。
        if (
          style.clipPath !== 'none' ||
          parent.closest('[style*="-webkit-line-clamp"]') ||
          style.textOverflow === 'ellipsis'
        )
          continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const box of range.getClientRects())
          if (box.left < bounds.left - 1 || box.right > bounds.right + 1)
            outside.push(`${parent.className || parent.tagName} "${node.data.trim().slice(0, 20)}"`);
      }
    }
    return [...scrollers, ...new Set(outside)];
  });
  assert.deepEqual(problems, [], 'content does not fit');
}
async function assertInView(page, selector, height) {
  const box = await rect(page, selector);
  assert(box && box.y >= 0 && box.y + box.height <= height + 1, `${selector} is not visible: ${JSON.stringify(box)}`);
  return box;
}
/** 同一栏里的文字、图标和分隔线共用一条左缘。 */
async function assertLeft(page, selectors, expected) {
  const lefts = await page.evaluate(
    (selectors) =>
      selectors.map((selector) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const range = document.createRange();
        range.selectNodeContents(el);
        // 文字按钮量文字本身，其余量方框。
        const box = el.matches('.text_btn') ? range.getBoundingClientRect() : el.getBoundingClientRect();
        return box.left;
      }),
    selectors,
  );
  const base = expected ?? lefts[0];
  selectors.forEach((selector, index) => near(lefts[index], base, `${selector} is not aligned`));
}

// 首页：主按钮始终可见，左缘对齐，没有横向滚动。
for (const [width, height, density, locale] of [
  [1440, 900, 'small', 'zh-CN'],
  [1440, 900, 'standard', 'zh-CN'],
  [1440, 900, 'large', 'en-US'],
  [1450, 723, 'standard', 'zh-CN'],
  [1280, 720, 'large', 'zh-CN'],
  [1024, 768, 'standard', 'en-US'],
  [800, 1000, 'standard', 'en-US'],
  [768, 1024, 'large', 'zh-CN'],
  [430, 932, 'standard', 'zh-CN'],
  [390, 844, 'large', 'zh-CN'],
  [360, 740, 'standard', 'en-US'],
  [320, 568, 'large', 'en-US'],
]) {
  const mobile = width < 768;
  for (const theme of ['day', 'night']) {
    const label = `${width}-${theme}-${density}`;
    scenario(`board ${label}`, async () => {
      const page = await open(width, { theme, density, locale }, height);
      await page.locator('.co-build-row').first().waitFor();
      await assertFits(page);
      const main = await assertInView(page, mobile ? '.co-build-dock .b_btn' : '.co-build-create', height);
      if (mobile) assert(main.height >= 44);
      await assertLeft(page, [
        '.co-build-heading h2',
        mobile ? '.co-build-hero strong' : '.co-build-hero h1',
        mobile ? '.co-build-row h3' : '.co-build-row__icon',
        '.co-build-released',
        '.co-build-released h2',
        '.co-build-month time',
        '.co-build-declined__title',
      ]);
      const vote = await rect(page, '.co-build-vote');
      const heading = await rect(page, '.co-build-heading');
      near(vote.x + vote.width, heading.x + heading.width, 'vote button is not aligned to the right edge');
      if (mobile) assert(vote.height >= 44 && vote.width >= 44);
      else {
        near(heading.y, main.y, 'search and create should start on one line');
        assert.equal(await page.locator('.co-build-rail [role=tab]').count(), 2);
      }
      await shot(page, `board-${label}`);
      await page.close();
    });
    scenario(`detail ${label}`, async () => {
      const page = await open(width, { theme, density, locale, view: 'detail' }, height);
      await assertFits(page);
      const support = await assertInView(page, '.co-build-support', height);
      if (mobile) assert(support.height >= 44);
      await assertLeft(page, [
        '.co-build-band h1',
        '.co-build-byline',
        '.co-build-doc',
        '.co-build-section',
        '.co-build-section__title',
        '.co-build-composer',
      ]);
      await shot(page, `detail-${label}`);
      // 输入框完整可见，不被底部操作栏遮住。
      await page.locator('.co-build-composer textarea').fill('通勤时用手机查资料，只记得里面的一句话。');
      await assertBareInput(page, '.co-build-composer textarea');
      await page.locator('.co-build-composer .b_btn').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      const composer = await assertInView(page, '.co-build-composer', height);
      if (mobile) {
        const dock = await rect(page, '.co-build-dock');
        assert(composer.y + composer.height <= dock.y + 1, 'composer is hidden behind the dock');
      }
      await assertFits(page);
      await shot(page, `detail-${label}-composer`);
      await page.close();
    });
    scenario(`form ${label}`, async () => {
      const page = await open(width, { theme, density, locale }, height);
      await page.locator(mobile ? '.co-build-dock .b_btn' : '.co-build-create').click();
      await page.locator('.co-build-form').waitFor();
      await page.waitForTimeout(300);
      await assertFits(page);
      await assertInView(page, '.co-build-form-modal [type=submit]', height);
      const inputs = page.locator('.co-build-form input, .co-build-form textarea');
      const before = await inputs.nth(1).boundingBox();
      await inputs.nth(0).fill('短');
      const after = await inputs.nth(1).boundingBox();
      near(before.y, after.y, 'the length hint moved the form');
      await assertLeft(page, [
        '.co-build-form__intro',
        '.co-build-form__label',
        '.co-build-form .b-input',
        '.co-build-form .b-textarea',
        '.co-build-form__categories',
        '.co-build-form__footer .b-checkbox__input',
      ]);
      if (mobile) {
        const title = await rect(page, '.co-build-form-modal .mobile-page-header__title');
        near(title.x + title.width / 2, width / 2, 'mobile title is not centered');
      }
      await shot(page, `form-${label}`);
      await page.close();
    });
  }
}

// 矮窗口：首屏看得到前三条建议，提建议不用滚动就能写完。
scenario('short window', async () => {
  const page = await open(1450, {}, 723);
  const rows = page.locator('.co-build-row');
  const third = await rows.nth(2).boundingBox();
  assert(third.y + third.height <= 723, `third row is cut off: ${JSON.stringify(third)}`);
  await page.locator('.co-build-create').click();
  await page.waitForTimeout(300);
  const hidden = await page
    .locator('.co-build-form-content')
    .evaluate((element) => element.scrollHeight - element.clientHeight);
  assert(hidden <= 1, `form needs scrolling: ${hidden}`);
  await page.close();
});

// 各种状态和身份。
for (const width of [1440, 390]) {
  const mobile = width < 768;
  for (const [name, params] of [
    ['visitor', { role: 'visitor' }],
    ['root', { role: 'root' }],
    ['released-only', { state: 'released' }],
    ['few', { state: 'few' }],
    ['empty', { state: 'empty' }],
    ['empty-night', { state: 'empty', theme: 'night' }],
    ['long', { state: 'long' }],
    ['many', { state: 'many' }],
    ['all', { role: 'root', view: 'all' }],
    ['all-many', { role: 'root', view: 'all', state: 'many', theme: 'night' }],
    ['mine', { view: 'mine' }],
    ['detail-visitor', { view: 'detail', role: 'visitor' }],
    ['detail-root', { view: 'detail', role: 'root' }],
    ['detail-root-night', { view: 'detail', role: 'root', theme: 'night' }],
    ['detail-long', { view: 'detail', state: 'long' }],
    ['detail-released', { view: 'detail', id: 'released-mine' }],
    ['detail-released-other', { view: 'detail', id: 'released-share' }],
    ['detail-declined', { view: 'detail', id: 'long-article' }],
    ['detail-pending', { view: 'detail', id: 'pending-mine' }],
    ['detail-review', { view: 'detail', id: 'pending-mine', role: 'root' }],
    ['detail-hidden', { view: 'detail', id: 'hidden-one', role: 'root' }],
    ['detail-missing', { view: 'detail', id: 'gone' }],
    ['detail-root-en', { view: 'detail', role: 'root', locale: 'en-US' }],
    ['all-en', { role: 'root', view: 'all', locale: 'en-US' }],
  ])
    scenario(`state ${name} ${width}`, async () => {
      const page = await open(width, params);
      await page.waitForTimeout(400);
      await assertFits(page);
      const visible = async (selector) => (await page.locator(selector).count()) > 0;
      if (params.view !== 'detail') {
        assert.equal(await visible('.co-build-dock'), mobile && params.view !== 'all');
        if (name === 'mine' && mobile) near((await rect(page, '.co-build-request')).x, 16, 'list is not aligned');
        if (name === 'released-only') assert.match(await page.locator('.co-build-hint').innerText(), /暂时没有进行中/);
      } else if (name === 'detail-missing') {
        assert.match(await page.locator('.co-build-missing').innerText(), /不存在/);
      } else {
        const open = ['detail-visitor', 'detail-root', 'detail-root-night', 'detail-long', 'detail-root-en'];
        const support = open.includes(name) && !(mobile && params.role === 'root');
        assert.equal(await visible('.co-build-support'), support);
        const writable = ['detail-long', 'detail-pending'].includes(name);
        assert.equal(await visible('.co-build-composer'), writable);
        assert.equal(await visible('.co-build-admin-panel'), params.role === 'root');
        assert.equal(
          await visible('.co-build-scene'),
          ['detail-root', 'detail-root-night', 'detail-root-en'].includes(name),
        );
      }
      await shot(page, `state-${width}-${name}`);
      await page.close();
    });
}

for (const width of [1440, 390]) {
  scenario(`personal ${width}`, async () => {
    const page = await open(width);
    if (width < 768) await page.locator('.co-build-entry').click();
    const tabs = page.getByRole('tab');
    const row = page.locator('.personal .co-build-request').first();
    await row.waitFor();
    const expected = await page.evaluate(
      () =>
        window.coBuildFixture.entries().filter((item) => item.viewerVoted && item.moderationStatus === 'published')
          .length,
    );
    assert.equal(await tabs.last().locator('.count').innerText(), String(expected));
    await tabs.first().focus();
    await page.keyboard.press('ArrowRight');
    await page.locator('.personal .co-build-request[href$="/co-build/tag-batch"]').waitFor();
    assert.equal(await tabs.last().getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('.personal .co-build-request').count(), expected);
    await page.evaluate(() => window.coBuildFixture.user.$patch({ preferences: { notifyFeatureRequest: false } }));
    const settings = page.locator('.personal .notification', { hasText: '已关闭' });
    await settings.waitFor();
    await assertFits(page);
    await shot(page, `supported-${width}`);
    await row.click();
    await page.locator('.co-build-band h1').waitFor();
    await back(page);
    await settings.waitFor();
    assert.equal(await tabs.last().getAttribute('aria-selected'), 'true');
    await settings.click();
    await waitLocation(page, '/settings?section=notification');
    await page.close();
  });

  scenario(`match and suggest ${width}`, async () => {
    const page = await open(width);
    if (width < 768) await page.locator('.co-build-find').click();
    const input = page.locator('.co-build-board input');
    await input.fill('扫描件');
    await page.locator('.co-build-match mark', { hasText: '扫描件' }).waitFor();
    await shot(page, `reply-match-${width}`);
    await input.fill('希望书签支持批注');
    await page.locator('.co-build-no-match button').click();
    const title = page.locator('.co-build-form input').first();
    await title.waitFor();
    assert.equal(await title.inputValue(), '希望书签支持批注');
    await page.close();
  });

  scenario(`vote and return ${width}`, async () => {
    const page = await open(width, { state: 'many' }, 723);
    const row = page.locator('.co-build-row', { hasText: '搜索能找到 PDF' });
    await row.locator('.co-build-vote').scrollIntoViewIfNeeded();
    const before = await row.boundingBox();
    await row.locator('.co-build-vote').click();
    await page.waitForFunction(() => window.coBuildFixture.calls.some((call) => call.url.endsWith('/toggleVote')));
    assert.match(await row.locator('.co-build-vote').innerText(), /13\s*已支持/);
    const after = await row.boundingBox();
    near(before.y, after.y, 'voting moved the row');
    near(before.height, after.height, 'voting resized the row');
    assert.equal(await page.evaluate(() => window.coBuildFixture.router.currentRoute.value.path), '/co-build');

    const scroller = width < 768 ? '.co-build-scroll' : '.co-build-page';
    const scrollTop = () => page.locator(scroller).evaluate((el) => el.scrollTop);
    const position = await scrollTop();
    // 点正文空白处也能进入详情。
    const text = await row.locator('p').boundingBox();
    await page.mouse.click(text.x + text.width / 2, text.y + text.height / 2);
    await waitLocation(page, '/co-build/search-body');
    const support = page.locator('.co-build-support');
    assert.equal(await support.getAttribute('aria-pressed'), 'true');
    const button = await support.boundingBox();
    await support.click();
    await page.waitForFunction(
      () => document.querySelector('.co-build-support')?.getAttribute('aria-pressed') === 'false',
    );
    const changed = await support.boundingBox();
    near(button.x, changed.x, 'support button moved');
    near(button.width, changed.width, 'support button resized');
    await back(page);
    await row.waitFor();
    assert.match(await row.locator('.co-build-vote').innerText(), /12\s*支持/);
    await page.waitForTimeout(200);
    near(await scrollTop(), position, 'scroll position was not restored');
    // 重新进入时从头开始看。
    await go(page, '/home');
    await go(page, '/co-build');
    await row.waitFor();
    await page.waitForTimeout(200);
    assert.equal(await scrollTop(), 0);
    await page.close();
  });

  scenario(`fold and search ${width}`, async () => {
    const page = await open(width, { state: 'many' }, 800);
    const earlier = page.locator('.co-build-earlier');
    await earlier.scrollIntoViewIfNeeded();
    const visibleRows = () =>
      page
        .locator('.co-build-done')
        .evaluateAll((rows) => rows.filter((row) => row.checkVisibility({ visibilityProperty: true })).length);
    assert.equal(await visibleRows(), width < 768 ? 5 : 8);
    await earlier.click();
    await page.waitForTimeout(400);
    assert.equal(await earlier.getAttribute('aria-expanded'), 'true');
    assert((await visibleRows()) > 50);
    await assertFits(page);
    await earlier.scrollIntoViewIfNeeded();
    await earlier.click();
    await page.waitForTimeout(600);
    await assertInView(page, '.co-build-earlier', 800);
    if (width < 768) {
      await page.locator('.co-build-find').scrollIntoViewIfNeeded();
      await page.locator('.co-build-find').click();
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('inputmode')), 'search');
    }
    const input = page.locator('.co-build-board input');
    await input.fill('标签');
    await page.locator('h2', { hasText: '搜索结果' }).waitFor();
    await assertFits(page);
    await shot(page, `search-${width}`);
    await input.fill('没有这个词');
    await page.locator('.co-build-no-match', { hasText: '没有找到' }).waitFor();
    await input.fill('');
    await page.locator('h2', { hasText: '接下来做什么' }).waitFor();
    await page.close();
  });

  scenario(`failure ${width}`, async () => {
    const page = await open(width, { state: 'error' });
    const retry = page.locator('.co-build-tail__retry').first();
    await retry.waitFor();
    await shot(page, `error-${width}`);
    await retry.click();
    await page.locator('.co-build-row').first().waitFor();
    assert.equal(await page.locator('.co-build-tail__retry').count(), 0);
    await page.close();
    const detail = await open(width, { state: 'error', view: 'detail' });
    await detail.locator('.co-build-notice .b_btn').click();
    await detail.locator('.co-build-band h1').waitFor();
    assert.equal(await detail.locator('.co-build-notice').count(), 0);
    await detail.close();
  });

  scenario(`submit ${width}`, async () => {
    const page = await open(width);
    const create = page.locator(width < 768 ? '.co-build-dock .b_btn' : '.co-build-create');
    await create.click();
    const inputs = page.locator('.co-build-form input, .co-build-form textarea');
    await inputs.nth(0).fill('笔记能按目录导出');
    await inputs.nth(1).fill('交付资料时要按目录整理，一篇篇导出太慢。');
    // 关闭再打开，草稿仍在。
    if (width < 768) await page.goBack();
    else await page.keyboard.press('Escape');
    await page.locator('.co-build-form').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => window.coBuildFixture.router.currentRoute.value.path), '/co-build');
    await create.click();
    assert.equal(await inputs.nth(0).inputValue(), '笔记能按目录导出');
    // 方向键切换分类。
    await page.locator('.co-build-form [role=radio][aria-checked=true]').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.co-build-form [role=radio][aria-checked=true]').innerText(), '其他');
    await page.locator('.co-build-form-modal [type=submit]').click();
    await page.locator('.co-build-form').waitFor({ state: 'detached' });
    if (width < 768) await waitLocation(page, '/co-build?view=mine');
    await page.locator('.co-build-request', { hasText: '笔记能按目录导出' }).waitFor();
    const [{ data }] = await calls(page, '/create');
    assert.equal(data.category, 'other');
    assert.equal(data.showIdentity, true);
    await shot(page, `submitted-${width}`);
    if (width < 768) {
      await page.locator('.mobile-page-header__back').click();
      await waitLocation(page, '/co-build');
    }
    await page.close();
  });

  scenario(`write and reply ${width}`, async () => {
    const page = await open(width, { view: 'detail' });
    const textarea = page.locator('.co-build-composer textarea');
    await textarea.fill('通勤时用手机查资料，只记得里面的一句话。');
    await page.evaluate(() => window.coBuildFixture.failures.add('/addSceneNote'));
    await page.locator('.co-build-composer [type=submit]').click();
    await page.waitForFunction(() => !document.querySelector('.co-build-composer [aria-busy=true]'));
    assert.match(await textarea.inputValue(), /通勤/);
    await page.locator('.co-build-composer [type=submit]').click();
    await page.locator('.co-build-section .co-build-message', { hasText: '通勤时' }).waitFor();
    assert.equal(await textarea.inputValue(), '');
    await shot(page, `scene-sent-${width}`);
    await page.close();
  });

  scenario(`developer ${width}`, async () => {
    const page = await open(width, { view: 'detail', role: 'root' });
    const panel = page.locator('.co-build-admin-panel');
    await panel.locator('[role=radio]', { hasText: '已上线' }).click();
    await assertBareInput(page, '.co-build-admin-panel__link input');
    await panel.locator('textarea').fill('现在可以搜到 PDF 里的文字了。');
    await panel.scrollIntoViewIfNeeded();
    assert.match(await panel.innerText(), /会通知 12 人/);
    await assertFits(page);
    await shot(page, `developer-${width}`);
    assert.equal((await calls(page, '/admin/updateStatus')).length, 0);
    await panel.locator('.primary_btn').click();
    await page.waitForFunction(() => !document.querySelector('.co-build-admin-panel textarea').value);
    const saves = await calls(page, '/admin/updateStatus');
    assert.deepEqual(
      saves.map((call) => call.data),
      [
        {
          id: 'search-body',
          progressStatus: 'released',
          reply: '现在可以搜到 PDF 里的文字了。',
          releaseUrl: '/updateLogs',
        },
      ],
    );
    assert.equal(await page.locator('.co-build-support').count(), 0);
    await shot(page, `developer-released-${width}`);
    await page.close();
  });

  scenario(`paging ${width}`, async () => {
    const page = await open(width, { view: 'all', role: 'root', state: 'many' });
    const rows = page.locator('.co-build-admin__row');
    await rows.first().waitFor();
    const scroller = page.locator(width < 768 ? '.co-build-scroll' : '.co-build-page');
    for (let i = 0; i < 20 && (await rows.count()) < 46; i++) {
      await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
      await page.waitForTimeout(100);
    }
    assert.equal(await rows.count(), 46);
    // 换分组从头读，返回详情后仍停在原来的分组和位置。
    await page.locator('[role=tab]').nth(1).click();
    await page.waitForFunction(() =>
      /^已公开/.test(document.querySelector('[role=tab][aria-selected=true]')?.innerText),
    );
    await page.waitForFunction(() => document.querySelectorAll('.co-build-admin__row').length > 30);
    await scroller.evaluate((el) => (el.scrollTop = 600));
    await page.waitForTimeout(100);
    await go(page, '/co-build/tag-batch');
    await page.locator('.co-build-band h1').waitFor();
    await back(page);
    await rows.first().waitFor();
    await page.waitForTimeout(300);
    assert.match(await page.locator('[role=tab][aria-selected=true]').innerText(), /已公开/);
    near(await scroller.evaluate((el) => el.scrollTop), 600, 'list position was not restored');
    await page.close();
  });
}

scenario('keyboard', async () => {
  const page = await open(1440);
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return el?.getAttribute('aria-label') || el?.innerText?.trim() || el?.getAttribute('inputmode') || '';
    });
  await page.locator('.co-build-board input').focus();
  await page.keyboard.press('Tab');
  assert.match(await focused(), /Android App/);
  const ring = await page.evaluate(() => getComputedStyle(document.activeElement, '::after').outlineStyle);
  assert.equal(ring, 'solid');
  await page.keyboard.press('Tab');
  assert.match(await focused(), /^支持「Android App/);
  // 用键盘投票后焦点不丢。
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-pressed') === 'true');
  assert.match(await focused(), /^取消支持「Android App/);
  // 收起的内容不参与 Tab。
  await page.locator('.co-build-earlier').focus();
  await page.keyboard.press('Tab');
  assert.match(await focused(), /暂不考虑/);
  await page.keyboard.press('Tab');
  assert.match(await focused(), /提建议/);
  await page.close();
});

scenario('desktop return', async () => {
  const page = await open(1440, { view: 'detail' });
  await go(page, '/home');
  await go(page, '/co-build/search-body');
  await page.locator('.co-build-back').click();
  await waitLocation(page, '/co-build');
  assert.equal((await calls(page, '/getPublicDetail')).filter((call) => !call.data.id).length, 0);
  await page.close();
});

// 密度切换后仍停在同一处。
scenario('density change', async () => {
  const page = await open(1440, { state: 'many' }, 723);
  await page.locator('.co-build-page').evaluate((el) => (el.scrollTop = 420));
  await page.waitForTimeout(100);
  const first = () =>
    page
      .locator('.co-build-row')
      .evaluateAll((rows) => rows.findIndex((row) => row.getBoundingClientRect().bottom > 60));
  const anchor = await first();
  await page.evaluate(() => window.coBuildFixture.setDensity('small'));
  await page.waitForTimeout(200);
  assert(Math.abs((await first()) - anchor) <= 1, 'density change lost the current idea');
  await page.close();
});

const failures = [];
const queue = [...scenarios];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      // 页面脚本卡死时 evaluate 不会自行超时，单个场景最多等 60 秒。
      let timer;
      const limit = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('scenario timed out')), 60_000);
      });
      await Promise.race([item.run(), limit])
        .catch((error) => failures.push(`${item.name}: ${error.message}`))
        .finally(() => clearTimeout(timer));
    }
  }),
);
console.log(JSON.stringify({ scenarios: scenarios.length, failures, errors, screenshots: output }, null, 2));
if (failures.length || errors.length) process.exitCode = 1;
// 多个 Chrome 并发退出时 close() 偶尔不返回，结果已输出，不再无限等待。
await Promise.race([browser.close(), new Promise((resolve) => setTimeout(resolve, 5_000))]);
process.exit();
