import { describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { AGENT_TOOLS, AGENT_TOOL_NAMES, agentCatalog, toolContract } from './tools.js';
import { connectionGuide, connectionInstruction } from './connectionGuide.js';
import { resolveAgentExpiry } from './grants.js';
import { agentLogPath } from './requestPolicy.js';
import { summarizeApiLogPayload } from '../logPolicy.js';
import { buildRequestContext } from '../security/requestContext.js';

describe('轻笺 MCP 工具契约', () => {
  it('公开目录和 Root 说明源自同一注册表，脱敏样例符合模式', () => {
    expect(agentCatalog().map(({ name }) => name)).toEqual(AGENT_TOOL_NAMES);
    expect(toolContract('constructor')).toBeNull();
    for (const tool of Object.values(AGENT_TOOLS)) {
      const contract = toolContract(tool.name);
      expect(contract.permission).toBe('lightnote_mcp_grant');
      expect(contract.errors.every(({ message }) => !!message)).toBe(true);
      expect(tool.input.safeParse(contract.exampleInput).success, tool.name).toBe(true);
      expect(tool.output.safeParse(contract.exampleOutput).success, tool.name).toBe(true);
    }
  });

  it('可复制内容仅启动连接，指南公开现代和兼容连接参数', () => {
    const guide = connectionGuide();
    const instruction = connectionInstruction({ accessToken: 'test-token', expiresAt: '2030-01-30T16:00:00Z' });
    expect(instruction).not.toContain(guide.redeem.url);
    expect(instruction).toContain(guide.mcp.url);
    expect(instruction).toContain('Authorization: Bearer test-token');
    expect(instruction).toContain('whoami');
    expect(instruction).not.toContain('create_note');
    expect(guide.mcp.example.params._meta['io.modelcontextprotocol/protocolVersion']).toBe(
      guide.mcp.headers['MCP-Protocol-Version'],
    );
  });

  it.each([
    ['1', 'http://localhost:15173'],
    ['0', 'https://boluo66.top'],
  ])('中英文接入指令和指南统一使用 %s 环境的地址 %s', (localTest, origin) => {
    const grant = { accessToken: 'test-token', expiresAt: '2030-01-30T16:00:00Z' };
    vi.stubEnv('LIGHTNOTE_LOCAL_TEST', localTest);
    vi.stubEnv('LIGHTNOTE_LOCAL_PORT_OFFSET', '0');
    try {
      const guide = connectionGuide();
      const guideUrl = origin + '/api/agent/v1/guide';
      expect(guide.redeem.url).toBe(origin + '/api/agent/v1/redeem');
      expect(guide.mcp.url).toBe(origin + '/api/agent/v1/mcp');
      for (const language of ['zh', 'en']) {
        const instruction = connectionInstruction(grant, language);
        expect(instruction.match(/https?:\/\/[^\s]+?\/api\/agent\/v1\/(?:guide|redeem|mcp)/g)).toEqual([
          guideUrl, guide.mcp.url,
        ]);
        expect(instruction).not.toContain('HTTPS POST');
      }
      expect(guide.instructions.join('\n')).not.toContain('HTTPS POST');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('自动接入在配置前确认新对话可以读取凭据，再核对已保存的连接', () => {
    const grant = { accessToken: 'test-token', expiresAt: null };
    const zh = connectionInstruction(grant, 'zh');
    const en = connectionInstruction(grant, 'en');
    const guide = connectionGuide();
    const zhPreflight = zh.split('\n\n').find((paragraph) => paragraph.includes('确认客户端支持'));
    const enPreflight = en.split('\n\n').find((paragraph) => paragraph.includes('stop before registering'));
    expect(zh).toContain('通过已保存的连接调用 tools/list 和 whoami');
    expect(zhPreflight).toContain('在用户级保存 MCP 连接和认证，供新对话使用');
    expect(enPreflight).toContain('connection and its authentication for new chats');
    expect(zhPreflight).toContain('「手动配置」');
    expect(zh).toContain('同一令牌可在多个支持的客户端使用');
    expect(zh).toContain('本机私有的用户级 MCP 配置');
    expect(en).toContain('private local user-level MCP configuration');
    expect(guide.instructions.join('\n')).toContain('private local user-level MCP configuration');
    expect(zh.indexOf(zhPreflight)).toBeLessThan(zh.indexOf(guide.mcp.url));
    expect(en.indexOf(enPreflight)).toBeLessThan(en.indexOf(guide.mcp.url));
    expect(guide.instructions.join('\n')).toContain('direct check explicitly requested by the user');
    for (const instruction of [zh, en]) {
      const [verify, memory] = instruction.split('\n\n').slice(-2);
      expect(verify).toMatch(/^3\. .*tools\/list.*whoami/);
      expect(memory).toMatch(/^4\. /);
      expect(memory).toContain('LightNote');
      expect(memory).not.toContain(grant.accessToken);
      if (instruction === en) {
        expect(memory).toContain('global or system memory that applies to new chats');
        expect(guide.instructions).toContain(verify.slice(3));
        expect(guide.instructions).toContain(memory.slice(3));
      } else {
        expect(memory).toContain('对新会话生效的全局或系统记忆');
      }
    }
    for (const text of [zh, en, ...guide.instructions]) {
      expect(text).not.toMatch(/codex|claude|trae|deepseek|macos|windows|keychain|http_headers_helper|bearer_token_env_var/i);
    }
  });

  it('永久授权在接入说明和账号核对里使用授权有效期', async () => {
    const instruction = connectionInstruction({ accessToken: 'test-token', expiresAt: null });
    expect(instruction).toContain('永久有效');
    const whoami = AGENT_TOOLS.whoami;
    const output = await whoami.run({}, {
      userId: whoami.exampleOutput.accountId, name: '示例用户', expiresAt: null, tools: ['whoami'],
    });
    expect(whoami.output.parse(output).expiresAt).toBeNull();
  });

  it('回收站只注册查询和恢复，一次恢复只接受一个非空资料 ID', async () => {
    expect(
      agentCatalog()
        .filter(({ group }) => group === 'trash')
        .map(({ name, action }) => [name, action]),
    ).toEqual([
      ['search_trash', 'read'],
      ['restore_trash_item', 'restore'],
      ['search_trashed_todos', 'read'],
      ['restore_trashed_todo', 'restore'],
    ]);
    const restore = AGENT_TOOLS.restore_trash_item;
    for (const input of [
      { resourceType: 'note' },
      { resourceType: 'note', id: '  ' },
      { resourceType: 'note', ids: ['selected'] },
      { resourceType: 'note', id: 'selected', all: true },
      { resourceType: 'file', id: '12', permanently: true },
    ]) {
      expect(restore.input.safeParse(input).success).toBe(false);
    }
    await expect(restore.run({ resourceType: 'file', id: '12-extra' }, { userId: 'owner' })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENTS',
    });
  });

  it('待办恢复要求同一条待办和本次回收标识', () => {
    const { id, trashId } = AGENT_TOOLS.trash_todo.exampleOutput;
    const restore = AGENT_TOOLS.restore_trashed_todo.input;
    expect(restore.safeParse({ id, trashId }).success).toBe(true);
    for (const args of [{ id }, { trashId }, { id, trashId: 'old' }, { id, trashId, all: true }]) {
      expect(restore.safeParse(args).success).toBe(false);
    }
  });

  it('书签导入按网站备份表头预览 XLSX，拒绝无效压缩包和多个来源', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('书签');
    sheet.addRow(['书签名', '网址', '描述', '标签']);
    sheet.addRow(['示例', 'https://example.invalid/', '说明', '项目|参考']);
    const xlsxBase64 = Buffer.from(await workbook.xlsx.writeBuffer()).toString('base64');
    const preview = AGENT_TOOLS.preview_bookmark_import;
    expect(await preview.run(preview.input.parse({ xlsxBase64 }))).toMatchObject({ total: 1, valid: 1 });
    await expect(preview.run({ xlsxBase64, items: [] })).rejects.toMatchObject({ code: 'INVALID_ARGUMENTS' });
    await expect(preview.run({ xlsxBase64: 'bm90LXhsc3g=' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENTS' });
  });
});

describe('轻笺 MCP 授权的截止时间与日志', () => {
  const now = Date.parse('2030-02-01T00:00:00.000Z');
  const day = 86_400_000;
  it('默认三十天，自定义只接受未来三十天内存在的日历时间', () => {
    expect(resolveAgentExpiry({}, now)).toBe(now + 30 * day);
    expect(resolveAgentExpiry({ expiresAt: null }, now)).toBeNull();
    expect(resolveAgentExpiry({ durationMinutes: 30 }, now)).toBe(now + 30 * 60_000);
    expect(resolveAgentExpiry({ expiresAt: '2030-02-01T08:30+08:00' }, now)).toBe(now + 30 * 60_000);
    for (const input of [
      { expiresAt: '2030-02-31T07:00:00Z' },
      { expiresAt: new Date(now).toISOString() },
      { expiresAt: new Date(now + 30 * day + 1).toISOString() },
      { expiresAt: new Date(now + day).toISOString(), durationMinutes: 30 },
      { expiresAt: null, durationMinutes: 30 },
    ]) {
      expect(() => resolveAgentExpiry(input, now)).toThrow(expect.objectContaining({ code: 'INVALID_EXPIRY' }));
    }
  });

  it('安全检测得到原始请求，日志只得到静态路径和摘要', () => {
    const originalUrl = '/Agent/v1/files/private-id/content?accessCode=private-code';
    const body = { params: { arguments: { content: 'private note' } } };
    const headers = { authorization: 'Bearer private-token', referer: 'https://example.invalid/?private' };
    const request = { method: 'GET', originalUrl, path: '/Agent/v1/files/private-id/content', body, headers };
    expect(agentLogPath(originalUrl)).toBe('/agent/v1/files/:id/content');
    expect(agentLogPath('/Agent/v1/note-imports/private-id/upload')).toBe('/agent/v1/note-imports/:id/upload');
    const context = buildRequestContext(request);
    expect(context.body).toBe(body);
    expect(context.privateAgent).toBe(true);
    expect(context.headersSummary).toEqual({});
    expect(context.payloadSummary).toEqual(summarizeApiLogPayload(originalUrl, body));
    expect(context.originalUrl).not.toContain('private');
  });
});
