import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import JSZip from 'jszip';
import { chromium } from 'playwright-core';

// 用本机生成的文本、Markdown 和 Word 文件，经真实 FilePreview 验收文件内查找。
const origin = process.env.LIGHTNOTE_WEB_ORIGIN || 'http://localhost:5173';
const screenshotDir = process.env.LIGHTNOTE_SCREENSHOT_DIR;
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });

const line = (index) => `${String(index).padStart(4, '0')} 普通记录 ${index % 100 === 0 ? '预算 Budget 复核' : '内容'}`;
const text = Array.from({ length: 1000 }, (_, index) => line(index + 1)).join('\n');
const markdown = Array.from({ length: 60 }, (_, index) =>
  index % 10 === 0
    ? `## 第 ${index} 节\n\n年度**预**算 Budget 说明，见 [预算表](https://example.com)。\n\n\`\`\`js\nconst budget = ${index}; // ${'长'.repeat(200)} 预算\n\`\`\``
    : `第 ${index} 段正文，占位内容。`,
).join('\n\n');
const paragraph = (value) => `<w:p>${value}</w:p>`;
const run = (value, bold) => `<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t>${value}</w:t></w:r>`;
const zip = new JSZip();
zip.file(
  '[Content_Types].xml',
  '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
);
zip.file(
  '_rels/.rels',
  '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
);
zip.file(
  'word/document.xml',
  `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${Array.from(
    { length: 120 },
    (_, index) => paragraph(index % 30 === 0 ? run('年度预') + run('算', true) + run('说明') : run(`第 ${index} 段`)),
  ).join(
    '',
  )}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`,
);
const files = {
  '日志.txt': { body: text, type: 'text/plain', category: 'text', total: 10 },
  '说明.md': { body: markdown, type: 'text/markdown', category: 'text', total: 18 },
  '方案.docx': {
    body: await zip.generateAsync({ type: 'nodebuffer' }),
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    category: 'word',
    total: 4,
  },
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});

async function open(
  fileName,
  { mobile = false, width = 390, theme = 'day', density = 'medium', embedded = false, body } = {},
) {
  const file = files[fileName];
  const page = await browser.newPage({ viewport: mobile ? { width, height: 844 } : { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) => route.abort());
  await page.route('**/preview-find-fixture', (route) =>
    route.fulfill({ body: body ?? file.body, contentType: `${file.type}; charset=utf-8` }),
  );
  const query = new URLSearchParams({
    fullPreview: '1',
    searchRegression: '1',
    fileName,
    fileType: file.type,
    category: file.category,
    fileUrl: `${origin}/preview-find-fixture`,
    theme,
    density,
    ...(mobile ? { renderProfile: 'mobile' } : {}),
    ...(embedded ? { embedded: '1' } : {}),
  });
  await page.goto(`${origin}/e2e/excel-zoom.html?${query}`);
  await page.waitForSelector(
    '.preview-main .preview-text, .preview-main .markdown-container > *, .docx-wrapper section',
  );
  await page.waitForSelector('.preview-loading', { state: 'detached' });
  return { page, errors };
}

/** 当前结果在屏幕上的位置，以及它有没有被查找条或底部操作栏挡住。 */
const current = (page) =>
  page.evaluate(() => {
    const target = [...(CSS.highlights.get('preview-find-current') ?? [])][0];
    if (!target) return null;
    const range = document.createRange();
    range.setStart(target.startContainer, target.startOffset);
    range.setEnd(target.endContainer, target.endOffset);
    const rect = range.getBoundingClientRect();
    const bar = document.querySelector('.preview-find').getBoundingClientRect();
    const controls = document.querySelector('.preview-controls')?.getBoundingClientRect();
    return {
      text: range.toString(),
      top: rect.top,
      clear:
        rect.top >= bar.bottom &&
        rect.bottom <= (controls?.top ?? innerHeight) &&
        rect.left >= 0 &&
        rect.right <= innerWidth,
      total: CSS.highlights.get('preview-find-match')?.size,
    };
  });
const status = (page) => page.locator('.preview-find__count').innerText();

async function checkFile(fileName, options) {
  const { page, errors } = await open(fileName, options);
  const { total } = files[fileName];
  const label = `${fileName} ${options.mobile ? 'mobile' : 'desktop'} ${options.theme} ${options.density ?? 'medium'}`;
  await page.locator('.preview-header button[aria-expanded]').click();
  await page.locator('.preview-find input').fill('预算');
  await page.waitForFunction(
    (value) => document.querySelector('.preview-find__count').textContent.includes(value),
    `1 / ${total}`,
  );
  for (let index = 1; index <= total; index++) {
    assert.equal(await status(page), `${index} / ${total}`, label);
    const match = await current(page);
    assert.equal(match.text, '预算', label);
    assert.equal(match.total, total, label);
    assert.ok(match.clear, `${label}：第 ${index} 处应在可见范围内 ${JSON.stringify(match)}`);
    if (index === 2 && screenshotDir)
      await page.screenshot({ path: `${screenshotDir}/${label.replaceAll(' ', '-')}.png` });
    await page.keyboard.press('Enter');
  }
  assert.equal(await status(page), `1 / ${total}`, `${label}：末尾再往后回到第一处`);
  await page.keyboard.press('Shift+Enter');
  assert.equal(await status(page), `${total} / ${total}`, label);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, label);
  await page.locator('.preview-find input').fill('没有这个词');
  await page.waitForSelector('.preview-find__count.is-empty');
  assert.equal(await current(page), null, label);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.preview-find', { state: 'detached' });
  assert.equal(await page.evaluate(() => CSS.highlights.has('preview-find-match')), false, label);
  assert.equal(await page.locator('.fullscreen-preview').count(), 1, `${label}：Esc 不关闭预览`);
  assert.deepEqual(errors, [], label);
  await page.close();
}

/** 360px 是常见 Android 宽度：查找条保持一行，关闭按钮的点击区域不小于 44px。 */
async function checkNarrow() {
  const { page, errors } = await open('日志.txt', { mobile: true, width: 360 });
  await page.locator('.preview-header button[aria-expanded]').click();
  await page.locator('.preview-find input').fill('预算');
  await page.waitForFunction(() => document.querySelector('.preview-find__count').textContent.includes('1 / 10'));
  const layout = await page.evaluate(() => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    const close = box('.preview-find__close');
    const middle = { x: close.left + close.width / 2, y: close.top + close.height / 2 };
    const hit = (x, y) => Boolean(document.elementFromPoint(x, y)?.closest('.preview-find__close'));
    return {
      oneLine: box('.preview-find__actions').top < box('.preview-find__input').bottom,
      hit: [
        hit(middle.x, middle.y - 21),
        hit(middle.x, middle.y + 21),
        hit(middle.x - 21, middle.y),
        hit(middle.x + 21, middle.y),
      ],
    };
  });
  assert.deepEqual(layout, { oneLine: true, hit: [true, true, true, true] });
  if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/narrow-360.png` });
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkShortcut() {
  const { page, errors } = await open('日志.txt');
  await page.keyboard.press('ControlOrMeta+f');
  await page.waitForSelector('.preview-find input:focus');
  assert.equal(await page.locator('#global-search-input').count(), 0, '预览时快捷键不打开全局搜索');
  await page.keyboard.press('ControlOrMeta+f');
  await page.waitForSelector('.preview-find', { state: 'detached' });
  await page.keyboard.press('/');
  await page.waitForSelector('#global-search-input');
  assert.deepEqual(errors, []);
  await page.close();
}

/** 笔记参考栏等嵌入场景没有标题栏，入口在底部操作栏。 */
async function checkEmbedded() {
  const { page, errors } = await open('日志.txt', { embedded: true });
  await page.keyboard.press('ControlOrMeta+f');
  await page.waitForSelector('#global-search-input');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#global-search-input', { state: 'detached' });
  await page.locator('.preview-controls button[aria-expanded]').click();
  await page.locator('.preview-find input').fill('预算');
  await page.waitForFunction(() => /^1 \/ 10$/.test(document.querySelector('.preview-find__count').textContent.trim()));
  await page.keyboard.press('Enter');
  assert.ok((await current(page)).clear, '嵌入预览的结果应可见');
  if (screenshotDir)
    await page.screenshot({ path: `${screenshotDir}/embedded.png`, clip: { x: 0, y: 0, width: 420, height: 520 } });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.preview-find', { state: 'detached' });
  await page.locator('.preview-text').click();
  await page.keyboard.press('ControlOrMeta+f');
  await page.waitForSelector('.preview-find input:focus');
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkLongText() {
  const { page, errors } = await open('日志.txt', { body: `${'甲乙丙丁戊己庚辛壬癸'.repeat(9)}\n`.repeat(12000) });
  await page.keyboard.press('ControlOrMeta+f');
  await page.waitForSelector('.preview-find__detail');
  await page.locator('.preview-find input').fill('甲');
  await page.waitForFunction(() =>
    /^1 \/ \d{5}$/.test(document.querySelector('.preview-find__count').textContent.trim()),
  );
  assert.deepEqual(errors, []);
  await page.close();
}

try {
  const cases = Object.keys(files).flatMap((fileName) => [
    ...['day', 'night'].flatMap((theme) => [false, true].map((mobile) => () => checkFile(fileName, { theme, mobile }))),
    ...['small', 'large'].map((density) => () => checkFile(fileName, { theme: 'day', density })),
  ]);
  const extra = [checkNarrow, checkShortcut, checkEmbedded, checkLongText];
  const queue = [...cases, ...extra];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await next();
    }),
  );
  console.log(`文件内查找：${cases.length + extra.length} 组通过`);
} finally {
  await browser.close();
}
