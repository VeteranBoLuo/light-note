#!/usr/bin/env bash
# 后端部署:本地 pnpm deploy(--legacy)打平自包含 node_modules → 服务器备份 → rsync 增量(--delete) → pm2 restart
set -euo pipefail
DEPLOY_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
RELEASE_SHA="$(bash "$DEPLOY_SCRIPT_DIR/check-deploy-release.sh" "${1:-}")"
# shellcheck source=scripts/lib/deploy-environment.sh
source "$DEPLOY_SCRIPT_DIR/lib/deploy-environment.sh"

HOST="${LIGHTNOTE_DEPLOY_HOST:?请设置 LIGHTNOTE_DEPLOY_HOST，例如 deploy-user@example.com}"
KEY="$(resolve_deploy_ssh_key "${LIGHTNOTE_DEPLOY_SSH_KEY:?请设置 LIGHTNOTE_DEPLOY_SSH_KEY 为本机 SSH 私钥路径}")"
[ -f "$KEY" ] || { echo "SSH 私钥不存在: $KEY" >&2; exit 1; }
REMOTE="/www/wwwroot/light-note-back"
REMOTE_NODE="${LIGHTNOTE_REMOTE_NODE:-node}"
PM2="app"                     # pm2 进程名(实测,非 light-note-back)
DOCUMENT_WORKER_PM2="light-note-document-worker"
BOOKMARK_ICON_WORKER_PM2="light-note-bookmark-icon-worker"
RESOURCE_GOVERNANCE_WORKER_PM2="light-note-resource-governance-worker"
OUT="/tmp/ln-server-deploy"
# 停文档 Worker 到全部重启之间，服务告警读到这个标记就暂停评估，避免把部署当成故障；
# 标记带截止时刻，部署中途失败也只暂停这一段，之后照常告警。放在 rsync 不覆盖的 .runtime/。
DEPLOY_WINDOW_FILE="$REMOTE/.runtime/deploy-window.json"
DEPLOY_WINDOW_SECONDS=900
TS="$(date +%Y%m%d%H%M%S)"
cd "$(dirname "$0")/.."

ssh -i "$KEY" "$HOST" "'$REMOTE_NODE' -e 'const [major,minor]=process.versions.node.split(\".\").map(Number); if(major<22 || (major===22 && minor<12)) process.exit(1)'" || { echo 'Node.js 22.12+ required; set LIGHTNOTE_REMOTE_NODE to the verified server runtime'; exit 1; }

echo "📦  pnpm deploy(--legacy,含 @lightnote/shared)…"
rm -rf "$OUT"
pnpm --filter server deploy --prod --legacy "$OUT"
bash "$DEPLOY_SCRIPT_DIR/check-deploy-release.sh" "$RELEASE_SHA" >/dev/null

# rsync --delete 会把服务器目录完全对齐成本地打包结果,任何只存在于服务器、未提交到 git 的改动
# 都会被无声覆盖且无法找回。这里先在服务器本地做一次硬链接快照(不占用额外磁盘,滚动只保留最新 1 份),
# 万一线上跑的是未提交的补丁,至少能从 ${REMOTE}_bak_* 里翻回来,而不是彻底丢失。
echo "🗄  服务器端备份现有目录(硬链接快照,不占额外磁盘;滚动保留最新 1 份)…"
ssh -i "$KEY" "$HOST" "{ [ -d '$REMOTE' ] && cp -al '$REMOTE' '${REMOTE}_bak_$TS'; }; ls -1dt ${REMOTE}_bak_* 2>/dev/null | tail -n +2 | xargs -r rm -rf"

echo "🚧  标记部署窗口（${DEPLOY_WINDOW_SECONDS} 秒内暂停服务告警）…"
ssh -i "$KEY" "$HOST" "mkdir -p '$REMOTE/.runtime' && printf '{\"until\":%s}\n' \$(( \$(date +%s) + $DEPLOY_WINDOW_SECONDS )) > '$DEPLOY_WINDOW_FILE'"

# Old queue consumers must not run against the new image strategy or organize states.
echo "⏸  停止旧文档 Worker，等待当前任务释放…"
ssh -i "$KEY" "$HOST" "if pm2 describe '$DOCUMENT_WORKER_PM2' >/dev/null 2>&1; then pm2 stop '$DOCUMENT_WORKER_PM2'; fi"

echo "🚚  rsync 增量(保留软链;不传 owner/group;保护服务器专属文件)…"
rsync -az --no-owner --no-group --delete \
  --exclude '.env' \
  --exclude '.runtime/' \
  --exclude 'light_note_back_start.sh' \
  --exclude 'sql/' \
  -e "ssh -i $KEY" "$OUT"/ "$HOST:$REMOTE/"

if [ "${LIGHTNOTE_APPLY_FEATURE_MIGRATIONS:-0}" = "1" ]; then
  echo "🗃  执行已授权的文件、笔记导入与游客示例迁移…"
  ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/migrateFileFeatures.js --apply"
fi

if [ "${LIGHTNOTE_APPLY_KNOWLEDGE_MANOR_MIGRATION:-0}" = "1" ]; then
  echo "🗃  安装已授权的知识庄园加法结构（不回填账号和资产）…"
  ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureKnowledgeManorSchema.js"
fi

if [ "${LIGHTNOTE_APPLY_KNOWLEDGE_MANOR_ADMIN_MIGRATION:-0}" = "1" ]; then
  echo "🗃  安装已授权的庄园后台加法结构（保留存档、积分和历史收据）…"
  ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureKnowledgeManorAdminSchema.js"
fi

echo "🔎  预检安全中心 V2 历史控制迁移影响范围（仅聚合数量）…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/preflightSecurityV2Migration.js"

echo "🛡  执行安全中心 V2 幂等 Schema 与历史控制迁移…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' util/security/migrate.js"

echo "🔎  使用生产环境检查书签图标任务 Schema、favicon-api 与图标目录…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/checkBookmarkIconRuntime.js"

# 图标是可选派生图。某张损坏或 OBS 暂时不可用时仍需保留原图交付，不阻断 API 发布。
if ! ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/syncBookmarkIcons.js --missing"; then
  echo '部分公开图标未补齐，保留原站读取，下次后端发布重试。' >&2
fi

echo "🔎  幂等初始化并检查资源治理 Schema、目录与清理开关…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/checkResourceGovernanceRuntime.js"

echo "🧰  幂等初始化知识工具箱 Schema…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureToolboxSchema.js"

echo "🔁  幂等初始化每日回顾 Schema…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureDailyReviewSchema.js"

echo "🧭  幂等迁移帮助中心栏目元数据…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/migrateHelpCenterSections.js"

echo "🔎  幂等初始化待办工作区 Schema…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureTodoWorkspaceSchema.js"

echo "🗂  幂等初始化异步任务复核归档 Schema…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureAdminAsyncJobArchiveSchema.js"

echo "🔎  幂等安装聊天室过期图片预览结构…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureCommunityChatExpiredPreviewSchema.js"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureCommunityDirectSchema.js"

echo "📨  幂等初始化华为发送记录与送达回执 Schema…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureHuaweiPushDeliverySchema.js"

echo "🔎  显式核验并安装公开资源加法结构…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensurePublicResourcesSchema.js"

echo "🔎  显式安装邮箱健康加法结构与邮件查询索引…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureAccountEmailHealthSchema.js"
echo "🔎  显式安装新用户来源调查结构（不启用、不发通知）…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/configureSignupSourceSurvey.js --install-schema"

echo "🚨  幂等初始化服务器告警 Schema…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureInfraAlertSchema.js"
echo "🔎  幂等安装爱发电订单恢复凭证结构…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureAfdianCheckoutResumeSchema.js"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureSupportAlipaySchema.js"
echo "🔎  幂等安装永久会员与每日权益用量结构…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/ensureMembershipSchema.js"
echo "🔎  只读检查 Schema、拼音回填、旧待办和分享恢复配置…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/checkSchemaAssertions.js --release"

echo "🔎  检查浏览器推送 Schema 与配置…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/checkBrowserPushRuntime.js"

echo "🔎  检查文件预览 Schema、7-Zip 与 LibreOffice 运行时…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/checkFilePreviewRuntime.js"

echo "🔎  检查图片预览 Schema 与 WebP 压缩运行时…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/checkImagePreviewRuntime.js"

echo "🔎  检查大图转换资源预算…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/checkLargeImagePreviews.js"

echo "🔎  检查 OCR 运行时与语言包…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/checkOcrRuntime.js"

echo "🔎  检查通用网页 Chromium 渲染运行时与低权限配置…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/checkWebPageRendererRuntime.js"

echo "🔎  检查笔记导入 Schema 与暂存目录…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/checkNoteImportRuntime.js"

echo "🔎  检查数据导出 Schema 与暂存空间…"
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && '$REMOTE_NODE' scripts/checkDataExportRuntime.js"

echo "♻️  先重启 ${PM2}，再启动 Worker…"
ssh -i "$KEY" "$HOST" "pm2 restart $PM2 --update-env --interpreter '$REMOTE_NODE' && \
  if pm2 describe '$DOCUMENT_WORKER_PM2' >/dev/null 2>&1; then \
    pm2 restart '$DOCUMENT_WORKER_PM2' --update-env --interpreter '$REMOTE_NODE'; \
  else \
    cd '$REMOTE' && pm2 start documentWorker.js --interpreter '$REMOTE_NODE' --name '$DOCUMENT_WORKER_PM2'; \
  fi && \
  if pm2 describe '$BOOKMARK_ICON_WORKER_PM2' >/dev/null 2>&1; then \
    pm2 restart '$BOOKMARK_ICON_WORKER_PM2' --update-env --interpreter '$REMOTE_NODE'; \
  else \
    cd '$REMOTE' && pm2 start bookmarkIconWorker.js --interpreter '$REMOTE_NODE' --name '$BOOKMARK_ICON_WORKER_PM2'; \
  fi && \
  if pm2 describe '$RESOURCE_GOVERNANCE_WORKER_PM2' >/dev/null 2>&1; then \
    pm2 restart '$RESOURCE_GOVERNANCE_WORKER_PM2' --update-env --interpreter '$REMOTE_NODE'; \
  else \
    cd '$REMOTE' && pm2 start resourceGovernanceWorker.js --interpreter '$REMOTE_NODE' --name '$RESOURCE_GOVERNANCE_WORKER_PM2'; \
  fi && \
  if pm2 describe 'light-note-imports' >/dev/null 2>&1; then \
    pm2 restart 'light-note-imports' --update-env --interpreter '$REMOTE_NODE'; \
  else \
    cd '$REMOTE' && pm2 start noteImportWorker.js --interpreter '$REMOTE_NODE' --name 'light-note-imports'; \
  fi && \
  if pm2 describe 'light-note-exports' >/dev/null 2>&1; then \
    pm2 restart 'light-note-exports' --update-env --interpreter '$REMOTE_NODE'; \
  else \
    cd '$REMOTE' && pm2 start dataExportWorker.js --interpreter '$REMOTE_NODE' --name 'light-note-exports'; \
  fi && \
  if pm2 describe 'light-note-browser-push' >/dev/null 2>&1; then \
    pm2 restart 'light-note-browser-push' --update-env --interpreter '$REMOTE_NODE'; \
  else \
    cd '$REMOTE' && pm2 start browserPushWorker.js --interpreter '$REMOTE_NODE' --name 'light-note-browser-push'; \
  fi && \
  pm2 save"
ssh -i "$KEY" "$HOST" "rm -f '$DEPLOY_WINDOW_FILE'"

echo "⏳  等待后端重启就绪并健康检查(重启窗口会短暂 502,属正常)…"
code=000
for i in 1 2 3 4 5 6; do
  sleep 2
  code="$(curl -s -o /dev/null -w '%{http_code}' -m 10 https://boluo66.top/api/user/me || echo 000)"
  [ "$code" = "200" ] && break
done
if [ "$code" = "200" ]; then
  echo "✅  后端健康检查 HTTP 200"
else
  echo "⚠️  后端健康检查 HTTP $code —— 请查 pm2 logs app;必要时回滚:"
  echo "    先停止 ${DOCUMENT_WORKER_PM2}，再恢复备份目录 ${REMOTE}_bak_${TS}；重启 ${PM2} 后，再用同一备份版本启动 ${DOCUMENT_WORKER_PM2}。"
  exit 1
fi

# 与新版 API 一起解除年报临时屏蔽。已解除时不重复重载 Nginx。
ssh -i "$KEY" "$HOST" "cd '$REMOTE' && bash -s -- /www/server/panel/vhost/nginx/extension/boluo66.top '$REMOTE_NODE'" \
  < "$DEPLOY_SCRIPT_DIR/lib/release-annual-report-hold.sh"
