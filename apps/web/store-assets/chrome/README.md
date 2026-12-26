# Chrome Web Store 素材

商店文案和审核说明见[发布资料](../../../../docs/browser-extension-store-listing.md)。截图依次展示侧栏首页、批量收藏、新建待办、摘录笔记和上传文件。

- `screenshots/localized/` 包含 5 张 1280×800 中文深色截图。
- `screenshots/global/` 包含 5 张 1280×800 英文浅色截图。
- `promo-small-440x280.png` 和 `promo-marquee-1400x560.png` 分别是小型宣传图和顶部宣传图。顶部宣传图生成时嵌入英文侧栏首页。
- `extension/icons/icon-128.png` 是商店和安装页图标，96×96 主体居中放入 128×128 透明画布。

## 从版本包生成

在 `apps/web` 目录运行以下命令。将示例中的版本替换为目标版本，先核对安装包与对应的 SHA-256 校验文件。采集依赖本机 Playwright Chromium 和 unzip，生成 PNG 需要 ffmpeg。

```sh
node scripts/capture-extension-preview.mjs artifacts/light-note-browser-extension-0.1.12.zip artifacts/capture-012
node scripts/generate-extension-store-assets.mjs artifacts/capture-012
pnpm run check:landing-assets
```

第一步在隔离的浏览器环境中运行安装包的侧栏页面，用示例账号、标签页、草稿和文件模拟操作，拦截网络请求。输出 760×800 的 `zh-{home,batch,todo,note,file}.png` 和对应的 `en-*` 截图，同时更新 `src/assets/img/browser-extension/demo/` 中的宽窄侧栏 WebP 和按钮坐标。文章配图 `lake.webp` 独立维护。

第二步生成商店 RGB PNG 和官网 WebP 副本。仅需候选商店输出时，给第二条命令追加 `--candidate <输出目录>`。仅从现有商店截图更新官网副本时，执行 `node scripts/generate-extension-store-assets.mjs --display-copies`。

发布前逐张检查截图内容和语言，确认没有个人信息，再验证介绍页中的演示切换、收藏结果和侧栏宽度。
