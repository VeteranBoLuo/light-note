# 轻笺 Android

轻笺 Android 是加载 `https://boluo66.top/app` 的轻量原生壳，业务界面继续由轻笺 Web 端统一维护。

## 页面策略

- 首次启动先显示原生隐私告知页；用户作出选择前不创建业务 WebView，也不加载在线服务。
- 用户可离线查看随 APK 打包的隐私政策与用户协议；不同意时直接退出，同意后才进入业务页面。
- 已同意的政策版本和时间只保存在 App 本地；政策版本变化后会重新提示。
- 进入业务页面后仍可在“设置 → 隐私与协议”打开同一份 APK 内置文档，并在原生隐私政策全文页底部撤回同意；浏览器环境则打开网站公开文档。
- APK 内隐藏 PWA“安装轻笺”入口且不注册 PWA Service Worker；手机浏览器继续保留 PWA 安装能力。
- `boluo66.top` 及其子域名在主 WebView 中打开。
- GitHub 登录在主 WebView 中完成，保证 OAuth 回调与轻笺会话连续。
- 主 WebView 新窗口中的支付宝手机网站支付和爱发电订单页由系统浏览器打开，回到轻笺后由原订单弹窗核对状态。该行为需更新 APK。其他 HTTP(S) 外链仍在带“返回 / 关闭”工具栏的应用内浏览页打开。
- 电话、邮件和地图协议交给对应系统应用；其他协议默认拒绝。
- 系统分享菜单中显示“保存到轻笺”：可接收文字、链接、图片和文件（单个或多个），内容暂存在 App 私有缓存，由网页「快速添加」预填，用户确认后才保存；不作为文件的“打开方式”。首次使用时分享请求会经过隐私同意页，同意后继续打开，不需要重新分享。
- App 内文件选择单次最多 100 个；Android 13 及以上可从系统照片入口按上限选择，通用选择器超量返回时取消整批并提示重新选择，避免 WebView 处理数千个原件。云空间支持继续分批追加到同一上传队列，详见[批量上传文件](../../docs/getting-started.md#批量上传文件)。此原生返回保护需要更新 APK。
- 云空间队列由 Web 全局管理，站内切页继续上传。根页面双返回退出、系统分享完成后返回来源 App 时，原生先投递 `light-note:app-exit` 停止未完成上传，再将任务移到后台；结束 WebView 或进程同样不保留上传会话。该退出通知需要更新 APK，不启动原生后台上传服务。
- `intent://` 不直接启动目标组件，只允许回退到经过校验的 HTTP(S) 页面。
- WebView 显式启用安全浏览，命中风险页面时默认返回安全页。
- 普通包仅显示站内通知；显式启用华为推送的包可将通知中心新消息同步到系统通知栏，聊天室普通消息不额外推送。App 不维护桌面图标数字角标；下载进度仍由 Android 系统下载服务独立展示。

主站的静态资源预热通过受信原生消息订阅网络资格：仅返回网络是否已验证且非计费的布尔值，随默认网络变化更新，不返回 SSID、IP 或运营商信息；退订及 Activity 销毁时释放监听。旧版壳不支持该通道时，网页只预热核心公共资源。

## 隐私与协议文档

网站和 APK 共用以下源文件，避免两套文案发生偏差：

```text
apps/web/public/legal/privacy-policy.html
apps/web/public/legal/user-agreement.html
apps/web/public/legal/legal.css
```

Android 构建前会通过 `syncLegalDocuments` 自动复制到生成目录并打入 APK，不要直接修改
`app/build/generated/legal-assets`。首次启动页的同意版本定义在
`LegalDocuments.PRIVACY_POLICY_VERSION`；隐私政策发生需要重新征得同意的变化时，必须同步更新
页面版本和该常量。

当前隐私政策版本为 `2026-11-02-1`，包含通知连接自动恢复所用的账号与应用范围派生标识；用户协议为 `2026-10-30`。已安装 App 内置副本随下一次发包更新。定稿依据、权限、依赖和第三方服务审计见
`docs/android/p4-compliance-audit.md`；处理目的、范围或第三方服务发生实质变化时，应先更新政策版本并重新构建。

## 本地构建

首次准备好 JDK 17 和 Android SDK 35 后：

```bash
export JAVA_HOME="$(brew --prefix openjdk@17)"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$(brew --prefix)/bin:$ANDROID_HOME/platform-tools:$PATH"

mkdir -p "$ANDROID_HOME"
sdkmanager --sdk_root="$ANDROID_HOME" --licenses
sdkmanager --sdk_root="$ANDROID_HOME" \
  "platform-tools" \
  "platforms;android-35" \
  "build-tools;35.0.0"
```

如果 `brew --prefix openjdk@17` 或 `sdkmanager` 不存在，先安装 `openjdk@17` 与 Homebrew cask
`android-commandlinetools`。`Unable to locate a Java Runtime` 表示 `JAVA_HOME` 未指向真实 JDK；
`/platform-tools/adb` 不存在通常表示 `ANDROID_HOME` 为空。完整环境检查、鸿蒙 6 + 卓易通手动
安装降级和故障排查见 [开发文档](../../docs/development.md) 的
「鸿蒙 6 / 卓易通与 Android Debug App 真机实时预览」。

环境就绪后构建：

```bash
cd apps/android
./gradlew assembleDebug
```

如需让 Debug APK 加载同一局域网中的本地 Web 开发服务：

```bash
./gradlew assembleDebug -PlightNoteHomeUrl=http://192.168.1.10:5175
```

`lightNoteHomeUrl` 只覆盖 Debug 包；Release 始终加载 `https://boluo66.top/app`。

Debug APK 位于：

```text
app/build/outputs/apk/debug/app-debug.apk
```

### 应用图标

桌面与系统分享入口共用 `mipmap/ic_launcher`，各 Android 版本均引用
`drawable-nodpi/ic_app_tile.png`。图稿保留笺结的四色、中心菱形和内部白色分隔，外围色块铺满
方形画布，外轮廓交给系统裁切，不在位图中预留白边、透明边距或叠加阴影。

源图为 `artwork/app-icon.svg`。修改源图后，在 `apps/android` 下使用 ImageMagick 重新生成
不带透明通道的 512 × 512 PNG；普通 Gradle 构建直接使用已生成资源，无需安装 ImageMagick：

```bash
magick -background white -density 384 artwork/app-icon.svg -resize 512x512 -alpha off \
  PNG24:app/src/main/res/drawable-nodpi/ic_app_tile.png
```

`validateLauncherIconConsistency` 在构建前检查资源引用、尺寸、不透明性与四角填充。图标改动
还需在目标手机确认桌面与分享菜单的实际裁切结果。

### 真机实时联调（无需反复部署或重装 APK）

移动浏览器预览和 App 最终都应连接同一个 Vite 开发服务。只要原生壳代码和开发服务地址
没有变化，首次安装 Debug APK 后，后续修改 Vue / TypeScript / Less 会通过 Vite HMR
直接更新到已安装的 App，不需要部署服务器，也不需要重新构建 APK。

1. 让 Mac 与 Android 手机或平板连接同一局域网，查询 Mac 的局域网地址：

   ```bash
   ipconfig getifaddr en0
   # 有线网卡或其他网络环境可在「系统设置 → 网络」查看当前 IPv4 地址
   ```

2. 在仓库根目录启动面向真机的开发服务：

   ```bash
   pnpm dev:web:device
   ```

   该命令固定监听 `0.0.0.0:5175`。如果同时联调本机后端，可改为
   `VITE_ENV=local pnpm dev:web:device`，并先启动 `pnpm dev:server`。联调聊天室实时消息时还要确认
   `apps/server/.env` 中 `COMMUNITY_CHAT_REALTIME_ENABLED=true`；修改后必须重启后端。局域网 WebSocket
   继续使用与页面相同的 `http://<MAC_LAN_IP>:5175` 来源，不需要额外放宽 Origin 白名单。

3. 只在第一次或开发服务地址变化时构建并安装 Debug APK，把示例 IP 换成上一步地址：

   ```bash
   cd apps/android
   ./gradlew assembleDebug -PlightNoteHomeUrl=http://192.168.1.10:5175
   "$ANDROID_HOME/platform-tools/adb" install -r app/build/outputs/apk/debug/app-debug.apk
   ```

4. 平板浏览器打开同一个 `http://192.168.1.10:5175/app`，与已安装的 Debug App
   并排验收。两端会使用同一构建、同一 CSS 移动渲染基线和同一断点；保存前端文件后
   两端都会收到 HMR。电脑浏览器可用设备模拟器，或在 URL 加
   `?renderProfile=mobile` 强制启用同一移动渲染基线。

正式站点使用 B 平滑曲线。App 连接本地 Vite 开发服务时，root 账号可从聊天室标题栏点「键盘对照」，也可在 App 内打开 `/community/chat?imeTrace=1`。诊断入口也默认选中 B。A 保留原曲线用于对照，C 交由系统调整窗口。切换或重选都会重新进入页面，可连续比较首轮与后续弹收。在每组选中后展开键盘，再点输入法自己的收起键。点「退出」可返回普通聊天室。
A、B 的计时分成原生通知送达网页、网页等到方向明确、提交位移、首次测到输入框下移四步。首条通知与确认方向的来源单独显示，位置样本的传递耗时单列。打开键盘对照后，收起时状态栏左下方的短条在首个原生通知时变绿，网页图例左侧在提交位移时变紫。两处标记随各自窗口绘制，可在录屏里与键盘、输入框对齐；网页测到几何变化的时刻与屏幕实际显示的时刻需分别判断。
将读数与录屏中键盘开始移动的画面对齐，可区分系统通知晚到和页面响应慢。读数在收起结束后更新，仅在当前页面显示。

若平板无法访问，先确认 Mac 防火墙允许 Node/Vite 入站、两台设备没有连访客网络，且路由器
未开启 AP 隔离。字体字形的最终光栅化仍由 Android 系统字体负责，因此电脑模拟只用于快速
开发，发布前至少在真机浏览器与 Debug App 各完成一轮浅色、深色和横竖屏验收。

Debug 的应用展示名同样是“轻笺”，内部包名使用 `top.boluo66.lightnote.preview`，与未来正式包
`top.boluo66.lightnote` 隔离。正式发布前必须创建并安全备份长期签名密钥，不得把密钥或密码提交到仓库。

轻笺支持 Android 8.0（API 26）及以上系统。网页运行环境还要求 Chromium / Android
System WebView 87 或更高版本；这是当前 Vite 生产构建的最低浏览器基线。系统版本满足但
WebView 过旧时，App 会显示更新提示而不是停在空白页。华为等无法识别 Chromium 主版本的
厂商兼容层不会被版本门禁误拦截，仍由实际页面加载结果决定。

## 正式身份

- 应用名：`轻笺`
- 包名：`top.boluo66.lightnote`
- 首发版本：`1.0.0`（`versionCode 10000`）
- Release 首页：`https://boluo66.top/app`
- Release 签名别名：建议固定为 `light-note-release`

上述名称、包名和 Release 签名用于官网直发、Android 开发者身份登记与 App
备案，首次正式发布后不得随意更换。

## 系统分享回归测试

连接测试设备或启动模拟器后，在 `apps/android` 执行 `./gradlew connectedDebugAndroidTest`。
测试 APK 提供独立的外部文件 Provider，覆盖即时接收反馈、100 个文件限制、跳过计数、连续分享、
Activity 重建、冷热启动、失败收起与浅深主题；不读取个人相册，不上传文件。测试专用 Provider
只存在于 `androidTest`，不会进入正式 APK。

验证未保存时连续分享需同时使用支持队列的 Android 包和网页。依次从其他应用分享 A、B、C，
检查同一抽屉按顺序列出三个文件。移除 B 后保存，应只上传 A 和 C。停留在成功页再次分享，
应复用原抽屉且只显示新内容。旧包在下一次分享时会清除上一份暂存，仅更新网页不能支持追加。

## 正式签名准备

正式密钥必须由负责人长期保管。当前 macOS 开发机把随机签名密码保存在登录钥匙串的
`Light Note Android Release Signing` 条目中，Gradle 文件和仓库均不保存密码。

如需在新机器重新生成一套尚未公开发布的密钥，可执行不包含明文密码参数的交互命令：

```bash
keytool -genkeypair \
  -keystore "/absolute/secure/path/light-note-release.jks" \
  -storetype JKS \
  -alias light-note-release \
  -keyalg RSA \
  -keysize 4096 \
  -validity 36500
```

生成后：

1. 将密钥库保存到仓库外的受控目录，并制作两份可访问的加密备份。
2. 复制 `keystore.properties.example` 为 `keystore.properties`，只填写绝对路径和
   Alias，并将文件权限限制为当前用户可读写。
3. 从第二份备份恢复到隔离目录，重新配置 `storeFile` 并完成一次 Release 构建，确认文件和密码均可恢复。
4. 保存密钥库文件 SHA-256、证书 Subject、有效期和 MD5 / SHA-1 / SHA-256
   指纹；只可公开证书，不得公开私钥或密码。

`keystore.properties`、`.jks` 和 `.keystore` 均已被 Git 忽略。缺少配置、字段不完整或
密钥库路径无效时，Release 构建会明确失败，不会回退到 Debug 签名。

正式签名配置完成后执行：

```bash
./scripts/release-build.sh clean lintRelease assembleRelease
./scripts/release-build.sh signingReport
```

`release-build.sh` 只在进程内读取钥匙串密码，不会把密码写入命令、日志或项目文件。其他
操作系统和 CI 可使用 `LIGHT_NOTE_ANDROID_STORE_FILE`、
`LIGHT_NOTE_ANDROID_STORE_PASSWORD`、`LIGHT_NOTE_ANDROID_KEY_ALIAS` 和
`LIGHT_NOTE_ANDROID_KEY_PASSWORD` 环境变量。

正式 APK 位于：

```text
app/build/outputs/apk/release/app-release.apk
```

## 免费真机安装验证

在安卓手机的“开发者选项”中开启 USB 调试，用数据线连接这台 Mac，并在手机上确认
“允许 USB 调试”。然后执行：

```bash
adb devices -l
adb install -r app/build/outputs/apk/release/app-release.apk
```

首次验收至少覆盖：

1. 首次启动同意前不加载在线业务；隐私政策、用户协议可离线完整滚动和相互切换。
2. “暂不同意并退出”会关闭 App；同意后进入业务页，重启时能正确识别当前政策版本。
3. 冷启动、返回键、横竖屏切换和刘海屏 / 底部手势区域。
4. 登录、退出、GitHub OAuth 回调和登录态保持。
5. 新建、编辑、删除和搜索笔记，上传图片与文件。
6. 外部网页、电话、邮件、地图以及被拒绝的未知协议。
7. 断网错误页、恢复网络后重试、SSL 错误阻断和文件下载。
8. 唤起软键盘后输入框不被遮挡，关闭键盘后页面尺寸恢复。
9. 在“设置 → 隐私与协议”查看两份文档，并从原生隐私政策全文页底部验证撤回同意后会回到首次启动页。
10. APK 的官网、个人中心和设置中均不出现 PWA 安装入口；同一网页在普通手机浏览器中仍可打开安装教程。
11. 从浏览器分享网页、从其他应用分享文字、从相册分享单张和多张图片、分享 PDF：快速添加预填正确，保存后点“完成”回到原应用；冷启动、App 已在后台、未登录（登录后继续）、首次未同意隐私（同意后继续）各走一遍，超过 100 个文件或 500MB 时按数量、大小和读取失败分别提示未加入数量与文件明细。

ADB 安装用于开发阶段免费验证，不需要 Android 开发者身份付费。确认功能稳定后，再制作
官网安装页、提交中国大陆 App 备案材料并决定是否办理付费的 Android 开发者完整分发身份。

## 通知连接错误诊断

通知连接失败可用 `-PlightNoteNotificationDiagnostics=true` 构建原生诊断提示；该开关默认关闭，
不启用 SDK、不新增权限。与华为构建一起使用时，沿用正式包名、签名与客户端配置，便于覆盖安装。
诊断包在失败时显示可复制的 `LNP1-环节-原因` 固定错误码，并通过原生桥的 `diagnosticCode` 返回；
不包含账号、设备标识、Token、异常原文或路径。自动检查在同一次前台使用期间不重复弹出同一错误，
退到桌面再返回 App 可再次查看。原生回执仍须先保存再激活，不通过诊断重置连接或删除旧状态。

## 本机通知诊断包

`./gradlew assembleDebug -PlightNoteNotificationSmoke=true` 构建仅供真机验证的诊断包，增加“轻笺通知测试”入口与通知权限；普通 Debug 和 Release 均不包含该入口及权限。打开诊断版轻笺并完成隐私告知后，会自动弹出本机通知测试对话框，无需寻找第二个应用图标；选择立即发送或延迟 15 秒发送，并按系统提示允许通知。再次从桌面打开诊断版可重新测试，点击通知进入通知中心时不重复弹窗。测试窗口保留权限、通道、发送异常及 Android 活动通知记录；记录存在不代表已经显示到鸿蒙通知栏。诊断使用独立的高重要性通道，不改变已有通道设置。延迟测试可按 Home 短暂退到桌面或锁屏，返回键关闭窗口或进程停止后不会继续执行。

测试通知由本机产生，不使用第三方 SDK，不需要推送平台账号；点击固定打开用户通知中心。诊断包的热启动点击会重新导航 WebView，测试前保存草稿。它只验证系统通知展示与点击，不能证明远程消息、长时间后台或进程回收后的推送可达性。测试结束可卸载独立的 `.preview` 包，正式安装不受影响。


## 通知中心同步验证包

`./gradlew assembleDebug -PlightNoteNotificationSync=true` 启用通知中心同步协议，与本机诊断包开关互斥。首次确认账号后仅提示一次是否允许同步，不再弹出本机发送测试。同步需要同时运行本轮 Web 与 API；只安装 APK、仍加载旧版线上 Web/API 不会生效。真机开发按上文用 `lightNoteHomeUrl` 指向局域网 Vite。

仅页面可见且网络可用时，每 15 秒读取最多 100 条本人可见通知编号；首次启用建立服务端时间基线，不补发历史通知。后续从启用基线重扫最近 24 小时并按时间与 ID 分页，避免事务晚提交被水位跳过；高消息量可能需要多个周期。原生保存最近 48 小时的编号回执去重，账号切换/退出清理本地回执和系统通知。系统栏最多保留最新 20 条提醒；待办在服务端复核归属和状态后可显示当前标题和说明摘要；聊天室提及、回复在复核消息状态及接收者权限后显示发送者和短摘要，非文本显示类型提示；两类均请求锁屏隐藏。其他消息使用统一文案。点击通过前端路由打开通知中心，避免重载编辑中的 WebView。权限拒绝或旧壳不支持时不请求同步接口。

此能力目前只在显式启用的 Debug 包开放；普通 Debug 与 Release 不增加通知权限或自动同步。页面隐藏停止新轮询，进程关闭不能实时接收；重新打开后可补齐最近 24 小时内启用之后的通知。后台系统推送不属于这条前台同步链路，不能用它验收关闭 App 后送达。卓易通的 HMS 后台通道需使用下述独立诊断包验证。


## 华为远程推送诊断包

仅用于验证华为 Push Kit 在实际设备（含卓易通兼容层）上的 Token 注册与远程通知，不代表已经支持关闭 App 后送达。与本机通知诊断、通知中心同步两种模式互斥，使用相同 `.preview` 包名，安装会替换此前的 Debug 验证包。

```bash
./gradlew assembleDebug lintDebug \
  -PlightNoteHuaweiPushProbe=true \
  -PlightNoteHuaweiConfig=/absolute/path/agconnect-services.json
```

配置从 AppGallery Connect 对应 Android 应用下载，选择不包含密钥，包名须为 `top.boluo66.lightnote.preview`，并登记实际 APK 签名证书 SHA-256。构建拒绝含密钥或包名不符的配置。配置文件保存在仓库外，仅打入诊断包；普通 Debug 与 Release 不含华为 SDK、配置、诊断组件或通知权限。依赖来自华为官方仓库，固定 Push Kit `6.13.0.301` 与 AGConnect Core `1.9.6.300`。

打开诊断包并接受基础隐私告知后自动显示诊断对话框。点击“注册 Token”另行同意华为测试说明并允许系统通知后，才手动初始化 SDK；Manifest 移除 AGConnect 和 AAID 的自动初始化 Provider，并关闭 Push Kit 自动初始化。Token 只保存在设备，不上传轻笺服务器、不绑定账号、不发送业务正文；页面和日志不显示 Token，仅可主动复制到华为控制台。停止测试或撤回基础隐私同意会清除本地 Token 并尝试远端撤销；失败会明确显示未确认，不能当作已完成撤销。

真机验收顺序：

1. 注册后记录 HMS 状态码、是否取得 Token 和失败错误码；不要把 Token 发到聊天或日志。HMS 检测码和 Token 结果分别记录，兼容层可用性以实际结果为准。
2. 取得 Token 后，通过华为控制台定向发送无个人内容的**通知消息**。若配置通道，使用 `light_note_huawei_probe`；自定义点击 action 使用 `top.boluo66.lightnote.HUAWEI_PUSH_TEST`，固定打开通知中心。普通“打开应用”行为仍进入诊断入口。
3. 分别验证前台、Home 退后台、锁屏、从最近任务划掉后的展示与点击。记录实际状态；系统设置“强行停止”单独测试，不与划掉任务混为一谈。
4. 数据消息回调只更新诊断状态，不生成本地通知，避免误判远程通知链路。Token 注册成功、控制台受理、手机显示是三个不同结果，不能相互替代。

分类申请、消息权益和设备兼容性可能影响送达。诊断包的 Token 不接入账号绑定或业务推送；业务联调和正式候选包使用下文的独立构建开关及隐私、发布门禁。

## 华为通知推送联调包

`./gradlew assembleDebug -PlightNoteHuaweiPush=true -PlightNoteHuaweiConfig=/absolute/path/agconnect-services.json` 将前台通知同步与华为远程通道合并到同一 `.preview` 包；与其他诊断开关互斥。首次登录后单独告知设备标识上传及账号绑定，再申请通知权限。只有明确同意且系统通知可用时，可信网页桥才取得 Token 并向当前账号绑定；SDK 不持有网页登录凭据。普通 Debug 和 Release 不受此开关影响。

需要配套 Web/API 与现有 `browserPushWorker`。华为服务端配置见 [服务端配置示例](../server/.env.example) 的 `HUAWEI_PUSH_*`，应用密钥只配置在服务端。通知中心可见的新通知均进入华为队列，包括社区互动与处理结果；普通聊天室消息不额外变成通知。WORK 仅用于真实待办任务；SUBSCRIPTION 只在对应权益实际获批并配置 `HUAWEI_PUSH_APPROVED_CATEGORIES` 后使用，其他消息显式归为 MARKETING，受频控与展示规则限制，不借用 WORK 类别；省略 category 仍属资讯营销类，卓易通不支持这类消息后台转发。真实待办提醒在发送前复核账号和待办状态，展示当前标题和最多 120 字的说明摘要；聊天室提及和回复复核消息与接收者权限后展示发送者和最多 100 字的文字摘要，纯附件只显示类型提示，并保留「订阅」标题前缀；两类均请求锁屏隐藏，其他类型使用统一文案。点击通过既有桥打开通知中心，不重载当前编辑页。

设备注册复用推送订阅的唯一地址与账号世代；`huawei:` 是服务端内部地址命名空间，不能通过浏览器订阅接口注册，也不作为网络 URL 使用。账号切换/退出清理可见通知并尝试服务端解绑，同时撤销厂商 Token；撤销未确认时本机不重新使用旧 Token，联网恢复后重试。离线退出不能保证厂商已受理的通知立刻撤销；待办和聊天室摘要可能在撤销前送达，故此类消息只保留最多 60 秒的厂商待投递时间，并请求锁屏隐藏。账号注销清理绑定与任务。App 页面卸载不等于退出账号。

同一设备已激活且正在排队或已受理的远程通知由 API 标记，前台仍更新未读数与去重回执，但不再生成第二份本地通知；未进入远程队列的通知保持前台行为。厂商通知使用稳定通知 ID 作为 tag，网络重试仍不提供严格的“只投递一次”保证。服务端受理也不等于真机展示。

联调验收须覆盖实际待办触发、前台/锁屏/划掉 App、点击、拒绝权限、退出及账号切换、离线撤销恢复、Token 更新与失效。诊断包手动推送成功不能替代此业务链路验收。

## 华为通知正式候选包

正式候选包使用 `top.boluo66.lightnote`，须先在 AppGallery Connect 创建**同包名的 Android 应用**，登记正式签名证书指纹，开通 Push Kit，并下载不含密钥的客户端配置。`.preview` 配置不能用于正式包。构建时显式传入 `-PlightNoteHuaweiPushRelease=true -PlightNoteHuaweiReleaseConfig=/absolute/path/agconnect-services.json`；普通 `assembleRelease` 仍不包含华为 SDK 和通知权限。正式配置仅存放仓库外，构建会拒绝包含密钥或包名不符的文件。服务端推送 App ID、Project ID 与密钥必须切换为**同一个正式 Android 应用**，不能混用联调包；切换前先完成正式包真机验收与订阅迁移安排。

正式候选包在新的隐私政策同意后、首次登录绑定账号时直接触发 Android 系统通知权限弹窗，不再展示联调包的长篇自定义弹窗。允许且系统通知通道可用后才初始化华为 SDK、申请并绑定 Token；拒绝时站内通知继续可用，系统设置中后来开启权限可在再次绑定时恢复。隐私政策内披露华为推送 SDK、设备与网络信息及 Token 用途；退出、账号切换和撤回同意沿用联调包的解绑与撤销路径。

通知设置与通知中心显示当前账号的设备连接状态，只有服务端订阅绑定和激活均确认后才显示“通知已连接”；系统权限允许不等于远程连接完成。Web 在首次连接时短间隔检查原生 Token，服务端绑定失败采用有上限的退避重试，联网或回到前台时立即重新检查。快速检查不提高站内通知拉取频率；后台停止 Web 轮询，不依赖被冻结的页面完成首次注册。首次安装需保持 App 打开至连接完成；无 Token 的设备保持未确认，不据此声称支持后台推送。退出、切号及身份未确认时清除展示状态，旧异步结果不得恢复前一个账号的已连接提示。

华为应用标识从构建时校验的客户端配置生成，与 Manifest 和内置配置保持一致；复用已保存 Token 的冷启动连接不依赖 SDK 已初始化。SDK 初始化仍在授权后的既有路径执行，并核对内置配置中的应用标识；读取公开应用标识本身不触发 SDK 初始化或 Token 申请。

通知连接由 App 和服务端自动维护，不增加设备管理入口。新版桥在同意政策且通知可用后，结合账号、包名、华为 App ID 与 Android 8+ 的应用签名/系统用户范围 `ANDROID_ID` 生成 SHA-256 派生标识，原始值不上传；另生成本次安装 UUID 和单调 Token 修订号。原生私有存储在本次安装内固定首次派生标识，并先持久保存绑定回执再激活；旧站点存储回执仅作一次迁移候选。Token 更换和同签名同系统用户重装由服务端事务自动替换同一设备连接、取消旧世代未发任务，不额外占用设备额度；关闭的安装世代和较旧修订不能重新抢占。离线退出保留账号隔离的待核对回执，页面卸载保留后台连接。

兼容环境不给出有效范围标识时使用随机安装标识，不采集 IMEI、序列号或广告标识，也不按机型合并不同手机。该降级、签名变化、系统用户变化或恢复出厂设置不能保证跨重装识别；仅厂商明确失效结果可自动退休对应 Token。旧版客户端在新版协议开启后只复用现存有效 Token，新 Token 需升级。各通道的连接数量上限、账号限制、安装包配置不匹配和存储失败分别显示具体原因。升级与历史清理须配套[安装协议发布门禁](../../docs/release-acceptance.md#华为安装协议与历史连接)。

华为设备送达以验签回执为准，接口受理成功和「通知已连接」分别表示厂商接受与绑定状态，均不保证兼容层后台展示所有分类。回执配置及排障入口见[发布说明](../../docs/release-acceptance.md#华为送达回执)。

通知中心和通知设置按本机推送能力显示原生卡片，不按品牌或系统通知权限推断。HMS 本机检查明确缺失、无效或不支持时隐藏；升级中、版本过旧、服务停用、检查异常及网络/Token/服务端连接失败保留重试。已经实际注册过 Token 的兼容运行环境优先采用注册事实，避免 HMS 诊断误判；权限关闭仍显示可用设备的开关。旧安装包缺少能力字段时保持未知，不据此隐藏。能力随前台检查刷新，恢复支持后重新连接；这些检查不新增后台轮询，不初始化 SDK 或申请 Token。

支持通知设置桥的安装包在上述两个入口显示手机通知开关，状态取自系统通知权限与通知通道，独立于后台连接结果；点击进入轻笺的系统通知设置，通道单独关闭时优先进入对应通道，系统不支持直达时回退到应用详情。开关不预先翻转，回到 App 后重新检查，断网也能读取本机权限。联调包此前拒绝独立告知时，只有主动点击此开关才允许返回后重新提示；系统权限不代替这份同意。旧安装包不显示未经确认的开关，仍提供手动设置说明；打开系统设置失败时提示手动路径。

发布前按[版本号规则](../../docs/release-acceptance.md#版本号规则)从待发版清单读取目标产品版本，设置为 `PRODUCT_VERSION`；核对历史正式分发包的最高版本码，选择更大的正整数作为 `RELEASE_VERSION_CODE`。用真实正式配置与长期签名运行 `./scripts/release-build.sh clean lintRelease assembleRelease -PlightNoteHuaweiPushRelease=true -PlightNoteHuaweiReleaseConfig=/absolute/path/agconnect-services.json -PlightNoteReleaseVersionCode="$RELEASE_VERSION_CODE" -PlightNoteReleaseVersionName="$PRODUCT_VERSION"`。仓库默认版本对应正式发布记录，华为候选构建必须显式指定版本和配置；发布前核对 APK 内版本信息与共享记录一致。正式包内容变化须递增包版本并使用新的内容摘要文件名，已有不可变地址继续保留；同版本核验复用原 APK。官网安装包使用显式华为构建，普通无推送构建不能覆盖官网安装包。后续发布仍须同步下载包与共享发布元数据。核对 APK 包名、签名、Manifest 权限、SDK 组件和内置政策版本；再用真机验证首次同意、允许/拒绝与系统设置改权、真实待办及社区通知的前台/锁屏/划掉 App、点击通知中心、退出/换号、离线撤销与更新覆盖安装。华为类别权益只按控制台实际获批项启用；厂商返回成功不能替代设备显示验收。
