#!/usr/bin/env bash
# 在目标机安装已上传的 Web 产物。参数：根目录、版本标识、清单 SHA-256、可选压缩包。
set -euo pipefail
REMOTE_ROOT="${1:?缺少远端根目录}"
RELEASE_TS="${2:?缺少版本时间戳}"
CHECKSUM_DIGEST="${3:?缺少产物校验清单摘要}"
ARCHIVE_PATH="${4:-}"
case "$RELEASE_TS" in
  *[!0-9]*) echo "版本时间戳只能包含数字: $RELEASE_TS" >&2; exit 1 ;;
esac
[[ "$CHECKSUM_DIGEST" =~ ^[0-9a-f]{64}$ ]] || { echo '产物校验清单摘要无效' >&2; exit 1; }
STAGE_PATH="$REMOTE_ROOT/dist_stage_$RELEASE_TS"
BACKUP_PATH="$REMOTE_ROOT/dist_bak_$RELEASE_TS"
LOCK_PATH="$REMOTE_ROOT/.lightnote-web-release-lock"
CHECKSUM_FILE='.lightnote-release-checksums'
owns_stage=false
owns_lock=false
moving_dist=false

cleanup_stage() {
  if "$moving_dist" && [ -d "$BACKUP_PATH" ] && [ ! -e dist ] && [ ! -L dist ]; then
    mv -- "$BACKUP_PATH" dist
  fi
  if [ -n "$ARCHIVE_PATH" ]; then
    rm -f -- "$ARCHIVE_PATH"
  fi
  if "$owns_stage"; then
    rm -rf -- "$STAGE_PATH"
  fi
  if "$owns_lock"; then
    rmdir -- "$LOCK_PATH"
  fi
}
trap cleanup_stage EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

cd "$REMOTE_ROOT"
if [ -n "$ARCHIVE_PATH" ]; then
  mkdir -- "$STAGE_PATH"
  owns_stage=true
  tar xzf "$ARCHIVE_PATH" -C "$STAGE_PATH" --strip-components=1
else
  [ -d "$STAGE_PATH" ] && [ ! -L "$STAGE_PATH" ] || { echo '缺少有效的 Web 暂存目录' >&2; exit 1; }
  owns_stage=true
fi
[ -f "$STAGE_PATH/index.html" ] || { echo "新 dist 缺少 index.html" >&2; exit 1; }
[ -f "$STAGE_PATH/.lightnote-release-assets" ] || { echo "新 dist 缺少静态资源清单" >&2; exit 1; }
if ! (
  cd "$STAGE_PATH" &&
    printf '%s  %s\n' "$CHECKSUM_DIGEST" "$CHECKSUM_FILE" | shasum -a 256 --check --status &&
    shasum -a 256 --check --strict --quiet "$CHECKSUM_FILE"
); then
  echo 'Web 暂存产物完整性校验失败' >&2
  exit 1
fi
rm -- "$STAGE_PATH/$CHECKSUM_FILE"

if ! mkdir -- "$LOCK_PATH"; then
  echo 'Web 发布切换锁不可用，停止本次切换' >&2
  exit 1
fi
owns_lock=true
[ ! -e "$BACKUP_PATH" ] && [ ! -L "$BACKUP_PATH" ] || { echo '备份目录已存在，停止本次切换' >&2; exit 1; }
if [ -L dist ] || { [ -e dist ] && [ ! -d dist ]; }; then
  echo '现网 dist 不是有效目录，停止本次切换' >&2
  exit 1
fi

# Keep validators stable across unrelated Web builds. Revision-named manor art
# is served immutable: replacing its bytes requires a new filename revision.
if [ -d "$STAGE_PATH/manor" ] && [ -d dist/manor ]; then
  while IFS= read -r -d '' staged_file; do
    relative_path="${staged_file#"$STAGE_PATH/"}"
    [ -f "dist/$relative_path" ] || continue
    if cmp -s "$staged_file" "dist/$relative_path"; then
      touch -r "dist/$relative_path" "$staged_file"
    elif [[ "$relative_path" =~ -r[0-9]+(-[0-9]+)?\.(webp|png|svg)$ ]]; then
      echo "庄园不可变素材内容改变，请增加文件名版本: $relative_path" >&2
      exit 1
    fi
  done < <(find "$STAGE_PATH/manor" -type f -print0)
fi

# 确认原站回退素材无冲突后再同步。仅在后端目录加载 SDK 与密钥，失败时保留现网。
if [ -f "$STAGE_PATH/manor/index.html" ]; then
  sync_script="$STAGE_PATH/.lightnote-static-sync.mjs"
  [ -f "$sync_script" ] && [ ! -L "$sync_script" ] || { echo '缺少公共素材 OBS 同步工具' >&2; exit 1; }
  (cd "$REMOTE_ROOT/light-note-back" && node --input-type=module - --sync "$STAGE_PATH" < "$sync_script")
  rm -- "$sync_script"
fi

# 保留“上一版自身”的哈希资源,让发布前已打开的页面仍能完成懒加载。
# 清单只记录每版自己的 assets,因此线上始终最多是当前版 + 上一版,不会代际累积。
if [ -d dist/assets ]; then
  if [ -f dist/.lightnote-release-assets ]; then
    while IFS= read -r asset_path; do
      case "$asset_path" in
        assets/*)
          if [[ "$asset_path" != *".."* ]] && [ -f "dist/$asset_path" ] && [ ! -e "$STAGE_PATH/$asset_path" ]; then
            mkdir -p "$(dirname "$STAGE_PATH/$asset_path")"
            cp -p "dist/$asset_path" "$STAGE_PATH/$asset_path"
          fi
          ;;
      esac
    done < dist/.lightnote-release-assets
  else
    # 首次启用发布清单时兼容当前线上版本；下一次发布即自动回到单代继承。
    mkdir -p "$STAGE_PATH/assets"
    cp -a dist/assets/. "$STAGE_PATH/assets/"
  fi
fi

if [ -d dist ]; then
  moving_dist=true
  mv -- dist "$BACKUP_PATH"
fi
if ! mv -- "$STAGE_PATH" dist; then
  echo '切换 Web 暂存目录失败' >&2
  exit 1
fi
owns_stage=false

{ ls -1d dist_bak_* 2>/dev/null || true; } | sort -r | tail -n +2 | while IFS= read -r stale_backup; do
  case "$stale_backup" in
    dist_bak_*) rm -rf "$stale_backup" ;;
  esac
done
