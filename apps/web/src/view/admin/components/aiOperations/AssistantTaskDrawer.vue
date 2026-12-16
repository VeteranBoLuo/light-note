<template>
  <BDrawer
    :open="!!executionId"
    :title="t('aiOperations.assistant.title')"
    :width="dimension(610, 'layout') + 'px'"
    mobile-full-screen
    body-padding="0"
    @close="emit('close')"
    @after-close="restoreFocus"
  >
    <template #header-actions>
      <BButton size="small" :leading-icon="icon.infrastructure.refresh" :loading="!!queryHint" :disabled="loading" :aria-busy="loading || undefined" @click="load(target)">
        {{ t('aiOperations.refresh') }}
      </BButton>
    </template>
    <article ref="panel" class="task" :aria-busy="loading">
      <div v-if="notDispatched" class="notice" role="status">
        <span>{{ t('aiOperations.assistant.noDispatch') }}</span>
        <code>{{ executionId }}</code>
      </div>
      <div v-else-if="!detail" class="notice" role="status">
        <BLoading delayed v-if="loading" inline :loading="true" :title="t('settings.ai.usage.detail.loading')" />
        <span v-else>{{ t('settings.ai.usage.detail.errorTitle') }}</span>
        <BButton v-if="!loading" size="small" @click="load(target)">{{ t('aiOperations.retry') }}</BButton>
      </div>
      <template v-else-if="trace && active">
        <section class="summary">
          <div class="line">
            <span class="symbol"><SvgIcon :src="icon.settings.ai" size="24" aria-hidden="true" /></span>
            <div>
              <div class="line">
                <strong>{{ t('aiOperations.assistant.name') }}</strong>
                <BChip
                  :tone="trace.state === 'completed' ? 'success' : 'neutral'"
                  :class="{ waiting: trace.state === 'waiting' }"
                >
                  <SvgIcon
                    :src="trace.state === 'completed' ? icon.message.success : icon.common.time"
                    size="13"
                    aria-hidden="true"
                  />
                  {{ t('aiOperations.assistant.state.' + trace.state) }}
                </BChip>
              </div>
              <small
                >{{ t('aiOperations.assistant.readOnly') }}　·　{{
                  t('aiOperations.assistant.policy', { n: trace.policyRevision })
                }}</small
              >
            </div>
          </div>
          <div class="identity">
            {{ t('aiOperations.assistant.taskId') }} <code>{{ trace.taskId }}</code>
            <BButton type="ghost" size="small" icon-only :aria-label="copyLabel('taskId')" @click="copy(trace.taskId)">
              <SvgIcon :src="icon.infrastructure.copy" size="15" aria-hidden="true" />
            </BButton>
          </div>
          <div class="metrics">
            <div
              ><small>{{ t('aiOperations.assistant.limit') }}</small
              ><b>{{ number(trace.tokenLimit) }}</b></div
            >
            <div
              ><small>{{
                t(issues.length ? 'aiOperations.assistant.recorded' : 'aiOperations.assistant.charged')
              }}</small
              ><b>{{ number(trace.chargedTokens) }}</b></div
            >
            <div
              ><small>{{ t('aiOperations.assistant.held') }}</small
              ><b>{{ number(trace.heldTokens) }}</b></div
            >
            <div
              ><small>{{ t('aiOperations.assistant.calls') }}</small
              ><b>{{ t('aiOperations.assistant.count', { n: trace.calls }) }}</b></div
            >
          </div>
        </section>
        <div v-for="issue in issues" :key="issue.executionId" class="issue" role="status">
          <SvgIcon :src="icon.message.warning" size="15" aria-hidden="true" />
          <div>
            <b>{{ t('aiOperations.assistant.issue', { n: trace.attempts.indexOf(issue) + 1 }) }}</b>
            <div
              >{{
                issue.expectedTokens == null
                  ? ''
                  : t('aiOperations.assistant.expected', { n: number(issue.expectedTokens) }) + ' '
              }}{{ t('aiOperations.assistant.review') }}</div
            >
          </div>
        </div>
        <h3
          >{{ t('aiOperations.assistant.history') }}
          <small>{{ t('aiOperations.assistant.total', { n: trace.attempts.length }) }}</small></h3
        >
        <BButton
          v-for="(attempt, index) in trace.attempts"
          :key="attempt.executionId"
          class="attempt"
          block
          :aria-pressed="attempt === active"
          @click="load(attempt.executionId)"
        >
          <span class="ordinal">{{ index + 1 }}</span>
          <span>
            <b>{{ t('aiOperations.assistant.action.' + attempt.action) }}</b>
            <small class="compact"> · {{ t('aiOperations.assistant.count', { n: attempt.calls }) }}</small>
            <small class="outcome">{{ outcomeLabel(index) }}</small>
          </span>
          <small class="count">{{ t('aiOperations.assistant.perRun', { n: attempt.calls }) }}</small>
          <span
            ><b>{{ number(attempt.chargedTokens) }}</b
            ><small class="outcome">{{ chargeLabel(attempt.accounting) }} tokens</small></span
          >
          <BChip :tone="attempt.accounting === 'reconciled' ? 'success' : 'pending'">
            <SvgIcon :src="accountIcons[attempt.accounting]" size="13" aria-hidden="true" />
            {{ t('aiOperations.assistant.accounting.' + attempt.accounting) }}
          </BChip>
          <SvgIcon class="chevron" :src="icon.arrow_right" size="14" aria-hidden="true" />
        </BButton>
        <div v-if="freeClarification" class="hint">
          <SvgIcon :src="icon.message.info" size="14" aria-hidden="true" />{{ t('aiOperations.assistant.free') }}
        </div>
        <h3 aria-live="polite"
          >{{ t('aiOperations.assistant.selected', { n: trace.attempts.indexOf(active) + 1 }) }}
          <small class="duration">{{ duration(detail.execution.durationMs) }}</small>
        </h3>
        <section class="model">
          <div v-for="call in detail.calls" :key="call.sequenceNo" class="call">
            <div class="line">
              <b>{{ t('settings.ai.usage.detail.stages.' + call.stageType) }}</b>
              <BChip :tone="aiOperationsStatusTone(call.status)">{{
                t('settings.ai.usage.status.' + aiOperationsStatusKey(call.status))
              }}</BChip>
              <small class="payer">{{
                t(
                  active.accounting === 'reconciled'
                    ? 'settings.ai.usage.detail.billing.' + call.billingScope
                    : 'aiOperations.assistant.pendingCharge',
                )
              }}</small>
            </div>
            <small>{{
              [call.provider, call.model].filter(Boolean).join(' · ') || t('aiOperations.executions.providerUnknown')
            }}</small>
            <div class="metrics">
              <div v-for="(key, field) in tokenLabels" :key="field">
                <small>{{ t('settings.ai.usage.detail.' + key) }}</small>
                <b>{{ call.usageStatus === 'reported' ? number(call[field]) : '—' }}</b>
              </div>
              <div v-if="active.calls === 1 && detail.calls.length === 1"
                ><small>{{ chargeLabel(active.accounting) }}</small
                ><b>{{ number(active.chargedTokens) }}</b></div
              >
              <div v-else
                ><small>{{ t('settings.ai.usage.detail.duration') }}</small
                ><b>{{ duration(call.durationMs) }}</b></div
              >
            </div>
          </div>
          <small v-if="!detail.calls.length">{{ t('settings.ai.usage.detail.noCalls') }}</small>
          <small v-else-if="incomplete">{{ t('aiOperations.assistant.incomplete') }}</small>
          <div v-if="active.excessTokens" class="hint">
            <SvgIcon :src="icon.message.info" size="14" aria-hidden="true" />
            {{ t('aiOperations.assistant.excess', { n: number(active.excessTokens) }) }}
          </div>
          <div class="identity">
            {{ t('aiOperations.assistant.executionId') }} <code>{{ active.executionId }}</code>
            <BButton
              type="ghost"
              size="small"
              icon-only
              :aria-label="copyLabel('executionId')"
              @click="copy(active.executionId)"
            >
              <SvgIcon :src="icon.infrastructure.copy" size="15" aria-hidden="true" />
            </BButton>
          </div>
        </section>
        <div class="hint privacy">
          <SvgIcon :src="icon.message.info" size="14" aria-hidden="true" />{{ t('aiOperations.assistant.privacy') }}
        </div>
      </template>
    </article>
  </BDrawer>
</template>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import icon from '@/config/icon';
  import { apiBasePost } from '@/http/request';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import {
    aiOperationsStatusKey,
    aiOperationsStatusTone,
    matchesAssistantDetail,
    type AssistantTaskDetail,
  } from './aiOperationsModel';

  const props = defineProps<{ executionId: string }>();
  const emit = defineEmits<{ close: [] }>();
  const { t, locale } = useI18n();
  const { dimension } = useUiDensity();
  const panel = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(panel);
  const tokenLabels = {
    promptTokens: 'inputTokens',
    completionTokens: 'outputTokens',
    totalTokens: 'totalTokens',
  } as const;
  const accountIcons = {
    reconciled: icon.message.success,
    pending: icon.common.time,
    discrepancy: icon.message.warning,
  };
  const detail = shallowRef<AssistantTaskDetail | null>(null);
  const notDispatched = ref(false);
  const target = ref('');
  const loading = ref(false);
  const trace = computed(() => detail.value?.assistantTrace);
  const active = computed(() => trace.value?.attempts.find((a) => a.executionId === detail.value?.execution.id));
  const issues = computed(() => trace.value?.attempts.filter((a) => a.accounting === 'discrepancy') || []);
  const freeClarification = computed(() =>
    trace.value?.attempts.some(
      (a) => a.outcome === 'clarification' && a.accounting === 'reconciled' && !a.heldTokens && !a.chargedTokens,
    ),
  );
  const incomplete = computed(
    () =>
      detail.value?.calls.some((c) => c.usageStatus !== 'reported') ||
      detail.value?.calls.length !== active.value?.calls,
  );
  const formatter = computed(() => new Intl.NumberFormat(locale.value));
  const number = (value: number) => formatter.value.format(value);
  const duration = (ms: number) => (ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s');
  const chargeLabel = (status: string) =>
    t(status === 'reconciled' ? 'aiOperations.assistant.actual' : 'aiOperations.assistant.recorded');
  const copyLabel = (field: string) =>
    t('aiOperations.assistant.copy', { label: t('aiOperations.assistant.' + field) });
  let sequence = 0;
  let taskId: string | undefined;
  let opener: HTMLElement | null = null;

  function outcomeLabel(index: number) {
    const current = trace.value;
    if (!current) return '';
    const attempt = current.attempts[index];
    const waiting =
      current.state === 'waiting' && index === current.attempts.length - 1 && attempt.outcome === 'clarification';
    return t('aiOperations.assistant.outcome.' + (waiting ? 'waiting' : attempt.outcome || 'running'));
  }

  async function load(id: string) {
    if (!id || !props.executionId) return;
    const version = ++sequence;
    target.value = id;
    notDispatched.value = false;
    loading.value = true;
    try {
      const response = await apiBasePost(
        '/api/admin/ai-operations/executions/detail',
        { executionId: id },
        { silent: true },
      );
      if (version !== sequence) return;
      const data = response?.data as AssistantTaskDetail;
      const entry = data?.execution;
      // 预留失败的执行没有任务关联；守住零调用、零扣款的前提，不能伪造整条任务记录。
      if (
        Number(response?.status) === 200 &&
        !taskId &&
        !data?.assistantTrace &&
        entry?.id === id &&
        entry.surface === 'assistant' &&
        entry.status === 'failed' &&
        entry.quotaSettlementStatus === 'not_used' &&
        entry.providerCallCount === 0 &&
        entry.chargedTokens === 0 &&
        data.calls?.length === 0
      ) {
        notDispatched.value = true;
        return;
      }
      if (Number(response?.status) !== 200 || !matchesAssistantDetail(data, id, taskId)) {
        detail.value = null;
        return;
      }
      taskId = data.assistantTrace.taskId;
      detail.value = data;
    } catch {
      if (version === sequence) detail.value = null;
    } finally {
      if (version === sequence) loading.value = false;
    }
  }

  async function copy(id: string) {
    const version = sequence;
    const ok = await copyTextToClipboard(id);
    if (version !== sequence) return;
    if (ok) message.success(t('aiOperations.assistant.copied'));
    else message.error(t('aiOperations.assistant.copyFailed'));
  }

  function restoreFocus() {
    if (!props.executionId && opener?.isConnected && document.activeElement === document.body)
      opener.focus({ preventScroll: true });
    opener = null;
  }

  watch(
    () => props.executionId,
    (id) => {
      ++sequence;
      detail.value = null;
      loading.value = false;
      taskId = undefined;
      notDispatched.value = false;
      if (id) {
        opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        void load(id);
      }
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    ++sequence;
  });
  const queryHint = useLoadingHint(() => loading.value);
</script>

<style scoped lang="less">
  .task {
    box-sizing: border-box;
    overflow: auto;
    overscroll-behavior: contain;
    height: 100%;
    padding: var(--ui-space-22, 22px) var(--ui-space-24, 24px);
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    small,
    .identity,
    .hint {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      font-weight: 400;
    }
    h3,
    .line,
    .identity,
    .notice,
    .hint,
    .issue {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
    }
    h3 {
      font-size: var(--ui-font-15, 15px);
      margin: var(--ui-space-24, 24px) 0 var(--ui-space-12, 12px);
    }
    .line {
      flex-wrap: wrap;
    }
    .line + small {
      display: block;
      margin-top: var(--ui-space-4, 4px);
    }
    .duration,
    .payer {
      margin-left: auto;
    }
    .payer {
      color: var(--workspace-purple-text);
    }
    .notice {
      justify-content: center;
      padding: var(--ui-space-32, 32px) 0;
      flex-wrap: wrap;
    }
    .hint,
    .issue {
      align-items: flex-start;
      margin-top: var(--ui-space-12, 12px);
    }
    .hint > :first-child,
    .issue > :first-child {
      flex: none;
      margin-top: var(--ui-space-2, 2px);
    }
    .hint > :first-child {
      color: var(--workspace-purple-text);
    }
    .privacy {
      margin-top: var(--ui-space-20, 20px);
      padding-top: var(--ui-space-16, 16px);
      border-top: 1px solid var(--surface-border-color);
    }
    .issue {
      padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
      border-radius: 9px;
      font-size: var(--ui-font-13, 13px);
      color: var(--chip-pending-fg);
      background: var(--chip-pending-bg);
    }
    .summary,
    .model {
      border: 1px solid var(--surface-border-color);
      border-radius: 12px;
      padding: var(--ui-space-16, 16px) var(--ui-space-18, 18px);
    }
    .summary {
      background: var(--surface-panel-bg);
    }
    .summary .waiting {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
      border-color: currentColor;
    }
    .summary strong {
      font-size: var(--ui-font-17, 17px);
    }
    .summary > .line {
      gap: var(--ui-space-12, 12px);
    }
    .symbol,
    .ordinal {
      display: grid;
      place-items: center;
      flex: none;
    }
    .symbol {
      width: var(--ui-layout-44, 44px);
      height: var(--ui-layout-44, 44px);
      border-radius: 12px;
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
    }
    .identity {
      display: grid;
      grid-template-columns: max-content minmax(0, max-content) auto;
      justify-content: start;
      margin-top: var(--ui-space-10, 10px);
      gap: var(--ui-space-6, 6px);
    }
    .identity code {
      font-family: ui-monospace, Menlo, monospace;
      min-width: 0;
      user-select: text;
      text-wrap: balance;
    }
    .identity .b_btn {
      justify-self: start;
      color: var(--desc-color);
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: var(--ui-space-8, 8px);
      margin-top: var(--ui-space-14, 14px);
      padding-top: var(--ui-space-15, 15px);
      border-top: 1px solid var(--surface-border-color);
    }
    .metrics b {
      display: block;
      font-size: var(--ui-font-21, 21px);
      line-height: 1.3;
      margin-top: var(--ui-space-3, 3px);
    }
    .summary .metrics > :nth-child(2) b {
      color: var(--workspace-purple-text);
    }
    .attempt {
      background: var(--surface-card-bg);
      color: var(--text-color);
      display: grid;
      grid-template-columns: auto minmax(0, 1.35fr) 1fr 1fr auto auto;
      height: auto;
      line-height: 1.5;
      white-space: normal;
      text-align: left;
      border: 1px solid var(--surface-border-color);
      border-radius: 10px;
      gap: var(--ui-space-11, 11px);
      padding: var(--ui-space-13, 13px) var(--ui-space-16, 16px);
      & + .attempt {
        margin-top: var(--ui-space-9, 9px);
      }
      &:hover {
        background: var(--surface-card-hover-bg);
      }
      &[aria-pressed='true'] {
        background: var(--workspace-purple-selected);
        border-color: var(--workspace-purple-text);
        .ordinal {
          background: var(--button-primary-bg);
          color: var(--button-primary-color, white);
          border-color: transparent;
        }
        .chevron {
          transform: rotate(90deg);
          color: var(--workspace-purple-text);
        }
      }
    }
    .ordinal {
      width: var(--ui-layout-26, 26px);
      height: var(--ui-layout-26, 26px);
      border-radius: 50%;
      border: 1px solid var(--surface-border-color);
      background: var(--surface-panel-bg);
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 600;
    }
    .compact {
      white-space: nowrap;
      display: none;
    }
    .outcome {
      display: block;
      margin-top: var(--ui-space-2, 2px);
    }
    .call + .call {
      margin-top: var(--ui-space-14, 14px);
      padding-top: var(--ui-space-14, 14px);
      border-top: 1px solid var(--surface-border-color);
    }
    .model .metrics {
      border: 0;
      padding: var(--ui-space-11, 11px) var(--ui-space-13, 13px);
      background: var(--surface-panel-bg);
      border-radius: 8px;
    }
    .model .metrics b {
      font-size: var(--ui-font-16, 16px);
    }
    @media (max-width: 767px) {
      padding: var(--ui-space-14, 14px) max(var(--ui-space-14, 14px), env(safe-area-inset-right))
        max(var(--ui-space-14, 14px), env(safe-area-inset-bottom))
        max(var(--ui-space-14, 14px), env(safe-area-inset-left));
      .summary,
      .model {
        padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
      }
      h3 {
        margin: var(--ui-space-19, 19px) 0 var(--ui-space-9, 9px);
      }
      .summary .metrics b {
        font-size: var(--ui-font-18, 18px);
      }
      .identity {
        gap: var(--ui-space-4, 4px);
      }
      .identity code {
        font-size: var(--ui-font-11, 11px);
      }
      .attempt {
        grid-template-columns: auto minmax(0, 1.6fr) minmax(0, 1fr) auto auto;
        padding: var(--ui-space-12, 12px) var(--ui-space-10, 10px);
        gap: var(--ui-space-6, 6px);
      }
      .compact {
        display: inline;
      }
      .count {
        display: none;
      }
      .model .metrics {
        padding: var(--ui-space-10, 10px);
      }
    }
    @media (max-width: 379px) {
      .attempt {
        grid-template-columns: auto minmax(0, 1.45fr) minmax(0, 1fr) auto;
      }
      .attempt .chevron {
        display: none;
      }
    }
    @media (max-width: 359px) {
      .metrics {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
  }
</style>
