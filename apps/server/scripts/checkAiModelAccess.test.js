import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertAiModelAccess, scanAiModelAccess } from './checkAiModelAccess.js';

const temporaryDirectories = [];

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'light-note-ai-gate-'));
  temporaryDirectories.push(root);
  for (const [relative, content] of Object.entries(files)) {
    const absolute = path.join(root, relative);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, content);
  }
  return root;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

describe('checkAiModelAccess', () => {
  it('拒绝裸 Provider、未登记 Gateway 调用方和旧助手入口', () => {
    const root = fixture({
      'apps/server/util/bypass.js': "import { requestDeepSeek } from './agent/deepseekClient.js';",
      'apps/server/util/newFeature.js': "import { requestAi } from './agent/aiGateway.js';",
      'apps/web/src/view/NewFeature.vue': '<script setup>openAiAssistant({ intent: "ask" })</script>',
    });
    const report = scanAiModelAccess(root, { gatewayImporters: [] });
    expect(report.violations).toHaveLength(3);
  });

  it('拒绝 Provider 别名、命名空间、动态导入和自建 chat completions 地址', () => {
    const root = fixture({
      'apps/server/util/alias.js': "import { requestDeepSeek as complete } from './agent/deepseekClient.js';",
      'apps/server/util/namespace.js': "import * as provider from './agent/deepseekClient.js';",
      'apps/server/util/dynamic.js': "const provider = await import('./agent/deepseekClient.js');",
      'apps/server/util/directFetch.js': "fetch('https://example.com/v1/chat/completions');",
    });
    const report = scanAiModelAccess(root, { gatewayImporters: [] });
    expect(report.violations).toHaveLength(4);
  });

  it('Provider 信息读取只能使用白名单导出，不能借白名单文件调用模型', () => {
    const root = fixture({
      'apps/server/util/agent/aiGateway.js':
        "import { getActiveProviderInfo, requestDeepSeek, requestDeepSeekStream } from './deepseekClient.js';",
      'apps/server/util/agent/aiGatewayGovernance.js': "import { requestDeepSeek } from './deepseekClient.js';",
      'apps/server/util/aiExecution/service.js': "import { getActiveProviderInfo } from '../agent/deepseekClient.js';",
    });
    const report = scanAiModelAccess(root, { gatewayImporters: [] });
    expect(report.violations).toEqual([
      'apps/server/util/agent/aiGatewayGovernance.js: 禁止绕过 AI Gateway 直接导入 Provider 客户端',
    ]);
  });

  it('允许既有网关、页面专项 AI、外部 MCP 共存，不允许遗留迁移豁免', () => {
    const root = fixture({
      'apps/server/util/aiSkill/model.js': "import { requestAi } from '../agent/aiGateway.js';",
      'apps/server/router/agentIntegration.js': "import { AGENT_TOOLS } from '../util/agentIntegration/tools.js';",
      'apps/web/src/view/Feature.vue': '<script setup>executeAiSkill(input)</script>',
      'apps/web/src/api/old.test.ts': 'openAiAssistant()',
    });
    const report = assertAiModelAccess(root, { gatewayImporters: ['apps/server/util/aiSkill/model.js'] });
    expect(report.violations).toEqual([]);
    expect(report.missingGatewaySnapshot).toEqual([]);
    expect(report.aiEntrySnapshot).toEqual([]);
  });

  it('旧助手不能靠恢复原文件、给入口改别名或传入旧白名单重新启用', () => {
    const files = {
      'apps/web/src/api/assistant.ts': "export const status = () => get('/assistant/status')",
      'apps/web/src/api/retired.ts': "export const pilot = () => post('/api/admin/ai-operations/assistant')",
      'apps/web/src/view/Panel.vue': "const panel = import('@/components/assistant/AssistantHost.vue')",
      'apps/web/src/view/Trial.vue': "import { status as load } from '@/api/assistantStatus'",
      'apps/web/src/utils/aiEntry.ts': 'export function openAiAssistant() {}',
      'apps/web/src/view/Legacy.vue': '<script setup>openAiAssistant()</script>',
      'apps/web/src/utils/alias.ts': "import { openAiAssistant as ask } from '@/utils/aiEntry'; ask()",
      'apps/web/src/utils/lazy.ts': "const entry = await import('@/utils/aiEntry')",
    };
    const report = scanAiModelAccess(fixture(files), { gatewayImporters: [], aiEntryCallers: Object.keys(files) });
    expect(report.aiEntrySnapshot).toEqual(Object.keys(files).sort());
    expect(report.violations).toHaveLength(Object.keys(files).length);
  });

  it('前端与共享包不能直接请求模型，合法的信息读取也不能掩盖第二次裸导入', () => {
    const files = {
      'apps/web/src/api/helper.ts': "fetch('https://example.com/chat/completions')",
      'packages/shared/helpers.js': "export { requestAi } from '../../apps/server/util/agent/aiGateway.js';",
      'apps/server/util/aiExecution/service.js':
        "import { getActiveProviderInfo } from '../agent/deepseekClient.js'; await import('../agent/deepseekClient.js');",
    };
    const report = scanAiModelAccess(fixture(files), { gatewayImporters: [] });
    expect(report.violations.map((v) => v.split(':')[0]).sort()).toEqual(Object.keys(files).sort());
  });

  it('失效的网关授权不能留给同路径的后续代码', () => {
    expect(() => assertAiModelAccess(fixture({}), { gatewayImporters: ['apps/server/util/removed.js'] })).toThrow(
      /removed\.js/u,
    );
  });
});
