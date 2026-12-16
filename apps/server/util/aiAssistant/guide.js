import { listAiSkills } from '../aiSkill/registry.js';
import { getAiProductFeatureState } from '../aiProductFeature.js';
import { hasAssistantAccess } from './access.js';
import { capabilityPolicy, extractionKeys, permits } from './capabilityPolicy.js';
import { DEFAULT_ASSISTANT_MODE, effectiveAssistantMode } from './permissionPolicy.js';
import { assistantTodoQuery } from './todoQuery.js';
import { creationTools } from './review.js';

// 账号专属目录只投影经审核的场景与操作方式。公开帮助仍走公开知识库，试点场景不进入索引。
export function guideScenes({ policy, controls, preferences, skills = getAiProductFeatureState().skills }) {
  const scenes = [];
  const registry = listAiSkills({ includeInternal: false });
  const enabled = (id) => registry.some((s) => s.id === id && skills[s.domain] === true);
  const add = (key, entry, confirm = false) => scenes.push({ key, entry, confirm });
  if (policy && controls) {
    const canWrite = effectiveAssistantMode(policy, preferences ?? { mode: DEFAULT_ASSISTANT_MODE }) !== 'view_only';
    if (enabled('note.extract_todos') && permits(controls, extractionKeys(true))) {
      add('extract', 'assistant', canWrite && permits(controls, ['flow:save_todo/assistant']));
    }
    if (assistantTodoQuery.name === 'query_todos') add('today', 'assistant');
    if (
      canWrite &&
      permits(controls, ['flow:save_bookmark/assistant']) &&
      creationTools.some((t) => t.name === 'prepare_bookmarks')
    ) {
      add('links', 'assistant', true);
    }
  }
  if (enabled('note.explain_excerpt')) add('explain', 'page');
  if (enabled('note.transform_text')) add('title', 'page');
  return scenes;
}

export async function readGuide(db, req, readPolicy) {
  const owner = String(req.user.id);
  if (!(await hasAssistantAccess(db, req, owner))) return { scenes: [] };
  const policy = await readPolicy(owner);
  if (!policy || policy.userId !== owner)
    return { scenes: (await hasAssistantAccess(db, req, owner)) ? guideScenes({}) : [] };
  const controls = await capabilityPolicy(db);
  const [[preferences]] = await db.query('SELECT mode FROM ai_assistant_preferences WHERE user_id=?', [owner]);
  const current = await readPolicy(owner);
  if (current?.userId !== owner || current.version !== policy.version || !(await hasAssistantAccess(db, req, owner)))
    return { scenes: [] };
  return { scenes: guideScenes({ policy, controls, preferences }) };
}
