import { describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { AGENT_TOOLS, AGENT_TOOL_NAMES, agentCatalog, toolContract } from './tools.js';
import { callFilterParams } from './callLogs.js';
import { connectionGuide, connectionInstruction } from './connectionGuide.js';
import * as additional from './additionalResources.js';
import * as cloud from './cloud.js';
import * as bookmarkEdit from '../services/bookmarkEditService.js';
import * as cloudFolderTree from '../services/cloudFolderTreeService.js';
import { resolveAgentExpiry } from './grants.js';
import { agentLogPath } from './requestPolicy.js';
import { summarizeApiLogPayload } from '../logPolicy.js';
import { buildRequestContext } from '../security/requestContext.js';

describe('轻笺 MCP 工具契约', () => {
  it('待办创建只接收现有业务字段和可选清单，身份、操作号及权限不能由调用参数注入', () => {
    const { exampleInput, input } = AGENT_TOOLS.create_todo;
    expect(input.parse(exampleInput)).not.toHaveProperty('listId');
    expect(input.parse({ ...exampleInput, listId: ' A ' }).listId).toBe('A');
    for (const extra of [
      { listId: ' ' }, { listId: null }, { listId: 'a'.repeat(65) },
      { userId: 'owner' }, { verifyWrite: true }, { operationId: 'op' }, { tagIds: ['tag'] },
    ]) expect(input.safeParse({ ...exampleInput, ...extra }).success).toBe(false);
    const errors = toolContract('create_todo').errors.map(({ code }) => code);
    expect(errors).toEqual(expect.arrayContaining([
      'TODO_IDEMPOTENCY_CONFLICT', 'TODO_IDEMPOTENCY_PROCESSING', 'TODO_LIST_NOT_FOUND', 'TODO_RECEIPT_UNVERIFIED',
    ]));
  });

  it('标题投影不能请求原文或混用计数、整理页，批量资料标签不能扩展到待办', () => {
    const { input } = AGENT_TOOLS.search_resources;
    for (const params of [
      { fields: 'content' }, { fields: 'titles', result: 'count' }, { fields: 'titles', view: 'organize' },
    ]) expect(input.safeParse(params).success).toBe(false);
    const tags = AGENT_TOOLS.change_resource_tags;
    expect(tags.input.safeParse({ ...tags.exampleInput, items: [{ type: 'todo', id: 'a' }] }).success).toBe(false);
  });

  it('助手专用草稿不进入 MCP 目录，直接新增不接受助手模式或批准', () => {
    for (const name of ['prepare_bookmarks', 'extract_todos', 'propose_todo', 'revise_draft']) {
      expect(AGENT_TOOL_NAMES).not.toContain(name);
    }
    for (const name of ['create_todo', 'create_bookmark']) {
      const tool = AGENT_TOOLS[name];
      expect(tool.input.safeParse(tool.exampleInput).success).toBe(true);
      for (const extra of [{ mode: 'auto_execute' }, { approved: true }, { modeVersion: 1 }]) {
        expect(tool.input.safeParse({ ...tool.exampleInput, ...extra }).success).toBe(false);
      }
    }
  });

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

  it('导航给出可用候选，平台不支持或需求无匹配时返回空结果', async () => {
    const lookup = (query, platform) => AGENT_TOOLS.get_website_link.run({ query, platform }, {});
    const ambiguous = await lookup('导出');
    expect(ambiguous.status).toBe('multiple');
    expect(ambiguous.items.map(({ id }) => id)).toEqual(expect.arrayContaining(['note-export', 'data-backup']));
    expect(await lookup('把整个云文件夹移到回收站')).toEqual({ status: 'not_found', items: [] });
    expect(await lookup('导入浏览器书签', 'mobile')).toEqual({ status: 'not_found', items: [] });
    const capture = await lookup('浏览器收集', 'mobile');
    expect(new URL(capture.items[0].url).pathname).toBe('/browser-extension');
  });

  it('分页工具拒绝旧 limit 并保留每页上限，仅支持全量的工具接受 -1', () => {
    const names = [
      'query_cloud_files', 'list_cloud_folders',
      'search_trash', 'query_collection_forms', 'search_resources', 'query_todos',
      'query_note_tree', 'query_note_templates', 'query_tags',
      'query_duplicate_bookmarks', 'list_inbox_resources', 'list_points_entries', 'read_cloud_file_content',
      'list_unread_notifications', 'list_my_community_posts',
    ];
    for (const name of names) {
      const tool = AGENT_TOOLS[name];
      const accepts = (args) => tool.input.safeParse({ ...tool.exampleInput, ...args }).success;
      const max = name === 'read_cloud_file_content' ? 5 : 30;
      expect(accepts({ pageSize: 1 }), name).toBe(true);
      expect(accepts({ pageSize: max }), name).toBe(true);
      expect(accepts({ pageSize: max + 1 }), name).toBe(false);
      expect(accepts({ pageSize: 0 }), name).toBe(false);
      expect(accepts({ limit: 1 }), name).toBe(false);
      expect(accepts({ pageSize: -1 }), name).toBe(['list_cloud_folders', 'query_tags', 'query_note_tree'].includes(name));
    }
  });

  it('合并后的操作拒绝缺少定位、跨动作字段和错误页长', () => {
    const invalid = {
      query_todos: [{ action: 'overview', id: '1' }, { action: 'detail', pageSize: 2 }],
      update_note: [{ action: 'append', id: 'n', revision: 1, content: 'replacement' }, { action: 'replace', id: 'n', revision: 1 }],
      read_cloud_file_content: [{ source: 'parsed', id: '3', limit: 2 }, { source: 'original', id: '3', pageSize: 2 }],
      get_website_link: [{ resourceType: 'folder' }, { resourceType: 'folder', id: 'invalid' }, { query: '回收站', id: '1' }],
      create_note: [{ templateId: 'weekly', markdown: 'text', requestId: 'test-request' }],
      organize_cloud_item: [
        { type: 'folder', action: 'move', id: '1' },
        { type: 'file', action: 'rename', id: '1', name: 'new.txt', targetFolderId: '2' },
      ],
      get_bookmark: [{}, { id: 'b', url: 'https://example.invalid' }],
      query_tags: [{ action: 'resources', id: 't', pageSize: -1 }, { action: 'get', id: 't', keyword: 'k' }],
      query_note_templates: [{ action: 'get', id: 't', source: 'all' }],
      query_note_versions: [{ id: 'n', limit: 2 }],
      query_bookmark_archive: [{ id: 'b', action: 'status', offset: 0 }],
      query_duplicate_bookmarks: [{ groupKey: '0'.repeat(64), pageSize: 2 }],
      query_projects: [{ id: 'p', kind: 'writing' }],
      query_workshop_tasks: [{ id: 'j', page: 1 }],
      query_note_tree: [{ action: 'children', id: 'n' }, { action: 'path', id: 'n', offset: 0 }],
      query_collection_forms: [{ id: 'f', offset: 0 }, { id: 'f', keyword: 'k' }, { id: 'f', pageSize: 25 }],
      upload_cloud_file: [
        { action: 'prepare', uploadId: 'upload-test' }, { action: 'complete', requestId: 'upload-test' },
        { action: 'cancel', uploadId: 'upload-test', folderId: '42' }, { uploadId: 'upload-test' },
      ],
      set_todo_reminder: [
        { action: 'snooze', id: 'n', requestId: 'reminder-test' },
        { action: 'pause_week', id: 'n', at: '2030-12-12T12:00:00Z', requestId: 'reminder-test' },
        { action: 'resume', seriesId: 'series', requestId: 'reminder-test' },
      ],
      export_note: [
        { action: 'scope', id: 'n' }, { action: 'scope', rootNoteId: 'n', revision: 1 },
        { action: 'content', id: 'n', includeDescendants: true }, { action: 'content', id: 'n', offset: 1 },
      ],
      query_cloud_files: [{ keyword: '项目' }, { mode: 'search', order: 'size' }, { mode: 'search', mime: 'image/' }],
    };
    for (const [name, cases] of Object.entries(invalid)) {
      expect(Object.keys(toolContract(name).outputSchema.properties).length, name).toBeGreaterThan(0);
      for (const args of cases) expect(AGENT_TOOLS[name].input.safeParse(args).success, name).toBe(false);
    }
    const exportInput = AGENT_TOOLS.export_note.input;
    for (const args of [{}, { offset: 0 }, { revision: 2 }, { revision: 2, offset: 10 }]) {
      expect(exportInput.safeParse({ action: 'content', id: 'n', ...args }).success).toBe(true);
    }
    expect(AGENT_TOOLS.query_tags.input.safeParse({ action: 'resources', id: 't', pageSize: 30 }).success).toBe(true);
    expect(AGENT_TOOLS.organize_cloud_item.input.safeParse({ type: 'file', action: 'move', id: '1', targetFolderId: null }).success).toBe(true);
  });

  it('批量整理按原顺序返回结果，遇到失败仍执行后续项', async () => {
    const move = vi.spyOn(cloud, 'relocateOwnedFile')
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(Object.assign(new Error(), { code: 'FOLDER_NOT_FOUND' }))
      .mockResolvedValueOnce(undefined);
    const edit = vi.spyOn(bookmarkEdit, 'editOwnedBookmark').mockResolvedValue({ affectedRows: 1 });
    const grant = { userId: 'owner' };
    try {
      const files = [{ id: '1', targetFolderId: '4' }, { id: '2', targetFolderId: '8' }, { id: '3', targetFolderId: null }];
      const tool = AGENT_TOOLS.organize_cloud_item;
      expect(await tool.run(tool.input.parse({ action: 'move_files', items: files }), grant)).toEqual({
        items: [{ id: '1', ok: true }, { id: '2', ok: false, code: 'FOLDER_NOT_FOUND' }, { id: '3', ok: true }],
      });
      expect(move.mock.calls).toEqual(files.map(({ id, targetFolderId }) => [{ id, folderId: targetFolderId }, grant]));
      const changes = Array.from({ length: 32 }, (_, i) => ({ id: String(i + 1), description: '说明 ' + i }));
      const bookmarks = AGENT_TOOLS.update_bookmark;
      const input = { action: 'set_descriptions', items: changes };
      expect(bookmarks.input.safeParse({ ...input, items: [...changes, changes[0]] }).success).toBe(false);
      expect((await bookmarks.run(bookmarks.input.parse(input), grant)).items).toEqual(changes.map(({ id }) => ({ id, ok: true })));
      expect(edit.mock.calls.map(([change]) => change)).toEqual(changes.map(({ id, description }) => ({
        id, userId: grant.userId, input: { description },
      })));
    } finally {
      move.mockRestore();
      edit.mockRestore();
    }
  });

  it('简报读取失败时仍返回已选回顾，单独读取同一失败项仍然报错', async () => {
    const error = new Error('brief unavailable');
    const brief = vi.spyOn(additional, 'dailyBrief').mockRejectedValue(error);
    const review = vi.spyOn(additional, 'dailyReview').mockResolvedValue({
      generated: false, date: null, progress: { done: 0, total: 0, pending: 0 }, items: [],
    });
    const tool = AGENT_TOOLS.get_daily_workspace;
    try {
      const result = tool.output.parse(await tool.run({ include: ['brief', 'review'] }, { userId: 'owner' }));
      expect(result.unavailable).toEqual(['brief']);
      expect(result.review.generated).toBe(false);
      expect(result).not.toHaveProperty('brief');
      await expect(tool.run({ include: ['brief'] }, { userId: 'owner' })).rejects.toBe(error);
      expect(review).toHaveBeenCalledTimes(1);
    } finally {
      brief.mockRestore();
      review.mockRestore();
    }
  });

  it.each(['search_resources', 'search_knowledge'])('R15 %s 未指定类型沿用默认值，显式空类型、未知类型和伪造范围拒绝', name => {
    const { input } = AGENT_TOOLS[name];
    const args = name === 'search_resources' ? { keyword: '项目' } : { query: '项目' };
    expect(input.safeParse(args).success).toBe(true);
    for (const extra of [{ types: [] }, { types: ['note', 'unknown'] }, { resourceIds: ['n58'] }]) {
      expect(input.safeParse({ ...args, ...extra }).success).toBe(false);
    }
  });

  it('筛选计数和明细使用明确的工具参数，并拒绝混用筛选范围', async () => {
    const tool = AGENT_TOOLS.search_resources;
    for (const args of [{ hasDescription: false }, { tagState: 'untagged', noteType: 'text' }, { titleState: 'untitled' }]) {
      expect(tool.input.safeParse({ ...args, result: 'count' }).success).toBe(true);
      expect(tool.input.safeParse({ ...args, pageSize: 1 }).success).toBe(true);
      expect(tool.input.safeParse({ ...args, result: 'count', pageSize: 1 }).success).toBe(false);
    }
    for (const args of [{ hasDescription: false, types: ['note'] }, { noteType: 'text', hasDescription: false },
      { titleState: 'untitled', types: ['file'] }, { tagState: 'untagged', tagNames: ['个人'] }]) {
      await expect(tool.run(args, { userId: 'owner' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENTS' });
    }
    for (const args of [{ offset: 510 }, { offset: 10000 }]) {
      expect(AGENT_TOOLS.list_unread_notifications.input.safeParse(args).success).toBe(true);
    }
  });

  it('退役工具仅保留在审计查询，存量调用不会从历史中消失', () => {
    const history = callFilterParams(Date.now())[1];
    const retired = history.filter((name) => !AGENT_TOOL_NAMES.includes(name));
    expect(retired).toEqual(expect.arrayContaining(['search_notes', 'search_bookmarks', 'search_todos', 'search_files', 'list_cloud_files', 'list_note_export_scope']));
    for (const name of retired) expect(toolContract(name)).toBeNull();
    expect(history).toEqual(expect.arrayContaining(['create_note_in_parent', 'list_tags', 'query_tags']));
  });

  it('一次读取跨页目录时，保留全部父子关系及原有分页结果', async () => {
    const folders = Array.from({ length: 34 }, (_, i) => ({
      id: String(i + 1),
      name: String(i + 1),
      parent_id: i === 0 ? null : '1',
      full_path: i === 0 ? '1' : '1 / ' + (i + 1),
      direct_file_count: 0,
    }));
    const snapshot = vi.spyOn(cloudFolderTree, 'listOwnedCloudFolders').mockResolvedValue({ items: folders });
    try {
      const list = (input) => AGENT_TOOLS.list_cloud_folders.run(input, { userId: 'owner' });
      const first = await list({ pageSize: 30 });
      expect(first.nextOffset).toBe(30);
      const last = await list({ pageSize: 30, offset: first.nextOffset });
      expect(last.nextOffset).toBeNull();
      const all = await list({ pageSize: -1 });
      expect(all.items).toHaveLength(folders.length);
      expect(all).toEqual({ items: [...first.items, ...last.items], nextOffset: null });
      expect(all.items.map((folder) => folder.parentId)).toEqual(folders.map((folder) => folder.parent_id));
      expect(await list({ pageSize: -1, parentId: null })).toEqual({ items: [all.items[0]], nextOffset: null });
      await expect(list({ pageSize: -1, offset: 1 })).rejects.toMatchObject({ code: 'INVALID_ARGUMENTS' });
    } finally {
      snapshot.mockRestore();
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
    expect(whoami.output.parse(output)).toMatchObject({ expiresAt: null, toolCount: 1 });
    expect(output).not.toHaveProperty('permissions');
    expect((await whoami.run({ includePermissions: true }, { tools: ['whoami'] })).permissions).toEqual(['whoami']);
  });

  it('回收站分别注册回收、查询和恢复，一次恢复只接受一个非空资料 ID', async () => {
    expect(
      agentCatalog()
        .filter(({ group }) => group === 'trash')
        .map(({ name, action }) => [name, action]),
    ).toEqual([
      ['trash_resource', 'delete'],
      ['search_trash', 'read'],
      ['restore_trash_item', 'restore'],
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

  it('单条待办无需确认，批量状态修改须确认且最多接受 30 条', () => {
    const input = AGENT_TOOLS.set_todo_status.input;
    const parse = (ids, extra = {}) => input.safeParse({ ids, status: 'completed', ...extra }).success;
    const ids = Array.from({ length: 31 }, (_, i) => String(i + 1));
    expect(parse([])).toBe(false);
    expect(parse(ids.slice(0, 1))).toBe(true);
    expect(parse(ids.slice(0, 2))).toBe(false);
    expect(parse(ids.slice(0, 2), { confirmed: false })).toBe(false);
    expect(parse(ids.slice(0, 30), { confirmed: true })).toBe(true);
    expect(parse(ids, { confirmed: true })).toBe(false);
  });

  it('待办恢复要求同一条待办和本次回收标识', () => {
    const { id, trashId } = AGENT_TOOLS.trash_resource.exampleOutput;
    const restore = AGENT_TOOLS.restore_trash_item.input;
    expect(restore.safeParse({ resourceType: 'todo', id, trashId }).success).toBe(true);
    for (const args of [{ id }, { trashId }, { id, trashId: 'old' }, { id, trashId, all: true }]) {
      expect(restore.safeParse({ resourceType: 'todo', ...args }).success).toBe(false);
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
