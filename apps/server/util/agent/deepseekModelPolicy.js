import { resolveLightNoteRuntime } from '../databaseConnectionSafety.js';

export const OPENROUTER_FLASH_MODEL = 'deepseek/deepseek-v4.1-flash-1214';

// 本机的助手、图片识别和修复调用即使显式指定 DeepSeek，也只能使用本机出口。
// 未声明运行环境按项目默认的本地环境处理。单测保留官方协议的模拟覆盖。
export function usesLocalOpenRouter(env = process.env) {
  const { runtime } = resolveLightNoteRuntime(env);
  if (runtime === 'test' && env.NODE_ENV === 'test' && env.LIGHTNOTE_LOCAL_TEST !== '1') return false;
  const production = runtime === 'production';
  if (
    (production && (env.LIGHTNOTE_LOCAL_TEST === '1' || env.NODE_ENV === 'development')) ||
    (!production && env.NODE_ENV === 'production')
  ) {
    throw Object.assign(new Error('AI 运行环境冲突'), { code: 'AI_PROVIDER_ENV_CONFLICT', retryable: false });
  }
  return !production;
}

// 官方 Flash 别名同时支持文本和图片；升级默认值只在此处维护。
export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-flash';
export const DEEPSEEK_FLASH_MODELS = Object.freeze([
  DEFAULT_DEEPSEEK_MODEL,
  'deepseek-v4-flash',
  'deepseek-v4-flash-vision-exp',
]);
export const MAX_DEEPSEEK_IMAGE_TOKENS = 1024;

export function assertDeepSeekFlashModel(model) {
  if (!DEEPSEEK_FLASH_MODELS.includes(model)) {
    const error = new Error('DeepSeek 仅允许使用 Flash 模型');
    error.code = 'AI_PROVIDER_MODEL_NOT_ALLOWED';
    error.status = 503;
    error.retryable = false;
    throw error;
  }
  return model;
}

// 不继承 DEEPSEEK_MODEL：它可能被覆盖为不支持图片的文本模型。
export function resolveDeepSeekVisionModel(env = process.env, fallback = DEFAULT_DEEPSEEK_MODEL) {
  return (
    [env.AGENT_VISION_MODEL, env.DEEPSEEK_VISION_MODEL, fallback]
      .map((value) => String(value || '').trim())
      .find(Boolean) || DEFAULT_DEEPSEEK_MODEL
  );
}
