import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

// 用法：先启动前端，再运行 LIGHTNOTE_WEB_ORIGIN=http://localhost:15173 node scripts/check-trash.mjs [场景名片段]
const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.LIGHTNOTE_TRASH_SCREENSHOTS || path.join(os.tmpdir(), 'lightnote-trash-review');
fs.mkdirSync(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const only = process.argv[2] || '';
const scenarios = [];
const scenario = (name, run) => name.includes(only) && scenarios.push({ name, run });
const isMobile = (width) => width < 768;

async function open(width, params = {}, height = isMobile(width) ? 844 : 900) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(6000);
  page.problems = [];
  page.on('pageerror', (error) => page.problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'warning' && /intlify|Vue warn/.test(message.text())) page.problems.push(message.text());
  });
  await page.route(origin + '/api/**', (route) => route.abort());
  // 验收期间不接收热更新，避免别处保存文件时页面中途刷新。
  await page.routeWebSocket(/.*/, () => {});
  await page.goto(
    origin +
      '/e2e/trash.html?' +
      new URLSearchParams({ ...params, ...(isMobile(width) ? { renderProfile: 'mobile' } : {}) }),
    { timeout: 30000 },
  );
  await page.locator('.trash-row, .trash-empty, .trash-message').first().waitFor({ timeout: 40000 });
  return page;
}
const shot = (page, name) => page.screenshot({ path: path.join(output, name + '.png'), animations: 'disabled' });
const requests = (page, suffix) =>
  page.evaluate((suffix) => window.trashFixture.calls.filter((call) => call.url.endsWith(suffix)), suffix);
const row = (page, name) => page.locator('.trash-row').filter({ hasText: name });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const receipt = (page, text) => page.locator('.trash-receipt__card').filter({ hasText: text }).waitFor();
const summary = (page) => page.locator('.trash-storage strong').textContent();
const waitSummary = (page, text) => page.locator('.trash-storage strong').filter({ hasText: text }).waitFor();
const confirm = (page) => page.locator('.bAlert .b_btn').last().click();
async function mobileMenu(page, name) {
  await page.locator('.mobile-top-bar__action--auxiliary').click();
  await page.locator('.mobile-page-actions__item').filter({ hasText: name }).click();
}
const startBatch = (page, width) => (isMobile(width) ? mobileMenu(page, '批量操作') : button(page, '批量操作').click());

/** 页面不横向溢出，按钮文字完整，手机操作区域不小于 44px。 */
async function fits(page, mobile) {
  const result = await page.evaluate((mobile) => {
    const visible = (node) => {
      const box = node.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(node).visibility !== 'hidden';
    };
    const nodes = (selector) => [...document.querySelectorAll(selector)].filter(visible);
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      outside: nodes('.trash-shell *')
        .filter((node) => !node.closest('.trash-paper, .trash-row__type, .trash-types'))
        .filter((node) => node.getBoundingClientRect().right > innerWidth + 1)
        .map((node) => node.className)
        .slice(0, 5),
      clipped: nodes('.trash-shell .b_btn:not(.trash-row__main), .trash-storage *, .trash-types .tab')
        .filter((node) => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== 'inline')
        .map((node) => node.className + ':' + node.textContent.trim().slice(0, 20)),
      small: mobile
        ? nodes(
            '.trash-row__main, .trash-storage .b_btn, .trash-types .tab, .trash-view__footer .b_btn, .trash-mobile-batch .b_btn',
          )
            .filter((node) => node.getBoundingClientRect().height < 40)
            .map((node) => node.className + ':' + node.getBoundingClientRect().height)
        : [],
    };
  }, mobile);
  assert(result.overflow <= 1, '横向溢出 ' + result.overflow);
  for (const key of ['outside', 'clipped', 'small']) assert.deepEqual(result[key], [], key);
}

const counts = {};
for (const theme of ['day', 'night'])
  for (const [width, density] of [
    [1440, 'small'],
    [1440, 'standard'],
    [1440, 'large'],
    [1920, 'standard'],
    [1200, 'large'],
    [1199, 'standard'],
    [820, 'standard'],
    [390, 'standard'],
    [390, 'large'],
    [320, 'large'],
  ])
    scenario(`布局-${width}-${theme}-${density}`, async (name) => {
      const page = await open(width, { theme, density, finite: '1', ...(width === 1920 ? { heavy: '1' } : {}) });
      await page.waitForTimeout(300);
      await fits(page, isMobile(width));
      const layout = await page.evaluate(() => {
        const list = document.querySelector('.trash-scroll').getBoundingClientRect();
        const rows = [...document.querySelectorAll('.trash-row')].map((node) => node.getBoundingClientRect());
        return {
          count: rows.filter((box) => box.top >= list.top && box.bottom <= list.bottom).length,
          heights: [...new Set(rows.map((box) => Math.round(box.height)))],
          panes: document.querySelectorAll('.trash-view').length,
        };
      });
      assert.equal(layout.heights.length, 1, '行高不一致 ' + layout.heights);
      assert.equal(layout.panes, width >= 1200 ? 1 : 0);
      if (width === 1440) counts[theme + density] = layout.count;
      await shot(page, name);
      return page;
    });

for (const width of [1440, 390])
  scenario(`连续加载-${width}`, async (name) => {
    const page = await open(width, { finite: '1' });
    await page.waitForTimeout(400);
    for (let index = 0; index < 60 && !(await row(page, '最后一项 777.pdf').count()); index++) {
      await page.locator('.trash-scroll').evaluate((node) => (node.scrollTop = node.scrollHeight));
      await page.waitForTimeout(80);
    }
    await page.locator('.trash-scroll').evaluate((node) => (node.scrollTop = node.scrollHeight));
    await page.waitForTimeout(200);
    const last = await row(page, '最后一项 777.pdf').boundingBox();
    const storage = await page.locator('.trash-storage').boundingBox();
    assert(last.y + last.height <= storage.y + 1, '最后一行被底部卡片挡住');
    assert.deepEqual(
      (await requests(page, '/trash/list')).map((call) => call.data.cursor),
      [null, '100', '200', '300', '400', '500', '600', '700'],
    );
    assert.equal((await requests(page, '/trash/fileSize')).length, 1);
    await shot(page, name);
    return page;
  });

scenario('电脑-恢复与删除', async (name) => {
  const page = await open(1440, { finite: '1' });
  const scrollTop = () => page.locator('.trash-row').first().boundingBox();
  const before = await scrollTop();
  assert((await page.locator('.trash-band h3').textContent()).includes('笔记库 / 产品规划'));
  await button(page.locator('.trash-band'), '恢复').click();
  await receipt(page, '放回了笔记库 / 产品规划，分享链接重新生效');
  assert.equal(await page.locator('.bAlert').count(), 0, '恢复不需要确认');
  await waitSummary(page, '776');
  assert.equal((await scrollTop()).y, before.y, '提示不应推动列表');
  assert((await page.locator('.trash-row.is-current').textContent()).includes('Vue.js'), '接着看下一条');
  await shot(page, name);
  await row(page, 'IMG_20261101').hover();
  await row(page, 'IMG_20261101').locator('.trash-row__restore').click();
  await waitSummary(page, '775');
  assert((await page.locator('.trash-row.is-current').textContent()).includes('Vue.js'), '悬停恢复不改变正在看的内容');
  await row(page, 'Counter-strike').hover();
  await row(page, 'Counter-strike').getByRole('button').last().click();
  await receipt(page, '(1).mp4');
  await row(page, '交季度报告').click();
  await button(page.locator('.trash-band'), '彻底删除').click();
  await page.locator('.bAlert').waitFor();
  assert.equal(await page.locator('.bAlert .danger_btn').count(), 1);
  await shot(page, name + '-删除确认');
  await page.locator('.bAlert .b_btn').first().click();
  await page.locator('.bAlert').waitFor({ state: 'detached' });
  assert.equal((await requests(page, '/trash/permanentDelete')).length, 0);
  await button(page.locator('.trash-band'), '彻底删除').click();
  await confirm(page);
  await receipt(page, '已彻底删除');
  await waitSummary(page, '773');
  return page;
});

scenario('电脑-进行中', async (name) => {
  const page = await open(1440, { finite: '1', state: 'few', slow: '1' });
  await page.waitForTimeout(700);
  const shown = () =>
    page
      .locator('.trash-row__restore')
      .evaluateAll((nodes) => nodes.filter((node) => getComputedStyle(node).opacity !== '0').length);
  await button(page.locator('.trash-band'), '恢复').click();
  await page.waitForTimeout(320);
  assert.equal(await shown(), 0, '进行中不应露出其他行的恢复按钮');
  await shot(page, name);
  await waitSummary(page, '共 8 项');
  await button(page.locator('.trash-band'), '彻底删除').click();
  await confirm(page);
  await page.waitForTimeout(100);
  assert.equal(await page.locator('.trash-view__restore .btn-spinner').count(), 0, '删除时恢复按钮不转圈');
  await waitSummary(page, '共 7 项');
  return page;
});

scenario('电脑-撤销分享', async (name) => {
  const page = await open(1440, { finite: '1', state: 'few' });
  await button(page, '撤销分享').click();
  await page.locator('.bAlert').waitFor();
  await shot(page, name);
  await confirm(page);
  await receipt(page, '分享');
  assert.equal(await button(page, '撤销分享').count(), 0);
  await button(page.locator('.trash-band'), '恢复').click();
  await receipt(page, '产品调研记录');
  assert(!(await page.locator('.trash-receipt__card').textContent()).includes('分享'));
  return page;
});

scenario('电脑-预览', async (name) => {
  const page = await open(1440, { finite: '1', state: 'few' });
  const paper = page.locator('.trash-paper');
  await paper.getByText('访谈结论').waitFor();
  assert.equal(await page.evaluate(() => window.__xss), undefined, '正文脚本不能执行');
  await page.evaluate(() => (window.open = (...args) => (window.__opened = args)));
  await paper.getByText('原始记录').click();
  assert.deepEqual(await page.evaluate(() => window.__opened), [
    'https://example.com/',
    '_blank',
    'noopener,noreferrer',
  ]);
  for (const [title, expected, key] of [
    ['会议纪要草稿', '这篇笔记没有正文', '空笔记'],
    ['带标签的标题', '引用', 'Markdown'],
    ['交季度报告', '汇总数据', '待办'],
    ['Vue.js', 'https://cn.vuejs.org/guide/introduction', '书签'],
  ]) {
    await row(page, title).click();
    await paper.getByText(expected, { exact: false }).first().waitFor();
    await shot(page, `${name}-${key}`);
  }
  await row(page, 'IMG_20261101').click();
  await paper.locator('img.trash-paper__image').waitFor();
  await shot(page, name + '-图片');
  await row(page, '流程草图').click();
  await paper.locator('.trash-paper__drawing').waitFor();
  await page.waitForTimeout(600);
  await shot(page, name + '-手绘');
  return page;
});

scenario('电脑-预览失败', async (name) => {
  const page = await open(1440, { finite: '1', state: 'preview-error' });
  await page.locator('.trash-paper').getByText('内容没有加载出来').waitFor();
  assert(await button(page.locator('.trash-band'), '恢复').isEnabled(), '预览失败不影响恢复');
  await shot(page, name);
  const before = (await requests(page, '/trash/preview')).length;
  await button(page.locator('.trash-paper'), '重新加载').click();
  await page.waitForFunction(
    (before) => window.trashFixture.calls.filter((call) => call.url.endsWith('/trash/preview')).length > before,
    before,
  );
  return page;
});

scenario('电脑-批量', async (name) => {
  const page = await open(1440, { finite: '1' });
  const before = await page.locator('.trash-row__copy').first().boundingBox();
  await button(page, '批量操作').click();
  assert.deepEqual(await page.locator('.trash-row__copy').first().boundingBox(), before, '进入批量不应位移');
  const bar = page.locator('.resource-batch-action-bar');
  await row(page, 'Vue.js').click();
  await row(page, '交季度报告').click({ modifiers: ['Shift'] });
  await bar.getByText('已选 4 项').waitFor();
  const [pane, box] = [await page.locator('.trash-view').boundingBox(), await bar.boundingBox()];
  assert(Math.abs(pane.x + pane.width / 2 - box.x - box.width / 2) < 2, '批量栏居中于右侧内容区');
  await shot(page, name);
  await bar.locator('.b-checkbox').click();
  await bar.getByText('已选 100 项').waitFor();
  await button(bar, '选择全部 777 项').click();
  await bar.getByText('已选 777 项').waitFor({ timeout: 15000 });
  await button(bar, '恢复 777 项').click();
  await page.locator('.bAlert').waitFor();
  await shot(page, name + '-全部恢复确认');
  await page.keyboard.press('Escape');
  await page.locator('.bAlert').waitFor({ state: 'detached' });
  await bar.getByText('已选 777 项').waitFor();
  await page.keyboard.press('Escape');
  await button(page, '批量操作').waitFor();
  assert.equal(await page.locator('.trash-row .b-checkbox').count(), 0);
  assert((await summary(page)).includes('777'));
  return page;
});

scenario('电脑-排序', async (name) => {
  const page = await open(1440, { finite: '1' });
  await page.locator('.trash-finder__sort').click();
  await page.getByText('最早到期', { exact: true }).click();
  await page.locator('.trash-group.is-soon').waitFor();
  assert.equal((await requests(page, '/trash/list')).at(-1).data.sort, 'expiring');
  assert((await page.locator('.trash-row.is-current').textContent()).includes('还剩 2 天'));
  await shot(page, name);
  const forever = await open(1440);
  assert.equal(await forever.locator('.trash-finder__sort').count(), 0, '长期保留不提供到期排序');
  assert(!(await forever.locator('.trash-row').first().textContent()).includes('还剩'));
  await shot(forever, name + '-长期保留');
  page.problems.push(...forever.problems);
  await forever.close();
  return page;
});

scenario('电脑-键盘', async () => {
  const page = await open(1440, { finite: '1' });
  await page.locator('.trash-row__main').nth(1).focus();
  await page.keyboard.press('Enter');
  assert((await page.locator('.trash-row.is-current').textContent()).includes('Vue.js'));
  await page.keyboard.press('Tab');
  const restore = page.locator('.trash-row__restore').nth(1);
  assert(await restore.evaluate((node) => node === document.activeElement), '键盘可以到达行内恢复');
  assert.equal(await restore.evaluate((node) => getComputedStyle(node).opacity), '1');
  await page.keyboard.press('Enter');
  await waitSummary(page, '776');
  return page;
});

scenario('窄窗口-抽屉', async (name) => {
  const page = await open(1024, { finite: '1', state: 'few' }, 768);
  await row(page, '产品调研记录').click();
  const view = page.locator('.trash-view');
  await view.getByText('访谈结论').waitFor();
  await page.waitForTimeout(350);
  await shot(page, name);
  await button(view, '恢复').click();
  await receipt(page, '产品调研记录');
  await view.waitFor({ state: 'detached' });
  await waitSummary(page, '共 8 项');
  await row(page, 'Vue.js').click();
  await view.waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.trash-workspace > .trash-view').waitFor();
  assert.equal(await page.locator('.trash-view.is-drawer').count(), 0, '变宽后收起抽屉');
  assert((await page.locator('.trash-row.is-current').textContent()).includes('Vue.js'));
  return page;
});

for (const theme of ['day', 'night'])
  scenario(`手机-查看与恢复-${theme}`, async (name) => {
    const page = await open(390, { finite: '1', theme });
    await row(page, '产品调研记录').click();
    const view = page.locator('.trash-view');
    await view.getByText('访谈结论').waitFor();
    await page.waitForTimeout(400);
    await fits(page, true);
    await shot(page, name);
    await button(view, '恢复').click();
    await receipt(page, '产品调研记录');
    await view.waitFor({ state: 'detached' });
    await waitSummary(page, '776');
    await page.waitForTimeout(400);
    await shot(page, name + '-之后');
    return page;
  });

scenario('手机-批量', async (name) => {
  const page = await open(390, { finite: '1' });
  const before = await page.locator('.trash-tools').boundingBox();
  await startBatch(page, 390);
  const footer = page.locator('.trash-mobile-batch');
  await footer.waitFor();
  assert.deepEqual(await page.locator('.trash-tools').boundingBox(), before);
  await row(page, '产品调研记录').click();
  await row(page, 'IMG_20261101').click();
  await button(footer, '恢复 2 项').waitFor();
  await fits(page, true);
  await shot(page, name);
  await page.locator('.mobile-top-bar').getByText('全选', { exact: true }).click();
  await footer.getByText('只选了已加载的 100 项').waitFor();
  await shot(page, name + '-全选');
  await button(footer, '选择全部 777 项').click();
  await button(footer, '恢复 777 项').waitFor({ timeout: 15000 });
  await page.locator('.mobile-top-bar').getByText('取消', { exact: true }).click();
  await page.locator('.trash-storage').waitFor();
  return page;
});

for (const width of [1440, 390]) {
  scenario(`没有结果-${width}`, async (name) => {
    const page = await open(width, { finite: '1' });
    const tools = page.locator(width < 768 ? '.trash-tools' : '.trash-types');
    const before = await tools.boundingBox();
    await page.getByRole('tab', { name: '笔记', exact: true }).click();
    await row(page, '产品调研记录').waitFor();
    await page.getByPlaceholder('搜索已删除内容').fill('不存在的资料');
    await page.locator('.trash-message').filter({ hasText: '没有找到匹配的内容' }).waitFor();
    assert.deepEqual(await tools.boundingBox(), before);
    assert((await summary(page)).includes('777'), '总量不随筛选变化');
    await shot(page, name);
    await button(page, '清除筛选').click();
    await row(page, 'Vue.js').waitFor();
    return page;
  });
  scenario(`加载失败-${width}`, async (name) => {
    const page = await open(width, { state: 'error', finite: '1' });
    await page.locator('.trash-message[role=alert]').waitFor();
    await shot(page, name);
    await button(page.locator('.trash-message'), '重新加载').click();
    await page.locator('.trash-row').first().waitFor();
    assert.equal(await page.locator('.trash-message').count(), 0);
    return page;
  });
  scenario(`后续加载失败-${width}`, async (name) => {
    const page = await open(width, { state: 'append-error', finite: '1' });
    await page.waitForTimeout(400);
    const strip = page.locator('.trash-message.is-strip');
    for (let index = 0; index < 10 && !(await strip.count()); index++) {
      await page.locator('.trash-scroll').evaluate((node) => (node.scrollTop = node.scrollHeight));
      await page.waitForTimeout(100);
    }
    await strip.waitFor();
    assert.equal((await requests(page, '/trash/list')).length, 2);
    await shot(page, name);
    await button(strip, '重新加载').click();
    await strip.waitFor({ state: 'detached' });
    const calls = await requests(page, '/trash/list');
    assert.equal(calls[1].data.cursor, calls[2].data.cursor);
    return page;
  });
  scenario(`部分成功-${width}`, async (name) => {
    const page = await open(width, { state: 'partial', finite: '1' });
    await startBatch(page, width);
    await row(page, 'IMG_20261101').click();
    await row(page, '交季度报告').click();
    await button(page.locator('.trash-mobile-batch, .resource-batch-action-bar'), '恢复 2 项').click();
    const card = page.locator('.trash-receipt__card');
    await card.waitFor();
    await button(card, '刷新核对').waitFor();
    await fits(page, isMobile(width));
    await shot(page, name);
    return page;
  });
  for (const theme of ['day', 'night']) {
    scenario(`删除结果未知-${width}-${theme}`, async (name) => {
      const page = await open(width, { state: 'delete-outcome-unknown', theme, finite: '1' });
      await row(page, 'IMG_20261101').click();
      await button(page.locator('.trash-view'), '彻底删除').click();
      await confirm(page);
      await receipt(page, '暂时无法确认是否已删除');
      assert.deepEqual(await page.locator('.b-message-error').allInnerTexts(), []);
      await waitSummary(page, '776');
      await fits(page, isMobile(width));
      await shot(page, name);
      return page;
    });
    scenario(`空-${width}-${theme}`, async (name) => {
      const page = await open(width, { state: 'empty', theme, finite: '1' });
      await page.locator('.trash-empty').getByText('回收站是空的').waitFor();
      assert.equal(await page.locator('.trash-types, .trash-finder').count(), 0);
      await fits(page, isMobile(width));
      await shot(page, name);
      return page;
    });
  }
  scenario(`全部恢复与清空-${width}`, async (name) => {
    const page = await open(width, { finite: '1', state: 'few' });
    await page.getByPlaceholder('搜索已删除内容').fill('不存在的资料');
    await page.locator('.trash-message').waitFor();
    if (isMobile(width)) await mobileMenu(page, '全部恢复');
    else await button(page, '全部恢复').click();
    await page.locator('.bAlert').filter({ hasText: '9' }).waitFor();
    await shot(page, name + '-确认');
    await confirm(page);
    await page.locator('.trash-empty').waitFor();
    await receipt(page, '已恢复');
    await shot(page, name);
    assert.equal((await requests(page, '/trash/restoreAll')).length, 1);
    const other = await open(width, { finite: '1', state: 'few' });
    await button(other, '清空').click();
    await other.locator('.bAlert .danger_btn').waitFor();
    await shot(other, name + '-清空确认');
    await confirm(other);
    await other.locator('.trash-empty').waitFor();
    assert.equal(await other.locator('.trash-receipt__card').count(), 0, '清空后只显示空状态');
    await shot(other, name + '-清空后');
    page.problems.push(...other.problems);
    await other.close();
    return page;
  });
}

for (const [width, density] of [
  [1440, 'large'],
  [1200, 'large'],
  [390, 'standard'],
  [320, 'large'],
])
  scenario(`英文-${width}`, async (name) => {
    const page = await open(width, { locale: 'en-US', finite: '1', density });
    await page.waitForTimeout(300);
    await fits(page, isMobile(width));
    await shot(page, name);
    if (isMobile(width)) {
      await page.locator('.trash-row__main').first().click();
      await page.locator('.trash-view__footer').waitFor();
      await page.waitForTimeout(400);
      await fits(page, true);
      await shot(page, name + '-查看');
    } else {
      await button(page, 'Batch actions').click();
      await page.locator('.trash-row').nth(1).click();
      const bar = page.locator('.resource-batch-action-bar');
      await bar.getByText('1 selected').waitFor();
      await bar.locator('.b-checkbox').click();
      await bar.getByText('100 selected').waitFor();
      const [pane, box] = [await page.locator('.trash-view').boundingBox(), await bar.boundingBox()];
      assert(box.x >= pane.x && box.x + box.width <= width, '批量栏不压住左侧列表');
      await shot(page, name + '-批量');
    }
    return page;
  });

const failures = [];
// 先让开发服务编译完页面，再并行打开。
await (await open(1440)).close();
assert(scenarios.length, `没有名字包含「${only}」的场景`);
const queue = [...scenarios];
await Promise.all(
  Array.from({ length: 5 }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      try {
        const page = await item.run(item.name);
        if (page.problems.length) failures.push(`${item.name}：${page.problems[0].slice(0, 300)}`);
        await page.close();
      } catch (error) {
        failures.push(
          `${item.name}：${String(error.message || error)
            .split('\n')
            .slice(0, 6)
            .join(' ')}`,
        );
      }
    }
  }),
);
await browser.close();
if (!only)
  for (const theme of ['day', 'night']) {
    const [small, standard, large] = ['small', 'standard', 'large'].map((density) => counts[theme + density]);
    if (!(small > standard && standard >= large))
      failures.push(`${theme} 三档密度可见行数 ${small}/${standard}/${large}`);
  }
console.log(JSON.stringify({ scenarios: scenarios.length, counts, output, failures }, null, 2));
process.exitCode = failures.length ? 1 : 0;
