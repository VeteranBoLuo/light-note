# 轻笺 · 随手收 · Chrome Web Store 发布资料

本文件是 Chrome Web Store 首次发布和后续更新的唯一文案清单。上传前必须重新执行
`pnpm --filter web package:extension`，不要复用版本号相同但构建时间更早的 ZIP。

## 商店详情

- 中文名：`轻笺 · 随手收`
- 英文名：`Light Note · Quick Capture`
- 短名称：`轻笺`
- 默认语言：`中文（简体）`
- 类别：`效率工具`
- 官方网站：`https://boluo66.top`
- 支持网址：`https://boluo66.top/helpCenter`
- 隐私政策：`https://boluo66.top/legal/browser-extension-privacy.html`

### 中文摘要

在浏览器侧栏批量收藏网页、创建待办、记录笔记和上传文件，随时在轻笺整理。

### 中文详细说明

“轻笺 · 随手收”是轻笺的官方浏览器扩展。它把收集入口放在 Chrome 侧边栏，让你不必离开当前网页，就能把想留下的内容同步到轻笺账户。

主要功能：

- 书签：自动获取当前页网址和名称；点击 AI 补全时可按当前网站授权读取可见文字，生成描述与标签后正式保存。
- 批量收藏：从当前窗口勾选网页，将标题和网址保存到待整理。可以随时停止剩余项，在原窗口继续未完成的收藏。
- 待办：填写标题，可选日期、优先级、提醒和网页关联。登录后草稿保存在本机，重开侧栏可以继续，保存后可打开对应待办。
- 笔记：支持 Markdown 和无工具栏富文本；你主动授权后，可将选区或可见文字及来源链接带入草稿。
- 文件：选择、拖入文件或粘贴截图后上传至指定文件夹，支持进度、取消和失败重试。
- 同步：支持邮箱密码或通过轻笺网站登录，内容保存到你的轻笺账户。
- 隐私：仅在你主动选择相关功能时读取当前标签页、当前窗口标签页或当前站点内容，不遍历、保存或出售浏览历史，不常驻网页，也不投放广告。

使用前需要轻笺账号。官网：https://boluo66.top

隐私说明：https://boluo66.top/legal/browser-extension-privacy.html

### English summary

Batch-save tabs, capture notes and to-dos, and upload files from the Light Note sidebar.

### English description

Light Note · Quick Capture keeps your capture tools in the browser sidebar. Save what matters to your Light Note account while keeping your current tab open.

- **Bookmarks.** Save the current page or select several open tabs in this window. Send their titles and URLs to your Inbox and resume any unfinished saves.
- **To-dos.** Enter a title and optionally set a priority, due date, reminder, or attach the current page. When signed in, your draft stays on this device so you can pick it up after reopening the sidebar.
- **Notes.** Write in Markdown or rich text. Import selected or visible text and its source when you choose to grant access to that site.
- **Files.** Choose or drop local files, or paste a screenshot, then select a destination folder. Follow upload progress, cancel an upload, or retry a failed file.

Sign in with email or through the Light Note website to sync your captures. Quick Capture handles tab details when you start a capture and sends only the pages you choose to save in a batch.

Website https://boluo66.top

Privacy policy https://boluo66.top/legal/browser-extension-privacy.html

### 0.1.11 更新说明 / What's new

新版侧栏随宽度调整布局。新增当前窗口批量收藏，支持暂停和继续保存未完成项。新增待办和本机草稿恢复，切换账号后按当前账号显示内容。

The sidebar adapts to its width. Save multiple tabs, stop and resume an unfinished batch, and create to-dos with drafts you can reopen. Drafts are kept separately for each account.

## 单一用途

让用户在浏览网页时，主动把选中的网页、自己输入的笔记和待办以及自己选择的文件保存并同步到轻笺账户。

## 权限说明

| 权限                        | 审核说明                                                                                                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sidePanel`                 | 在 Chrome 原生侧栏中展示单页收藏、批量收藏、新建待办、笔记和文件入口。 |
| `tabs` | 快速收藏、编辑书签、主动关联待办时读取活动页标题和网址，打开笔记时准备授权目标。打开批量收藏时读取当前窗口的标签页，确认后仅保存勾选项的标题和网址。 |
| `activeTab`                 | 用户从工具栏主动打开扩展后，为当前标签页提供临时访问，用于书签流程中尽力读取选中文本。                                                                                       |
| `scripting`                 | 仅在用户主动收集书签、点击“AI 智能补全”、“摘录选中内容”或“带入网页文字”时执行受限脚本，读取选中文本或当前顶层页面可见文字。                                                             |
| `storage`                   | 在扩展本地保存设备会话、主题和账号草稿。在浏览器会话中按账号和窗口暂存用户确认后的批量收藏进度与重试标识。 |
| `identity`                  | 使用 `launchWebAuthFlow` 打开轻笺网站登录中转并接收一次性 `chromiumapp.org` 回调；不读取 Google 账号资料。                                                                   |
| `https://boluo66.top/*`     | 通过 HTTPS 调用轻笺账号、书签、笔记、待办和文件 API。                                                                                                                              |
| 轻笺 OBS 精确域名           | 通过服务端签发的短时地址，上传用户主动选择的文件。                                                                                                                           |
| `optional_host_permissions` | 仅在用户点击“AI 智能补全”、“摘录选中内容”或“带入网页文字”时，按当前 HTTP/HTTPS 网站精确 Origin 单独申请；拒绝后仍可依赖公开网址或手动输入。                                             |

## 远程代码

选择“否”。扩展不下载或执行远程 JavaScript / WebAssembly；全部可执行代码均打包在 ZIP 内。网络请求只访问轻笺 API、签名文件上传地址和用户主动授权的登录流程。

## 数据使用披露

勾选：

- 个人身份信息：登录邮箱、昵称、账号标识。
- 身份验证信息：密码（仅登录表单内存和 HTTPS 传输）、会话标识、随机设备标识。
- 网站内容：用户主动收集的网页标题、当前页选中文本，以及点击 AI 书签补全或笔记带入后按站点授权读取的可见文字。
- 网络浏览活动：用户主动收集的网页网址；不遍历或保存浏览历史。
- 用户生成的内容：书签字段、笔记正文、待办标题、日期、优先级、提醒及主动关联的网页标题和网址，以及用户主动选择上传的文件。

不要勾选：健康、财务、精确位置、个人通信、用户活动监测等扩展未处理的数据类型。

有限用途认证全部按真实实现勾选：数据只用于扩展单一用途；不出售；不用于广告、信用评估或无关用途；除政策允许的必要例外外不允许人工读取，也不进行无关第三方传输。

## 分发与审核

- 可见性：公开。
- 区域：所有可用地区。
- 付费：免费，不包含应用内购买。
- 建议首次提交选择“审核通过后暂不自动发布”，先确认商店扩展 ID 已加入生产 `LIGHTNOTE_EXTENSION_IDS`，再手动公开。

## 测试说明

1. 安装后点击工具栏中的轻笺图标，Chrome 右侧打开原生 Side Panel。
2. 入口不会读取当前网页；点击“加入待整理”直接收下当前网页，或选择“编辑后收藏”再补充信息。
3. 未登录也可填写；保存时点击登录。可通过轻笺网站自行注册或使用邮箱密码登录。
4. 书签可选择“快速待整理”或“正式保存”；正式保存的 AI 建议只填充表单，不自动保存。
5. 笔记支持 Markdown / 富文本；点击“摘录选中内容”或“带入网页文字”后才申请当前网站权限。
6. 文件页支持选择、拖入或主动粘贴文件。
7. 批量收藏只保存勾选的网页。可以停止剩余项，返回或重开当前窗口的侧栏后继续未完成项。
8. 新建待办支持账号草稿恢复。创建后从“查看结果”打开结果。

若审核要求专用账号，再创建最小权限的独立审核账号；不得在仓库、商店描述或公开截图中保存密码。

## 素材与门禁

- ZIP：`apps/web/artifacts/light-note-browser-extension-<version>.zip`
- 校验：同名 `.sha256`
- 当地语言截图：`apps/web/store-assets/chrome/screenshots/localized/`
- 全球通用截图：`apps/web/store-assets/chrome/screenshots/global/`
- 小型宣传图：`apps/web/store-assets/chrome/promo-small-440x280.png`
- 顶部宣传图：`apps/web/store-assets/chrome/promo-marquee-1400x560.png`
- 落地页展示副本：`apps/web/src/assets/img/browser-extension/`。`generate:extension-store-assets` 生成商店截图时同步写出 WebP，只更新副本用 `--display-copies`；官网与扩展落地页只能引用副本，`check:landing-assets` 拦截直接引用商店 PNG。
- 0.1.11 候选截图位于 `apps/web/artifacts/light-note-chrome-store-0.1.11/screenshots/`。中文和英文分别使用 5 张 1280×800 的真实界面截图，顺序为新版首页、批量收藏、新建待办、笔记、上传文件。候选图通过 `--candidate` 生成，见[截图生成说明](../apps/web/store-assets/chrome/README.md)。

首次上传前至少确认：Manifest V3、版本递增、ZIP 根目录存在 `manifest.json` 且不含商店禁止的根级 `key`、48/128 图标、无远程代码、CSP 门禁、权限最小化、专属隐私页已上线、截图与当前版本一致。开发者模式目录仍保留公开 build key，以固定本地测试 ID；只能由打包器在商店 ZIP 中移除。
