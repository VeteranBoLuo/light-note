// Render the packaged sidebar offline. All tabs, storage, accounts and HTTP responses are fictional.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const zip = resolve(process.argv[2]);
const out = resolve(process.argv[3]);
const assets = resolve('src/assets/img/browser-extension/demo');
const unpack = (file) => execFileSync('unzip', ['-p', zip, file], { maxBuffer: 5000000 });
const files = new Map(
  execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' })
    .split('\n')
    .filter((f) => /\.(html|js|css)$/.test(f))
    .map((f) => ['/' + f, unpack(f)]),
);
await mkdir(out, { recursive: true });
await mkdir(assets, { recursive: true });
const targets = {};
const browser = await chromium.launch();
async function capture(lang, theme, width, store) {
  const zh = lang === 'zh';
  const title = zh ? '建立自己的阅读系统' : 'Build a personal reading system';
  const task = zh ? '整理本周的阅读清单' : 'Plan this week’s reading';
  const user = { id: 'example', alias: zh ? '林亦' : 'Alex' };
  const p = await browser.newPage({
    viewport: { width, height: store ? 800 : 660 },
    locale: zh ? 'zh-CN' : 'en-US',
    deviceScaleFactor: store ? 1 : 2,
  });
  p.setDefaultTimeout(3500);
  p.on('pageerror', (e) => console.error(e.message));
  await p.addInitScript(
    ({ title, task, user, theme, zh }) => {
      const entries = {
        lightNoteExtensionTheme: theme,
        lightNoteExtensionPinDismissed: true,
        lightNoteExtensionSession: { user, sid: 'example', deviceId: 'example' },
        'lightNoteDraft:note:example': { revision: 'sample', value: { title } },
        'lightNoteDraft:todo:example': { revision: 'sample', value: { title: task } },
      };
      const area = {
        get: async () => structuredClone(entries),
        set: async (values) => Object.assign(entries, values),
        remove: async (key) => delete entries[key],
      };
      const names = zh
        ? [title, '阅读笔记的三种写法', '从摘录到写作', '如何安排每周回顾', '书架上的十本好书', '给未来自己的读书笔记']
        : [
            title,
            'Three ways to take notes',
            'From excerpts to essays',
            'A weekly review',
            'Ten books on my shelf',
            'Notes for my future self',
          ];
      const tabs = names.map((title, index) => ({
        id: index + 1,
        index,
        windowId: 1,
        title,
        url: 'https://' + ['journal', 'library', 'writing', 'weekly', 'books', 'notes'][index] + '.example/reading',
        active: index === 0,
      }));
      Object.assign((window.chrome ??= {}), {
        storage: { local: area, session: area, onChanged: { addListener() {}, removeListener() {} } },
        windows: { getCurrent: async () => ({ id: 1 }) },
        tabs: { query: async (opts) => (opts.active ? [tabs[0]] : tabs) },
        permissions: { request: async () => true, contains: async () => true },
        scripting: {
          executeScript: async () => [
            {
              result: {
                ...tabs[0],
                text: zh
                  ? '阅读的价值，常常在第二次打开一本书时才显现。'
                  : 'The value of a book often becomes clear the second time you open it.',
              },
            },
          ],
        },
      });
    },
    { title, task, user, theme, zh },
  );
  await p.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === 'https://preview.example' && files.has(url.pathname))
      return route.fulfill({
        body: files.get(url.pathname),
        contentType: url.pathname.endsWith('.js')
          ? 'application/javascript'
          : url.pathname.endsWith('.css')
            ? 'text/css'
            : 'text/html',
      });
    const data = url.pathname.endsWith('/me')
      ? user
      : url.pathname.endsWith('/addBookmark')
        ? { id: 'example', name: title, addedToInbox: true }
        : { items: [], list: [] };
    return route.fulfill({ json: { status: 200, data }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  const click = (selector) => p.locator(selector).first().click();
  async function snap(name) {
    await p.mouse.move(1, 1);
    await p.evaluate(async () => {
      document.activeElement?.blur();
      await document.fonts.ready;
      document.querySelector('.ln-extension-main').scrollTop = 0;
    });
    const png = await p.screenshot({ animations: 'disabled', caret: 'hide' });
    if (store) return writeFile(resolve(out, lang + '-' + name + '.png'), png);
    if (theme === 'day' && ['home', 'done', 'bookmark'].includes(name)) {
      const key = [lang, width, name === 'bookmark' ? 'editor' : name].join('-');
      const controls =
        name === 'home'
          ? {
              '.ln-extension-header__inner > button.ln-icon-button': ['theme'],
              '.hero-actions button': ['done', 'bookmark'],
              'button.batch': ['batch'],
              '.shortcuts button': ['note', 'todo', 'file'],
              '.resume': ['note', 'todo'],
            }
          : {
              '.ln-extension-header__inner > button.ln-icon-button': ['home', 'theme'],
              ...(name === 'done'
                ? {
                    '.result .ln-row button': ['record', 'home'],
                    '.next button': ['note', 'todo', 'file'],
                    '.ln-actions button': ['home'],
                  }
                : {}),
            };
      targets[key] = [];
      for (const [selector, actions] of Object.entries(controls)) {
        const buttons = p.locator(selector);
        if ((await buttons.count()) !== actions.length) throw new Error('Unexpected controls ' + selector);
        for (const [index, action] of actions.entries()) {
          const { x, y, width: w, height: h } = await buttons.nth(index).boundingBox();
          targets[key].push({ action, x, y, w, h });
        }
      }
    }
    const image = await loadImage(png);
    const canvas = createCanvas(image.width, image.height);
    canvas.getContext('2d').drawImage(image, 0, 0);
    await writeFile(resolve(assets, [lang, theme, width, name].join('-') + '.webp'), await canvas.encode('webp', 87));
  }
  try {
    for (const name of store
      ? ['home', 'batch', 'todo', 'note', 'file']
      : ['home', 'done', 'bookmark', 'batch', 'note', 'todo', 'file']) {
      await p.goto('https://preview.example/sidepanel.html');
      await p.locator('.draft-row').first().waitFor();
      if (name === 'done') {
        await click('.hero-actions button');
        await p.locator('.result').waitFor();
      } else if (name === 'bookmark') {
        await click('.hero-actions button:nth-child(2)');
        await p.locator('#extension-bookmark-name').waitFor();
        await p
          .locator('textarea')
          .first()
          .fill(zh ? '用自己的话记录每次重读时的新发现。' : 'Write down one new idea each time I reread a book.');
      } else if (name === 'batch') {
        await click('button.batch');
        await p.getByText(title, { exact: false }).first().waitFor();
      } else if (name === 'note') {
        await click('.shortcuts button:first-child');
        await p.locator('#extension-note-title').fill(title);
        await click('.import-tools button');
        await p.locator('.source').first().waitFor();
        await p
          .locator('textarea')
          .first()
          .fill(
            zh
              ? '> 阅读的价值，常常在第二次打开一本书时才显现。\n\n## 下次重读时\n- 这句话让我想起了哪本书？\n- 试着用自己的话写下答案。'
              : '> The value of a book often becomes clear the second time you open it.\n\n## On my next read\n- What other book does this remind me of?\n- Write the answer in my own words.',
          );
      } else if (name === 'todo') {
        await click('.shortcuts button:nth-child(2)');
        await p.locator('.extension-todo input').first().fill(task);
        await click('.extension-todo__dates button:nth-child(3)');
        await click('.extension-todo > .ln-extension-field button');
        await p.locator('.related').waitFor();
        await click('.options .ln-row:nth-child(2) [role=combobox]');
        await p.locator('[role=option]:visible').nth(1).click();
      } else if (name === 'file') {
        await click('.shortcuts button:nth-child(3)');
        await p
          .locator('input[type=file]')
          .first()
          .setInputFiles([
            {
              name: zh ? '阅读清单.pdf' : 'Reading list.pdf',
              mimeType: 'application/pdf',
              buffer: Buffer.alloc(1350000),
            },
            { name: zh ? '读书笔记.md' : 'Book notes.md', mimeType: 'text/markdown', buffer: Buffer.alloc(16400) },
          ]);
      }
      await snap(name);
    }
  } catch (e) {
    console.log((await p.locator('body').innerText()).slice(0, 480));
    throw e;
  } finally {
    await p.close();
  }
}
try {
  for (const lang of ['zh', 'en']) {
    for (const theme of ['day', 'night']) {
      for (const width of [587, 360]) await capture(lang, theme, width, false);
    }
    await capture(lang, lang === 'zh' ? 'night' : 'day', 760, true);
  }
  await writeFile(resolve(assets, 'targets.json'), JSON.stringify(targets, null, 2) + '\n');
} finally {
  await browser.close();
}
