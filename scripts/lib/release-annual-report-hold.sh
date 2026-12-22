#!/usr/bin/env bash
# 在新版 API 目录执行。仅处理 2026-12-15 放置的那一份站点扩展，备份不匹配 *.conf。
set -euo pipefail
site="${1:?缺少站点扩展目录}"
node="${2:?缺少 Node 路径}"
hold="$site/annual-report-2026-hold.conf"
backup="$hold.released"
[[ -d "$site" ]] || { echo '无法确认年报入口屏蔽状态，检查站点扩展目录' >&2; exit 1; }
# 核验安装包实际解析到的共享协议，禁止旧版 API 提前放出入口。
"$node" --input-type=module -e '
  import { getAnnualReportDefinition } from "@lightnote/shared/annual-report";
  const report = getAnnualReportDefinition(2026);
  if (Date.parse(report?.openFrom) !== Date.parse("2027-01-01T00:00:00+08:00") ||
      report.noticeFrom !== report.openFrom) throw Error("年报开放时间不符");
'
probe() {
  curl --noproxy '*' --resolve boluo66.top:443:127.0.0.1 -fsSi --max-time 5 \
    'https://boluo66.top/api/growth/annual-report/status?year=2026'
}
is_anonymous_status() {
  "$node" -e '
    const raw = require("node:fs").readFileSync(0, "utf8");
    if (!/^HTTP\/\S+ 200(?:\s|$)/.test(raw)) process.exit(1);
    let body;
    try { body = JSON.parse(raw.split(/\r?\n\r?\n/).at(-1)); } catch { process.exit(1); }
    const { status, data } = body ?? {};
    if (status !== 200 || data?.year !== 2026 || data.available !== false ||
        data.eligible !== false || data.entryActive !== false) process.exit(1);
  '
}
is_released() {
  local response
  response="$(probe)" && ! grep -qi '^x-lightnote-annual-entry:' <<<"$response" &&
    is_anonymous_status <<<"$response"
}
if [[ ! -e "$hold" && ! -L "$hold" ]]; then
  if is_released; then
    exit 0
  fi
  echo '未找到年报配置且无法确认入口已放行，请检查站点实际响应' >&2
  exit 1
fi
[[ -f "$hold" && ! -L "$hold" && ! -e "$backup" && ! -L "$backup" ]] ||
  { echo '年报配置或备份异常，拒绝覆盖' >&2; exit 1; }
printf '%s  %s\n' c0a6d1d3ba8f6ff050750eeb5a5affcabf9788668e53b71f54fbed4cad0d9a6b "$hold" | sha256sum -c -

before="$(probe)"
grep -qi '^x-lightnote-annual-entry: paused-2026' <<<"$before" ||
  { echo '当前站点并非预期的年报屏蔽状态' >&2; exit 1; }
nginx -t

restore_hold() {
  echo '年报入口切换失败，尝试恢复原站点配置' >&2
  if [[ -e "$hold" || -L "$hold" ]] || ! mv "$backup" "$hold" || ! nginx -t || ! nginx -s reload; then
    echo "恢复失败，请立即核查 $hold 与 $backup" >&2
  fi
}
mv "$hold" "$backup"
trap restore_hold EXIT
nginx -t
nginx -s reload
# 平滑重载后旧进程可能仍在响应，等匿名探针实际走到 API。
for attempt in 1 2 3 4 5; do
  if is_released; then
    trap - EXIT
    echo "年报入口已交由 API 控制，原配置备份在 $backup"
    exit 0
  fi
  sleep 1
done
exit 1
