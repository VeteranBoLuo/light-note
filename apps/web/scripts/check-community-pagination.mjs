import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const b = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  let failures = 0,
    fail = true;
  await p.route('http://127.0.0.1:19092/api/community/posts?*', async (route) => {
    if (fail && new URL(route.request().url()).searchParams.has('before')) {
      failures++;
      await route.abort();
    } else await route.continue();
  });
  await p.goto(new URL('/e2e/community-p2.html?account=a', process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:5173').href);
  await p.locator('.feed-post').first().waitFor();
  const stream = p.locator('.feed-stream-scroll');
  const fixedPositions = () =>
    p.locator('.feed-hero, .community-context').evaluateAll((items) => items.map((el) => el.getBoundingClientRect().top));
  const positions = await fixedPositions();
  assert.equal(positions.length, 2);
  await stream.evaluate((e) => (e.scrollTop = e.scrollHeight));
  await p.locator('.feed-loading-region .feed-error').waitFor();
  await p.waitForTimeout(800);
  assert.equal(failures, 1);
  assert.deepEqual(await fixedPositions(), positions);
  assert.ok(await stream.evaluate((el) => el.scrollTop > 0));
  assert.ok(await p.locator('.community-layout-content').evaluate((el) => el.scrollHeight === el.clientHeight));
  assert.equal((await p.locator('.feed-filters').boundingBox()).y, (await stream.boundingBox()).y);
  assert.ok((await p.locator('.feed-post').count()) > 0);
  fail = false;
  await p.locator('.feed-loading-region .feed-error button').click();
  await p.waitForFunction(() => document.querySelectorAll('.feed-loading-region .feed-error').length === 0);
  await p.waitForTimeout(500);
  await stream.evaluate((e) => (e.scrollTop += 300));
  const anchor = await stream.evaluate((e) => {
    const top = e.getBoundingClientRect().top;
    const c = [...e.querySelectorAll('[data-post-id]')].find((c) => c.getBoundingClientRect().bottom > top);
    return { id: c.dataset.postId, offset: c.getBoundingClientRect().top - top };
  });
  await p.evaluate((id) => window.communityFixture.router.push('/community/posts/' + id), anchor.id);
  await p.locator('.discussion-actions').waitFor();
  await p.evaluate(() => window.communityFixture.router.push('/community/feed'));
  await p.locator('.feed-loading-region[aria-busy=false]').waitFor();
  await p.waitForTimeout(500);
  const offset = await p
    .locator(`[data-post-id="${anchor.id}"]`)
    .evaluate((e) => e.getBoundingClientRect().top - e.closest('.feed-stream-scroll').getBoundingClientRect().top);
  assert.ok(Math.abs(offset - anchor.offset) < 5, JSON.stringify({ anchor, offset }));
  await p.locator('.b-back-to-top').click();
  await p.waitForFunction(() => document.querySelector('.feed-stream-scroll').scrollTop === 0);
  await p.locator('.feed-search input').fill('no-matching-post-271828');
  await p.locator('.feed-search input').press('Enter');
  await p.locator('.feed-empty').waitFor();
  assert.ok(await stream.evaluate((el) => el.scrollHeight === el.clientHeight));
  console.log('PASS: failed continuation pauses, keeps posts, retries; virtual list returns to reading anchor');
} finally {
  await b.close();
}
