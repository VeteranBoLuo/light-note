import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { setEditorMode } from './lib/communityEditor.mjs';
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const output = '/tmp/community-polish';
await mkdir(output, { recursive: true });
const errors = [];
const go = (p, path) => p.evaluate((path) => window.communityFixture.router.push(path), path);
try {
  for (const width of [1440, 1024, 390, 320])
    for (const theme of ['day', 'night']) {
      const p = await browser.newPage({ viewport: { width, height: 1000 } });
      p.on('pageerror', (error) => errors.push(error.message));
      await p.goto(
        `http://localhost:5173/e2e/community-p2.html?account=a&theme=${theme}${width < 768 ? '&renderProfile=mobile' : ''}`,
      );
      await p.locator('.feed-post').first().waitFor();
      if (width >= 768) {
        const box = await p.locator('.community-navigation-footer').evaluate((el) => {
          const r = el.getBoundingClientRect();
          const nav = el.closest('.community-layout-nav').getBoundingClientRect();
          return { height: r.height, left: r.left - nav.left, right: nav.right - r.right };
        });
        assert.ok(box.height <= 58 && Math.abs(box.left) <= 1 && Math.abs(box.right) <= 1, JSON.stringify(box));
      }
      const topics = p.locator('.context-topic');
      const split = await topics.first().isVisible();
      const pickTopic = async (index) => {
        if (split) return topics.nth(index).click();
        await p.locator('.feed-topic-select').click();
        await p.getByRole('option').nth(index).click();
      };
      await pickTopic(1);
      await p.waitForFunction(() =>
        window.communityFixture.calls.some((c) => c.method === 'get' && c.url.endsWith('/posts') && c.params?.topic),
      );
      if (split) assert.equal(await topics.nth(1).getAttribute('aria-pressed'), 'true');
      await p.locator('.feed-hero-back').waitFor();
      await p.locator('.feed-loading-region[aria-busy=false]').waitFor();
      await p.screenshot({ path: `${output}/${width}-${theme}-feed.png` });
      await pickTopic(0);
      await p.locator('.feed-hero-back').waitFor({ state: 'detached' });
      await go(p, '/community/manage');
      await p.locator('.managed-post').first().waitFor();
      await p.getByRole('tab', { name: '评论', exact: true }).click();
      await p.getByRole('tab', { name: '帖子', exact: true }).click();
      await p.locator('.managed-post').first().waitFor();
      await p.locator('.manage-list[aria-busy=false]').waitFor();
      await p.screenshot({ path: `${output}/${width}-${theme}-manage.png` });
      await p.getByRole('button', { name: '发布内容', exact: true }).click();
      await p.locator('.b-drawer-wrapper.is-settled').waitFor();
      await setEditorMode(p, 'Markdown');
      await p
        .locator('.writing-body .cm-content')
        .fill('整理资料时，先给每个项目留一个入口。\n\n每周回顾一次，让记录成为可复用的经验。');
      await p.locator('#feed-title').fill('把零散记录整理成自己的知识');
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await p.screenshot({ path: `${output}/${width}-${theme}-editor.png` });
      await p.locator('.b-drawer-header-actions').getByRole('button', { name: '预览', exact: true }).click();
      await p.locator('.writing-preview').waitFor();
      await p.getByRole('button', { name: '继续编辑', exact: true }).click();
      assert.match(await p.locator('.writing-body .cm-content').innerText(), /整理资料/);
      assert.equal(await p.locator('.editor-submit').isEnabled(), true);
      await p.close();
    }
  assert.deepEqual(errors, []);
  console.log(
    'PASS: compact full-width account footer; direct topic filtering and clearing; management tabs; writing/preview; 8 viewport/theme combinations.',
  );
} finally {
  await browser.close();
}
