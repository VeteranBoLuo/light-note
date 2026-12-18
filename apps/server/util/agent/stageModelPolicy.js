import { resolveDeepSeekVisionModel } from './deepseekModelPolicy.js';

function clean(value) {
  return String(value || '').trim();
}

export function resolveAgentStageModelOptions(stage, env = process.env) {
  const group = /^(?:image_recognition|vision)/iu.test(clean(stage)) ? 'VISION' : 'DEFAULT';
  // 视觉模型与通用文本 Provider 隔离。全局紧急切到千问时，不能把带图片的请求误发给文本模型。
  const providerOverride = clean(
    env[`AGENT_${group}_PROVIDER`] || (group === 'VISION' ? 'deepseek' : env.AGENT_LLM_PROVIDER || 'deepseek'),
  );
  const modelOverride = clean(
    env[`AGENT_${group}_MODEL`] ||
      (group === 'VISION' && providerOverride === 'deepseek' ? resolveDeepSeekVisionModel(env) : ''),
  );
  return {
    stageGroup: group.toLowerCase(),
    providerOverride,
    ...(modelOverride ? { modelOverride } : {}),
  };
}
