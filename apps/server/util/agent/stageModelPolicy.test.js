import { describe, expect, it } from 'vitest';
import { resolveAgentStageModelOptions } from './stageModelPolicy.js';

describe('页面 AI 模型策略', () => {
  it.each(['intent_compiler', 'execution_planner', 'note_draft', 'final'])('已退出的阶段 %s 不再单独选模型', (stage) => {
    expect(resolveAgentStageModelOptions(stage, {
      AGENT_INTENT_PROVIDER: 'qwen',
      AGENT_PLANNER_MODEL: 'unused',
      AGENT_NOTE_DRAFT_PROVIDER: 'qwen',
      AGENT_COMPOSER_MODEL: 'unused',
      AGENT_DEFAULT_MODEL: 'deepseek-flash',
    })).toEqual({ stageGroup: 'default', providerOverride: 'deepseek', modelOverride: 'deepseek-flash' });
  });

  it('视觉阶段不继承全局文本备用供应商，并使用独立模型名', () => {
    expect(
      resolveAgentStageModelOptions('image_recognition', {
        AGENT_LLM_PROVIDER: 'qwen',
        DEEPSEEK_VISION_MODEL: 'deepseek-vision-test',
      }),
    ).toEqual({
      stageGroup: 'vision',
      providerOverride: 'deepseek',
      modelOverride: 'deepseek-vision-test',
    });
  });

  it('文本配置优先，未配置时继承全局 Provider', () => {
    expect(
      resolveAgentStageModelOptions('skill_note_explain_excerpt', {
        AGENT_LLM_PROVIDER: 'deepseek',
        AGENT_DEFAULT_PROVIDER: 'qwen',
        AGENT_DEFAULT_MODEL: 'qwen-text-test',
      }),
    ).toEqual({ stageGroup: 'default', providerOverride: 'qwen', modelOverride: 'qwen-text-test' });
    expect(resolveAgentStageModelOptions('unknown', { AGENT_LLM_PROVIDER: 'qwen' })).toEqual({
      stageGroup: 'default',
      providerOverride: 'qwen',
    });
  });
});

it('文本备用切换与文本模型覆盖不改变默认多模态模型，视觉阶段覆盖优先', () => {
  expect(
    resolveAgentStageModelOptions('vision', { AGENT_LLM_PROVIDER: 'qwen', DEEPSEEK_MODEL: 'deepseek-v4-pro' }),
  ).toEqual({ stageGroup: 'vision', providerOverride: 'deepseek', modelOverride: 'deepseek-flash' });
  expect(
    resolveAgentStageModelOptions('vision', {
      AGENT_VISION_MODEL: 'stage-vision',
      DEEPSEEK_VISION_MODEL: 'legacy-vision',
    }).modelOverride,
  ).toBe('stage-vision');
});
