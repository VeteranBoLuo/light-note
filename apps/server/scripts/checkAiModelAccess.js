import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SOURCE_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.vue']);
const EXCLUDED_DIRECTORIES = new Set(['node_modules', 'dist', 'coverage', '.git']);

export const ALLOWED_GATEWAY_IMPORTERS = Object.freeze([
  // 显式授权的合成回放：隔离本机守卫先于 DB/Provider，system:quota_calibration，保留 Execution 预留与 Span 审计。
  'apps/server/scripts/calibrateAiReservations.js',
  'apps/server/util/aiOrganize.js',
  'apps/server/util/snapshot.js',
  'apps/server/util/tagIconService.js',
  'apps/server/util/imageRecognition/deepseekVisionProvider.js',
  'apps/server/util/aiSkill/model.js',
  'apps/server/util/aiSkill/structuredModel.js',
]);

const RAW_PROVIDER_IMPORTERS = Object.freeze({
  'apps/server/util/agent/aiGateway.js': new Set(['getActiveProviderInfo', 'requestDeepSeek', 'requestDeepSeekStream']),
  'apps/server/util/agent/aiGatewayGovernance.js': new Set(['getActiveProviderInfo']),
  'apps/server/util/aiExecution/service.js': new Set(['getActiveProviderInfo']),
});

function importsModule(source, name) {
  const specifier = String.raw`(?:from\s*|import\s*|(?:import|require)\s*\(\s*)['"\x60](?:[^'"\x60\n]*/)?`;
  return new RegExp(specifier + name + String.raw`(?:\.[cm]?[jt]s)?['"\x60]`, 'u').test(source);
}

function hasForbiddenProviderImport(source, allowedBindings) {
  if (!importsModule(source, 'deepseekClient')) return false;
  if (!allowedBindings) return true;
  // 只排除逐条核准的具名导入，余下的动态导入、转导出或命名空间仍需拒绝。
  const remaining = source.replace(
    /\bimport\s*\{([^{}]*)\}\s*from\s*['"](?:[^'"\n]*\/)?deepseekClient\.js['"]/gu,
    (statement, names) => {
      const bindings = names
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      return bindings.length && bindings.every((item) => allowedBindings.has(item.split(/\s+as\s+/u)[0]))
        ? ''
        : statement;
    },
  );
  return importsModule(remaining, 'deepseekClient');
}

function walkFiles(directory, output = []) {
  if (!fs.existsSync(directory)) return output;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && EXCLUDED_DIRECTORIES.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) walkFiles(absolute, output);
    else if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name))) output.push(absolute);
  }
  return output;
}

function normalizeRelative(root, file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function isTestOrEvaluation(relative) {
  return /(?:^|\/)(?:__tests__|evaluation|e2e)(?:\/|$)/u.test(relative) || /\.(?:test|spec)\.[^.]+$/u.test(relative);
}

export function scanAiModelAccess(root = REPO_ROOT, { gatewayImporters = ALLOWED_GATEWAY_IMPORTERS } = {}) {
  const allowedGateway = new Set(gatewayImporters);
  const violations = [];
  const gatewayImportSnapshot = [];
  const aiEntrySnapshot = [];
  const files = ['apps/server', 'apps/web/src', 'packages/shared'].flatMap((dir) => walkFiles(path.join(root, dir)));
  for (const file of files) {
    const relative = normalizeRelative(root, file);
    if (isTestOrEvaluation(relative)) continue;
    const source = fs.readFileSync(file, 'utf8');
    if (hasForbiddenProviderImport(source, RAW_PROVIDER_IMPORTERS[relative])) {
      violations.push(`${relative}: 禁止绕过 AI Gateway 直接导入 Provider 客户端`);
    }
    if (relative !== 'apps/server/util/agent/deepseekClient.js' && /\/chat\/completions/u.test(source)) {
      violations.push(`${relative}: Provider 地址只能由 deepseekClient.js 维护`);
    }
    if (importsModule(source, 'aiGateway')) {
      gatewayImportSnapshot.push(relative);
      if (!relative.startsWith('apps/server/') || !allowedGateway.has(relative)) {
        violations.push(`${relative}: 新增 AI Gateway 调用必须登记服务端调用方并归属统一 AI Execution`);
      }
    }
    if (
      relative.startsWith('apps/web/src/') &&
      (/\bopenAiAssistant\b/u.test(source) ||
        importsModule(source, 'aiEntry') ||
        importsModule(source, 'assistantStatus') ||
        /['"\x60](?:@\/components\/assistant\/|\/(?:api\/)?(?:admin\/ai-operations\/)?assistant(?:[/?#]|['"\x60]))/u.test(source))
    ) {
      aiEntrySnapshot.push(relative);
      violations.push(`${relative}: 旧助手入口已退役，请使用页面 Skill`);
    }
  }

  const missingGatewaySnapshot = [...allowedGateway].filter((relative) => !gatewayImportSnapshot.includes(relative));
  for (const relative of missingGatewaySnapshot) violations.push(`${relative}: 请移除失效的 Gateway 调用授权`);
  return {
    violations,
    gatewayImportSnapshot: gatewayImportSnapshot.sort(),
    aiEntrySnapshot: aiEntrySnapshot.sort(),
    missingGatewaySnapshot: missingGatewaySnapshot.sort(),
  };
}

export function assertAiModelAccess(root = REPO_ROOT, options) {
  const report = scanAiModelAccess(root, options);
  if (report.violations.length) {
    const error = new Error(`AI 模型访问门禁失败：\n${report.violations.map((item) => `- ${item}`).join('\n')}`);
    error.code = 'AI_MODEL_ACCESS_GATE_FAILED';
    error.report = report;
    throw error;
  }
  return report;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    const report = assertAiModelAccess();
    console.log(
      'AI 模型访问门禁通过：Gateway 调用方 %d，旧助手业务入口 %d',
      report.gatewayImportSnapshot.length,
      report.aiEntrySnapshot.length,
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
