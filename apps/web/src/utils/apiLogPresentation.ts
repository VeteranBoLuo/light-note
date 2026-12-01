export type ApiLogRuntime = 'browser' | 'browser_extension' | 'pwa-standalone' | 'android-app' | 'unknown';

const MCP_PROTOCOL_LABELS = {
  initialize: 'handshake',
  'notifications/initialized': 'handshake',
  'tools/list': 'catalog',
  'subscriptions/listen': 'subscription',
  ping: 'ping',
} as const;

const MCP_OUTCOME_LABELS = {
  INVALID_ARGUMENTS: 'invalidArguments',
  UNKNOWN_TOOL: 'unknownTool',
  TOOL_CALL_REJECTED: 'rejected',
  TOOL_UNAVAILABLE: 'unavailable',
  RESOURCE_NOT_FOUND: 'resourceNotFound',
  CLOUD_TEXT_EDIT_FORMAT: 'unsupportedTextFormat',
} as const;

export function isMcpApiLog(url: unknown) {
  return url === '/agent/v1/mcp';
}

export function readMcpApiLog(url: unknown, summary: unknown) {
  if (!isMcpApiLog(url) || !summary || typeof summary !== 'object') return null;
  const { name, outcome } = summary as { name?: unknown; outcome?: unknown };
  if (typeof name !== 'string' || typeof outcome !== 'string') return null;
  if (outcome === 'protocol') {
    const kind = Object.hasOwn(MCP_PROTOCOL_LABELS, name)
      ? MCP_PROTOCOL_LABELS[name as keyof typeof MCP_PROTOCOL_LABELS]
      : 'protocol';
    return { kind, name, outcome: null } as const;
  }
  if (outcome !== 'ok' && !/^[A-Z][A-Z0-9_]+$/u.test(outcome)) return null;
  return { kind: 'tool', name, outcome } as const;
}

export function getMcpOutcomeLabelKey(outcome: string) {
  const label = Object.hasOwn(MCP_OUTCOME_LABELS, outcome)
    ? MCP_OUTCOME_LABELS[outcome as keyof typeof MCP_OUTCOME_LABELS]
    : outcome === 'ok' ? 'success' : 'failure';
  return 'adminMcpResult.' + label;
}

const RUNTIME_LABEL_KEYS: Record<ApiLogRuntime, string> = {
  browser: 'apiLog.runtimeValues.browser',
  browser_extension: 'apiLog.runtimeValues.browserExtension',
  'pwa-standalone': 'apiLog.runtimeValues.pwa',
  'android-app': 'apiLog.runtimeValues.androidApp',
  unknown: 'apiLog.runtimeValues.unknown',
};

export function getApiLogRuntimeLabelKey(runtime?: string): string {
  return RUNTIME_LABEL_KEYS[runtime as ApiLogRuntime] || RUNTIME_LABEL_KEYS.unknown;
}

/**
 * 运行环境后面要不要缀 App 版本号。
 *
 * 只有 Android App 有版本号（浏览器/PWA 说「版本」没有意义），拿它是为了按 APK 版本定位问题 ——
 * 同一个毛病往往只出现在某个版本上，日志里不写清楚就只能靠猜。
 * 返回后缀而不是整段文案，是为了让调用方各自用自己的 t() 取标签，避免把 i18n 实例传进来。
 */
export function getApiLogAppVersionSuffix(runtime?: string, appVersion?: string): string {
  if (runtime !== 'android-app') return '';
  const version = String(appVersion || '').trim();
  return version ? ` ${version}` : '';
}

export function getApiLogRuntimeColor(runtime?: string): string {
  if (runtime === 'pwa-standalone') return 'var(--primary-color)';
  if (runtime === 'android-app') return 'var(--primary-h-color)';
  return 'var(--desc-color)';
}

export function getApiLogOsColor(os?: string): string {
  if (!os) return 'var(--desc-color)';
  if (os.includes('Windows') || os.includes('iOS') || os.includes('iPhone') || os.includes('iPad')) {
    return 'var(--primary-h-color)';
  }
  if (os.includes('macOS')) return 'var(--primary-color)';
  if (os.includes('Android') || os.includes('HarmonyOS') || os.includes('Harmony') || os.includes('鸿蒙')) {
    return 'var(--primary-text)';
  }
  if (os.includes('Linux') || os.includes('Ubuntu')) return 'var(--require-tip-color)';
  return 'var(--desc-color)';
}
