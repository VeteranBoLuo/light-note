/**
 * 构建期预渲染（SEO）
 *
 * 背景：整站是纯 SPA，爬虫（尤其是不渲染 JS 的百度）抓到的 <body> 是空壳。
 * 本脚本在 `vite build` 之后跑：本地起静态服务 serve dist → 用系统 Chrome
 * 无头渲染各公开页 → 把渲染完成的真实 HTML（含 H1、正文文案）落成
 * dist/<route>/index.html。根官网单独落到 dist/__seo/root/index.html，避免覆盖
 * 仍需 noindex 的通用 SPA fallback。线上 nginx 对这些路由使用精确
 * 匹配直接回静态文件（见服务器 www.boluo.com.conf），浏览器端 SPA bundle
 * 照常加载并接管 #app；运行时会把这份首屏保留到初始路由分包就绪，避免接管期间闪空白页。
 *
 * 预渲染页面清单见 PAGES：
 *   - /            官网首页（critical：失败则整个构建失败，绝不上线空壳门面）
 *   - /browser-extension  浏览器扩展公开介绍页（critical：商店与官网长期入口不能发布空壳）
 *   - /updateLogs  更新日志（数据来自后端 API，默认通过 /api 代理到生产后端取真实数据；
 *                  本地验收可由 PRERENDER_API_ORIGIN 指向本机后端；
 *                  抓取正文失败时阻止构建，不发布缺少正文的更新日志）
 *   - /download/android  Android 下载页（critical：版本与安装说明必须可直接抓取）
 *
 * 每页顺带重写 head（通用 SPA 空壳不带 canonical，公开页必须在预渲染成功后
 * 写入自引用 canonical）：
 *   - <link rel="canonical"> / <meta og:url> → 指向页面自身
 *   - <meta name="robots"> → 仅预渲染成功的公开页改为 index, follow
 *   - /updateLogs 另有独立 title/description（避免全站同名同描述被判重复）
 *
 * 用 playwright-core + 系统 Chrome（不下载捆绑浏览器）：
 *   - 优先读 PRERENDER_CHROME 环境变量
 *   - macOS 默认路径 / Linux(CI) 常见命令名依次探测
 * SKIP_PRERENDER=1 保留给 CI/排查，仅执行基础产物检查，不代表完成生产 SEO 验收。
 */

import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, '../dist');
const SITE_ORIGIN = 'https://boluo66.top';
const API_ORIGIN = String(process.env.PRERENDER_API_ORIGIN || SITE_ORIGIN).replace(/\/$/, '');
const shouldStripApiPrefix = process.env.PRERENDER_API_STRIP_PREFIX === '1';
const TIMEOUT = 60_000;

/**
 * 预渲染页面清单。
 * waitSelector: 该页"渲染完成"的判据元素。
 * critical: true 的页面失败即整体失败(exit 1);false 只警告(退回 SPA 空壳,部署继续)。
 * head.title/description: 可选,给页面独立的 title 与 meta description。
 */
const PAGES = [
  {
    route: '/',
    outputFile: '__seo/root/index.html',
    waitSelector: '.hero-title',
    critical: true,
    head: {},
  },
  {
    route: '/browser-extension',
    waitSelector: '.browser-extension-hero__title',
    critical: true,
    head: {
      title: '轻笺 · 随手收 - 在浏览器侧栏收藏网页、记笔记、建待办和上传文件',
      description:
        '在电脑上的 Chrome 或 Edge 侧栏一键收藏当前页、批量保存标签页、摘录笔记、创建待办和上传文件。试用宽窄侧栏演示，了解如何加入待整理或用 AI 补全书签。',
    },
  },
  {
    route: '/updateLogs',
    waitSelector: '.log-card',
    critical: true,
    head: {
      title: '更新日志 - 轻笺 | 版本更新历史与功能改进',
      description: '轻笺（Light Note）版本更新历史：书签管理、云笔记、云空间与 AI 功能的每一次迭代改进记录，持续更新。',
    },
  },
  {
    // Android 下载页:备案号与安装包校验信息要能被爬虫直接读到,不能只留 SPA 空壳。
    // 构建机是桌面 UA,预渲染出的是"把地址发到手机"那个分支;首屏下载按钮属交互元素,
    // 不影响正文可索引内容(版本、备案号、校验值、权限、安装说明均在静态 HTML 里)。
    route: '/download/android',
    waitSelector: '.dl-hero-title',
    critical: true,
    head: {
      title: '下载轻笺 Android 版 - 官网直发 APK | 轻笺',
      description:
        '轻笺 Android 版官网直接下载：支持 Android 8.0 及以上，提供包名、版本、APK SHA-256 与签名证书指纹校验信息。App 备案号 蜀ICP备2026017699号-3A。',
    },
  },
];

// 预渲染期间在本地直接返回的接口：构建机不是真实访客，不应产生埋点或角标查询。
const PRERENDER_API_BLACKHOLES = Object.freeze([
  { path: '/api/common/recordConversion', data: null },
  { path: '/api/common/recordOperationLogs', data: null },
  {
    path: '/api/inbox/count',
    data: {
      pendingTotal: 0,
      todoPendingTotal: 0,
      actionTotal: 0,
      typeTotals: { bookmark: 0, note: 0, file: 0 },
    },
  },
]);

if (process.env.SKIP_PRERENDER === '1') {
  console.log('⏭  SKIP_PRERENDER=1，跳过预渲染；仅供 CI/排查，未完成生产 SEO 验收');
  process.exit(0);
}

// ---- 定位系统 Chrome ----
function resolveChrome() {
  if (process.env.PRERENDER_CHROME) return process.env.PRERENDER_CHROME;
  const candidates =
    process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
      : ['google-chrome-stable', 'google-chrome', 'chromium-browser', 'chromium'];
  for (const c of candidates) {
    if (c.startsWith('/')) {
      if (existsSync(c)) return c;
    } else {
      try {
        return execFileSync('which', [c], { encoding: 'utf8' }).trim();
      } catch {
        /* 继续探测下一个 */
      }
    }
  }
  throw new Error(
    '未找到可用的 Chrome/Chromium。请安装 Chrome，或用 PRERENDER_CHROME=/path/to/chrome 指定；CI/排查可 SKIP_PRERENDER=1 跳过，但不能作为完整生产 SEO 验收。',
  );
}

// ---- 静态服务 dist（带 SPA fallback + /api 代理到指定后端），零依赖 ----
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function startStaticServer() {
  const server = createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);

      // /api 代理到指定后端:预渲染需要真实数据(更新日志内容、访客身份),本地 dist 没有后端。
      // 本地验收时后端没有 /api 前缀，调用方用 PRERENDER_API_STRIP_PREFIX=1 与 Vite 代理保持一致。
      // 埋点与角标接口直接黑洞返回成功，不转发（构建机不是真实访客）。
      if (urlPath.startsWith('/api/')) {
        const blackhole = PRERENDER_API_BLACKHOLES.find(({ path: apiPath }) => urlPath.startsWith(apiPath));
        if (blackhole) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 200, msg: '', data: blackhole.data }));
          return;
        }
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const upstreamPath = shouldStripApiPrefix ? req.url.replace(/^\/api(?=\/|$)/, '') : req.url;
        const upstream = await fetch(`${API_ORIGIN}${upstreamPath}`, {
          method: req.method,
          headers: { 'Content-Type': req.headers['content-type'] || 'application/json' },
          body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
        });
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(upstream.status, {
          'Content-Type': upstream.headers.get('content-type') || 'application/json',
        });
        res.end(buf);
        return;
      }

      // 防目录穿越：规范化后必须仍在 dist 内
      let filePath = path.normalize(path.join(DIST, urlPath));
      if (!filePath.startsWith(DIST)) {
        res.writeHead(403).end();
        return;
      }
      if (!existsSync(filePath) || urlPath === '/') {
        filePath = path.join(DIST, 'index.html'); // SPA fallback
      }
      const body = await readFile(filePath);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

// ---- 单页渲染 ----
async function renderPage(browser, port, pageConf) {
  const { route, waitSelector, head, outputFile } = pageConf;
  const url = `http://127.0.0.1:${port}${route}`;

  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    // 必须用 addInitScript(在页面自身脚本执行前跑),普通 page.evaluate
    // 要等 goto 完成后才执行,那时 App.vue 的 onMounted 早已检查过 localStorage
    await page.addInitScript(() => {
      // 预渲染标志:前端据此跳过 ChatContainer 等首屏无关 chunk 的预热,避免被烘焙进静态首屏 preload
      window.__PRERENDER__ = true;
    });

    console.log(`🌐  渲染 ${url} …`);
    await page.goto(url, { waitUntil: 'networkidle', timeout: TIMEOUT });
    await page.waitForSelector(waitSelector, { timeout: TIMEOUT });

    let html = await page.content();

    // 基础 SPA 空壳默认 noindex；只有真实正文完成预渲染后才允许收录。
    // 同时修正 canonical 与 og:url 指向页面自身（正则宽容匹配属性顺序与空白）。
    const canonical = `${SITE_ORIGIN}${route}`;
    html = html
      .replace(/(<meta[^>]*name="robots"[^>]*content=")[^"]*(")/i, '$1index, follow$2')
      .replace(/(<meta[^>]*property="og:url"[^>]*content=")[^"]*(")/i, `$1${canonical}$2`);

    const canonicalTag = `<link rel="canonical" href="${canonical}" />`;
    if (/<link\b[^>]*rel=["']canonical["'][^>]*>/i.test(html)) {
      html = html.replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/i, canonicalTag);
    } else {
      html = html.replace(/<\/head>/i, `  ${canonicalTag}\n</head>`);
    }

    // 页面独立 title / meta description(共享 index.html 全站同名同描述,公开页会被判重复内容)
    if (head.title) {
      html = html
        .replace(/<title>[^<]*<\/title>/i, `<title>${head.title}</title>`)
        .replace(/(<meta[^>]*property="og:title"[^>]*content=")[^"]*(")/i, `$1${head.title}$2`)
        .replace(/(<meta[^>]*name="twitter:title"[^>]*content=")[^"]*(")/i, `$1${head.title}$2`);
    }
    if (head.description) {
      html = html
        .replace(/(<meta[^>]*name="description"[^>]*content=")[^"]*(")/i, `$1${head.description}$2`)
        .replace(/(<meta[^>]*property="og:description"[^>]*content=")[^"]*(")/i, `$1${head.description}$2`)
        .replace(/(<meta[^>]*name="twitter:description"[^>]*content=")[^"]*(")/i, `$1${head.description}$2`);
    }

    // 删掉首屏里 AI 相关 chunk 的所有 <link> 预载(preload/modulepreload/stylesheet):
    // App.vue 挂载瞬间 router 未 ready、aiVisible 短暂为 true,会触发 FloatQuestion 挂载并预热 ChatContainer,
    // Vite __vitePreload 遂把它们(尤其 ChatContainer gzip 300KB+)烘焙进静态首屏,纯拖累 TBT/未使用JS。
    // 前端运行时的 __PRERENDER__/route 判断因时序不可靠,这里在产物层确定性移除。真实用户 JS 接管后按需动态加载,不受影响。
    const aiLinkRe = /<link\b[^>]*(?:ChatContainer|FloatQuestion)[^>]*>/gi;
    const removed = (html.match(aiLinkRe) || []).length;
    html = html.replace(aiLinkRe, '');
    console.log(`🧹  ${route} 移除首屏 AI chunk 预载 ${removed} 条`);

    // 质量断言：预渲染产物必须包含真实正文，否则宁可失败也不上线空壳
    const textLen = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<[^>]+>/g, '')
      .trim().length;
    const selectorClass = waitSelector.replace(/^\./, '');
    const allowsIndexing = /<meta[^>]*name="robots"[^>]*content="index, follow"/i.test(html);
    if (!html.includes(selectorClass) || textLen < 500) {
      throw new Error(`预渲染产物疑似空壳（正文 ${textLen} 字符），拒绝落盘`);
    }
    if (!allowsIndexing) {
      throw new Error('预渲染产物未正确设置 robots=index, follow，拒绝落盘');
    }

    const relativeOutput = outputFile || path.join(route.replace(/^\//, ''), 'index.html');
    const outFile = path.join(DIST, relativeOutput);
    await mkdir(path.dirname(outFile), { recursive: true });
    await writeFile(outFile, html, 'utf8');
    console.log(
      `✅  ${route} 预渲染完成 → dist/${relativeOutput}（${(html.length / 1024).toFixed(0)}KB，正文 ${textLen} 字符）`,
    );
  } finally {
    await page.close().catch(() => {});
  }
}

// ---- 主流程 ----
async function main() {
  if (!existsSync(path.join(DIST, 'index.html'))) {
    throw new Error(`未找到 ${DIST}/index.html，请先执行 vite build`);
  }

  const chromePath = resolveChrome();
  console.log(`🔍  Chrome: ${chromePath}`);

  const server = await startStaticServer();
  const port = server.address().port;

  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'], // CI 容器环境兼容
  });

  try {
    for (const pageConf of PAGES) {
      try {
        await renderPage(browser, port, pageConf);
      } catch (err) {
        if (pageConf.critical) throw err; // 门面页失败 → 整体失败,绝不上线空壳
        // 非关键页失败只警告:该页退回带 noindex 的 SPA 空壳，不会误收录，也不阻塞部署
        console.warn(`⚠️  ${pageConf.route} 预渲染失败(非关键页,继续): ${err.message}`);
      }
    }
  } finally {
    await browser.close();
    // 代理接口的 keep-alive 连接可能在页面超时后继续占住事件循环。
    // 先主动断开存量连接，再等待监听器完全关闭，避免构建已经完成却一直无法退出。
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections?.();
    });
  }
}

main().catch((err) => {
  console.error('❌  预渲染失败:', err.message);
  console.error('    首页、浏览器扩展、Android 下载与更新日志均为关键 SEO 产物，失败时禁止发布空壳。');
  process.exit(1);
});
