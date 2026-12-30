import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.LIGHTNOTE_OPINIONS_SCREENSHOTS || path.join(os.tmpdir(), 'lightnote-opinions-review');
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
fs.mkdirSync(output, { recursive: true });
const errors = [];
const scenarios = [];
const imageBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8T8AAAAASUVORK5CYII=';
const imageFile = { name: 'screenshot.png', mimeType: 'image/png', buffer: Buffer.from(imageBase64, 'base64') };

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

async function open(width = 1440, params = {}, height = 900) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => errors.push(String(error)));
  // 仅拦截真实 API 地址，不能误拦 Vite 的 /src/api/ 模块导入。
  await page.route(`${origin}/api/**`, (route) => route.abort());
  const query = new URLSearchParams({ ...params, ...(width < 768 ? { renderProfile: 'mobile' } : {}) });
  await page.goto(`${origin}/e2e/opinions.html?${query}`);
  await page.locator('.opinion-page').waitFor();
  return page;
}
const scenario = (name, run) => scenarios.push({ name, run });
const calls = (page, endpoint) =>
  page.evaluate((endpoint) => window.opinionFixture.calls.filter((call) => call.url.endsWith(endpoint)), endpoint);
const location = (page) => page.evaluate(() => window.opinionFixture.router.currentRoute.value.fullPath);
const waitLocation = (page, expected) =>
  page.waitForFunction((value) => window.opinionFixture.router.currentRoute.value.fullPath === value, expected);
const shot = async (page, name) => {
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(output, `${name}.png`) });
};
async function assertFits(page) {
  const overflow = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('.opinion-page, .opinion-page *')]
      .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
      .filter((el) => el === document.documentElement || /auto|scroll/.test(getComputedStyle(el).overflowX))
      .map((el) => `${el.className}: ${el.scrollWidth} > ${el.clientWidth}`),
  );
  assert.deepEqual(overflow, [], 'horizontal overflow');
}
async function assertInView(page, selector, height) {
  const rect = await page.locator(selector).boundingBox();
  assert(
    rect && rect.y >= 0 && rect.y + rect.height <= height + 1,
    `${selector} is not visible: ${JSON.stringify(rect)}`,
  );
  return rect;
}

// 尺寸、主题和密度：提交按钮始终可见，页面没有横向滚动。
for (const [width, height, density, locale] of [
  [1440, 900, 'small', 'zh-CN'],
  [1440, 900, 'standard', 'zh-CN'],
  [1440, 900, 'large', 'en-US'],
  [1280, 720, 'large', 'zh-CN'],
  [800, 1000, 'standard', 'en-US'],
  [390, 844, 'large', 'zh-CN'],
  [320, 568, 'large', 'en-US'],
]) {
  for (const theme of ['day', 'night']) {
    scenario(`compose ${width} ${density} ${theme}`, async () => {
      const page = await open(width, { theme, density, locale }, height);
      await assertFits(page);
      const submit = page.locator('.opinion-compose [type=submit]');
      assert.equal(await submit.isDisabled(), true);
      const rect = await assertInView(page, '.opinion-compose [type=submit]', height);
      if (width < 768) assert(rect.height >= 44);
      await assertBareInput(page, '.opinion-content-input textarea');
      await page.locator('[role=radio]').nth(2).click();
      await page.locator('.opinion-contact-toggle').click();
      await page.locator('.opinion-contact input').fill('example@example.invalid');
      await page.waitForTimeout(350);
      await assertInView(page, '.opinion-compose [type=submit]', height);
      const input = await page.locator('.opinion-contact input').boundingBox();
      const button = await submit.boundingBox();
      assert(input.y + input.height <= button.y + 1, 'contact field is hidden behind the submit bar');
      await assertFits(page);
      await shot(page, `${width}-${theme}-${density}-compose`);
      await page.close();
    });
    scenario(`detail ${width} ${density} ${theme}`, async () => {
      const page = await open(width, { theme, density, locale, tab: 'history', opinionId: 'feedback-1' }, height);
      await page.locator('.opinion-message__reply').waitFor();
      await assertFits(page);
      assert.equal(await page.locator('.opinion-message__image').count(), 1);
      await page.locator('.opinion-thread__next button').scrollIntoViewIfNeeded();
      await assertInView(page, '.opinion-thread__next button', height);
      await shot(page, `${width}-${theme}-${density}-detail`);
      await page.close();
    });
  }
}

// 矮窗口：输入框和联系方式不滚动就能完整看到，切换类型时下方不移动，提示与标题同一行。
for (const [width, height, density, role] of [
  [1450, 723, 'standard', 'user'],
  [1450, 723, 'large', 'user'],
  [1280, 640, 'standard', 'user'],
  [1450, 723, 'standard', 'visitor'],
]) {
  scenario(`short window ${width}x${height} ${density} ${role}`, async () => {
    const page = await open(width, { density, role, state: 'empty' }, height);
    const measure = () =>
      page.evaluate(() => {
        const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
        const middle = (selector) => rect(selector).top + rect(selector).height / 2;
        const main = document.querySelector('.opinion-main');
        return {
          editorTop: rect('.opinion-editor').top,
          covered: rect('.opinion-editor').bottom - rect('.opinion-footer').top,
          hidden: main.scrollHeight - main.clientHeight,
          tip: middle('.opinion-tip span') - middle('.opinion-kind-section .opinion-title'),
          link: middle('.opinion-tip .b_btn') - middle('.opinion-tip span'),
        };
      });
    const before = await measure();
    await page.locator('[role=radio]').nth(2).click();
    await page.waitForTimeout(300);
    const after = await measure();
    assert(after.covered <= 1 && after.hidden <= 1, `editor is covered: ${JSON.stringify(after)}`);
    assert(Math.abs(after.editorTop - before.editorTop) < 1, 'switching type moved the editor');
    assert(Math.abs(after.tip) <= 1 && Math.abs(after.link) <= 1, `tip is misaligned: ${JSON.stringify(after)}`);
    await shot(page, `short-${width}x${height}-${density}-${role}`);
    if (role === 'user' && density === 'standard' && height > 700) {
      await page.locator('.opinion-contact-toggle').click();
      await page.waitForTimeout(400);
      assert((await measure()).hidden <= 1, 'contact field needs scrolling');
    }
    await page.close();
  });
}

for (const width of [1440, 390]) {
  scenario(`guest ${width}`, async () => {
    const page = await open(width, { role: 'visitor', state: 'unread', tab: 'history', opinionId: 'feedback-1' });
    assert.equal(await page.locator('.opinion-record, .opinion-thread, .opinion-mine').count(), 0);
    assert.match(await page.locator('.opinion-contact').innerText(), /未登录/);
    await assertFits(page);
    await shot(page, `guest-${width}`);
    await page.locator('.opinion-content-input textarea').fill('访客提交的一条反馈内容');
    await page.locator('.opinion-contact input').fill('guest@example.test');
    await page.locator('[type=submit]').click();
    await page.waitForFunction(() => !document.querySelector('.opinion-content-input textarea').value);
    const [submission] = await calls(page, '/recordOpinion');
    assert.equal(submission.data.phone, 'guest@example.test');
    assert.equal(submission.data.type, '遇到问题');
    assert.equal((await calls(page, '/getOpinionList')).length, 0);
    assert.equal((await calls(page, '/markOpinionReplyViewed')).length, 0);
    await page.close();
  });
}

scenario('draft, images and retry', async () => {
  const page = await open(1440, { submitError: '1', slow: '1' });
  const text = page.locator('.opinion-content-input textarea');
  const submit = page.locator('[type=submit]');
  await text.fill('    ');
  assert.equal(await submit.isDisabled(), true);
  await text.fill('太短');
  assert.match(await page.locator('.opinion-count').innerText(), /至少写 6 个字/);
  assert.equal(await submit.isDisabled(), true);
  await text.fill('  建议保留最近使用的标签  ');
  const bugHint = await text.getAttribute('placeholder');
  await page.locator('[role=radio]').first().focus();
  await page.keyboard.press('ArrowRight');
  const questionHint = await text.getAttribute('placeholder');
  assert.equal(await page.locator('[role=radio]').nth(1).getAttribute('aria-checked'), 'true');
  assert.equal(await page.locator('.opinion-tip button').isVisible(), false);
  await page.keyboard.press('ArrowRight');
  const hints = [bugHint, questionHint, await text.getAttribute('placeholder')];
  assert(hints.every(Boolean) && new Set(hints).size === 3);
  // 去共建看一眼再回来，草稿仍在。
  await page.locator('.opinion-tip button').click();
  await waitLocation(page, '/co-build');
  await page.evaluate(() => window.opinionFixture.router.back());
  await text.waitFor();
  assert.match(await text.inputValue(), /最近使用/);

  const chooserReady = page.waitForEvent('filechooser');
  await page.locator('.opinion-add-image').click();
  await (await chooserReady).setFiles(imageFile);
  await page.locator('.opinion-image').waitFor();
  await page.locator('.opinion-image__preview').click();
  await page.locator('.b-image-viewer').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.b-image-viewer').waitFor({ state: 'hidden' });
  await page.locator('.opinion-image__remove').click();
  assert.equal(await page.locator('.opinion-image').count(), 0);

  // 拖放、粘贴与文件选择使用同一份草稿，超过 3 张时保留已添加的。
  const send = (event, count, withText = false) =>
    page.locator('.opinion-content-input textarea').evaluate(
      (el, [event, count, withText]) => {
        const transfer = new DataTransfer();
        for (let i = 0; i < count; i++) transfer.items.add(new File(['image'], `${i}.png`, { type: 'image/png' }));
        if (withText) transfer.setData('text/plain', '表格内容');
        const init = { bubbles: true, cancelable: true };
        el.dispatchEvent(
          event === 'drop'
            ? new DragEvent('drop', { ...init, dataTransfer: transfer })
            : new ClipboardEvent('paste', { ...init, clipboardData: transfer }),
        );
      },
      [event, count, withText],
    );
  await send('paste', 1, true);
  await send('drop', 1);
  await page.waitForFunction(() => document.querySelectorAll('.opinion-image').length === 1);
  await send('paste', 3);
  await page.waitForFunction(() => document.querySelectorAll('.opinion-image').length === 3);
  assert.equal(await page.locator('.opinion-add-image').isDisabled(), true);

  await page.locator('.opinion-contact-toggle').click();
  await page.locator('.opinion-contact input').fill('feedback@example.invalid');
  await page.locator('.opinion-contact-toggle').click();
  await page.locator('.opinion-contact input').waitFor({ state: 'hidden' });
  assert.match(await page.locator('.opinion-contact-toggle').innerText(), /编辑/);
  // 查看记录再回来，草稿不丢。
  await page.locator('.opinion-record').first().click();
  await page.locator('.opinion-thread').waitFor();
  await page.locator('.opinion-write').click();
  assert.match(await text.inputValue(), /最近使用/);

  await submit.click();
  assert.equal(await submit.isDisabled(), true);
  await page.waitForFunction(() => document.querySelector('[type=submit]')?.getAttribute('aria-busy') === null);
  assert.match(await text.inputValue(), /最近使用/);
  assert.equal(await page.locator('.opinion-image').count(), 3);
  await submit.click();
  await waitLocation(page, '/opinions?tab=history&opinionId=submitted');
  await page.locator('.opinion-thread__waiting').waitFor();
  const submissions = await calls(page, '/recordOpinion');
  assert.equal(submissions.length, 2);
  assert.equal(submissions[1].data.type, '功能建议');
  assert.equal(submissions[1].data.content, '建议保留最近使用的标签');
  assert.equal(submissions[1].data.phone, 'feedback@example.invalid');
  assert.equal(JSON.parse(submissions[1].data.imgArray).length, 3);
  await page.locator('.opinion-write').click();
  assert.equal(await text.inputValue(), '');
  assert.equal(await page.locator('.opinion-image').count(), 0);
  await page.close();
});

for (const width of [1280, 390, 320]) {
  scenario(`attachments and remove contact ${width}`, async () => {
    const height = width === 1280 ? 720 : width === 390 ? 844 : 568;
    const page = await open(width, { density: 'large', locale: width === 320 ? 'en-US' : 'zh-CN' }, height);
    await page.locator('textarea').fill('附上三张截图说明遇到的问题');
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.opinion-add-image').click();
    await (await chooser).setFiles([imageFile, imageFile, imageFile]);
    await page.locator('.opinion-image').nth(2).waitFor();
    const tops = await page.locator('.opinion-image').evaluateAll((images) => images.map((el) => el.offsetTop));
    assert.equal(new Set(tops).size, 1, 'screenshots should fit on one row');
    const tools = await assertInView(page, '.opinion-toolbar', height);
    const actions = await page.locator('.opinion-footer, .opinion-mobile-actions').boundingBox();
    assert(tools.y + tools.height <= actions.y + 1, 'submit bar covers attachment controls');
    if (width === 1280) await assertInView(page, '.opinion-kind-section', height);
    await assertFits(page);
    await page.locator('.opinion-contact-toggle').click();
    const contact = page.locator('.opinion-contact input');
    await contact.fill('remove@example.invalid');
    await page.locator('.opinion-contact-toggle').click();
    await contact.waitFor({ state: 'hidden' });
    await page.locator('.opinion-contact-toggle').click();
    assert.equal(await contact.inputValue(), 'remove@example.invalid');
    await page.locator('.opinion-contact-remove').click();
    assert.equal(await contact.inputValue(), '');
    await page.locator('[type=submit]').click();
    await page.waitForFunction(() => window.opinionFixture.calls.some((call) => call.url.endsWith('/recordOpinion')));
    assert.equal((await calls(page, '/recordOpinion'))[0].data.phone, '');
    await page.close();
  });
}

scenario('desktop unread and contact', async () => {
  const page = await open(1440, { state: 'unread' });
  await page.locator('.opinion-record').first().waitFor();
  assert.equal(await page.locator('.opinion-badge').innerText(), '1');
  assert.equal((await calls(page, '/markOpinionReplyViewed')).length, 0, 'listing must not mark replies as read');
  await page.locator('.opinion-record').nth(1).click();
  await page.locator('.opinion-thread__waiting').waitFor();
  assert.equal(await page.locator('.opinion-thread__next').count(), 0);
  assert.equal((await calls(page, '/markOpinionReplyViewed')).length, 0);
  await page.locator('.opinion-record').first().click();
  await page.locator('.opinion-badge').waitFor({ state: 'detached' });
  assert.deepEqual((await calls(page, '/markOpinionReplyViewed'))[0].data.ids, ['feedback-1']);
  assert.match(await page.locator('.opinion-record').first().innerText(), /已回复/);
  await page.locator('.opinion-thread__next button').click();
  await waitLocation(page, '/community/chat?peer=developer');
  await page.close();
});

scenario('desktop legacy notification link', async () => {
  const page = await open(1440, { state: 'unread', tab: 'history' });
  await waitLocation(page, '/opinions?tab=history&opinionId=feedback-1');
  await page.locator('.opinion-message__reply').waitFor();
  await page.close();
});

scenario('mobile navigation', async () => {
  const page = await open(390, { state: 'unread' });
  await page.locator('.opinion-content-input textarea').fill('写到一半去看回复');
  await page.locator('.opinion-mine').click();
  await page.locator('.opinion-record').first().waitFor();
  assert.equal((await calls(page, '/markOpinionReplyViewed')).length, 0);
  await shot(page, '390-list');
  await page.locator('.opinion-record').first().click();
  await page.locator('.opinion-message__reply').waitFor();
  // 系统返回与页头返回都逐层退回。
  await page.evaluate(() => window.opinionFixture.router.back());
  await waitLocation(page, '/opinions?tab=history');
  assert.match(await page.locator('.opinion-record').first().innerText(), /已回复/);
  await page.locator('.mobile-page-header button').first().click();
  await waitLocation(page, '/opinions');
  assert.equal(await page.locator('.opinion-content-input textarea').inputValue(), '写到一半去看回复');
  assert.equal(await page.locator('.opinion-mine .opinion-badge').count(), 0);
  await page.locator('[type=submit]').click();
  await waitLocation(page, '/opinions?tab=history');
  await page.waitForFunction(() => document.querySelectorAll('.opinion-record').length === 3);
  await page.close();
});

for (const width of [1440, 390]) {
  scenario(`missing ${width}`, async () => {
    const page = await open(width, { tab: 'history', opinionId: 'deleted' });
    await waitLocation(page, width < 768 ? '/opinions?tab=history' : '/opinions');
    await page.close();
  });
  scenario(`empty ${width}`, async () => {
    const page = await open(width, { state: 'empty', tab: 'history', theme: 'night' });
    await page.locator('.opinion-empty').waitFor();
    await assertFits(page);
    await shot(page, `empty-${width}`);
    if (width < 768) await page.locator('.opinion-empty button').click();
    await page.locator('.opinion-content-input textarea').waitFor();
    assert.equal(await location(page), '/opinions');
    await page.close();
  });
  scenario(`error ${width}`, async () => {
    const page = await open(width, { state: 'error', tab: 'history' });
    await page.locator('.opinion-retry').waitFor();
    await shot(page, `error-${width}`);
    await page.locator('.opinion-retry').click();
    await page.locator('.opinion-record').first().waitFor();
    assert.equal(await page.locator('.opinion-retry').count(), 0);
    await page.close();
  });
  scenario(`paging ${width}`, async () => {
    const page = await open(width, { tab: 'history', state: 'many' });
    await page.locator('.opinion-record').first().waitFor();
    const scroller = page.locator(width < 768 ? '.opinion-mobile-scroll' : '.opinion-rail__list');
    for (let i = 0; i < 20 && (await page.locator('.opinion-record').count()) < 45; i++) {
      await scroller.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await page.waitForTimeout(100);
    }
    assert.equal(await page.locator('.opinion-record').count(), 45);
    const lists = (await calls(page, '/getOpinionList')).filter((call) => !call.data.filters.opinionId);
    assert.equal(lists.length, 3);
    if (width >= 768) {
      // 切换密度后仍停在同一条附近。
      await scroller.evaluate((el) => {
        el.scrollTop = 900;
      });
      const first = () =>
        page.locator('.opinion-record').evaluateAll((rows) => {
          const top = document.querySelector('.opinion-rail__list').getBoundingClientRect().top;
          return rows.findIndex((row) => row.getBoundingClientRect().bottom > top);
        });
      await page.waitForTimeout(100);
      const anchor = await first();
      await page.evaluate(() => window.opinionFixture.setDensity('small'));
      await page.waitForTimeout(200);
      assert(Math.abs((await first()) - anchor) <= 1, 'density change lost the current feedback');
    } else {
      const record = page.locator('.opinion-record').nth(29);
      await record.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const before = await record.boundingBox();
      await record.click();
      await page.locator('.opinion-thread').waitFor();
      await page.locator('.mobile-page-header button').first().click();
      await record.waitFor();
      assert.equal(await page.locator('.opinion-record').count(), 45);
      assert(Math.abs((await record.boundingBox()).y - before.y) <= 1, 'return lost the selected feedback');
      const refreshed = (await calls(page, '/getOpinionList')).filter((call) => !call.data.filters.opinionId);
      assert.equal(refreshed.length, lists.length, 'return reloaded the first page');
    }
    await page.close();
  });
}

const failures = [];
const queue = [...scenarios];
await Promise.all(
  Array.from({ length: 5 }, async () => {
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
