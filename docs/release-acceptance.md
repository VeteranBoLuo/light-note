# 本地预览与上线

本文是本地生产链路预览、发布门禁、分支处理与上线授权的唯一流程。领域数据迁移和产品规则由对应专题文档与 migration 自身说明负责，不在这里保存一次性上线流水。

文件整理涉及队列状态与视觉缓存结构时，发布顺序为停止旧文档／整理 Worker、执行已授权的加法迁移、更新 API 与 Worker、检查 Schema 后启用新任务。结构更新不重跑历史任务、不回填生产内容；文件理解验收需分别记录读取完整性、建议产出、耗时及用量，确定性 Provider 测试不代替真实模型质量评估。

后端部署要求 Node.js 22.12 及以上；独立运行时通过 `LIGHTNOTE_REMOTE_NODE` 指定绝对路径，并由 PM2 保存解释器路径。包含文件理解、图片预览、笔记导入及游客示例结构更新的已授权发布，设置 `LIGHTNOTE_APPLY_FEATURE_MIGRATIONS=1`，部署脚本会在旧文档 Worker 停止后通过 `scripts/migrateFileFeatures.js --apply` 执行固定的幂等迁移，再运行 Schema 与运行时门禁。游客示例内容仍需按下文独立执行维护工具。

## 本地开发与生产预览

日常前端开发使用：

```bash
pnpm dev:web
pnpm dev:server
```

macOS / Linux 再次运行 `pnpm dev:server` 或监听模式时，会先通知同仓库的旧本地启动器退出，等待其 HTTP 服务与 Worker 停止后再启动。本地启动器与预览脚本停止服务时检查整个托管进程组，宽限期后强制回收并确认退出，不以 pnpm 退出作为 Worker 已停止的依据。开发启动器给 Worker 传递仓库归属标记，领头进程已消失时仅回收全部成员均可确认归属的孤儿 Worker 组。手动 Worker、其他仓库的启动器与 Worker，以及无法确认归属的 Worker（含无标记的旧版残留）不自动接管；旧 Worker 未退出时停止启动，避免新旧代码同时领取任务。

真机 HMR 使用：

```bash
VITE_ENV=local pnpm dev:web:device
pnpm dev:server:watch
```

需要验证本地生产构建、预渲染与代理链路时才运行：

```bash
pnpm preview
```

`pnpm preview` 会使用本机代码启动后端、相关 Worker、前端生产构建、预渲染和 Vite preview。它不会自动停止未知占用进程；端口冲突时先在原终端正常结束旧进程。

预览和用户操作会对 `apps/server/.env` 指向的依赖产生真实读写。运行前必须确认：

- `LIGHTNOTE_RUNTIME_ENV=local`；
- 数据库为本地或本次明确授权的环境；
- `ALLOW_REMOTE_DATABASE_WRITES=false`，除非当前任务明确授权一次性远程写入；
- Redis、OBS、邮件和第三方服务均为允许使用的目标。

本地 preview 是可选验收工具，不是所有上线的强制二次确认门槛。

### 资源名称拼音检索

本地启动随 Schema 升级自动补齐六张资源来源表的拼音检索值。首次发布需在旧版资源写入暂停后执行 `pnpm --filter server migrate:search-pinyin`，再运行 Schema 门禁并启动新版。脚本可重跑，分批回填历史名称并保留更新时间。回滚旧版后如有资源改名，再次升级前以 `migrate:search-pinyin --rebuild` 按当前名称重建检索值。

### 独立本机测试环境

macOS 可用 `pnpm local:start` 运行当前工作树的完整本机测试环境；在 `develop` 上启动即可查看待发版代码及尚未提交的本地修改。它使用独立 API、六个 Worker、Vite、MySQL 5.7、Redis、SeaweedFS 私有对象存储和 Mailpit 邮件捕获，保留 `main` 的正式发布流程。

首次准备依赖：`brew install colima docker redis seaweedfs mailpit`。书签图标服务复用同级 `toolkit/favimg/src/index.js` 的解析器，在独立回环进程中运行；源码位置可在本机配置的 `LIGHTNOTE_LOCAL_FAVICON_ENTRY` 覆盖。MySQL 5.7 在专属 Colima 中以 amd64 容器运行，Apple Silicon 使用 Colima 自带的 QEMU 用户态转译，避免 Rosetta 在持续轮询时耗尽虚拟机内存。首次启动会下载虚拟机与数据库镜像。MySQL 8 不能代替这里的 5.7 Schema 门禁。OCR、Office、视频与图片功能仍依赖对应的本机 CLI，通过本节及下文的运行时检查验证。

```bash
pnpm local:start    # 后台启动；首次初始化空库、迁移与合成测试账号
pnpm local:status   # 查看依赖和进程状态
pnpm local:check    # Schema、私有存储/分片、邮件、登录与 Worker 联通检查
pnpm local:stop    # 停止应用和依赖，保留本地数据
```

- 网页为 `http://localhost:15173`，邮件箱为 `http://localhost:18025`，API 仅监听 `127.0.0.1:19001`。MySQL、Redis、S3 分别使用回环端口 13306、16379、19002；不复用已有本机实例。
- 多个工作树同时运行时，首次启动可显式设置 `LIGHTNOTE_LOCAL_PORT_OFFSET=1000 pnpm local:start`，整组端口统一偏移并持久保存；后续 start/stop/check 读取该配置，不复用或结束其他工作树的进程。Lima 虚拟机使用按工作树哈希隔离的短路径 `~/.codex/local-vms/`，避免 macOS Unix socket 长度限制。
- 数据、日志、配置及 root/test/user/visitor 账号保存在 Git 忽略的 `.local-test/`；初始账号凭据只在 `.local-test/accounts.json` 查看，不写入文档、输出或提交。自行修改密码后以新密码为准，启动不重置密码；联通检查使用仍有效的已存测试凭据。停止服务不清空数据，重启不覆盖已有账号和资料。
- 本机进程只读取 `.local-test/server.env`，不加载后端原 `.env`，也不继承终端中的服务凭据。数据库、Redis、存储、邮件及写入目录须通过隔离校验后才允许启动或消费本地提醒。
- 首次建库优先读取本机 `.local-test/schema.sql` 的纯结构快照，不复制线上记录、账号、会话或队列；缺失时使用仓库结构基线并执行明确登记的本地迁移与现有 ensure。Schema 门禁失败即停止，不自动修改生产数据库。
- 新增额度、赠礼、简报预算、积分经济与风控配置仅在缺失时追加，保留已有值及凭据；早先自动写入、后来调整过的默认值由启动脚本替换，自行改过的值不动。本机默认与待发版版本一致：注册和升级赠礼开启，等级日额度关闭，积分获取与兑换使用最新规则；周榜从写入配置的当周起发奖，月榜从次月起发奖。缺少 C8 成就快照标记时，本地初始化在 C8 开关临时移除的情况下执行一次快照准备。AI 账本、控制与短期风控事实 Schema 同批登记到本地迁移，不在启动时发历史赠礼。
- 每次启动会把代码里有变化的帮助文章写进本机库，由 `apps/server/scripts/localTestKnowledge.js` 负责，站内链接指向本机。没有变化的文章不写，在本机后台改过的内容保留到代码里的这一篇下次更新，已归档的不恢复；写入失败只记日志，不阻断启动。更新日志、共建轻笺和游客示例是内容数据，不随代码更新。
- 前端随 Vite 热更新；后端和 Worker 代码变化后停止、重新启动本机环境。`local:start` 按锁文件同步 Web、API 和共享依赖，并执行已登记的未完成迁移及结构补齐。停止应用后也可运行 `pnpm local:migrate` 单独初始化或升级。迁移执行记录在本地库，不自动重放历史数据迁移。
- 开发涉及数据库、依赖或配置时，交付要求统一遵守[本机测试环境同步维护](./development.md#本机测试环境同步维护)。
- 邮件全部捕获在本机；真实 AI、第三方登录、支付、厂商推送与 Host Agent 运维需要各自的独立配置或对应运行平台，不属于本地模拟通过即已完成的真实服务验收。默认不配置真实服务凭据，支付和外部推送保持关闭。

### 静态资源缓存

- Service Worker 资源缓存发布后在浏览器与 App 各验证：页面已被接管；普通网页按需缓存，安装版在允许完整预热的网络上空闲后检查 `light-note-assets-v1` 与离线代码命中。明确蜂窝、计费或手机网络未知时不启动后台预热，移动浏览器仅确认 Wi-Fi 时只预热核心组。网络变为计费时取消在途预热。再次发布后只保留两版文件。App 的分享入口与网络出错页行为不变。紧急停用时把 `public/light-note-sw.js` 的 `ASSET_CACHE_ENABLED` 改为 `false` 并发布网页，客户端下次打开页面即更新 Service Worker 并清空资源缓存，回退为 HTTP 缓存。
- 站点 Nginx 的 `/assets/` 必须覆盖图片、字体、JS、CSS 和 WASM 的长期 HTTP 缓存，配置入口为 [`scripts/nginx/static-assets-cache.conf`](../scripts/nginx/static-assets-cache.conf)。与既有同路径 `location` 合并或替换，不能重复声明；保留安全响应头继承。该目录只放内容哈希产物，禁止同地址覆盖不同内容。
- `/static-prewarm.json` 重新验证且缺失时返回 404，不回退 SPA HTML。它随构建生成并绑定当前入口；旧页面遇到新清单只停止预热，不触发刷新。公共图片的哈希副本和普通构建资源一起纳入现有当前版／上一版资源保留机制。
- 缓存配置修改属于部署操作，须有上线授权并通过 `nginx -t` 后生效。发布验收抽查图片与代码响应头、重复访问缓存命中、新版本 URL，以及已有页面的懒加载；仅本地代码检查不能证明生产缓存已生效。
- 预热逻辑改动运行 `pnpm --filter web exec node scripts/check-static-prewarm.mjs`，使用独立生产构建夹具检查持续操作、按任务中断、并发池补位与跨标签互斥、冷／热缓存吞吐及共享带宽竞争；以 1／2／4 并发分别对照，短续页只保留一个在途预热。可通过 `LIGHTNOTE_PREWARM_BASELINE_SOURCE` 指定旧版调度器源码，单独运行相同资源的吞吐基线，不能用它代替新版完整门禁。导航 p50/p95 增量不得超过 `max(100ms, 基线的 10%)`；普通续页不得超过 `max(200ms, 基线的 20%)`。单测覆盖续页一秒升级、重叠任务及错误释放、可见图片换源/离屏/移除、预览与庄园生命周期、网络限制、账号退出和清单版本不符。
- 构建输出 `.lightnote-prewarm-report.tsv` 供核对候选分组体积，实际请求由权限、端型素材、网络与场景选择有限清单。发布后无痕验收须取消 DevTools 的“停用缓存”，模拟持续点击、输入与滚动，再验证纸灵和庄园实际缓存命中；区分候选、读取字节、预热完成和命中证据，不沿用静置测试结果。前台性能回退时整体回退本次网页版本，无需更改后端或缓存协议。

### 笔记原图发布门禁

主站用 [managed-uploads.conf](../scripts/nginx/managed-uploads.conf) 把 `/uploads/` 转到鉴权入口，保留原有安全响应头。部署和回滚均保留该映射。涉及映射调整时先更新 API，再更新 Web 和代理，执行 `nginx -t` 后平滑重载。通过本人、管理员代看、匿名分享、撤销后拒绝以及旧链接核对有效性。

### 旧静态文件入口退役

主站用 [retired-legacy-files.conf](../scripts/nginx/retired-legacy-files.conf) 保持 `/files/` 和 `/api/files/` 关闭，并避免其他站点别名或根目录暴露原文件。部署和回滚保留原文件与代理拦截。复核旧地址返回 404，正常的上传、预览、分享和下载走现有鉴权入口。

## 变更级验证

按影响范围选择最小充分验证，不无差别运行所有命令。

| 变更 | 最低验证 |
| --- | --- |
| 文档 | 链接/锚点、敏感信息、`git diff --check` |
| Web 逻辑 | 受影响测试 + `pnpm typecheck` 或 `pnpm build:web` |
| 用户可见 UI | Web 最低验证 + 真实浏览器状态矩阵 |
| Server | 受影响测试或语法检查 |
| 共享协议 | 前后端契约测试 + 类型检查 |
| Schema | migration 审阅 + `pnpm --filter server check:schema` |
| AI Skills | `check:ai-model-access` + 协议/Registry/Handler 测试 |
| Android 原生 | Gradle 受影响任务 + 真机/模拟器流程 |
| 浏览器扩展 | Web 测试、类型检查、扩展构建与最终 ZIP 检查 |

轻笺 MCP 的首次调用用例见[工具选择回归](../apps/server/test-utils/mcpRoutingCases.json)。常规服务端测试校验工具契约及典型错选。调整工具名、说明、参数或动作范围时，可用已登录的 Codex CLI 运行 `pnpm --filter server test:mcp-routing`，按用例开启独立会话，检查首次调用的工具、参数和作用范围。评测读取当前注册表生成的完整目录，业务调用在本机记录后结束。默认模型为 `gpt-6.2-astra`，可用 `LIGHTNOTE_EVAL_MODEL` 指定要验证的模型。

用户可见 UI 的浏览器验收至少覆盖受影响端型、浅色/深色和关键状态。移动样式还需对照 `?renderProfile=mobile` 与 Debug App。结构测试、构建和截图像素不能替代交互与视觉验收。

## Schema 与 Worker 门禁

### 整版迁移预检与回退

从目标提交执行下列步骤。每次推送只在本机演练，线上写入在取得对应授权后执行。命令默认从仓库根目录运行，独立后端包在服务端目录直接运行 `node scripts/checkSchemaAssertions.js --release`。先确认目标环境、数据库与进程身份，记录版本和结果，日志不含连接串、密钥及用户原文。

| 顺序 | 操作与放行条件 |
| --- | --- |
| 1. 盘点 | 对照各端实际部署提交、待发版清单和迁移登记，逐项区分部署自动安装、显式执行、历史回填和知识内容。用目标代码运行 `pnpm --filter server check:schema` 识别缺口，按[待办计划迁移](#待办计划迁移)只读试算。缺少前置表时先列入计划，未解释的差异、冲突或失败不得带入切换。 |
| 2. 演练与备份 | 在保留旧数据的本机环境执行 `pnpm local:stop`、`pnpm local:start`、`pnpm local:check`，再用临时库验证空库安装、旧数据升级与重跑。线上先保存各端产物、进程配置、代理和知识原文，验证数据库备份可恢复。暂停相关入口、旧写入和消费，排空在途任务，核对备份截止点及其后的增量。 |
| 3. 结构与数据 | 先补基础表，再显式执行[书签创建回执](#书签创建回执)、分享恢复字段、周报及年报归档等手动迁移。按[拼音检索](#资源名称拼音检索)回填，按[待办计划迁移](#待办计划迁移)停写重验、执行、核对。部署脚本随后幂等安装[私聊](#社区私聊)、[会员](#永久会员)等结构。生产不运行本机初始化器，不将整目录 SQL 顺序重放。 |
| 4. 统一放行 | 目标环境运行 `pnpm --filter server check:release`。部署脚本在结构安装后、重启前执行同一只读门禁。要求 Schema 通过、六张表无未回填的拼音列、旧待办为零、分享密钥可在内存往返。空串是合法拼音值。另验历史改名后的检索、跨实例密钥一致性与旧链接兼容，不能仅凭空值计数和单进程试算放行。 |
| 5. 切换与复核 | 按[部署顺序](#部署顺序)切换同一提交，核对 API 健康、调度唯一、文档、书签图标、资源治理、导入、导出和浏览器推送各自的领取与终态。核实能力开关、支付范围、奖励生效日和年度开放时间。更新 Web 后按[帮助知识维护](#帮助知识维护)核对原链接与问答，再按[发布后检查](#发布后检查)逐项恢复流量。 |

**失败时先止写、记录已完成步骤和实际运行版本。** 结构操作可能已提交，先查列、索引、行数和迁移记录，再从首个未完成步骤重试可重入脚本。部署脚本可能已替换文件或停掉文档 Worker，即使尚未重启 API 也要核对磁盘产物和运行进程。未放行时不要启动混合版本或恢复调度。

**回退按数据兼容性决定。** 优先回退 Web 并保留兼容 API。必须回退后端时，先恢复必要的代理保护，再成套恢复兼容的 API 与 Worker；保留新增字段、归档和已入账流水。旧版不能识别新计划、撤回消息或订单凭证时，维持受影响入口关闭并向前修复。确需恢复数据须另获授权，先在隔离库验证备份及切换后的增量，核对订单、权益、提醒和任务去重后再开放。回退后用实际运行版本重新做健康和业务检查。

### 支付宝电脑网站支付

手机网站支付的签约与开关见[结算与发放](./support-packages.md#结算与发放)。先更新 API、Web 与 Android 安装包。验收账号在手机浏览器及新版 App 分别核对打开收银台、退出、切回、跨端续付、到账和重复通知。确认手机渠道关闭时电脑扫码与已配置的爱发电商品仍可用。若电脑已全量开放，启用手机开关也会面向全量账号。

部署先安装 [支付宝结算结构](../apps/server/migrations/20261207_support_alipay_checkouts.sql)，再执行 Schema 检查。验收仅在隔离环境使用沙箱商家和买家。正式应用启用前保持全量开关关闭，指定一个验收账号，核对普通账号无法创建订单。用验收账号在桌面商店扫一笔小额订单，按商户订单号对照实付金额、首次验签通知时间和唯一权益流水。仅有查单成功或公网地址返回成功不足以证明真实回调到账。验证关单、通知重放和对账后按授权开放。关闭正式入口后保留原应用的查单及通知配置，处理已发起订单。

### 爱发电订单继续付款

后端部署在 `check:schema` 前幂等安装恢复凭证摘要表，本机启动同步登记 [迁移](../apps/server/migrations/20261207_support_checkout_resume_tokens.sql)。先更新 API，再更新 Web。需要回滚页面时保留识别恢复凭证的核单逻辑，确保用户已打开的付款链接仍能匹配原订单。

### 永久会员

后端部署在 `check:schema` 前通过 `scripts/ensureMembershipSchema.js` 幂等安装 [会员与每日权益用量表](../apps/server/migrations/20261208_lifetime_membership.sql)及成长偏好的奖励时区字段，本机启动复用同一安装逻辑。先更新 API，再更新 Web。会员购买没有单独名单，开放范围跟随支付渠道。先用支付宝验收账号真实购买一次，核对支付回调、订单状态和会员发放记录，再设 `SUPPORT_ALIPAY_PRODUCTION_ENABLED=true` 并重启 API，让所有账号可在电脑上购买，资源商店套餐与赞助的支付宝同时全量开放。爱发电购买需在 `SUPPORT_PACKAGES_AFDIAN_PRODUCTS` 绑定同价的会员商品 `support-packages-v5/lifetime-member`，结算和发放开启时对全部登录账号生效。回滚时保留会员表与已入账记录。

同一安装入口补齐[气泡穿戴表](../apps/server/migrations/20261228_chat_bubble_selection.sql)和[聊天气泡字段](../apps/server/migrations/20261210_membership_chat_bubble.sql)。前后端就绪后核对未持有的装扮只能预览、成就气泡独立穿戴、会员启用或恢复默认后公共聊天室和私聊中的其他用户可见，以及原有会员默认气泡的兼容性。回滚时保留当前装扮选择。

同一入口幂等安装[待办提取会员结算索引](../apps/server/migrations/20261215_todo_member_recovery.sql)，无需改写历史记录。启动回收 Worker 前确认 `check:schema` 通过，回滚时可保留索引。

同一入口还安装[书签自动检测字段](../apps/server/migrations/20261224_membership_auto_check.sql)，再依次安装[会员自动服务表和开关](../apps/server/migrations/20261230_membership_services.sql)、[历史整理批次、队列与计次来源](../apps/server/migrations/20261230_membership_history.sql)和[自动整理共用上限](../apps/server/migrations/20261230_membership_budget.sql)。核对旧账号授权剩余为零。回滚额度逻辑前先停止自动整理派发并核对在途预占，防止旧结算器遗漏授权账本。升级前停止旧资源治理 Worker，不能与新 Worker 混跑。核对老会员按原值拆分检测和存档，新会员两项初始关闭，自动标签仅在授权后开启。该功能依赖[书签失效检查原因](#书签失效检查原因)的字段，两者一起安装后再更新 API 与资源治理 Worker，最后更新 Web。发布后用会员验收账号核对第一遍进度、书签标记和关闭后停止检测。回滚时保留新增字段，先停新 Worker。旧版无法表达分项授权，恢复旧 Worker 前须核对并保护用户已关闭的服务。旧 Worker 无法识别历史批次和等待次数的任务，须先隔离这些任务。未完成隔离时保持旧 Worker 停止。

### 社区私聊

发布后端时，`scripts/ensureCommunityDirectSchema.js` 在 `check:schema` 前按 `20261204_community_direct_messages.sql`、`20261207_community_direct_conversation_preferences.sql`、`20261207_community_direct_stickers.sql` 和 `20261207_community_direct_message_actions.sql` 安装会话、消息、附件关联、会话偏好、贴图、回复及个人删除记录。先更新 API，再更新 Web。本机 `local:start` 登记同一组迁移。回滚页面时保留新版 API 和私聊数据结构，维持已删除消息的可见性和表情源对象的保留规则。

聊天室和私聊的逐条发送由同一入口安装 [消息批次迁移](../apps/server/migrations/20261207_community_chat_message_batches.sql)，`check:schema` 校验两表的批次字段及索引。Web 更新前完成 API 与文件预览 Worker 更新，验证两类会话的混合附件批次、单条回复与删除、通用预览和私聊附件可见范围。回滚页面时保留已写入的独立消息和关联。

同一入口执行[私聊撤回迁移](../apps/server/migrations/20261215_community_direct_recall.sql)，为已有消息补充可空的撤回时间和会话内撤回索引。发布前验证双端撤回提示、撤回后的未读数和附件访问权限。回滚时保留撤回字段及过滤逻辑，防止旧版 API 再次返回已撤回内容。

同一入口还执行[私信删除增量迁移](../apps/server/migrations/20261222_community_direct_deletion_sync.sql)，按本人和删除时间建索引，旧删除记录保留空时间。先升级 API，再发布 Web。同账号两端打开不同页，删除一条早期私信后，另一端应隐藏原文并清除引用，对方仍能查看。回滚可保留新增列和索引。

### 待办提醒暂停

`20261113_todo_reminder_pauses.sql` 仅安装恢复期限表。待办工作区 Schema 安装入口在重启 API 前执行该迁移，`local:start` 同步登记并执行，`check:schema` 校验表与时间列。回滚时保留期限表，仍有效的暂停或积压须继续由支持暂停的版本处理。

### 标签名称完整 Unicode

执行 [标签名称字符集迁移](../apps/server/migrations/20261129_tag_name_utf8mb4.sql) 前，在目标库按迁移注释只读核对新排序规则下的活跃标签重名。预检有冲突时停止，保留现有标签及关联。获授权后安排维护窗口执行迁移，完成 `check:schema` 再更新 API 与 Web。本机 `local:start` 同步执行迁移。应用代码回滚时保留新字符集，以便继续读取已保存的标签。

### 书签创建回执

快速保存、浏览器扩展和 MCP 共用该表。切换 API 前暂停相关写入并排空旧请求，显式执行[书签创建回执迁移](../apps/server/migrations/20261216_bookmark_create_receipts.sql)，运行 `pnpm --filter server check:schema`。旧书签不回填指纹，禁止从现有标题或网址推测原请求。切换后按[书签创建规则](./architecture.md#书签创建与重试)验证同号重发、同号改参、书签移入回收站及原有公开副本保存。回退时保留回执，禁止新旧写入逻辑并行。旧 API 不识别新回执和账号内编号时保持对应写入口关闭，先向前修复。

### 书签多级标签

上线前先执行 [书签标签层级迁移](../apps/server/migrations/20261203_bookmark_tag_hierarchy.sql)，再运行 `pnpm --filter server check:schema`，通过后更新 API 和 Web。迁移保留历史标签及其资源关系，历史标签仍位于顶层。本机启动自动应用同一迁移。回滚时保留层级字段与既有数据，旧 API 使用原来的账号级名称查找，因此出现嵌套同名标签后需回滚到支持同级唯一性的版本。

### 书签失效检查原因

依次执行 [检查原因迁移](../apps/server/migrations/20261223_bookmark_health_reasons.sql) 和 `pnpm --filter server check:schema`，更新 API 与资源治理 Worker 后再更新 Web。该迁移同时加入“跳到别处”需要的新网址、新标题、不用换和被换掉的网址四列，不处理历史结果，旧书签下次检测时才会标出。启动时的结构检查只补齐新增列；把历史 5xx 结果由正常改为无法判断只在迁移中完成，不能省略。迁移可重复执行，不改用户的“标记正常”。本机启动自动应用同一迁移，回滚应用时保留新增列。

发布后用包含本机地址、不存在的网页和不存在的域名的隔离账号检测一次，核对各项数量之和等于已检测数，且疑似失效和无法判断每条都有原因。再放一个会跳到别的网站的书签，试一次换成新网址和撤销。已满 3 天的历史“域名查不到”会由 Worker 自动复查，疑似失效数量随之增加属于预期。

### 更新日志产品版本

发布读取或编辑产品版本的 API 前，显式执行 `apps/server/migrations/20261105_update_logs_product_version.sql`，再通过 `check:schema`；先更新 API，再发布 Web。迁移增加可空版本列，只给日期和标题同时匹配的已发布知识庄园里程碑补记 `1.0.0`，不改正文、日期或更新时间。目标重名、标题变化或已有其他版本时停止复核，不能猜选或覆盖；已有历史数据的环境需核对迁移输出的里程碑数与版本数均为 1。回滚应用保留该加法列与已补记版本。

### 待办计划迁移

首次发布统一编辑器前，使用目标版本的[迁移工具](../apps/server/scripts/upgradeLegacyTodoPlans.js)。以下命令以仓库根目录为基准，在服务端目录执行时省略 `apps/server/`。生产 API 和部署脚本均不自动写入迁移数据。

1. 确认计划、回收站与游客示例结构已就绪。执行 `node apps/server/scripts/upgradeLegacyTodoPlans.js` 只读预检，覆盖未注销账号的所有旧实例，包括已完成与已删除记录。存在可执行的重复任务、未结提醒、计划冲突或游客指纹不符时停止核对，禁止跳过校验。
2. 取得本次线上迁移授权，备份并暂停旧端写入、旧提醒调度和游客滚动。再次预检，确认 `eligible` 等于 `scanned` 且无阻塞，再执行 `node apps/server/scripts/upgradeLegacyTodoPlans.js --apply`。同一事务锁定重验、原位升级并同步游客维护指纹，失败整批回滚。已完成及不可恢复的重复记录按历史实例归档，不生成后续任务，不补发旧提醒。
3. 执行 `node apps/server/scripts/upgradeLegacyTodoPlans.js --check`，要求剩余旧实例为零。部署脚本在重启前执行同一只读检查。先更新 API 再更新 Web，核对单任务编辑、原 ID 与关联、完成和恢复、系列作用范围、提醒投递和游客次日滚动。
4. 回滚应用须保留新版计划和历史记录，使用能读写新版的版本。若需数据回退，在恢复写入前按备份核验恢复，不能全表反改版本号。

本机 `local:start` 在保留存量数据的初始化流程中执行并登记迁移，`local:check` 复核零残留。

### 新用户来源调查

部署前显式运行 `pnpm --filter server configure:signup-source-survey --install-schema` 安装 `20261028_signup_source_survey.sql`，通过 `check:schema` 后部署支持不限名额契约的 API、Web 和推送 Worker；后端部署脚本在 Schema 门禁前调用相同的结构安装入口。安装只加结构，不修改表单、不设注册边界，也不发送邀请；启动路径只检查结构。

使用 `pnpm --filter server configure:signup-source-survey --form-id=<原调查表单ID>` 只读预览，确认原每人奖励、名额和说明后，获授权加 `--apply` 启用。启用在同一事务取消原表单名额及说明中的对应“前 N 名”措辞，并固定下一完整秒为新用户注册边界；原表单 ID、链接、题目、历史答案、已发积分与收据保持不变。只有已收集中的账号奖励表单或确因名额耗尽自动暂停的表单可启用，人工暂停与已结束表单拒绝。重复执行保留原边界和进度；不能删除状态表来重新启用。此数据调整须有对应授权，不混入结构安装或启动流程。

调度随 API 启动，仅生产运行环境消费；缺结构或未显式启用时不扫描账号。验证覆盖存量账号排除、满 24 小时边界、同秒分页、邮箱／GitHub 共用口径、并发及失败回滚、重启／通知删除去重、历史奖励保留、超过旧名额继续奖励，以及浏览器／华为／原生同步通道排除。暂停自动邀请可设置 `SIGNUP_SOURCE_SURVEY_ENABLED=false`，保留已存边界、进度、答案和奖励。回滚到不识别不限名额契约的版本前须暂停原调查表单，不能将名额改回旧值或清理积分收据。

### 庄园 V8 切换

1. 正式环境须单独授权存档迁移。先进入庄园维护，暂停旧版庄园服务及相关任务的读写，备份并验证可恢复的 `knowledge_manors`。维护模式仍允许收竿，需确保旧进程已退出。在与目标库匹配的新版后端目录执行 `node scripts/migrateManorV8.js --check`，核对待迁数量、补水、提前成熟数量和快照指纹。
2. 经授权执行 `node scripts/migrateManorV8.js --apply=<fingerprint>`。脚本锁定维护状态，检查快照和地块，整批提交前逐条回读。快照变化后必须重新核对。异常时整批回滚，禁止跳过异常存档。已切换的存档不会重复补水。
3. 再次预检应为 `pending: 0`。启用庄园时发布检查拒绝不匹配的存档。验证新版 API、Worker 与 Web 版本一致，确认积分余额、旧收据重放、成熟地块和补水后再开放。开放前如需回退，保持停写，恢复备份及旧服务。已有新操作后禁止直接覆盖存档。
4. 本机测试环境由启动流程在 API 启动前自动升级。转换规则见[庄园架构](./architecture.md#成长积分与支持)，收益见[作物与收益](./points-earning.md#v8-作物与收益)。

### 其他领域门禁

先确认[高风险操作审计](../apps/server/migrations/20260809_admin_operation_audit.sql)可用，再依次执行[能力入口修订](../apps/server/migrations/20261216_ai_capability_controls.sql)和[帮助问答日汇总](../apps/server/migrations/20261216_ai_help_daily.sql)，运行 `pnpm --filter server check:schema`。确认能力初始修订 1 为空限制，保留所有后续修订。无需安装通用助手的任务、上下文或试点表。已有库保留历史数据，禁止删表、清账或重置修订。

切换前运行 `pnpm --filter server check:release`，只读核对 `ai_executions` 中超出[当前结算版本](../apps/server/util/aiExecution/policy.js)的记录。发现仍在运行、待结或仍有关联预留的执行时停止切换，用原兼容版本核账，不得重放或交给低版本回收器。历史已结记录保留原版本。

知识效果从新 API 开始采集，不回填历史提问。用合成问题试查确认只命中公开帮助且汇总不变。回退旧 API 时保留日汇总表，停止新增统计。MCP 质量页复用保留的调用日志，无须补录。

[能力入口限制](./ai-skills.md#能力管理与审计)由页面专项 AI 和外部 MCP 共用。先全量切换 API 与 Worker，复核目录、实际调用、回执与审计，再切换 Web 和开放管理变更。停用共用新增时，隔离验证草稿服务，复测 MCP 直接新增和按计划新建均被拒绝，手动新增与既有计划编辑仍正常。模拟策略不可用，验证目录、本人权限、非待办工具和受控操作的隔离。直接新增和保存计划时中途撤权必须回滚。回退前暂停管理变更，隔离不能执行当前限制的旧实例，保留原有回执和修订，禁止重跑初始化来恢复能力。

切换 AI 额度分账前先暂停使用额度的 API 和 Worker 新任务，核对在途预留与待结执行。服务端与 Worker 同批更新，按[额度快照口径](./ai-skills.md#execution-与计费)验证并发预留、退款和汇总。无需改表或回填旧单。回退应用时保留兼容 `ai-quota-v2` 的结算和修正代码，旧程序会把余额部分再次从日计数中扣减。异常时暂停新调用并按原单核对，不直接改余额。

一次性 AI 等级赠礼依赖 `20261106_ai_level_gifts.sql` 与 `20261106_ai_gift_risk_facts.sql` 的加法结构；先完成结构安装与 `check:schema`，再更新 API 和使用统一 Execution 的 Worker。结构安装不发赠礼、不清零余额；显式补发与关闭日额度仍按 [一次性等级赠礼与校准](./ai-skills.md#一次性等级赠礼与校准) 核对资格、逐档账本和差异，不能把进程启动视为补发完成。

知识庄园开放前，显式运行 `pnpm --filter server migrate:knowledge-manor` 安装 `20261024_knowledge_manor.sql` 的存档与幂等操作表，不回填账号或调整资产。部署脚本仅在本轮已授权且显式设置 `LIGHTNOTE_APPLY_KNOWLEDGE_MANOR_MIGRATION=1` 时执行此迁移。`KNOWLEDGE_MANOR_ENABLED` 默认关闭，是部署总开关；开启后由 `KNOWLEDGE_MANOR_AUDIENCE` 决定开放范围，默认 `internal`（Root 与 test 账号），`all` 为全部登录账号，游客与管理员代管始终不开放；启动与 Schema 门禁均检查契约。公开开放分两段：先以 `internal` 部署 API 与 Web，用 test 账号在生产完成新手、种植、垂钓、出售与积分流水核对，确认普通账号仍不可见；再改为 `all` 并重启 API，用普通账号复核。开放获准上线时执行 `node scripts/seedKnowledgeManorKnowledge.js` 同步帮助与 AI 知识条目，随 API 重启刷新检索缓存。收回开放只需改回 `internal` 并重启，保留存档与积分。API 和 Web 必须携带同一庄园规则版本，发布前验证与主站积分并发、失败回滚、断网重试、钓鱼刷新恢复及账号隔离；MySQL 5.7 兼容门禁不能用本地 MySQL 8 的结果替代。回退先关闭开关，保留新增表、操作收据与已结算积分，不逆向回收用户资产。

庄园后台启用前显式运行 `pnpm --filter server migrate:knowledge-manor-admin`，增加操作摘要列、查询索引和运行状态表，不回填历史类型或调整玩家资产。部署脚本只在已授权且设置 `LIGHTNOTE_APPLY_KNOWLEDGE_MANOR_ADMIN_MIGRATION=1` 时安装；`--check` 只读验证，启动路径不执行安装。API 与后台验证通过后，再显式运行 `pnpm --filter server migrate:knowledge-manor-admin --start-observation` 登记统计覆盖边界；结构安装本身不证明新采集已经运行。验证维护切换与新操作并发、已有收据恢复、已有钓鱼结算、审计失败回滚及普通账号的独立限流。回退保留摘要、收据和审计；不识别维护模式的旧 API 必须配合关闭部署开关，已产生 v3 存档时不能直接回退到不识别 v3 的规则版本。

庄园晚间提醒复用现有通知来源键与推送任务到期列，不新增迁移。涉及该功能的发布须先更新推送 Worker 的账号日历截止与发送前复核，再更新 API 生产者，最后发布 Web；旧 App 前台通知同步须保留庄园类型的排除，站内历史仍可读取。回退前核对新类型及未发任务的兼容，不能让旧 Worker 或旧前台同步按通用 24 小时窗口补发已失效的庄园提醒。

邮箱健康检查启用前显式运行 `pnpm --filter server migrate:account-email-health`，安装 `20261023_account_email_health.sql` 的月度续跑与独立通知去重表，并补齐邮件收件地址查询索引，再通过 `check:schema`。迁移不扫描或修改历史账号，不回填邮箱验证状态。调度随 API 启动，仅生产运行环境消费；结构缺失时跳过新调度，不影响注册登录。API 与前端需同步保留专用更换邮箱协议；回滚保留去重事实，不能恢复个人资料直接修改邮箱。验证码与近期 GitHub 身份证明仅存短时 Redis，不能记录到日志或跨用途复用。

站内公开资源启用前显式运行 `pnpm --filter server migrate:public-resources-schema`，安装加法迁移 `20261021_public_resources.sql`（包括副本来源表），通过 `check:schema` 与 MySQL 5.7 事务门禁，再部署同版本 API 和前端。帮助内容通过独立 `20261021_public_resources_help.sql` 幂等更新。`PUBLIC_RESOURCES_ENABLED`、`PUBLIC_RESOURCES_SUBMISSIONS_ENABLED`、`PUBLIC_RESOURCES_AI_ENABLED` 均默认关闭；首期即使开放资源与投稿，也保持 AI 预审关闭，用户显示“提交审核”，Root 终审、通知及失效任务收尾继续运行。AI 预算由 `PUBLIC_RESOURCES_AI_DAILY_BUDGET_TOKENS` 控制，关闭 Kernel 同时降级入口文案。新表缺失仅关闭新域，不能影响个人搜索和原资源删除。

首次启用公开管理收藏人数时，确认公开资源表就绪，暂停公开资源写入并等在途请求完成。运行 `pnpm --filter server backfill:public-resource-saves` 只读核对来源数、无法匹配数和待补数。获得目标环境数据补齐授权后，加 `--apply` 仅写入能核实作者、已通过版本和副本编号的历史事件。重跑只读检查，确认 `missing=0`，再开放新版写入。脚本按保存者和发布对象去重，不补发通知。本地测试环境启动时自动执行一次。

本域审核与站内通知消费者随 API 启动，沿用 production-only 策略，与旧广场开关独立。回退优先关闭入口、投稿与 AI，保留新增表、撤回／治理、原稿删除同步及队列降级能力；不能只回滚 UI 后继续暴露公开内容。观察待审及过期任务、预审失败原因、人工处理记录、预算账本、API 搜索耗时和撤回后的拒绝读取；只记录数量、耗时与稳定错误码，不记录关键词、完整网址、正文或模型原文。发布前完成 PC／移动、主题、中英文、三档桌面密度和共享移动渲染验收；真实 Provider 质量验收遵守下文授权边界。

资料转表格已下架，代码与 `TOOLBOX_EXTRACTION_ENABLED` 开关均已删除；`20261012_extraction_workbench.sql` 建立的表保留并继续受 Schema 断言覆盖，删表须另行授权。

社区纯文本自动审核开放前，显式运行社区 Schema 迁移入口安装 `20261008_community_ai_review.sql`，再通过 `check:schema`。`COMMUNITY_AI_REVIEW_ENABLED` 默认关闭，平台日预算由 `COMMUNITY_AI_REVIEW_DAILY_BUDGET_TOKENS` 控制。独立审核调度随 API 启动，沿用 production-only 策略；关闭 AI 审核后保持新版本调度运行，将已排队或过期任务交人工。回滚旧版本前先关闭开关并确认无 pending/processing 审核任务，保留新增表及账本，避免无消费者任务滞留。

广场 HTML 图文帖首次发布前运行 `pnpm --filter server migrate:community-feed-schema` 安装 `20261216_community_html_posts.sql`，通过 `check:schema` 后先更新全部 API，再更新 Web。回退 Web 时保留表和新版 API，避免旧版编辑器覆盖 HTML 修订。验收 Root 发布、普通账号只读预览、替换修订和撤回后的访问限制。

广场评论资源发布前运行 `pnpm --filter server migrate:community-feed-schema` 安装 `20261124_community_comment_resources.sql`，通过 `check:schema` 后先更新全部 API，再更新 Web。迁移只新增关联表。回退 Web 时保留表和新版 API，已发布的纯资源评论仍需支持读取。

广场图片按单文件协议读取与上传。`20261030_community_image_previews.sql` 的加法字段保留为历史派生对象的回收登记，清理器仍须同时回收已登记的原件和旧派生对象；停用派生功能时不删除字段或批量清空历史记录。发布验证正文与 Viewer 读取同一文件、旧 `variant=preview` 链接兼容、修订权限与历史双对象清理。

智能体接入开放前，经授权执行 `apps/server/migrations/20261129_agent_access_grants.sql`、`apps/server/migrations/20261129_agent_folder_creations.sql`、`apps/server/migrations/20261130_agent_todo_trash.sql`、`apps/server/migrations/20261130_web_todo_trash.sql` 和 `apps/server/migrations/20261130_agent_permanent_grants.sql`，通过 `check:schema` 后先更新 API 再更新 Web。本机 `local:start` 同步执行这些迁移。待办迁移只为新回收操作增加可空标识和索引，既有实例按当前状态保留。永久授权迁移允许用空值表示有效至撤销，保留现有授权的到期时间。注销清理随账号移除授权、文件夹创建记录和待办。

授权备注上线前执行加法迁移 `apps/server/migrations/20261130_agent_grant_display_name.sql` 并通过 `check:schema`。旧记录继续显示默认名称；备注仅供站内授权管理，修改时保留原授权码、令牌和截止时间，回滚保留备注列。

自动与手动接入共用令牌的版本须先执行 `apps/server/migrations/20261130_agent_reusable_setup.sql` 并通过 `check:schema`，再更新 API 和 Web。本机启动同步升级。迁移仅将旧接入码摘要列改为可空，保留原码、令牌和期限。回退时保留列结构，已签发的新永久授权继续由识别空接入码摘要的 API 提供服务。

普通/托管上传的对象发布与回收保护、历史文件两阶段改名启用前，显式应用 `apps/server/migrations/20260925_cloud_file_rename_staging.sql` 与 `apps/server/migrations/20260925_cloud_legacy_object_lifecycle.sql` 并通过 `check:schema`，再部署 API 与文档 Worker。迁移只新增生命周期与暂存清理账本，不回填文件、不在请求或启动路径建表；回滚 API 时保留表与能够消费剩余暂存记录的清理 Worker。普通名称上传不得重新允许路径式文件名，否则随机副本清理的独占命名空间前提不成立。 所有 API 实例切换到随机上传地址后才能启用旧对象清理 Worker；回滚须保留随机地址签发与确认兼容层，不能恢复向已退休的名称地址签发上传链接。生命周期表中的退休标记与旧客户端名称映射不得作为临时日志清空，随账号注销清理。

上传冻结发布复用上述生命周期表，API 与文档 Worker 必须保留 `published/` 副本、冻结标记及原上传键的幂等映射。上线前验证同一签名重复 PUT 只改变暂存对象、容量按正式副本核算、旧客户端确认与回滚后清理；存量已入库对象不在启动时改写。回滚不能恢复将客户端可写对象直接入库的确认实现，也不能清空冻结标记后重新复制覆盖已发布对象。

周报、年报的实时统计和通知任务都读取归档表和历史卡片记录。更新 API 或 Worker 前，先执行 [周报归档迁移](../apps/server/migrations/20261211_weekly_report_archives.sql) 和 [年报归档迁移](../apps/server/migrations/20261215_annual_report_archives.sql)，再执行[周报旧卡片迁移](../apps/server/migrations/20261222_weekly_report_previous_cards.sql)。新表只记录重建时保留的旧文件，无需回填。回滚保留该表。通过 `check:schema`，同步现有的[周报帮助文章](../apps/server/migrations/20261211_weekly_report_archive_help.sql) 和[年报帮助文章](../apps/server/scripts/seedAnnualReportKnowledge.js)。回滚应用时保留已保存的笔记、卡片和归档记录。

2026 年报的[入口解除脚本](../scripts/lib/release-annual-report-hold.sh)随 API 部署执行。健康检查通过后，仅对内容校验一致的临时配置备份并解除屏蔽，验证站点响应已由 API 接管。临时配置已不存在时也要通过匿名探针核验，确认没有屏蔽响应头且状态数据符合预期，无需重载。切换失败时脚本尝试还原代理配置并中止发布，不会回退已启动的 API。核对年报入口和通知调度两项状态，回滚到旧开放规则前先恢复代理屏蔽。

笔记分享跨设备复制上线前先应用 `apps/server/migrations/20261210_note_share_owner_copy.sql` 并验证 Schema。所有 API 实例须使用相同且稳定的恢复密钥，优先 `NOTE_SHARE_RECOVERY_SECRET`，其次 `AI_QUOTA_HASH_SECRET` 或 `SESSION_SECRET`（至少 32 字符）。有效链接到期前保留原密钥配置。回滚应用可保留新增的可空列。

云空间 5–10 GiB 分片上传启用前，显式应用 `apps/server/migrations/20261102_cloud_multipart_uploads.sql` 并验证 Schema，再更新 API 与文档 Worker，最后更新 Web。缺表时只关闭大文件能力，普通直传不依赖它；不在请求或启动时自动建表。分片对象由服务端合并到独占最终地址，不能向网页签发整对象 PUT。上线验证完整大文件、失败分片重试、合并响应丢失、容量不足后仅重试保存、取消与保存并发、退出和失联回收，并回归小文件与 5 GiB 边界。回滚 Web/API 时保留会话表及可终止遗留分片的清理 Worker；不能只删会话表，或用 DeleteObject 代替 AbortMultipartUpload。

搜索时间续页索引通过加法迁移 `apps/server/migrations/20260925_search_seek_indexes.sql` 显式安装，并通过 `check:schema` 核验完整列顺序及非前缀索引。迁移保留既有报表、置顶索引，不回填业务数据；应用不在启动时执行 DDL，回滚 API 可以保留新索引。线上执行仍需迁移授权，建索引的磁盘、写入负载和短暂元数据锁须纳入发布窗口。

账号密码状态版本部署前须显式应用 `apps/server/migrations/20260924_login_password_state.sql`，再运行 Schema 门禁；该迁移只补列，历史密码及未知状态保留，不做批量密码回填。业务入口不在运行时自动执行此迁移。

工坊翻译启用前显式应用 `apps/server/migrations/20260924_toolbox_translation.sql`，并通过 `check:schema`。正文快照表兼容 MySQL 5.7；启动不自动迁移，回滚代码可保留表，清理 Worker 与账号注销路径必须同步发布。

AI 管理员入参摘要启用前显式应用加法迁移 `apps/server/migrations/20260923_ai_execution_input_diagnostics.sql`，再通过 `check:schema`。历史记录不回填，应用启动不自动补字段；回滚代码可保留新增列。

云文件置顶启用前需显式应用加法迁移 `apps/server/migrations/20260922_file_pin.sql`，再通过 `check:schema`；应用启动不自动建表。回滚 API 可保留新增字段与索引，文件原件和预览 Worker 不受影响。

API 日志的最低耗时筛选依赖 `20261027_api_log_duration_index.sql`。发布前须取得该加法索引迁移授权，显式运行 `pnpm --filter server migrate:api-log-duration-index`，再通过 Schema 门禁；应用启动不建索引。迁移只添加覆盖索引，不修改历史日志，要求在线 DDL；不能在线执行时失败关闭，不回退锁表复制。回滚代码可保留该索引。

API 日志按 IP 统计与清理依赖 `20261030_api_log_ip_index.sql`，发布要求同上：取得授权后显式运行 `pnpm --filter server migrate:api-log-ip-index` 并通过 Schema 门禁。未加索引前分批清理仍会逐批全表扫描，不能把清理功能当作已优化。

MCP 调用查询发布前经授权显式应用 [API 日志路由索引迁移](../apps/server/migrations/20261203_api_log_mcp_route_index.sql)，通过 `check:schema` 再更新 API。本机启动同步应用迁移。建索引使用在线 DDL，元数据锁等待超时则停止。安排发布窗口时核对磁盘和日志写入负载，回滚应用时可保留索引。

所有后端发布在目标环境重启前运行：

```bash
pnpm --filter server check:schema
```

已获当前任务远程只读授权的 Schema 检查可使用[数据库只读模式](./development.md#数据库环境隔离)，不需要开启远程写入。

任何断言输出都表示未就绪；先处理明确获授权的 migration，再重新检查。发布授权不自动扩展为未说明的线上数据迁移、批量修复或破坏性操作。

待办工作区通过 `node scripts/ensureTodoWorkspaceSchema.js` 显式应用幂等结构迁移；后端发布脚本在 Schema 断言前执行，应用启动不自动建表。帮助正文迁移独立执行，不混入结构门禁。

异步健康归档使用加法迁移 `20261015_admin_async_job_archives.sql`，部署脚本通过 `scripts/ensureAdminAsyncJobArchiveSchema.js` 在 Schema 门禁前幂等安装。安装结构不归档历史任务；历史归档须单独授权并通过 `scripts/archiveHistoricalAsyncJobs.js` 的快照数量与摘要核验。

按变更选择额外门禁：

| 范围 | 检查 |
| --- | --- |
| AI 文档、OCR、文件预览 | `check:ocr`、`check:file-previews`；托管图片另执行 `check:image-previews` |
| 书签图标 | `check:bookmark-icons` |
| 动态网页识别与快照 | `check:web-renderer` |
| 资源治理 | `check:resource-governance` |
| 模块化 AI | `check:ai-model-access` |

XLS 工作表预览随文件功能的加法迁移登记新产物策略。更新 API 和文档 Worker 前，按发布流程执行已授权的文件功能迁移及 Schema 断言；历史原件和已生成的 PDF 预览无需回填。

视频封面与图片预览共用 `check:image-previews` 门禁，运行环境需同时具备 ImageMagick、FFmpeg 和 FFprobe（后两者可分别通过 `VIDEO_PREVIEW_FFMPEG_BIN`、`VIDEO_PREVIEW_FFPROBE_BIN` 指定）。抽帧子进程只读取受控临时文件，不继承业务凭据；源大小、像素数、线程、单次内存分配、输出大小与耗时边界由 `util/imagePreview/videoCover.js` 维护。视频通道每个文档 Worker 同时处理一个任务，与图片消费独立。首次启用前停止不识别 `video-card` 的旧 Worker，再更新 API/Worker；禁止混跑。回滚到旧 Worker 前须暂停预览生成，避免其误消费视频任务；保留资产、产物和清理账本。此能力复用现有表及预览元数据列，不需要新增迁移。

浏览器推送需先经授权应用 `apps/server/migrations/20260908_browser_push.sql`，再运行 `pnpm --filter server check:browser-push` 验证 Schema 与 VAPID 配置。API 与 `browserPushWorker.js` 使用同一持久 VAPID 密钥和站点 Origin；默认服务开关关闭，启动本地预览及部署脚本均纳入该 Worker。密钥不由部署过程临时生成，服务开关关闭不影响站内通知。推送凭据不进入日志，测试应区分厂商受理、设备展示及点击定位，不能用模拟推送替代真实网络与设备验收。

华为 App 通知推送复用同一 Worker 与订阅/任务表；启用前给 API 和 Worker 配置 `HUAWEI_PUSH_*`，应用密钥仅保存在服务端，`HUAWEI_PUSH_APPROVED_CATEGORIES` 只能填写控制台实际获批的类型，未获批消息显式归入 MARKETING 并受频控；运行 `check:browser-push` 检查共同运行条件。仅发布服务端不会开启手机接收，须配套显式华为 APK 与 Web；实际待办来源、前后台、点击、退出/换号及失效恢复须真机验收。关闭华为开关保留站内及前台同步；队列只由生产环境消费，不能启动本地 Worker 验证线上发送。正式候选包必须使用正式包名的 AGC Android 应用和正式签名，逐项核对 SDK 披露、隐私版本与 APK 实际权限；详见 [Android 推送说明](../apps/android/README.md#华为通知正式候选包)。

### 华为安装协议与历史连接

安装协议默认关闭。先经授权运行 `pnpm --filter server migrate:huawei-push-installations --apply` 安装增量结构；不加 `--apply` 只检查结构，不回填、回收或重发历史数据。显式开启 API、Worker 的 `HUAWEI_PUSH_INSTALLATION_V2_ENABLED=true` 前，必须通过该命令的只读断言、`check:schema` 和 `check:browser-push`，并配套新版 Web、包含新版政策与原生桥的同签名 APK；启动和 Worker 不执行 DDL。范围标识、旧客户端限制与兼容环境降级见 [Android 说明](../apps/android/README.md#华为通知正式候选包)。

旧数据没有可信设备标识，不能按机型、最近注册时间、无回执或受理成功批量合并。首次迁移需经账号实际设备情况和当前 Token/绑定证据确认保留项，再运行 `pnpm --filter server cleanup:huawei-push-bindings --user-id=账号ID --keep-id=确认保留的绑定ID`；多个保留项重复 `--keep-id`。默认只输出数量、脱敏引用和状态指纹。线上执行另需数据修复授权，使用相同参数加 `--apply --expected=预览指纹`；账号及候选行加锁、状态变化即中止，只退休未保留的旧协议华为绑定并取消未发任务，浏览器与新版设备不动。原始旧 Token 清除，哈希清理标记长期保留，GC 与停用新协议均不得使其复活。已经受理的消息不能保证即时撤回。

已明确确认某账号只有一台手机并授权清理时，可将待清理旧绑定的 ID、世代、端点摘要与数据库时间保存为服务器私有计划，用 `cleanup:huawei-push-bindings --single-device-plan=/绝对私有路径` 只读核验。只有该账号恰好一个当前安装在计划之后重新注册，且对应绑定已激活，才按计划退休旧绑定、清除原始 Token 并取消未发任务；新增未批准绑定或世代变化时中止，不按时间或机型选保留项。加 `--apply --watch --receipt=/绝对私有回执路径` 可有限等待当前手机上线后自动执行，完成即退出；多个当前设备、尚未激活或尚未刷新时继续等待。此入口只执行已授权的单设备历史迁移，不成为普通账号的自动删设备策略。范围标识降级仍可确认本次安装，但不证明跨重装身份。计划、原始行备份与执行回执保存在服务器受保护目录，不进入 Git。

首次发布须用目标正式签名、真实华为配置验证覆盖升级、同设备连续卸载重装、Token 变化、另一台设备保留、退出/切号、关闭权限与恢复、响应丢失和锁屏/划掉 App 的实际通知及验签回执。没有范围标识的兼容层须单独记录降级事实；模拟桥和临时客户端配置构建不能替代真机。启用后不回退到忽略安装世代或清理标记的旧注册实现；需要暂停时关闭华为推送开关并保留新结构、协议门禁和退休标记，修复后向前发布。

### 华为送达回执

发布含回执的后端前，执行 `pnpm --filter server migrate:huawei-push-delivery` 幂等安装 `20261022_huawei_push_delivery.sql` 的两张诊断表，再运行 `check:schema` 与 `check:browser-push`。部署脚本在 Schema 门禁前执行同一入口；应用和 Worker 启动不执行 DDL。只新增结构，不重发或回填历史消息，旧任务保留期与账号注销通过外键级联清理诊断记录。回滚代码可保留新表。

在正式 Android 应用的 AGC 推送配置中选择应用回执，配置 HTTPS 地址 `/api/notification/huawei/receipt`，优先 V2。将同一回调用户名与新版本 Base64 密钥仅配置到 API、Worker 的服务端环境：`HUAWEI_PUSH_RECEIPTS_ENABLED=true`、`HUAWEI_PUSH_RECEIPT_USERNAME`、`HUAWEI_PUSH_RECEIPT_SECRET`；`HUAWEI_PUSH_PACKAGE_NAME` 与 APK 包名一致。需要指定某个配置时设置 `HUAWEI_PUSH_RECEIPT_ID`，否则使用 AGC 默认应用回执。不要混用 HarmonyOS 原生应用或联调包，也不要把回执版本与发送 API 版本混淆。

先验证无签名请求被拒绝，再使用控制台「测试回执」确认验签和 HTTPS 连通；固定测试样本不计入设备送达。真实通知通过正常队列携带 attempt 标记，使用 `pnpm --filter server inspect:huawei-push-delivery` 查看最近 24 小时的分类、受理和送达结果，可加 `--notification-id=通知ID` 缩小范围。结果 0 才是设备送达，6 表示通知权限问题，256 表示资讯营销限制；无回执只表示尚无设备证据，不能判成送达或 Token 失效。普通系统消息归为 MARKETING；卓易通不支持其后台转发，真实待办 WORK 和获批订阅互动 SUBSCRIPTION 须分别真机确认。关闭回执开关只停止接收回执，推送与站内通知继续按原通道运行。

华为推送开启时，服务器诊断与现有分钟告警同时检查业务回执样本；规则见[架构说明](./architecture.md#华为-app-通知推送)。关闭或损坏回执配置会产生异常，低流量与数据库不可读不报告健康；告警发邮件兜底，不能只靠可能故障的推送提醒维护者。

FCM 备用出口使用 `scripts/browser-push-relay/worker.mjs`，以独立托管实例配置主、备用地址与各自的服务端凭据（`BROWSER_PUSH_RELAYS`）。实例需设置 `RELAY_TOKEN`，关闭请求正文与凭据日志；示例 `wrangler.jsonc` 只提供部署结构，不含线上地址或密钥。每条出口上线前分别验证生产服务器到实际中转域名、中转到厂商以及真实设备展示；官网可访问或模拟测试不算出口验收。未配置中转保持直连，停用中转清空该配置即可；不得为验证而重开本地队列消费者。

笔记导入需显式应用 `apps/server/migrations/20260909_note_import_tasks.sql`，再依次应用进度字段迁移 `apps/server/migrations/20260909_note_import_progress.sql` 和来源与层级字段迁移 `apps/server/migrations/20261226_note_import_library.sql`，随后执行 `pnpm --filter server check:note-imports`；API 与 `noteImportWorker.js` 必须共享持久私有暂存目录（`NOTE_IMPORT_STORAGE_DIR`）和笔记图片目录。导入 Worker 已接入本地启动与部署脚本，不能在未安装 Schema 时对外开放入口。帮助内容通过独立的 `20260909_note_transfer_knowledge.sql` 幂等更新；任务入口与删除说明通过 `20260909_note_import_task_help.sql` 更新，进度与结果页说明通过独立的 `20260909_note_import_progress_help.sql` 幂等更新，清空与文件保留说明通过 `20260909_note_import_cleanup_help.sql` 更新，来源与层级说明通过 `20261226_note_import_library_help.sql` 更新，均不混入应用启动。关闭导入 Worker 可停止领取新任务，已创建笔记保留；恢复后按租约续跑。

涉及相应异步流程时确认对应 Worker 随项目脚本或 PM2 正常运行。任务状态以领域任务表、租约和错误码为准，不用 API 日志代替 Worker 验收。

真实 Provider 调用不是日常 AI 发布门禁。只有 Provider 协议、模型或生产兼容发生变化且用户明确授权时，才运行最小真实用例；输出必须脱敏。

### 账号数据导出

- 启用前显式应用加法迁移 `apps/server/migrations/20260921_data_export.sql`，不在启动时建表；迁移属于线上写入，需要对应授权。
- API 与 `dataExportWorker.js` 必须使用同一运行环境和私有 `DATA_EXPORT_STORAGE_DIR`（默认后端 `.runtime/data-exports`），不能置于静态公开目录。暂存磁盘预留至少 512 MiB；产物、快照和临时文件均由所属主机回收。
- 发布前运行 `pnpm --filter server check:schema` 和 `pnpm --filter server check:data-exports`。本地启动器托管 `worker:data-exports`，生产部署托管 `light-note-exports`；本地缺 Schema 时 Worker 等待，生产失败关闭。
- 外链图片只接受标准 HTTP(S) 端口，逐次重定向校验；每张最多 25 MiB，每任务最多 2,000 次图片读取、累计 512 MiB 图片。超过预算必须显示部分完成和缺失说明。原件读取单项最长 30 分钟；不可把超时文件混入成功产物。
- 回滚旧服务前停止导出 Worker；保留加法表，由支持清理的新版本回收残留私有文件。验收覆盖断网阅读、长正文、原件一致性、跨账号下载拒绝、任务取消和过期清理。

### 资料再次使用统计

- 经授权应用 `apps/server/migrations/20260914_resource_reuse.sql` 并运行 Schema 门禁；迁移只建立里程碑与覆盖元数据，不回填历史，重复执行不改变已有覆盖时间。未安装时统计入口降级，不影响打开资料。
- Web 与后端部署后，验证普通账号主动打开跨日自有书签、笔记、文件会记录，系统示例、自动刷新、游客、代看与当天新建内容不记录。PC、移动浏览器和 App 共用采集实现，旧客户端尚未更新的遗漏需保留说明。
- 在采集验证完成且取得线上写入授权后，运行 `node scripts/activateResourceReuseMeasurement.js --apply` 登记当前时间为覆盖起点；不带参数仅只读查询，不能传入过去日期。脚本不重复覆盖已有时间，不回填行为。元数据未登记时仍展示已观测人数，完整比例保持未知。

### root 聊天室全量订阅

- 部署引用 `root_all_messages_enabled` 的后端前，显式运行 `node scripts/migrateRootChatSubscription.js`，再运行 `check:schema`。该加法迁移可重复执行，保留用户已关闭的选择，不回填通知。
- 先迁移、再发布后端和前端；复用现有正式 APK、设备绑定与已获批的华为 SUBSCRIPTION，不修改厂商控制台。回滚应用时可保留新增列。

## 上线授权

用户在当前任务中明确说“上线”“部署”或“发版”，即一次性授权：

- 审阅当前工作树中能确认属于本次项目范围的安全改动；
- 执行与风险匹配的测试、类型检查、构建和只读门禁；
- 提交、推送、必要的普通分支合并；
- 部署受影响服务；
- 执行发布后健康与关键功能检查。

只有用户明确要求更新版本号时，才可变更产品版本、创建和推送产品标签。单独要求上线、部署、发版或紧急修复时，保留当前版本，仅在内部清单记录部署提交和范围。未经用户明确要求，不新增或改写公开更新日志。

该授权不包含来源不明改动、私密文件、证书、构建产物、未说明的线上迁移、批量数据修复或破坏性操作。遇到这些情况必须停止并说明。

用户也可以单独授权提交、推送、远程只读检查或指定线上操作，此时只执行对应范围，不要求必须说“上线”才可执行，也不据此扩大为完整发布。普通分析或开发请求不自动授权上述操作；同一任务已明确授予的范围不重复确认。

## 发版节奏

线上按版本发布，通常半个月到一个月一版，不随每次提交部署。`main` 对应线上实际部署的代码；日常开发集成在长期分支 `develop`。

- 用户要求提交时，检查通过后提交并推送 `develop` 即完成交付。不部署，也不执行帮助知识库同步、`.env` 开关、Schema 迁移等线上写操作。
- 只有两种情况才部署：用户明确说“上线 / 部署 / 发版”；或线上出现数据丢失、核心功能不可用、安全问题等需要立即修复的故障。
- 发版：
  - 用户明确要求更新版本号时，从待发版清单读取已确认的目标产品版本，按[版本号规则](#版本号规则)核对版本基线与各端实际包版本；
  - 对照待发版清单与 `git log origin/main..origin/develop`；清单之外的提交，先确认来源和所需的线上动作；
  - 更新本地 `main`，以普通非强制方式合入 `develop`（通常是快进），推送 `main`，再从 `main` 部署；
  - 发布后检查通过，将清单条目移入「已发版」，区分同版部署与新产品版本。仅在用户授权的范围内核对新产品标签与公开更新日志。
- 紧急修复：
  - 先说明为什么紧急；
  - 从 `main` 建临时修复分支或工作树，只包含修复，合入 `main` 后部署，不带出 `develop` 上待发版的改动；
  - 部署后把 `main` 合回 `develop`。
- 待发版清单在主工作树（`git worktree list` 第一行）的 `docs/plan/待发版清单.md`，只保存在本机。
  - 每次推送 `develop` 后追加一条：日期、改动、提交、部署目标（Web / API / Worker / Host Agent）、线上配套动作、发版后检查项。
  - 在临时工作树中推送的提交，同样写回主工作树的清单。
  - 线上基线即 `origin/main`；清单缺失时先新建，并按 `git log origin/main..origin/develop` 补齐。

### 版本号规则

下表只用于用户明确要求更新版本号后的版本选择。修复上线本身不触发递增。

产品版本统一使用 `X.Y.Z`（主版本号.次版本号.修订号），各段为不带前导零的非负整数；官网更新日志、待发版清单与发布记录使用同一产品版本，正式 Git 标签使用 `vX.Y.Z`。发布日期、提交号和部署次数分别记录，不代替产品版本。下一版的具体目标只在主工作树的待发版清单维护，确认目标不表示已经发布。

| 变更 | 递增规则 | 示例 |
| --- | --- | --- |
| 兼容的问题修复、小幅调整或单项热修复 | 修订号加一 | `1.1.0` → `1.1.1` |
| 兼容的新功能或集中功能迭代 | 次版本号加一，修订号归零 | `1.1.2` → `1.2.0` |
| 产品代际切换，或不兼容的数据、受支持客户端及 API 契约变化 | 主版本号加一，其余归零 | `1.2.3` → `2.0.0` |

- **版本基线** 以官网已发布日志的产品版本字段和对应正式发布记录核对公开版本。版本分配从历次已正式发布的最高产品版本递增，回滚不释放版本号。历史标签包含两段式、三段式、`deploy-*` 和客户端独立版本，即使名称与官网版本相同，也须查发布记录确认各端源码。保留原标签及指向，不按标签最大值推算产品版本，不删除、移动或覆盖旧标签来对齐显示。
- **产品标签** 仅当正式发布新产品版本且[发布后检查](#发布后检查)通过，才在本次实际部署的 `main` 提交上创建并单独推送一个 `vX.Y.Z` 注解标签。版本号与官网更新日志及发布记录一致，注解列明各端实际提交、发布范围与包版本。日常提交、推送 `develop`、合入 `main`、预览、草稿、单独构建、同版重部署和回滚均不打标签。未发布新产品版本的修复与运维变更只记录部署提交和范围。
- **标签核验** 发布前核对本地及远端同名标签，发布后复核远端标签解引用后的提交与实际部署提交一致。补推或重试时沿用已核实的同一发布标签。若同名标签属于其他发布、指向不同或归属不明，停止并核对发布记录，禁止强推及批量推送标签。
- **多端版本：** 产品发布号记录本次 Web、API、Worker 及安装包的发布范围，各端实际源码与产物版本分别留档。同批构建发布的 APK 使用该产品版本作为 `versionName`，`versionCode` 必须高于历史正式分发包的最大值，并与共享发布记录一致；仅更新 Web/API 时保留原 APK 版本与元数据。浏览器扩展使用独立、递增的包版本，在产品发布记录中注明对应关系。
- **公开更新日志：** 产品版本是独立可选字段，旧记录留空时继续按日期展示，不从标题、标签或日期猜版本。最新标记只属于已发布记录，管理端草稿即使已填写下一版版本号也不能抢占。写更新说明时，从上一条已公开产品版本对应的各端源码起算，包含期间尚未写入公开日志的用户可见变化。计算迁移范围时则从各端实际部署版本和数据库现状起算。两者可能不同，须在清单分别登记。上线检查通过后再发布日志，不重写原部署标签或旧安装包版本。
- **内容不可变：** 已正式发布的产品版本、Git 标签与安装包内容固定。同版 Web 或 API 修复保留原标签。后续分发内容不同的安装包须单独取得升级授权并使用新包版本；未发布候选的调整不算一次正式版本递增。回滚或复用历史包时保留其原版本与来源记录。
- **发布核对：** 经用户明确授权更新版本号后，发布前核对清单目标、更新日志、计划产品标签与本次新包版本；新 APK 同时核对历史最高 `versionCode`、APK 内信息、共享记录及下载产物。计划阶段只登记目标，安装包与共享发布元数据随实际发包配套更新；发布后检查通过才标记为已发版并创建正式产品标签。

## 分支流程

本仓库新建分支统一使用 `feat/<任务名>`（例如 `feat/note-sharing`），功能开发、修复、发版和临时工作树均适用。

1. 先检查 `git status --short`，区分本次改动、用户已有改动和来源不明改动。
2. 日常改动在 `develop` 上提交并推送；新工作从最新的 `origin/develop` 开始。除发版合并和紧急修复外，不直接提交 `main`。
3. 在功能分支或临时工作树中完成的改动，先推送，再以普通非强制方式合入 `develop`。
4. 发生冲突、分支保护拒绝、工作树不安全或无法确认改动归属时停止；禁止强推、硬重置或破坏性覆盖。

## 部署顺序

按依赖从底层到上层发布：

1. 共享协议与 Schema；
2. 独立的 Host Agent 或明确要求先行且与旧 API 兼容的 Worker；
3. Express API 和同包 Worker（先停旧文档 Worker，再切 API，再启同版 Worker）；
4. Web / PWA / 扩展分发产物。

账号 AI 生命周期屏障属于 API 与文档 Worker 的共同协议：该后端包发布和回滚时先停止旧文档 Worker，再切换并重启 API，确认旧 API 已退出后才启动相同版本的 Worker。不能让新 Worker 与仍只使用用户行锁的旧注销入口共存；多 API 实例也须先全部切换生命周期锁协议，才能启用新 Worker。`deploy-server.sh` 按此顺序执行单 API 实例部署；回滚也必须同时恢复 API 与文档 Worker。此顺序优先于上面的通用依赖顺序。

只发布受影响部分，但不能跳过其依赖。例如扩展新增 API 时先发布并验证后端，再提交商店包；Host Agent 协议变化时先保证服务端与 Agent 兼容窗口。

常用部署命令：

```bash
pnpm deploy:web
pnpm deploy:server
pnpm deploy:all
pnpm deploy:host-agent
```

生产部署入口在构建和传输前执行[发布检查](../scripts/check-deploy-release.sh)。使用干净的 `main` 工作树，核对远端 `main` 顶端与目标提交一致，且该提交的 `main` 推送 CI 已通过。紧急修复同样须先合入和推送 `main`。GitHub 手动部署可使用该 `main` 提交的 detached HEAD。多服务发布固定同一提交，本地发布使用具备仓库与 Actions 读取权限的 GitHub CLI。

Web 生产构建必须完成首页、浏览器扩展、Android 下载和更新日志的预渲染及 SEO 产物校验：正文、允许索引指令与自引用 canonical 缺失时停止发布。CI/debug 的 `SKIP_PRERENDER=1` 只完成基础检查，不能代替生产 SEO 验收；统一部署入口强制关闭该跳过选项。

Web 发布默认用 `rsync` 增量同步到独立暂存目录，以内容校验复用当前版本的文件并生成独立副本。传输后再次核对远端 `main` 与 CI，服务器通过 SHA-256 清单校验整套暂存产物。切换持有远端互斥锁，最终移动失败时恢复原目录。需要回退传输方式时，使用 `LIGHTNOTE_WEB_TRANSFER=archive pnpm deploy:web` 或在 Web 手动部署工作流中选择 `archive`。两种方式共用产物和切换门禁。

`.lightnote-release-assets` 记录当前版本自身的哈希资源。切换时仅把上一版本清单中的资源补入新目录，使已打开的页面仍能完成懒加载。清单不得记录继承资源，确保线上只保留当前版与上一版资源。`apps/web/deploy.sh` 作为兼容入口转发到仓库统一发布脚本。

[公共素材同步脚本](../scripts/lib/static-obs.mjs) 随 Web 暂存目录传输并校验。增量与归档两种发布都在切换前用服务端后端的 OBS 凭据和 SDK 同步广州独立桶 `light-note-static-cn`。桶禁止匿名列举、写入，仅发布的公开对象允许匿名读。CORS 允许无凭据 GET、HEAD 和 Range。不得混用私有云空间桶。

- 同步庄园构建媒体、当版清单中的哈希 WebP、官网截图 WebP 和分享图，分别放在 `manor/v1/`、`artwork/v1/`、`screenshots/v1/`、`brand/v1/`。按 SHA-256 去重，缓存一年，保留历史对象。JS、CSS、用户原图、模型和安装包不在此清单内。OBS 默认公网域名禁止 APK 下载，官网分发路径保持不变。
- 切换前逐项校验匿名访问、跨域、类型、长度、缓存头与 ETag，验证通过才写入暂存 Service Worker 和公开页面映射。失败时停止切换。抽查受控页面冷启动、重访、音频分段、官网首访和原站回退。回退时恢复上一版网页及其 Service Worker，保留已发布的不可变对象。
- 书签图标由生产图标服务动态生成，后端发布通过 `--missing` 只补缺失项。个别失败有明确告警，使用原图，后续发布重试。如需全量复核，可在服务器后端目录执行 `node scripts/syncBookmarkIcons.js --sync` 补齐，须有相应写入授权。脚本只新增并验证 `bookmark-icons/v1/` 下的小图，不改数据库和原文件。检查 ImageMagick 位图解码和 WebP 编码，异常或不支持时沿用原图。不得将整个 `/uploads/` 同步到公开桶。

庄园原站副本使用 [manor-cache.conf](../scripts/nginx/manor-cache.conf) 的站点内规则；变更规则时备份原配置，通过 `nginx -t` 后平滑重载。带 `-r数字` 版本的图片长期缓存且内容不可变，更新图片必须增加文件名版本，安装脚本在替换线上目录前拒绝同名改图。未改动的庄园文件继承线上修改时间，使无版本素材的 HTTP 条件请求复用本地副本；入口和预取清单始终重新验证。账号接口、存档、余额和操作收据不缓存。

官网 Android APK 不入 Git。Web 部署须按共享发布记录校验 `public` 中的安装包及构建后 `dist` 中的副本；
工作树缺少文件时只从官网同一版本地址恢复并核对大小与 SHA-256。无法取得或校验失败时，在切换线上
`dist` 前停止，避免下载页与固定下载地址指向 404 或错误安装包。

## 发布后检查

- 主 API 健康检查返回预期状态；
- PM2/systemd 中受影响进程在线且无重启循环；
- 受影响 Worker 能领取任务并产生可解释终态；
- 关键页面静态资源、SPA 直达和 API 版本一致；
- 实时、Redis、OBS、邮件或第三方依赖按本次范围验证；
- 日志无新错误、敏感信息或请求风暴。

健康检查失败不会自动证明已经回滚。依据部署脚本输出的精确快照和回滚命令处理，不对宽泛目录执行删除，不在原因不明时连续重启掩盖问题。

### 帮助知识维护

用户功能变化需同步公开帮助，不能把更新日志当作操作教程。`node scripts/syncUserHelpKnowledge.mjs` 默认只读预览；`--prepare --state-dir=绝对私有目录` 保存待维护条目、原文及状态快照，取得对应内容写入授权后使用同一目录执行 `--apply`，再用 `--verify` 核对结果。目录限当前维护者访问，快照与回执不进入 Git 或公开静态目录。

维护新 AI 额度或积分经济版本时，可在旧模式下为预览／准备同时指定目标计费模式、经济版本、赠礼版本和游客额度；仅调整经济版本时，其余参数使用目标环境的原值。永久余额模式的 C12 示例为 `--target-billing-mode=permanent_only --target-economy-version=points-economy-c12 --target-gift-version=ai-level-gifts-v1 --target-guest-quota=0`。计划保存目标事实、原运行事实、文章快照及哈希；`--apply`／`--verify` 核对实际事实与目标一致，`--restore` 核对原运行事实。模式、目录、赠送表或文章冲突时停止并重新准备计划。

维护脚本从现行等级、游客额度、补签窗口和商品目录生成权益说明，更新前复核规则与条目快照，逐条复用知识库写服务和管理员审计；已归档文章不自动恢复，既有文章保持 ID。冲突时停止，沿用同一计划重试已完成项不重复创建。`--restore` 只恢复仍与本次结果一致的条目，新增文章改为内部状态而不物理删除；之后有人修改的内容不能覆盖。历史内容 migration 不重跑，不把维护脚本挂到线上启动流程；[本机测试环境](#独立本机测试环境)启动时的自动更新只写本机库。

内容发布后检查公开帮助接口、栏目、原链接及代表性 PC／移动阅读效果。帮助问答使用相同公开文章；独立脚本只失效自己的检索缓存，其他 API 进程最多在 5 分钟 TTL 后重建，不把脚本内的新检索误称为所有线上实例已经刷新。内容维护不需要调用真实模型，也不因文字更新构建 Android 包。

### 托管图片预览迁移

上线前执行图片预览加法迁移与 Schema 门禁；后台 `backfill:image-assets` 默认只读，受授权执行时使用 `--apply --checkpoint=绝对路径` 保存可恢复游标。回填包含上传登记、正文、版本、模板、云文件及书签保留引用，所有阶段完成并对账前不得打开图片清理开关。归属歧义的物理位置保持保留。生成与读取可分模块启用，关闭时云空间图片按[原图回退规则](./architecture.md#文件与派生预览)展示，其他卡片保留占位；回滚保留表、对象及待清理账本，详见 [图片预览回滚说明](../apps/server/migrations/20260908_common_image_previews_rollback.md)。

### HEIC / HEIF 预览运行时

HEIC / HEIF 解码复用 ImageMagick 的 libheif delegate，不新增 Schema；现有预览表须已支持 `image_display`。`check:image-previews` 除 WebP 编码外还使用仓库自生成 HEIC 样本执行真实解码与大图转换，验证部署包中的样本及 sRGB 配置可读。启用前停止旧文档 Worker，同步部署 API、Worker 与 Web；卡片协议 v3 使历史格式失败在首次访问时惰性重建，上一版有效缩略图在生成期间可复用。回滚同步恢复 API / Worker / Web，保留原件、派生对象与任务账本，不让旧 Worker 消费新策略版本任务。

### 图片卡片策略升级与恢复

图片策略 v2 依赖 `20260909_image_preview_metadata.sql` 的加法结构迁移。旧版图片 Worker 不过滤策略版本，禁止和 v2 入队端混跑：先停止所有旧文档 Worker，应用已授权迁移并部署新 API/Worker，再开放新任务。回滚时保留产物和任务表，暂停图片生成，不让旧 Worker 消费新任务。

除常规预览门禁外，发布环境须运行 `pnpm --filter server check:image-previews:large`，实测真彩大图、JPEG 和长图的转换时间、峰值 RSS 与采样磁盘占用。该探针不访问业务数据库或用户原图。大图失败或超过预算时阻止发布，不能仅调整错误提示绕过。ImageMagick 的系统宽高策略须容纳 34,000 像素长图（可配置为 64KP）；变更前保留策略备份，不放开 URL、PDF 等编码器限制，应用仍按 128MiB 内存、256MiB 映射及 2GiB 磁盘预算执行。

历史恢复工具 `pnpm --filter server repair:image-previews` 默认只读，最多列出 500 条候选，可用 `--ids=任务ID列表` 缩小范围。实际执行要求独立授权，以及 `--apply --workers-v2-confirmed --checkpoint=绝对路径 --ids=任务ID列表`；首批默认 5 条，后续 `--batch-size` 不超过 10。仅旧像素限制任务自动具备恢复资格，其他错误需先确认根因已修复，并通过 `--verified-ids=任务ID列表` 明确记录核验范围。工具不清除历史失败事实；按当前资产版本去重创建任务，记录新任务结果，超时保留 pending 检查点供下次继续，同类服务故障连续三次后停止。每批确认产物及实际卡片显示后再推进。

## 游客示例维护

- v2 入口为 `apps/server/scripts/refreshVisitorExamplesV2.mjs`。先显式执行 `apps/server/migrations/20260909_visitor_examples.sql`，再运行维护工具；迁移不自动启用账号。发布前通过 Schema、资源治理 Worker、图片预览检查。普通本地开发不授权生产读取或数据应用。
- 默认 dry-run；`--owner <游客ID>` 选择账号，`--state-dir <受保护目录>` 保存逐项计划和引用核验。唯一匹配的普通单次待办复用，已完成／系列任务及未知文件保留并列入计划。引用失效、对象歧义或事务冲突时停止。
- 数据应用使用 `--apply`，先保存权限为 0600 的快照，再在同一事务写资源与维护登记；回执在提交前保存候选、提交后标为完成。v2 不复用 v1 回执，重复安装不重复创建。三个已托管图片使用内容摘要命名；既有云文件只改分类，ID 不变。
- `--disable` 默认预览，追加 `--apply` 才停止每日日期维护。`--restore` 默认核验本轮回执，追加 `--apply` 才恢复；复核应用后版本（含每日滚动后的版本）及新增引用，遇到之后的人工修改停止。恢复保留笔记版本递增与历史，新增笔记进入回收状态，不物理删除图片。回执与快照不入库、不提交到 Git。
- 已安装示例的模板格式修复使用 `apps/server/scripts/repairVisitorTemplateExamples.mjs`，只用于尚未调整的旧版示例，不重跑或改写 v1/v2 的历史清单与回执；新版内容统一使用下述能力展示工具。默认 dry-run；`--apply` 仅在获得对应数据修复授权后执行，支持 `--owner`、`--state-dir`。工具只更新日报、周报和会议纪要，保留资料及项目链接，通过笔记领域服务保存旧版本，并在受保护目录保存变更前后计划与提交回执；正文不符合已知示例或预检后发生变化时整笔停止。
- 游客笔记能力展示使用 `apps/server/scripts/refreshVisitorNoteShowcase.mjs`。默认只读生成受保护的前后计划；应用必须显式传入 `--apply --plan <计划文件>`，按计划中的账号、正文与 revision 在事务内复核，保留原引用、图片和历史版本，冲突时整批停止。同一计划重复应用不重复写入；覆盖 17 篇文字笔记，日报／周报／会议纪要与内置模板共享正文定义，保留手绘场景和 v1/v2 历史清单。含新版正文样式的计划须在对应前端发布后应用，避免正文先更新而客户端尚不支持。dry-run 追加 `--webp-images` 时，三张托管示例图换成 `visitorExamples/assets/v2/` 下同名 WebP（按内容摘要命名，输出逐篇是否只换图）；应用前先把计划列出的文件放进站点图片目录，工具经站点下载核对摘要后才写入，并把新图登记为游客托管资产；旧 PNG 不删除，历史版本继续引用。
