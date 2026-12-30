#!/usr/bin/env bash
# 前端部署：本地构建 → 暂存目录传输与校验 → 继承上一版资源 → 切换
set -euo pipefail
DEPLOY_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
RELEASE_SHA="$(bash "$DEPLOY_SCRIPT_DIR/check-deploy-release.sh" "${1:-}")"
# shellcheck source=scripts/lib/deploy-environment.sh
source "$DEPLOY_SCRIPT_DIR/lib/deploy-environment.sh"

HOST="${LIGHTNOTE_DEPLOY_HOST:?请设置 LIGHTNOTE_DEPLOY_HOST，例如 deploy-user@example.com}"
KEY="$(resolve_deploy_ssh_key "${LIGHTNOTE_DEPLOY_SSH_KEY:?请设置 LIGHTNOTE_DEPLOY_SSH_KEY 为本机 SSH 私钥路径}")"
[ -f "$KEY" ] || { echo "SSH 私钥不存在: $KEY" >&2; exit 1; }
REMOTE="/www/wwwroot"
TRANSFER="${LIGHTNOTE_WEB_TRANSFER:-incremental}"
case "$TRANSFER" in
  incremental) command -v rsync >/dev/null || { echo 'Web 增量发布需要 rsync' >&2; exit 1; } ;;
  archive) ;;
  *) echo 'LIGHTNOTE_WEB_TRANSFER 必须为 incremental 或 archive' >&2; exit 1 ;;
esac
cd "$(dirname "$0")/.."
DIST="apps/web/dist"
CHECKSUMS="$DIST/.lightnote-release-checksums"
TEMP_DIR="$(mktemp -d -t light-note-web-dist.XXXXXXXX)"
remote_stage=''
remote_archive=''
cleanup() {
  rm -rf -- "$TEMP_DIR"
  rm -f -- "$CHECKSUMS" "$DIST/.lightnote-static-sync.mjs"
  if [ -n "$remote_stage" ]; then
    ssh -i "$KEY" -o BatchMode=yes -o ConnectTimeout=10 "$HOST" rm -rf -- "$remote_stage" || true
  fi
  if [ -n "$remote_archive" ]; then
    ssh -i "$KEY" -o BatchMode=yes -o ConnectTimeout=10 "$HOST" rm -f -- "$remote_archive" || true
  fi
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

echo '🏗  构建生产 Web 并预渲染…'
build_started=$SECONDS
node scripts/ensure-android-release-apk.mjs
# CI/debug 可跳过预渲染；生产发布必须生成并校验全部公开 SEO 页面。
SKIP_PRERENDER=0 pnpm --filter web build
node scripts/ensure-android-release-apk.mjs --verify-dist
PDF_WORKER_RELATIVE="$(node apps/web/scripts/verify-pdf-worker-artifact.mjs --print-path)"
echo "生产构建与校验耗时 $((SECONDS - build_started)) 秒"

transfer_started=$SECONDS
# 同步工具随两种传输方式一起校验，只在服务端暂存阶段使用，无需向 CI 提供 OBS 密钥。
test -f "$DIST/manor/index.html"
cp "$DEPLOY_SCRIPT_DIR/lib/static-obs.mjs" "$DIST/.lightnote-static-sync.mjs"
(cd "$DIST" && find . -type f -exec shasum -a 256 -- {} +) > "$TEMP_DIR/checksums"
mv "$TEMP_DIR/checksums" "$CHECKSUMS"
checksum_digest="$(shasum -a 256 < "$CHECKSUMS")"
checksum_digest="${checksum_digest%% *}"
TS="$(date +%Y%m%d%H%M%S)$(printf '%05d%05d' "$RANDOM" "$RANDOM")"

install_args=("$REMOTE" "$TS" "$checksum_digest")
if [ "$TRANSFER" = incremental ]; then
  echo '🚀  增量同步 Web 暂存目录…'
  stage="$REMOTE/dist_stage_$TS"
  ssh -i "$KEY" "$HOST" mkdir -- "$stage"
  remote_stage="$stage"
  # 校验内容后复用当前版本文件，在暂存目录生成独立副本。
  rsync -rtzc --stats --copy-dest="$REMOTE/dist" -e "ssh -i \"$KEY\"" \
    "$DIST/" "$HOST:$stage/"
else
  echo '📦  打包并上传完整 Web 产物…'
  local_archive="$TEMP_DIR/dist.tgz"
  remote_archive="/tmp/ln-web-dist-$TS.tgz"
  COPYFILE_DISABLE=1 tar czf "$local_archive" -C apps/web dist
  scp -i "$KEY" "$local_archive" "$HOST:$remote_archive"
  install_args+=("$remote_archive")
fi
echo "准备与传输耗时 $((SECONDS - transfer_started)) 秒"

bash "$DEPLOY_SCRIPT_DIR/check-deploy-release.sh" "$RELEASE_SHA" >/dev/null
echo '🔎  校验线上暂存产物并切换…'
install_started=$SECONDS
ssh -i "$KEY" "$HOST" bash -s -- "${install_args[@]}" \
  < "$DEPLOY_SCRIPT_DIR/lib/install-web-release.sh"
remote_stage=''
remote_archive=''
echo "服务端校验与切换耗时 $((SECONDS - install_started)) 秒"

code="$(curl -s -o /dev/null -w '%{http_code}' -m 10 https://boluo66.top || echo 000)"
if [ "$code" = "200" ]; then
  echo "✅  前端健康检查 HTTP 200"
else
  echo "⚠️  前端健康检查 HTTP $code —— 已停止总发布流程，请核对 Nginx 与当前 dist"
  exit 1
fi

pdf_worker_url="https://boluo66.top/$PDF_WORKER_RELATIVE"
pdf_worker_response="$(curl -sS -o /dev/null -w '%{http_code} %{content_type}' -m 20 "$pdf_worker_url" || true)"
read -r pdf_worker_code pdf_worker_content_type <<< "$pdf_worker_response"
if [[ "$pdf_worker_code" != "200" || ! "$pdf_worker_content_type" =~ ^(application|text)/javascript ]]; then
  echo "❌  PDF Worker 响应异常：HTTP ${pdf_worker_code:-000}，Content-Type ${pdf_worker_content_type:-缺失}" >&2
  exit 1
fi
echo "✅  PDF Worker 响应检查通过：$pdf_worker_content_type"
