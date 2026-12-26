import { createHash } from 'node:crypto';
import { agentCatalog, toolContract } from '../agentIntegration/tools.js';
import { listAiSkills, resolveAiSkill } from '../aiSkill/registry.js';
import { getAiProductFeatureState } from '../aiProductFeature.js';
import { capabilityPolicy, controls, permits, sharedTodoFlow, sharedTodoWrite } from './capabilityPolicy.js';

// 只补充展示文案与反查关系。权限和能力仍由各入口在执行时复核。
const skillTitles = {
  'search.answer': '搜索问答',
  'help.answer': '帮助中心问答',
  'search.summarize_selected': '汇总搜索结果',
  'search.compare_selected': '对比搜索结果',
  'file.explain_excerpt': '文件划词解释',
  'file.translate_excerpt': '文件划词翻译',
  'file.summarize': '文件摘要',
  'file.ask': '文件问答',
  'file.compare': '文件对比',
  'file.create_note_preview': '从文件生成笔记预览',
  'note.explain_excerpt': '笔记划词解释',
  'note.translate_excerpt': '笔记划词翻译',
  'note.batch_summarize': '批量汇总笔记',
  'note.batch_compare': '批量对比笔记',
  'note.create_from_sources': '从资料生成笔记',
  'note.transform_text': '改写笔记文字',
  'bookmark.explain_excerpt': '网页存档划词解释',
  'bookmark.translate_excerpt': '网页存档划词翻译',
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
const related = [
  'skill:note.extract_todos',
  'skill:file.extract_todos',
  'skill:toolbox.extract_todos',
  'mcp:create_todo',
  'mcp:save_todo_plan',
];
const priority = ['skill:note.extract_todos', sharedTodoFlow, 'mcp:create_todo', 'mcp:query_todos'];

function definitions() {
  const rows = [];
  for (const { id, domain, version, effect } of listAiSkills()) {
    const s = resolveAiSkill(id, version);
    const { resourceTypes, minResources, maxResources, allowConversation } = s.contextPolicy ?? {};
    const shared = ['note.extract_todos', 'toolbox.extract_todos', 'file.extract_todos'].includes(id);
    rows.push({
      id: 'skill:' + id,
      title: skillTitles[id] ?? id,
      domain,
      version,
      entries: s.internalOnly ? ['internal'] : ['page'],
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
    });
  }
  rows.push({
    id: sharedTodoFlow,
    title: '共享待办新增',
    domain: 'todo',
    description: '控制 MCP 直接新增、按计划新建和草稿服务提交。站内页面尚未接入该草稿服务。手动新增、查询和修改已有计划不受影响。',
    input: '原入口授权、受理时的能力修订、待办创建参数',
    output: '各入口原有的保存结果',
    version: 1,
    entries: [controls[sharedTodoFlow]],
    guard: '提交时复核归属、授权和能力修订。',
  });
  for (const row of rows) {
    row.links = row.id === sharedTodoFlow ? related : related.includes(row.id) ? [sharedTodoFlow] : [];
  }
  return rows.sort((a, b) => (priority.indexOf(a.id) + 1 || 99) - (priority.indexOf(b.id) + 1 || 99));
}

let registry;
export function catalogDefinitions() {
  return (registry ??= definitions());
}

export async function controlContext(db, publishing = false) {
  return {
    skills: getAiProductFeatureState().skills,
    policy: await capabilityPolicy(db, publishing ? 'publish' : false),
  };
}

export function describeCapability(row, ctx) {
  const { id, entries, domain } = row;
  const scopes = entries.map((entry) => {
    const managed = controls[id] === entry;
    const stopped = managed && ctx.policy.settings[id + '/' + entry] < 0;
    let blocked = '';
    if (id.startsWith('skill:') && ctx.skills[domain] !== true) blocked = 'domain';
    if (id === 'mcp:create_todo' && !permits(ctx.policy, sharedTodoWrite)) blocked = 'sharedWrite';
    return { entry, managed, stopped, blocked };
  });
  const open = scopes.filter((s) => !s.stopped && !s.blocked).length;
  const creatingPaused = id === 'mcp:save_todo_plan' && !permits(ctx.policy, sharedTodoWrite);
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
    .update(JSON.stringify([row, scopes]))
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
