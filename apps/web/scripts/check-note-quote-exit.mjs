import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:5173';
assert(['localhost', '127.0.0.1'].includes(new URL(origin).hostname));
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ||
    (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined),
});

try {
  for (const theme of ['day', 'night']) {
    for (const density of ['small', 'medium', 'large', 'mobile']) {
      const mobile = density === 'mobile';
      const page = await browser.newPage({
        viewport: { width: mobile ? 390 : 1440, height: 850 },
        hasTouch: mobile,
      });
      try {
        const url = new URL('/e2e/note-image-tools.html', origin);
        url.searchParams.set('theme', theme);
        if (mobile) url.searchParams.set('renderProfile', 'mobile');
        else url.searchParams.set('density', density);
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(url.href);
        const body = page.locator('.note-editor-body[contenteditable="true"]');
        await body.waitFor();
        await page.waitForFunction(() => window.tinymce?.activeEditor?.initialized);

        const loadQuote = (html, selector = 'blockquote', offset = null, select = false) =>
          page.evaluate(({ html, selector, offset, select }) => {
            const editor = window.tinymce.activeEditor;
            editor.setContent(html);
            editor.focus();
            const text = editor.getBody().querySelector(selector).firstChild;
            const range = document.createRange();
            range.setStart(text, offset ?? text.length);
            range.setEnd(text, text.length);
            if (!select) range.collapse(true);
            editor.selection.setRng(range);
            editor.undoManager.clear();
            editor.undoManager.add();
          }, { html, selector, offset, select });
        const caret = () => page.evaluate(() => {
          const editor = window.tinymce.activeEditor;
          const node = editor.selection.getNode();
          const range = editor.selection.getRng();
          return { inQuote: Boolean(node.closest('blockquote')), offset: range.startOffset, tag: node.nodeName };
        });
        const outside = async () => assert.deepEqual(await caret(), { inQuote: false, offset: 0, tag: 'P' });
        const welcome = '<blockquote>这些示例都属于你的账号，可以自由编辑或删除。</blockquote>';
        await loadQuote(welcome);
        await page.keyboard.press('Enter');
        assert.equal((await caret()).inQuote, true);
        await page.keyboard.press('Enter');
        await outside();
        await page.keyboard.insertText('后续正文');
        assert.equal(await body.locator('blockquote + p').textContent(), '后续正文');
        assert.equal(await body.locator('blockquote').count(), 1);

        const formatted = '<blockquote><p><strong>引用文字</strong></p></blockquote>';
        await loadQuote(formatted, 'strong');
        await page.keyboard.press('Enter');
        if (mobile) {
          await body.evaluate((node) => node.dispatchEvent(new InputEvent('beforeinput', {
            inputType: 'insertParagraph',
            bubbles: true,
            cancelable: true,
          })));
        } else {
          await page.keyboard.press('Enter');
        }
        await outside();
        assert.equal(await body.locator('blockquote strong').textContent(), '引用文字');

        await loadQuote(formatted, 'strong');
        await page.keyboard.press('Shift+Enter');
        await page.keyboard.press('Enter');
        await outside();

        for (const key of ['ArrowRight', 'ArrowDown']) {
          await loadQuote(welcome);
          await page.keyboard.press(key);
          await outside();
          assert.equal(await body.locator(':scope > p').count(), 1);
          await page.evaluate(() => window.tinymce.activeEditor.execCommand('Undo'));
          assert.equal(await body.locator(':scope > p').count(), 0);
          assert.equal((await caret()).inQuote, true);
          await page.evaluate(() => window.tinymce.activeEditor.execCommand('Redo'));
          await outside();

          await loadQuote(formatted + '<p>已有正文</p>', 'strong');
          await page.keyboard.press(key);
          await outside();
          assert.equal(await body.locator(':scope > p').count(), 1);
          assert.equal(await body.locator('blockquote + p').textContent(), '已有正文');

          await loadQuote('<blockquote><p>第一段</p><p>第二段</p></blockquote>', 'blockquote p');
          await page.keyboard.press(key);
          assert.equal((await caret()).inQuote, true);
          assert.equal(await body.locator(':scope > p').count(), 0);
        }

        await loadQuote(welcome, 'blockquote', 1);
        await page.keyboard.press('ArrowRight');
        assert.equal((await caret()).inQuote, true);
        await loadQuote(welcome, 'blockquote', 1, true);
        await page.keyboard.press('ArrowDown');
        assert.equal(await body.locator(':scope > p').count(), 0);
        await loadQuote(welcome);
        await page.keyboard.press('Shift+ArrowRight');
        assert.equal(await body.locator(':scope > p').count(), 0);
        assert.deepEqual(errors, []);
        console.log(`Quote exit passed: ${theme}, ${density}`);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
