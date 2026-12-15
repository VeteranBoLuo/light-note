// 在本地 Vite 服务上运行。最终截图无法捕获点击后仅持续几帧的边框和布局跳动。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = new URL(process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:5173');
assert(['localhost', '127.0.0.1'].includes(origin.hostname));
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ||
    (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined),
});

try {
  for (const [width, theme, locale, density] of [
    [1280, 'day', 'zh-CN', 'standard'],
    [1280, 'night', 'en-US', 'small'],
    [1280, 'day', 'en-US', 'large'],
    [375, 'night', 'zh-CN', 'standard'],
    [320, 'day', 'en-US', 'standard'],
  ]) {
    const mobile = width < 768;
    const page = await browser.newPage({ viewport: { width, height: 840 }, isMobile: mobile, hasTouch: mobile });
    const url = new URL('/e2e/button-states.html', origin);
    url.search = new URLSearchParams({ theme, locale, density, renderProfile: mobile ? 'mobile' : 'desktop' });
    await page.goto(url.href);
    await page.locator('.manage').click();
    assert.equal(
      await page.locator('html').getAttribute('data-density'),
      density === 'small' ? 'compact' : density === 'large' ? 'comfortable' : 'standard',
    );
    const toggles = page.locator('.appearance-actions button[aria-pressed]');
    await toggles.first().waitFor();
    assert.equal(await toggles.count(), 2);
    await page.evaluate(() => document.fonts.ready);
    for (const toggle of await toggles.all()) {
      for (const pressed of ['true', 'false']) {
        const stable = await toggle.evaluate(async (button) => {
          const group = button.parentElement;
          const measure = () =>
            [...group.children].map((item) => [item.offsetLeft, item.offsetTop, item.offsetWidth, item.offsetHeight]);
          const before = JSON.stringify(measure());
          const border = getComputedStyle(button).borderTopWidth;
          if (border !== '1px') return false;
          button.click();
          const start = performance.now();
          do {
            await new Promise(requestAnimationFrame);
            const style = getComputedStyle(button);
            if (style.borderTopWidth !== border || JSON.stringify(measure()) !== before) return false;
            if (style.borderTopColor === 'rgb(0, 0, 0)') return false;
          } while (performance.now() - start < 350);
          return group.scrollWidth <= group.clientWidth + 1;
        });
        assert(stable, '切换装扮期间边框、按钮布局或容器宽度不稳定 ' + url.search);
        assert.equal(await toggle.getAttribute('aria-pressed'), pressed);
      }
    }
    if (!mobile) {
      await toggles.first().focus();
      await page.keyboard.press('Tab');
      assert(
        await toggles
          .last()
          .evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'),
      );
      await page.keyboard.press('Space');
      assert.equal(await toggles.last().getAttribute('aria-pressed'), 'true');
    }
    url.searchParams.set('gallery', '1');
    url.searchParams.set(
      'size',
      mobile ? 'inline' : density === 'large' ? 'large' : density === 'small' ? 'small' : 'default',
    );
    await page.goto(url.href);
    const simulate = page.locator('header button');
    await simulate.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const buttons = page.locator('section button');
    const measure = () =>
      buttons.evaluateAll((elements) =>
        elements.map((el) => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight]),
      );
    const geometry = await measure();
    assert.equal(geometry.length, 8 * 5 + 1);
    assert(await page.locator('#app').evaluate((app) => app.scrollWidth <= app.clientWidth));
    for (const [w, h] of geometry.filter((_, i) => i % 5 === 3).map((box) => box.slice(2))) {
      assert.equal(w, h, '纯图标按钮应为正方形');
      if (mobile) assert(w >= 44);
    }
    const disabled = await page.locator('.samples').evaluateAll((rows) =>
      rows.map((row) => {
        const active = getComputedStyle(row.querySelector('button:enabled'));
        const button = row.querySelector('button:disabled');
        const style = getComputedStyle(button);
        return {
          activeColor: active.color,
          filled: active.backgroundColor !== 'rgba(0, 0, 0, 0)',
          color: style.color,
          iconColor: getComputedStyle(button.querySelector('.btn-icon')).color,
          opacity: style.opacity,
          filter: style.filter,
          patterned: style.backgroundImage !== 'none',
          cursor: style.cursor,
        };
      }),
    );
    assert.equal(new Set(disabled.map((item) => item.color)).size, 1, '禁用按钮应统一使用中性色');
    for (const item of disabled) {
      assert.notEqual(item.color, item.activeColor, '禁用文字应与可用操作区分');
      assert.equal(item.iconColor, item.color);
      assert.equal(item.opacity, '1');
      assert.equal(item.filter, 'none');
      assert.equal(item.patterned, item.filled, '仅有底色的按钮在禁用时显示底纹');
      assert.equal(item.cursor, 'not-allowed');
    }
    await simulate.click();
    assert.equal(await page.locator('section button:enabled').count(), 0);
    assert(await page.locator('.samples button[aria-busy="true"]').evaluateAll(
      (items) => items.length > 0 && items.every((item) => getComputedStyle(item).cursor === 'progress' && item.querySelector('.btn-spinner')),
    ), '加载中的按钮应保留进度提示');
    assert.deepEqual(await measure(), geometry, '加载时按钮占位改变');
    await simulate.click();
    assert.deepEqual(await measure(), geometry);
    assert.equal(await page.locator('section button:disabled').count(), 8);

    // 与批量栏主操作对照，防止普通按钮叠加透明度后冲淡文字与底纹。
    await page.locator('.b-batch-toggle').click();
    const bar = page.getByRole('toolbar');
    await bar.locator('.resource-batch-action-bar__primary').waitFor();
    const appearances = await bar.locator('button:disabled').evaluateAll((items) =>
      items.map((item) => {
        const { color, fontWeight, backgroundColor, backgroundImage, opacity, filter } = getComputedStyle(item);
        return { color, fontWeight, backgroundColor, backgroundImage, opacity, filter };
      }),
    );
    assert.equal(appearances.length, mobile ? 2 : 4);
    const primary = appearances.at(-1);
    assert.equal(primary.fontWeight, '700');
    assert.equal(primary.opacity, '1');
    assert.equal(primary.filter, 'none');
    assert.notEqual(primary.backgroundImage, 'none');
    for (const appearance of appearances) assert.deepEqual(appearance, primary, '同一批量栏的禁用样式应一致');

    // 页面自定义配色曾在浅色斜纹上留下白字或浅金色字。用实际业务组件与共用按钮对照。
    const checkDisabledAction = async (button) => {
      await button.waitFor();
      assert(await button.isDisabled());
      await button.evaluate(async (el) => {
        await Promise.all(el.getAnimations().map((animation) => animation.finished));
      });
      const style = await button.evaluate((el) => {
        const { color, backgroundColor, backgroundImage, opacity, filter } = getComputedStyle(el);
        return { color, backgroundColor, backgroundImage, opacity, filter };
      });
      assert.equal(style.color, primary.color);
      assert.equal(style.backgroundColor, primary.backgroundColor);
      assert.match(style.backgroundImage, /repeating-linear-gradient/);
      assert.equal(style.opacity, '1');
      assert.equal(style.filter, 'none');
    };
    url.searchParams.delete('gallery');
    url.searchParams.set('unavailable', '1');
    await page.goto(url.href);
    await checkDisabledAction(page.locator('.hero-buy'));

    url.pathname = '/e2e/organize-outcomes.html';
    url.searchParams.delete('unavailable');
    if (!mobile) {
      url.searchParams.delete('renderProfile');
      url.searchParams.set('density', await page.locator('html').getAttribute('data-density'));
    }
    await page.goto(url.href);
    await page.locator('.suggestion-edit-action:visible').first().click();
    const edit = page.locator('.suggestion-edit');
    await edit.locator('.select-tag-remove').first().click();
    await checkDisabledAction(edit.locator('.primary_btn:disabled'));
    console.log('通过', width, theme, locale, density);
    await page.close();
  }
} finally {
  await browser.close();
}
