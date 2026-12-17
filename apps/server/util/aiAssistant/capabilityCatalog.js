import { createHash } from 'node:crypto';
import { z } from 'zod';
import { agentCatalog, toolContract } from '../agentIntegration/tools.js';
import { listAiSkills, resolveAiSkill } from '../aiSkill/registry.js';
import { getAiProductFeatureState } from '../aiProductFeature.js';
import { capabilityPolicy, controls, permits, sharedTodoFlow, sharedTodoWrite } from './capabilityPolicy.js';
import { allowsWrites, pilotEnabled, pilotRevisions, writeState } from './pilot.js';
import { resourceQueries } from './resourceQuery.js';
import { assistantTodoQuery } from './todoQuery.js';
import { creationTools } from './review.js';

// 只补充展示文案与反查关系。模型可选集合仍由每一轮的业务范围决定。
const skillTitles = {
  'search.answer': '搜索问答',
  'help.answer': '帮助中心问答',
  'search.summarize_selected': '汇总搜索结果',
  'search.compare_selected': '对比搜索结果',
  'file.explain_excerpt': '文件划词解释',
  'file.summarize': '文件摘要',
  'file.ask': '文件问答',
  'file.compare': '文件对比',
  'file.create_note_preview': '从文件生成笔记预览',
  'note.explain_excerpt': '笔记划词解释',
  'note.batch_summarize': '批量汇总笔记',
  'note.batch_compare': '批量对比笔记',
  'note.create_from_sources': '从资料生成笔记',
  'note.transform_text': '改写笔记文字',
  'bookmark.summarize_page': '网页摘要',
  'bookmark.compare_pages': '网页对比',
  'bookmark.create_note_preview': '从书签生成笔记预览',
  'bookmark.parse_url': '解析书签',
  'todo.parse_draft': '解析待办草稿',
  'todo.breakdown': '拆解待办',
  'todo.related_resources': '待办关联资料',
  'note.extract_todos': '笔记提取待办',
  'file.extract_todos': '文件提取待办',
  'toolbox.extract_todos': '原文提取待办',
  'tag.analyze': '分析标签',
  'tag.ask': '标签问答',
  'note.ask_directory': '笔记目录问答',
  'toolbox.summarize_text': '文本摘要',
  'routine.weekly_report': '周报',
  'routine.daily_brief': '每日简报',
  'toolbox.material_to_note': '材料转笔记',
  'toolbox.translation': '翻译',
  'community.review_screen': '社区内容初审',
  'public_resource.review_screen': '公共资源初审',
};
const extract = 'tool:extract_todos';
const todo = 'flow:save_todo';
const bookmark = 'flow:save_bookmark';
const confirm = 'policy:confirmation';
const relations = [
  [extract, 'skill:note.extract_todos', 'skill:toolbox.extract_todos', todo],
  ['skill:note.extract_todos', todo, 'mcp:create_todo'],
  ['tool:prepare_bookmarks', bookmark],
  ['tool:propose_todo', todo],
  ['tool:revise_draft', todo, bookmark],
  [confirm, todo, bookmark, 'policy:pilot'],
  ['tool:query_todos', 'mcp:query_todos'],
  [todo, 'mcp:create_todo', 'mcp:save_todo_plan'],
  [sharedTodoFlow, todo, 'mcp:create_todo', 'mcp:save_todo_plan'],
  [bookmark, 'mcp:create_bookmark'],
  ['tool:search_resources', 'mcp:search_resources'],
  ['tool:search_knowledge', 'mcp:search_knowledge'],
  ['tool:get_note', 'mcp:get_note'],
];
const priority = [
  'skill:note.extract_todos',
  extract,
  todo,
  sharedTodoFlow,
  'mcp:create_todo',
  confirm,
  'tool:query_todos',
  'mcp:query_todos',
];

function definitions() {
  const rows = [];
  for (const [name, title, domain, description, input, output, tests] of [
    [
      'extract_todos',
      '提取本人待办',
      'todo',
      '从选中的笔记或粘贴原文提取本人事项。仅生成建议或核对卡。',
      'sourceRef · owner',
      '候选标题、原文依据',
      'B2 · D5',
    ],
    [
      'prepare_bookmarks',
      '提取书签',
      'bookmark',
      '从本轮资料提取链接并检查是否已收藏。',
      '',
      '未保存的候选书签',
      'R1 · R11',
    ],
    ['propose_todo', '拟定待办', 'todo', '根据本人明确要求拟定待办，时间不明时先追问。', '', '待核对草稿', 'R10 · R12'],
    [
      'revise_draft',
      '精简草稿标题',
      'assistant',
      '仅改本人的指定草稿，保留原稿对照。',
      '目标条目、原始标题',
      '候选标题',
      'B5',
    ],
    ['query_todos', '查询待办', 'todo', '', '', '', 'R4 · B7'],
    ['search_resources', '搜索资料', 'resource', '', '', '', 'R15'],
    ['search_knowledge', '搜索正文', 'resource', '', '', '', 'R15'],
    ['get_note', '读取笔记', 'note', '', '', '', 'R15'],
  ]) {
    const tool =
      resourceQueries[name] ??
      (name === 'query_todos' ? assistantTodoQuery : creationTools.find((t) => t.name === name));
    rows.push({
      id: 'tool:' + name,
      title,
      domain,
      entries: ['assistant'],
      description: description || tool.description,
      input: tool?.input ? z.toJSONSchema(tool.input, { io: 'input' }) : input,
      output: tool?.output ? z.toJSONSchema(tool.output) : output,
      version: tool?.version ?? 1,
      tests,
      guard: '本人网站会话、试点与本轮范围。模型不能传入账号或替用户确认。',
    });
  }
  for (const { id, domain, version, effect } of listAiSkills()) {
    const s = resolveAiSkill(id, version);
    const { resourceTypes, minResources, maxResources, allowConversation } = s.contextPolicy ?? {};
    const shared = ['note.extract_todos', 'toolbox.extract_todos'].includes(id);
    rows.push({
      id: 'skill:' + id,
      title: skillTitles[id] ?? id,
      domain,
      version,
      entries: s.internalOnly ? ['internal'] : shared ? ['assistant', 'page'] : ['page'],
      description: shared
        ? '从指定材料提取候选事项并附原文依据。保留原有确认和保存流程。'
        : s.internalOnly
          ? '仅供指定业务流程调用。'
          : effect === 'preview'
            ? '先生成预览，保存由原页面处理。'
            : '由所属页面调用，按当前业务范围返回结果。',
      input: { resourceTypes, minResources, maxResources, allowConversation },
      output: { effect, kind: s.outputContract?.kind, requireSources: s.outputContract?.requireSources },
      guard: (s.internalOnly ? s.allowedInternalCallers : s.allowedRoles)?.join(' · ') || '所属业务流程校验',
      tests: shared ? 'B2 · D5' : '',
    });
  }
  for (const item of agentCatalog()) {
    const contract = toolContract(item.name);
    rows.push({
      id: 'mcp:' + item.name,
      title: item.title,
      domain: item.group,
      entries: ['mcp'],
      version: 1,
      description: item.description,
      input: contract.inputSchema,
      output: contract.outputSchema,
      errors: contract.errors.map((e) => e.code),
      guard: item.scope + ' · 有效 MCP 授权，按资源归属和工具契约校验。',
      tests: item.name === 'query_todos' ? 'R4 · B7' : '',
    });
  }
  for (const [id, title, domain, description, input, output, tests] of [
    [
      sharedTodoFlow,
      '共用操作 · AI 新增待办',
      'todo',
      '统一限制助手确认与自动新增、站内 AI 草稿确认服务、MCP 直接新增和按计划新建。页面专项 AI 目前只给建议。普通手动新增、查看与编辑原计划不受影响。',
      '原入口授权、受理时的能力修订、待办创建参数',
      '各入口原有的保存结果',
      'M10',
    ],
    [
      todo,
      '助手保存待办',
      'todo',
      '逐项创建已核对的待办。混合卡任一保存流程停用，整张旧卡失效。',
      '本人确认的勾选项或经核实的单条自动新增、操作号',
      '待办与提醒的逐项回执',
      'R2 · E6',
    ],
    [
      bookmark,
      '助手保存书签',
      'bookmark',
      '逐条检查重复和授权，部分成功时保留已保存项。',
      '本人确认的勾选项或经核实的单条自动新增、操作号',
      '书签回执及重复状态',
      'R1 · R8',
    ],
    [
      confirm,
      '本人确认规则',
      'assistant',
      '仅查看不写入。独立试点内，本人可选自动新增单条明确的待办或书签。批量与提取仍需本人确认。',
      '试点写入上限、个人模式、版本',
      '实际生效模式',
      'R7 · B5',
    ],
    [
      'policy:pilot',
      '助手试点范围',
      'assistant',
      '由智能体管理维护试点成员、有效期和独立停写限制。',
      '审批范围、账号、有效期',
      '本轮可用范围',
      'B6 · E4',
    ],
  ])
    rows.push({
      id,
      title,
      domain,
      description,
      input,
      output,
      tests,
      version: 1,
      entries: id === sharedTodoFlow ? controls[id] : ['assistant'],
      guard: '身份、归属、确认、事务、幂等与结算校验始终生效。',
    });
  const all = new Set(rows.map((r) => r.id));
  for (const row of rows) {
    row.links = [
      ...new Set(relations.flatMap(([from, ...to]) => (from === row.id ? to : to.includes(row.id) ? [from] : []))),
    ].filter((id) => all.has(id));
  }
  return rows.sort((a, b) => (priority.indexOf(a.id) + 1 || 99) - (priority.indexOf(b.id) + 1 || 99));
}

let registry;
export function catalogDefinitions() {
  return (registry ??= definitions());
}

export async function controlContext(db, publishing = false) {
  // 与助手写入同序，先锁试点，再锁能力并重算影响范围。
  const [pilot] = await pilotRevisions(db, publishing ? 'LOCK IN SHARE MODE' : '');
  const pilotOpen = pilotEnabled(pilot);
  return {
    pilotOpen,
    pilotRevision: pilot?.revision ?? 0,
    writable: pilotOpen && allowsWrites(writeState(pilot)),
    skills: getAiProductFeatureState().skills,
    policy: await capabilityPolicy(db, publishing ? 'publish' : false),
  };
}

export function describeCapability(row, ctx) {
  const { id, entries, domain } = row;
  const proposal = creationTools.find((tool) => id === 'tool:' + tool.name);
  const scopes = entries.map((entry) => {
    const managed = controls[id]?.includes(entry) ?? false;
    const stopped = managed && ctx.policy.settings[id + '/' + entry] < 0;
    let blocked = '';
    if (id.startsWith('skill:') && ctx.skills[domain] !== true) blocked = 'domain';
    if (id === extract && !ctx.skills.toolbox && !ctx.skills.note) blocked = 'domain';
    if (entry === 'assistant') {
      if (!ctx.pilotOpen) blocked = 'pilot';
      else if (!ctx.writable && (id.startsWith('flow:') || proposal || ['tool:revise_draft', confirm].includes(id)))
        blocked = 'writes';
      else if (id.startsWith('skill:') && !permits(ctx.policy, [extract + '/assistant'])) blocked = 'tool';
    }
    if (
      !blocked &&
      ([todo, 'mcp:create_todo'].includes(id) || proposal?.flow === todo + '/assistant') &&
      !permits(ctx.policy, [sharedTodoWrite])
    )
      blocked = 'sharedWrite';
    if (!blocked && proposal && !permits(ctx.policy, [proposal.flow])) blocked = 'flow';
    return { entry, managed, stopped, blocked };
  });
  const open = scopes.filter((s) => !s.stopped && !s.blocked).length;
  const creatingPaused = id === 'mcp:save_todo_plan' && !permits(ctx.policy, [sharedTodoWrite]);
  const state = creatingPaused
    ? 'partial'
    : open === entries.length
      ? 'enabled'
      : open
        ? 'partial'
        : scopes.some((s) => s.stopped)
          ? 'stopped'
          : 'blocked';
  const stamp = createHash('sha256')
    .update(JSON.stringify([row, scopes, entries.includes('assistant') ? ctx.pilotRevision : null]))
    .digest('hex');
  const description = creatingPaused ? '共用新增已停用。只允许按原授权修改已有计划。' : row.description;
  return { ...row, description, state, scopes, stamp };
}

export async function readCatalog(db) {
  const ctx = await controlContext(db);
  const [stats] = await db.query(
    "SELECT skill_id,COUNT(*) AS calls,SUM(status='failed') AS failures FROM ai_executions WHERE created_at>=DATE_SUB(NOW(), INTERVAL 1 DAY) AND skill_id IS NOT NULL GROUP BY skill_id",
  );
  const usage = new Map(
    stats.map((s) => ['skill:' + s.skill_id, { calls: Number(s.calls), failures: Number(s.failures) }]),
  );
  const [history] = await db.query(
    'SELECT revision,target,operator_id AS operator,reason,UNIX_TIMESTAMP(created_at)*1000 AS time FROM ai_capability_revisions WHERE revision>1 AND revision<=? ORDER BY revision DESC LIMIT 20',
    [ctx.policy.revision],
  );
  const items = catalogDefinitions().map((row) => ({
    ...describeCapability(row, ctx),
    usage: row.id.startsWith('skill:') ? (usage.get(row.id) ?? { calls: 0, failures: 0 }) : null,
  }));
  return { revision: ctx.policy.revision, items, history };
}
