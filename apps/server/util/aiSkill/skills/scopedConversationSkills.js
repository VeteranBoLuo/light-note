import { createGroundedResourceSkill } from './resourceSkillFactory.js';
import { AI_SCOPED_CONVERSATION_MAX_RESOURCES } from '@lightnote/shared/ai-skill-protocol';

import { createResourceTaskInputValidator } from '../inputValidators.js';
import tagAnalysisSkill from './tagAnalysisSkill.js';
import { planTagContext, validateTagQuestion } from '../tagReadingScope.js';

const MAX_SCOPED_RESOURCES = AI_SCOPED_CONVERSATION_MAX_RESOURCES;
const HISTORY_TURNS = 4;

const validateQuestion = createResourceTaskInputValidator({ defaultInstruction: '', questionRequired: true });

const noteDirectoryAskBase = createGroundedResourceSkill({
  id: 'note.ask_directory',
  domain: 'note',
  resourceTypes: ['note'],
  minResources: 1,
  maxResources: MAX_SCOPED_RESOURCES,
  taskLabel: '只根据当前笔记目录范围回答用户问题',
  defaultInstruction: '',
  questionRequired: true,
  systemRole:
    '你是轻笺笔记库的目录范围问答 Skill。目录范围由服务端固定；材料没有答案时必须明确说明，不能使用目录外知识补全。',
  historyTurns: HISTORY_TURNS,
  modelPolicy: { temperature: 0.15, maxTokens: 2_600 },
});

export const scopedConversationSkills = Object.freeze([
  Object.freeze({
    ...tagAnalysisSkill,
    id: 'tag.ask',
    modelPolicy: Object.freeze({ temperature: 0.15, maxTokens: 2600 }),
    contextPolicy: Object.freeze({
      ...tagAnalysisSkill.contextPolicy,
      allowConversation: true,
      historyTurns: HISTORY_TURNS,
    }),
    planContext: (options) => planTagContext({ ...options, asking: true }),
    validateInput: (input) => validateTagQuestion(input, validateQuestion),
  }),
  Object.freeze({
    ...noteDirectoryAskBase,
    providerPlanPolicy: Object.freeze({ ...noteDirectoryAskBase.providerPlanPolicy, contextAware: true }),
    contextPolicy: Object.freeze({
      ...noteDirectoryAskBase.contextPolicy,
      scopeMode: 'note_directory',
      selectorType: 'note_directory',
      resourceTypes: Object.freeze([]),
      minResources: 0,
      maxResources: 0,
      expandedResourceTypes: Object.freeze(['note']),
      minExpandedResources: 1,
      maxExpandedResources: MAX_SCOPED_RESOURCES,
    }),
  }),
]);
