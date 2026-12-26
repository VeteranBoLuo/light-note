import { describe, expect, it } from 'vitest';
import { detectSignatures } from './signatureDetector.js';
import { ORGANIZE_SELECTED_ITEMS_MAX_COUNT } from '../../contentLimits.js';

const selectedResources = (count) => ({
  scope: 'selected',
  resourceTypes: ['note'],
  checks: ['title'],
  items: Array.from({ length: count }, (_, index) => ({ type: 'note', id: `resource-${index}` })),
});

const detectNumericAnomalies = (path, body, method = 'POST') =>
  detectSignatures({
    method,
    path,
    query: {},
    params: {},
    body,
    headersSummary: {},
    files: [],
  }).filter((item) => item.ruleCode === 'NUMERIC_PARAM_ANOMALY');

const detectRequestSignatures = (path, body, method = 'POST') =>
  detectSignatures({
    method,
    path,
    query: {},
    params: {},
    body,
    headersSummary: {},
    files: [],
  });

describe('请求参数异常检测', () => {
  it.each(['/todo/workspace', '/todo/workspace/group', '/todo/workspace/series'])(
    '待办工作区的合法排序枚举不会产生数值异常：%s',
    (path) => {
      for (const sort of ['smart', 'action', 'priority', 'due', 'newest', 'oldest']) {
        for (const route of [path, `/api${path}/`]) {
          expect(detectNumericAnomalies(route, { sort })).toEqual([]);
        }
      }
      expect(detectNumericAnomalies(path, { sort: 'unexpected' })).toContainEqual(
        expect.objectContaining({ ruleCode: 'NUMERIC_PARAM_ANOMALY', matchedField: 'body.sort' }),
      );
      expect(detectNumericAnomalies(path, { sort: 'smart' }, 'GET')).toHaveLength(1);
      expect(detectNumericAnomalies(path, { filters: { sort: 'smart' } })).toHaveLength(1);
    },
  );

  it('排序语义只匹配实际路由，真实 SQL 注入仍被检测', () => {
    for (const path of ['/other/todo/workspace', '/todo/workspace/other', '/todo/workspace/groups']) {
      expect(detectNumericAnomalies(path, { sort: 'smart' })).toHaveLength(1);
    }
    expect(detectRequestSignatures('/todo/workspace', { sort: 'UNION SELECT password FROM user' })).toContainEqual(
      expect.objectContaining({ ruleCode: 'SQL_UNION_SELECT', matchedField: 'body.sort' }),
    );
  });

  it.each([
    ['/todo/list', 'newest'],
    ['/api/todo/list', 'smart'],
    ['/todo/list', 'action'],
    ['/api/todo/list', 'priority'],
    ['/todo/list', 'due'],
    ['/inbox/list', 'oldest'],
    ['/search/global', 'relevance'],
    ['/api/search/global', 'updated'],
    ['/search/global', 'name'],
    ['/api/public-resources/search/combined','name'],
    ['/public-resources/search/combined','updated'],
    ['/bookmark/queryTagSpaces', 'default'],
    ['/api/bookmark/queryTagSpaces', 'recent'],
    ['/bookmark/queryTagSpaces', 'resourceDesc'],
    ['/bookmark/queryTagSpaces', 'nameAsc'],
    ['/bookmark/queryTagSpaceResources', 'updated'],
    ['/api/bookmark/queryTagSpaceResources', 'added'],
  ])('允许列表接口的合法排序枚举：%s %s', (path, sort) => {
    expect(detectNumericAnomalies(path, { sort, status: 'pending', keyword: '' })).toEqual([]);
  });

  it.each(['updated', 'newest', 'popular'])('允许共建广场真实载荷中的合法嵌套排序枚举：%s', (sort) => {
    for (const path of ['/featureRequest/listPublic', '/api/featureRequest/listPublic/']) {
      expect(detectNumericAnomalies(path, { filters: { sort, keyword: '' } })).toEqual([]);
    }
  });

  it('共建广场只豁免真实字段路径中的合法排序枚举', () => {
    expect(detectNumericAnomalies('/featureRequest/listPublic', { filters: { sort: 'DROP TABLE' } })).toEqual([
      expect.objectContaining({
        ruleCode: 'NUMERIC_PARAM_ANOMALY',
        matchedField: 'body.filters.sort',
      }),
    ]);
    expect(detectNumericAnomalies('/featureRequest/listPublic', { sort: 'updated' })).toEqual([
      expect.objectContaining({
        ruleCode: 'NUMERIC_PARAM_ANOMALY',
        matchedField: 'body.sort',
      }),
    ]);
    expect(detectNumericAnomalies('/featureRequest/listPublic', { filters: { sort: 'updated' } }, 'GET')).toEqual([
      expect.objectContaining({
        ruleCode: 'NUMERIC_PARAM_ANOMALY',
        matchedField: 'body.filters.sort',
      }),
    ]);
  });

  it('其他接口的数值排序字段仍会检测非数值内容', () => {
    expect(detectNumericAnomalies('/bookmark/updateSort', { sort: 'newest' })).toEqual([
      expect.objectContaining({
        ruleCode: 'NUMERIC_PARAM_ANOMALY',
        matchedField: 'body.sort',
      }),
    ]);
  });

  it.each(['relevance', 'updated', 'name'])('允许批量搜索选择协议的合法嵌套排序枚举：%s', (sort) => {
    expect(
      detectNumericAnomalies('/search/batchSelectionPreview', {
        selection: { mode: 'allMatching', query: { sort } },
      }),
    ).toEqual([]);
  });

  it('批量搜索选择协议的非法嵌套排序值仍会被检测', () => {
    expect(
      detectNumericAnomalies('/search/batchSelectionPreview', {
        selection: { mode: 'allMatching', query: { sort: 'DROP TABLE' } },
      }),
    ).toEqual([
      expect.objectContaining({
        ruleCode: 'NUMERIC_PARAM_ANOMALY',
        matchedField: 'body.selection.query.sort',
      }),
    ]);
  });

  it.each([
    ['错误方法', '/search/batchSelectionPreview', 'GET', { selection: { query: { sort: 'updated' } } }],
    ['错误字段', '/search/batchSelectionPreview', 'POST', { filters: { sort: 'updated' } }],
    ['普通排序错误方法', '/search/global', 'GET', { sort: 'updated' }],
  ])('%s 不受排序枚举白名单影响', (_label, path, method, body) => {
    expect(detectNumericAnomalies(path, body, method)).toEqual([
      expect.objectContaining({
        ruleCode: 'NUMERIC_PARAM_ANOMALY',
      }),
    ]);
  });

  it('列表接口不在白名单内的排序内容仍会被检测', () => {
    for (const path of [
      '/todo/list',
      '/search/global',
      '/bookmark/queryTagSpaces',
      '/bookmark/queryTagSpaceResources',
    ]) {
      expect(detectNumericAnomalies(path, { sort: 'DROP TABLE' })).toEqual([
        expect.objectContaining({
          ruleCode: 'NUMERIC_PARAM_ANOMALY',
          matchedField: 'body.sort',
        }),
      ]);
    }
  });

  it.each(['official', 'mentions_only', 'mentions', 'all'])('允许聊天室提醒设置的合法级别：%s', (level) => {
    for (const path of ['/community-chat/settings/notifications', '/api/community-chat/settings/notifications']) {
      expect(detectNumericAnomalies(path, { enabled: true, level }, 'PUT')).toEqual([]);
    }
  });

  it('聊天室提醒设置接口的非法级别仍会被检测', () => {
    expect(
      detectNumericAnomalies('/community-chat/settings/notifications', { enabled: true, level: 'unexpected' }, 'PUT'),
    ).toEqual([
      expect.objectContaining({
        ruleCode: 'NUMERIC_PARAM_ANOMALY',
        matchedField: 'body.level',
      }),
    ]);
  });

  it.each([
    ['其他接口', '/community-chat/other', 'PUT'],
    ['其他方法', '/community-chat/settings/notifications', 'POST'],
  ])('%s 的非数值 level 不受聊天室提醒枚举白名单影响', (_label, path, method) => {
    expect(detectNumericAnomalies(path, { level: 'all' }, method)).toEqual([
      expect.objectContaining({
        ruleCode: 'NUMERIC_PARAM_ANOMALY',
        matchedField: 'body.level',
      }),
    ]);
  });
});

describe('业务载荷语义检测', () => {
  it.each([500, ORGANIZE_SELECTED_ITEMS_MAX_COUNT])('整理预检的合法对象数组按条目预算检测：%s', (count) => {
    const body = selectedResources(count);
    expect(String(body.items).length).toBeGreaterThan(5000);
    expect(detectRequestSignatures('/api/organize/suggestions/previews/', body)).toEqual([]);
  });

  it('整理选择超出业务条目上限时仍记录溢出', () => {
    expect(
      detectRequestSignatures(
        '/organize/suggestions/previews',
        selectedResources(ORGANIZE_SELECTED_ITEMS_MAX_COUNT + 1),
      ),
    ).toContainEqual(expect.objectContaining({ ruleCode: 'PARAMETER_OVERFLOW', matchedField: 'body.items' }));
  });

  it('整理选择预算不扩散到错误方法、路由、字段或畸形载荷', () => {
    const body = selectedResources(500);
    for (const [path, payload, method] of [
      ['/organize/suggestions/previews', body, 'PUT'],
      ['/other', body, 'POST'],
      ['/organize/suggestions/previews', { ...body, items: undefined, selection: body.items }, 'POST'],
      ['/organize/suggestions/previews', { ...body, scope: 'all' }, 'POST'],
      ['/organize/suggestions/previews', { ...body, items: 'x'.repeat(6000) }, 'POST'],
      [
        '/organize/suggestions/previews',
        { ...body, items: body.items.map((item) => ({ ...item, extra: 'x' })) },
        'POST',
      ],
    ]) {
      expect(detectRequestSignatures(path, payload, method)).toContainEqual(
        expect.objectContaining({ ruleCode: 'PARAMETER_OVERFLOW' }),
      );
    }
  });

  it('整理选择的条目预算保留子字段注入与其他字段的异常检测', () => {
    const body = selectedResources(500);
    body.items[0].id = 'UNION SELECT password FROM user';
    expect(detectRequestSignatures('/organize/suggestions/previews', body)).toContainEqual(
      expect.objectContaining({ ruleCode: 'SQL_UNION_SELECT', matchedField: 'body.items[0].id' }),
    );
    expect(
      detectRequestSignatures('/organize/suggestions/previews', { ...body, cursor: 'x'.repeat(6000) }),
    ).toContainEqual(expect.objectContaining({ ruleCode: 'PARAMETER_OVERFLOW', matchedField: 'body.cursor' }));
  });

  it.each([
    ['/api/daily-review/items/6f1fbf56-31e4-4e87-8a58-c420ed3819ce/action', 'open'],
    ['/daily-review/items/6f1fbf56-31e4-4e87-8a58-c420ed3819ce/action', 'open_tag_space'],
    ['/daily-review/today/action', 'skip_today'],
    ['/api/daily-review/today/action/', 'resume_today'],
  ])('每日回顾合法 action 不产生注入证据：%s %s', (path, action) => {
    expect(detectRequestSignatures(path, { action })).toEqual([]);
  });

  it.each([
    ["' OR 1=1 --", 'SQL_BOOLEAN_COMMENT'],
    ['; rm -rf /tmp/x', 'COMMAND_INJECTION'],
  ])('每日回顾非法 action 回退到标识符上下文并命中 %s', (action, ruleCode) => {
    expect(
      detectRequestSignatures('/daily-review/items/6f1fbf56-31e4-4e87-8a58-c420ed3819ce/action', { action }),
    ).toContainEqual(expect.objectContaining({ ruleCode, matchedField: 'body.action' }));
  });

  it('合法 WebP Data URL 不会把 ;base64 误报为命令注入或参数溢出', () => {
    const thumbnail = `data:image/webp;base64,${Buffer.alloc(6000, 1).toString('base64')}`;
    const evidence = detectRequestSignatures('/note/uploadDrawingThumbnail', { thumbnail });
    expect(evidence.filter((item) => ['COMMAND_INJECTION', 'PARAMETER_OVERFLOW'].includes(item.ruleCode))).toEqual([]);
  });

  it('缩略图字段形态不合法时不会获得豁免，真实命令特征仍会命中', () => {
    expect(
      detectRequestSignatures('/note/uploadDrawingThumbnail', {
        thumbnail: 'data:image/webp;base64,AAAA;curl https://attacker.invalid',
      }),
    ).toContainEqual(expect.objectContaining({ ruleCode: 'COMMAND_INJECTION', matchedField: 'body.thumbnail' }));
  });

  it('通用命令规则区分 Data URL 分隔符与真实 shell 命令边界', () => {
    expect(detectRequestSignatures('/other', { payload: 'data:image/webp;base64,AAAA' })).not.toContainEqual(
      expect.objectContaining({ ruleCode: 'COMMAND_INJECTION' }),
    );
    expect(detectRequestSignatures('/other', { payload: ';base64 -d /tmp/input' })).toContainEqual(
      expect.objectContaining({ ruleCode: 'COMMAND_INJECTION', matchedField: 'body.payload' }),
    );
  });

  it('手绘场景在共享协议预算内不套用 5000 字符通用阈值，超限仍记录异常', () => {
    const accepted = detectRequestSignatures('/note/updateDrawingNote', {
      scene: `{"v":4,"data":"${'x'.repeat(6000)}"}`,
    });
    const oversized = detectRequestSignatures('/note/updateDrawingNote', { scene: 'x'.repeat(750_001) });
    expect(accepted).not.toContainEqual(expect.objectContaining({ ruleCode: 'PARAMETER_OVERFLOW' }));
    expect(oversized).toContainEqual(
      expect.objectContaining({ ruleCode: 'PARAMETER_OVERFLOW', matchedField: 'body.scene' }),
    );
  });

  it.each([
    ['/note/convertMode', { convertedContent: '正文'.repeat(3000) }],
    ['/note/exportFile', { contentBase64: Buffer.alloc(6000, 1).toString('base64') }],
    ['/bookmark/addTag', { iconUrl: `data:image/svg+xml;base64,${Buffer.alloc(6000, 1).toString('base64')}` }],
  ])('合法大载荷使用业务预算：%s', (path, body) => {
    expect(detectRequestSignatures(path, body)).not.toContainEqual(
      expect.objectContaining({ ruleCode: 'PARAMETER_OVERFLOW' }),
    );
  });

  it('书签分享文案允许多行输入，但其他 URL 字段仍检测 CRLF', () => {
    const multiline = '教程标题\n第一步\nhttps://example.com/article';
    expect(detectRequestSignatures('/bookmark/resolveUrl', { url: multiline })).not.toContainEqual(
      expect.objectContaining({ ruleCode: 'CRLF_INJECTION' }),
    );
    expect(detectRequestSignatures('/other', { callbackUrl: 'https://example.com/%0d%0aX-Test:1' })).toContainEqual(
      expect.objectContaining({ ruleCode: 'CRLF_INJECTION', matchedField: 'body.callbackUrl' }),
    );
  });

  it('书签多行输入只豁免 CRLF，私网 URL 仍保留 SSRF 证据', () => {
    expect(detectRequestSignatures('/bookmark/resolveUrl', { url: 'http://127.0.0.1/admin' })).toContainEqual(
      expect.objectContaining({ ruleCode: 'SSRF_PRIVATE_HOST', matchedField: 'body.url' }),
    );
  });

  it('笔记里点一下链接只比对已有书签，链接参数不会被当成攻击；读取标题仍保留 SSRF 证据', () => {
    const urls = ['https://wa.me/?text=a%0d%0aLocation:b', 'https://example.com/?q=<script>1</script>'];
    expect(detectRequestSignatures('/bookmark/lookupSavedUrls', { urls })).toEqual([]);
    expect(detectRequestSignatures('/bookmark/readPageTitle', { url: 'http://127.0.0.1/admin' })).toContainEqual(
      expect.objectContaining({ ruleCode: 'SSRF_PRIVATE_HOST', matchedField: 'body.url' }),
    );
  });

  it('业务字段策略只作用于精确路由，未知入口的超长同名字段仍会告警', () => {
    expect(detectRequestSignatures('/other', { scene: 'x'.repeat(6000) })).toContainEqual(
      expect.objectContaining({ ruleCode: 'PARAMETER_OVERFLOW', matchedField: 'body.scene' }),
    );
  });

  it.each([
    ['/ai/skills/execute', 'note.transform_text'],
    ['/api/ai/skills/stream/', 'note.transform_text'],
    ['/ai/skills/stream', 'note.explain_excerpt'],
    ['/ai/skills/stream', 'file.explain_excerpt'],
    ['/ai/skills/stream', 'bookmark.explain_excerpt'],
    ['/ai/skills/stream', 'note.translate_excerpt'],
    ['/ai/skills/stream', 'file.translate_excerpt'],
    ['/ai/skills/stream', 'bookmark.translate_excerpt'],
  ])('AI 选段原文中的 shell 命令不作为命令注入：%s %s', (path, skillId) => {
    const body = {
      skillId,
      input: { text: '先执行 sudo apt update && sudo apt full-upgrade -y，再安装面板。' },
    };
    expect(detectRequestSignatures(path, body)).not.toContainEqual(
      expect.objectContaining({ ruleCode: 'COMMAND_INJECTION', matchedField: 'body.input.text' }),
    );
  });

  it('AI 字段豁免不扩散到其他技能或未知路由', () => {
    const input = { text: 'sudo apt update && sudo apt full-upgrade -y' };
    expect(detectRequestSignatures('/ai/skills/stream', { skillId: 'help.answer', input })).toContainEqual(
      expect.objectContaining({ ruleCode: 'COMMAND_INJECTION', matchedField: 'body.input.text' }),
    );
    expect(detectRequestSignatures('/other', { skillId: 'note.transform_text', input })).toContainEqual(
      expect.objectContaining({ ruleCode: 'COMMAND_INJECTION', matchedField: 'body.input.text' }),
    );
  });
});
