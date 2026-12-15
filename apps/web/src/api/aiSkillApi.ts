import { getActivePinia } from 'pinia';
import useUserStore from '@/store/useUser';
import i18n from '@/i18n';
import { withForegroundActivity } from '@/http/requestActivity';
import request, { apiBaseGet, apiBasePost, type RequestOptions } from '@/http/request';
import {
  validateAiSkillResponse,
  type AiSkillRequest,
  type AiSkillResponse,
} from '@lightnote/shared/ai-skill-protocol';
import { isAiQuotaErrorCode } from '@lightnote/shared/ai-quota-protocol';

export class AiSkillApiError extends Error {
  code: string;
  status: number;
  isPublicMessage: boolean;
  billingMode?: 'daily_and_permanent' | 'permanent_only';
  requiredTokens?: number;
  availableTokens?: number;

  constructor(
    code: string,
    message: string,
    status = 500,
    isPublicMessage = false,
    details: { requiredTokens?: unknown; availableTokens?: unknown; billingMode?: unknown } = {},
  ) {
    super(message);
    this.name = 'AiSkillApiError';
    this.code = code;
    this.status = status;
    this.isPublicMessage = isPublicMessage;
    if (details.billingMode === 'permanent_only' || details.billingMode === 'daily_and_permanent') this.billingMode = details.billingMode;
    const requiredTokens = Number(details.requiredTokens);
    const availableTokens = Number(details.availableTokens);
    if (Number.isFinite(requiredTokens)) this.requiredTokens = Math.max(0, Math.floor(requiredTokens));
    if (Number.isFinite(availableTokens)) this.availableTokens = Math.max(0, Math.floor(availableTokens));
  }
}

const PUBLIC_TRANSPORT_ERROR_CODES = new Set(['NETWORK_ERROR', 'OFFLINE', 'REQUEST_TIMEOUT']);

export function getAiSkillPublicErrorMessage(cause: unknown) {
  if (!(cause instanceof AiSkillApiError) || !cause.isPublicMessage) return '';
  return String(cause.message || '').trim();
}

function normalizeAiSkillApiError(cause: unknown, fallbackCode = 'AI_SKILL_FAILED') {
  if (cause instanceof AiSkillApiError) return cause;
  const value = cause as any;
  const envelope = value?.response?.data;
  const status = Number(envelope?.status || value?.status || value?.response?.status || 500);
  const code = String(envelope?.data?.code || value?.data?.code || value?.code || fallbackCode);
  const message = String(envelope?.msg || value?.message || 'AI 能力暂时不可用');
  const details = envelope?.data || value?.data || value;
  const isPublicMessage =
    typeof envelope?.msg === 'string' ||
    /^HTTP_\d{3}$/u.test(code) ||
    PUBLIC_TRANSPORT_ERROR_CODES.has(code) ||
    isAiQuotaErrorCode(code);
  return new AiSkillApiError(code, message, Number.isFinite(status) ? status : 500, isPublicMessage, details);
}

function assertSuccessEnvelope(response: any, fallbackCode: string) {
  if (Number(response?.status) === 200) return response.data;
  throw new AiSkillApiError(
    String(response?.data?.code || fallbackCode),
    String(response?.msg || 'AI 能力暂时不可用'),
    Number(response?.status || 500),
    true,
    response?.data || {},
  );
}

export function createAiSkillRequest({
  skillId,
  skillVersion = 1,
  threadId = null,
  input,
  resourceRefs = [],
  scopeSelector,
  surface,
}: {
  skillId: string;
  skillVersion?: number;
  threadId?: string | null;
  input: Record<string, unknown>;
  resourceRefs?: AiSkillRequest['scope']['resourceRefs'];
  scopeSelector?: AiSkillRequest['scope']['selector'];
  surface: string;
}): AiSkillRequest {
  const requestId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (part) => {
          const value = Math.floor(Math.random() * 16);
          return (part === 'x' ? value : (value & 0x3) | 0x8).toString(16);
        });
  let timezone = 'Asia/Singapore';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || timezone;
  } catch {}
  const browserLocale = typeof navigator === 'undefined' ? '' : navigator.language;
  const pageLocale = typeof document === 'undefined' ? '' : document.documentElement.lang;
  return {
    protocolVersion: 1,
    requestId,
    skillId,
    skillVersion,
    threadId,
    input,
    scope: { resourceRefs, ...(scopeSelector ? { selector: scopeSelector } : {}) },
    client: { locale: pageLocale || browserLocale || 'zh-CN', timezone, surface },
  };
}

export interface AiProductFeatureState {
  protocolVersion: 1;
  kernelEnabled: boolean;
  skills: Record<string, boolean>;
  archive: { readonly: true };
  availableSkills: Array<{ id: string; version: number; domain: string; effect: 'read' | 'preview' }>;
}

export async function getAiSkillsConfig(): Promise<AiProductFeatureState> {
  try {
    const response = await apiBaseGet('/api/ai/skills/config', undefined, { silent: true });
    return assertSuccessEnvelope(response, 'AI_SKILL_CONFIG_UNAVAILABLE') as AiProductFeatureState;
  } catch (cause) {
    throw normalizeAiSkillApiError(cause, 'AI_SKILL_CONFIG_UNAVAILABLE');
  }
}

function currentBillingAccount() {
  if (!getActivePinia()) return '';
  const user = useUserStore();
  return JSON.stringify([user.id, user.adminContext?.id]);
}

async function confirmPaidFallback(error: AiSkillApiError, dailyLimitConsent?: boolean) {
  if (error.code === 'MEMBERSHIP_DAILY_LIMIT' && dailyLimitConsent !== undefined) return dailyLimitConsent;
  const longSummary = error.code === 'MEMBERSHIP_SUMMARY_TOO_LONG';
  const largeExtraction = error.code === 'MEMBERSHIP_TODO_LIMIT';
  if (!longSummary && !largeExtraction && error.code !== 'MEMBERSHIP_DAILY_LIMIT') return false;
  const { default: Alert } = await import('@/components/base/BasicComponents/BModal/Alert');
  const { t } = i18n.global;
  return new Promise<boolean>((resolve) => Alert.alert({
    title: t(longSummary ? 'aiSkills.memberSummaryTooLong' : largeExtraction ? 'aiSkills.memberTodoLimit' : 'aiSkills.memberDailyLimit'),
    content: error.requiredTokens
      ? t('aiSkills.memberPaidEstimate', { count: error.requiredTokens.toLocaleString() })
      : t('aiSkills.memberPaidUsage'),
    okText: t('aiSkills.memberUseQuota'),
    onOk: () => resolve(true),
    onCancel: () => resolve(false),
  }));
}

export async function executeAiSkill(
  request: AiSkillRequest,
  options: Pick<RequestOptions, 'signal' | 'timeout'> & { dailyLimitConsent?: boolean } = {},
  paidConfirmed = false,
): Promise<AiSkillResponse> {
  const account = currentBillingAccount();
  try {
    const { dailyLimitConsent, ...transport } = options;
    const response = await apiBasePost('/api/ai/skills/execute', request, { silent: true, ...transport, headers: paidConfirmed ? {'x-membership-paid-confirmed':'1'} : undefined });
    const result = validateAiSkillResponse(assertSuccessEnvelope(response, 'AI_SKILL_FAILED'));
    if (result.status === 'failed') {
      throw new AiSkillApiError(
        String(result.error?.code || 'AI_SKILL_FAILED'),
        String(result.error?.message || 'AI 能力暂时不可用'),
        500,
        true,
      );
    }
    return result;
  } catch (cause) {
    const error = normalizeAiSkillApiError(cause);
    if (!paidConfirmed && !options.signal?.aborted && account === currentBillingAccount() &&
          await confirmPaidFallback(error, options.dailyLimitConsent) && !options.signal?.aborted && account === currentBillingAccount()) return executeAiSkill(request,options,true);
    throw error;
  }
}

export interface AiSkillStreamHandlers {
  dailyLimitConsent?: boolean;
  signal?: AbortSignal;
  onStart?: (payload: Record<string, unknown>) => void;
  onDelta?: (content: string) => void;
  onReset?: () => void;
}

function parseSseFrame(frame: string) {
  let event = 'message';
  const data: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (!data.length) return null;
  try {
    return { event, data: JSON.parse(data.join('\n')) };
  } catch {
    throw new AiSkillApiError('AI_SKILL_STREAM_INVALID', 'AI 流式响应格式无效', 502);
  }
}

export async function executeAiSkillStream(
  skillRequest: AiSkillRequest,
  handlers: AiSkillStreamHandlers = {},
  paidConfirmed = false,
): Promise<AiSkillResponse> {
  const account = currentBillingAccount();
  return withForegroundActivity(async () => {
    try {
      const response = await request({
        url: '/api/ai/skills/stream',
        method: 'post',
        data: skillRequest,
        headers: paidConfirmed ? {'x-membership-paid-confirmed':'1'} : undefined,
        adapter: 'fetch',
        responseType: 'stream',
        signal: handlers.signal,
        silent: true,
      } as RequestOptions);
      const stream = response.data as ReadableStream<Uint8Array> | null;
      if (!stream || typeof stream.getReader !== 'function') {
        throw new AiSkillApiError('AI_SKILL_STREAM_UNAVAILABLE', '当前环境无法读取 AI 流式响应', 502);
      }
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completed: AiSkillResponse | null = null;
      const handleFrame = (frame: string) => {
        const parsed = parseSseFrame(frame);
        if (!parsed) return;
        if (parsed.event === 'start') handlers.onStart?.(parsed.data || {});
        else if (parsed.event === 'delta') handlers.onDelta?.(String(parsed.data?.content || ''));
        else if (parsed.event === 'reset') handlers.onReset?.();
        else if (parsed.event === 'complete') completed = validateAiSkillResponse(parsed.data);
        else if (parsed.event === 'error') {
          throw new AiSkillApiError(
            String(parsed.data?.code || 'AI_SKILL_FAILED'),
            String(parsed.data?.message || 'AI 能力暂时不可用'),
            Number(parsed.data?.status || 500),
            true,
            parsed.data || {},
          );
        }
      };
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done }).replace(/\r\n?/g, '\n');
        let boundary = buffer.indexOf('\n\n');
        while (boundary >= 0) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          handleFrame(frame);
          boundary = buffer.indexOf('\n\n');
        }
        if (done) break;
      }
      if (buffer.trim()) handleFrame(buffer);
      if (!completed) throw new AiSkillApiError('AI_SKILL_STREAM_INCOMPLETE', 'AI 流式响应未完整结束，请重试', 502);
      return completed;
    } catch (cause) {
      const error=normalizeAiSkillApiError(cause);
      if (!paidConfirmed && !handlers.signal?.aborted && account === currentBillingAccount() &&
          await confirmPaidFallback(error, handlers.dailyLimitConsent) && !handlers.signal?.aborted && account === currentBillingAccount()) return executeAiSkillStream(skillRequest, handlers, true);
      throw error;
    }
  });
}

export const aiSkillApiInternals = Object.freeze({ parseSseFrame });
