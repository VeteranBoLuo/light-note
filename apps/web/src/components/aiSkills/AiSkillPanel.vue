<template>
  <section
    class="ai-skill-panel"
    :class="[
      `is-${presentation}`,
      {
        'has-reserved-result-space': reserveResultSpace,
        'has-conversation': singleTurnConversation || keepTurns,
        'keeps-turns': keepTurns,
        'is-following-up': turns.length && submittedPrompt,
        'is-answering': loading,
      },
    ]"
    :aria-label="title"
  >
    <div v-if="review" class="sectioncap">
      <h2><SvgIcon :src="icon.ai.ask" size="20"/>{{title}}</h2>
      <ReviewQuota tool="resource" :remaining="remaining"/>
    </div>
    <header v-if="showHeader" class="ai-skill-panel__header">
      <span class="ai-skill-panel__icon" aria-hidden="true">
        <SvgIcon :src="panelIcon" size="20" />
      </span>
      <span>
        <span v-if="scopeInHeader || remaining !== null" class="ai-skill-panel__title-row">
          <strong>{{ title }}</strong>
          <MemberToolAllowanceLink v-if="remaining !== null" tool="resource" :remaining="remaining" />
          <small v-if="scopeInHeader" class="ai-skill-panel__count" role="status">{{ displayedScope }}</small>
        </span>
        <strong v-else>{{ title }}</strong>
        <small v-if="description">{{ description }}</small>
      </span>
    </header>

    <small v-if="!review && composerVariant !== 'chat' && billingHint" class="ai-skill-panel__billing">{{ billingHint }}</small>
    <div v-if="displayedScope && !scopeInHeader" :class="resourceConversation ? 'resource-scope-row' : 'panel-output'">
      <span class="ai-skill-panel__scope" role="status">{{ displayedScope }}</span>
      <BButton v-if="scopeAction" type="text" size="small" :disabled="interactionDisabled" @click="runAction(scopeAction)">
        {{ actionLabel(scopeAction) }}
      </BButton>
    </div>

    <div v-if="!review && skillAvailable && (menuActions.length || (!showHeader && remaining !== null))" class="ai-skill-panel__action-section">
      <span v-if="actionsLabel" class="ai-skill-panel__actions-label">{{ actionsLabel }}</span>
      <div class="ai-skill-panel__actions">
        <BTooltip
          v-for="action in menuActions"
          :key="action.id"
          :title="action.reason || ''"
          :disabled="!action.reason"
        >
          <BButton size="small" :disabled="interactionDisabled || action.disabled" @click="runAction(action)">
            {{ actionLabel(action) }}
          </BButton>
        </BTooltip>
        <MemberToolAllowanceLink v-if="!showHeader && remaining !== null" class="ai-skill-panel__member-count" tool="resource" :remaining="remaining" />
      </div>
    </div>

    <div
      v-if="!review && skillAvailable && showPrompt && (!resourceAnalysis || hasResourceAnswer)"
      class="ai-skill-panel__composer"
      :class="{ 'is-chat': composerVariant === 'chat' }"
    >
      <BInput
        v-model:value="prompt"
        type="textarea"
        :rows="promptRows"
        :maxlength="promptMaxLength"
        :disabled="promptInputDisabled"
        :placeholder="placeholder"
        submit-on-enter
        @enter="runPrompt"
      />
      <small v-if="composerVariant === 'chat' && billingHint" class="ai-skill-panel__billing">{{ billingHint }}</small>
      <BButton v-if="loading" class="ai-skill-panel__composer-action" @click="cancel">
        {{ t('aiSkills.stop') }}
      </BButton>
      <BButton
        v-else
        class="ai-skill-panel__composer-action"
        type="primary"
        :disabled="promptInteractionDisabled || !prompt.trim()"
        @click="runPrompt"
      >
        {{ submitLabel }}
      </BButton>
    </div>

    <div ref="conversation" :class="singleTurnConversation || keepTurns ? 'resource-conversation' : 'panel-output'">
      <template v-for="(turn, index) in turns" :key="index">
        <div class="ai-skill-panel__question">{{ turn.question }}</div>
        <div class="ai-skill-panel__result">
          <AiSkillResultContent
            :result="turn.response.result!"
            :show-grounding="showGrounding"
            :sources="turn.response.sources"
            @source-select="emit('source-select', $event)"
          />
          <slot v-if="showGrounding && turn.response.sources.length" name="sources" :sources="turn.response.sources" />
          <div v-if="coverageNotes(turn.response).length" class="ai-skill-panel__coverage">
            <span v-for="note in coverageNotes(turn.response)" :key="note">{{ note }}</span>
          </div>
        </div>
      </template>
      <div v-if="submittedPrompt" class="ai-skill-panel__question">{{ submittedPrompt }}</div>

      <div v-if="!feature.loading.value && !skillAvailable" class="ai-skill-panel__state is-unavailable" role="status">
        <strong>{{ t('aiSkills.unavailableTitle') }}</strong>
        <span>{{ t('aiSkills.unavailableDescription') }}</span>
      </div>
      <div v-else-if="plainStream && autoRunAction && (loading || stopped)" class="ai-skill-panel__preview">
        <div class="ai-skill-panel__preview-bar">
          <BLoading v-if="loading" inline loading :title="t('aiSkills.generating')" />
          <span v-else role="status">{{ t('aiSkills.generationStopped') }}</span>
          <BButton
            type="text"
            size="small"
            :class="{ 'ai-skill-panel__stop': loading }"
            :aria-label="loading ? t('aiSkills.stopGenerating') : undefined"
            :title="loading ? t('aiSkills.stopGenerating') : undefined"
            @click="loading ? stopPreview() : runAction(autoRunAction)"
          >
            <SvgIcon v-if="loading" :src="icon.common.stop" size="18" aria-hidden="true" />
            <template v-else>{{ t('aiSkills.regenerate') }}</template>
          </BButton>
        </div>
        <p v-if="loading && streamContent" class="ai-skill-panel__plain-stream">{{ plainStreamText }}</p>
      </div>
      <div
        v-else-if="loading && !streamContent"
        class="ai-skill-panel__state is-loading"
        role="status"
        aria-live="polite"
      >
        <BLoading inline loading :title="processingLabel" />
      </div>
      <slot
        v-else-if="error"
        name="error"
        :error="error"
        :retry="autoRunAction && error.retryable ? retryAutoAction : undefined"
        :acquire="quotaBlocked ? openAcquisition : undefined"
      >
        <div class="ai-skill-panel__state is-error" role="alert">
          <strong>{{ errorTitle }}</strong>
          <span>{{ error.message }}</span>
          <BButton
            v-if="submittedPrompt && error.retryable && prompt !== submittedPrompt"
            size="small"
            class="ai-skill-panel__retry"
            :disabled="promptInteractionDisabled"
            @click="submittedAction ? runAction(submittedAction) : sendSubmittedPrompt(submittedPrompt)"
          >
            {{ t('aiSkills.retry') }}
          </BButton>
          <BButton v-if="quotaBlocked" @click="openAcquisition">{{ t('entitlementJourney.acquire') }}</BButton>
          <BButton v-if="error.loginRequired" @click="openLogin">{{ t('auth.login') }}</BButton>
          <BButton
            v-if="autoRunAction && error.retryable && !(resourceConversation && submittedPrompt)"
            size="small"
            class="ai-skill-panel__retry"
            @click="retryAutoAction"
          >
            {{ t('aiSkills.retry') }}
          </BButton>
        </div>
      </slot>
      <div
        v-else-if="(loading && streamContent) || response?.result"
        class="ai-skill-panel__result"
        :class="{ 'is-loading': loading }"
        aria-live="polite"
        :aria-busy="answering"
      >
        <p v-if="loading && plainStream" class="ai-skill-panel__plain-stream">{{ plainStreamText }}</p>
        <AiSkillResultContent
          v-else-if="loading"
          typing
          :result="{ kind: 'grounded_markdown', content: typedText }"
          :show-grounding="false"
        />
        <slot v-else-if="response" name="result" :response="response" :result="shownResult!" :typing="typing">
          <AiSkillResultContent
            :result="shownResult!"
            :typing="typing"
            :show-grounding="showGrounding"
            :sources="response.sources"
            @source-select="emit('source-select', $event)"
          />
        </slot>
        <slot
          v-if="!answering && response && showGrounding && response.sources.length"
          name="sources"
          :sources="response.sources"
        >
          <div class="ai-skill-panel__sources">
            <span>{{ t('aiSkills.sources', { count: response.sources.length }) }}</span>
            <span
              v-for="(source, index) in response.sources"
              :key="sourceKey(source, index)"
              class="ai-skill-panel__source"
            >
              {{ sourceTitle(source, index) }}
            </span>
          </div>
        </slot>
        <div
          v-if="!answering && response && (coverageSummary || coverageDetails.length || coverageWarnings.length)"
          class="ai-skill-panel__coverage"
          :class="{ 'is-complete': response.coverage?.complete === true }"
          role="status"
        >
          <strong v-if="coverageSummary">{{ coverageSummary }}</strong>
          <span v-for="detail in coverageDetails" :key="detail">{{ detail }}</span>
          <span v-for="warning in coverageWarnings" :key="warning">{{ warning }}</span>
        </div>
        <div
          v-if="
            !answering && response && showResultActions && (response.availableActions.length || $slots['result-actions'])
          "
          class="ai-skill-panel__result-actions"
        >
          <slot
            name="result-actions"
            :response="response"
            :result="response.result"
            :disabled="interactionDisabled"
          ></slot>
          <BButton
            v-for="action in response.availableActions"
            :key="String(action.id)"
            type="primary"
            :disabled="interactionDisabled"
            @click="handleResultAction(action, response)"
          >
            {{ String(action.label || t('aiSkills.continue')) }}
          </BButton>
        </div>
      </div>
      <div v-else-if="emptyText && !turns.length" class="ai-skill-panel__state is-empty">
        {{ emptyText }}
      </div>
    </div>
    <template v-if="review && skillAvailable">
      <Teleport :to="review" :disabled="!inTurn">
        <div class="composerArea">
          <small v-if="billingHint" class="ai-skill-panel__billing">{{ billingHint }}</small>
          <div class="composer">
            <BInput
              v-model:value="prompt"
              type="textarea"
              :rows="2"
              :maxlength="promptMaxLength"
              :disabled="promptInputDisabled"
              :placeholder="inTurn ? t('materialReview.follow') : placeholder"
              submit-on-enter
              @enter="runPrompt"
            />
            <div class="sendRow">
              <span class="keyHint"
                ><kbd>Enter</kbd>{{ submitLabel }}<i /><kbd>Shift + Enter</kbd>{{ t('materialReview.newline') }}</span
              >
              <BButton v-if="loading" type="secondary" :leading-icon="icon.common.stop" @click="cancel">{{
                t('aiSkills.stop')
              }}</BButton>
              <BButton
                v-else
                class="askSend"
                type="primary"
                :disabled="promptInteractionDisabled || !prompt.trim()"
                @click="runPrompt"
              >
                {{ submitLabel }}
              </BButton>
            </div>
          </div>
        </div>
      </Teleport>
      <div v-if="!loading && !response?.result" class="prompts" role="group" :aria-label="t('materialReview.quickAsk')">
        <span class="promptLabel" aria-hidden="true">{{ t('materialReview.quickAsk') }}</span>
        <BButton
          v-for="choice in presets"
          :key="choice.id"
          class="preset"
          type="secondary"
          size="inline"
          :leading-icon="choice.image"
          :disabled="promptInteractionDisabled || choice.disabled"
          :title="choice.reason"
          @click="runAction(choice)"
        >
          {{ choice.label }}
        </BButton>
      </div>
    </template>
    <EntitlementAcquireModal
      v-if="acquireVisible"
      v-model:visible="acquireVisible"
      asset="ai"
      :source="surface"
      :recovery-key="recoveryKey"
      :prompt="prompt"
    />
  </section>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { bookmarkStore, useUserStore } from '@/store';
  import EntitlementAcquireModal from '@/components/support/EntitlementAcquireModal.vue';
  import { readEntitlementJourney, saveEntitlementJourney } from '@/utils/entitlementJourney';
  import { recordEntitlementEvent } from '@/api/entitlementEvents';
  import { useI18n } from 'vue-i18n';
  import type { AiSkillRequest, AiSkillResourceRef, AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';
  import { createAiSkillRequest, executeAiSkill, executeAiSkillStream } from '@/api/aiSkillApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import MemberToolAllowanceLink from '@/view/membership/MemberToolAllowanceLink.vue';
  import { formatAiQuotaTokens, useAiQuotaStatus } from '@/composables/useAiQuotaStatus';
  import { useMemberToolRemaining } from '@/composables/useMemberToolRemaining';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { formatAiSkillCoverageWarnings, tagReadingCounts } from '@/utils/aiSkillPresentation';
  import { getAiQuotaErrorPresentation } from '@/utils/aiQuotaErrorPresentation';
  import { aiResourceCountBucket, recordAiProductEvent } from '@/api/aiTelemetry';
  import { useAiSkillAvailability } from '@/composables/useAiSkillAvailability';
  import AiSkillResultContent from './AiSkillResultContent.vue';
  import {
    readSkillConversation,
    removeSkillConversation,
    writeSkillConversation,
    type SkillTurn,
  } from './skillConversation';
  import { previousTagFocus } from './tagQuestionFocus';
  import { useTypedText } from './typedText';
  import ReviewQuota from './review/ReviewQuota.vue';
  import type { AiSkillPanelAction } from './types';

  const props = withDefaults(
    defineProps<{
      title: string;
      review?: HTMLElement | null;
      description?: string;
      skillId: string;
      surface: string;
      resourceRefs?: readonly AiSkillResourceRef[];
      scopeSelector?: AiSkillRequest['scope']['selector'];
      scopeResourceCount?: number;
      scopeLabel?: string;
      actions?: readonly AiSkillPanelAction[];
      actionsLabel?: string;
      showPrompt?: boolean;
      promptKey?: string;
      placeholder?: string;
      submitLabel?: string;
      processingText?: string;
      promptMaxLength?: number;
      promptRows?: number;
      presentation?: 'default' | 'sidebar';
      composerVariant?: 'default' | 'chat';
      showHeader?: boolean;
      emptyText?: string;
      initialInput?: Record<string, unknown>;
      initialPrompt?: string;
      initialResult?: AiSkillResponse;
      autoRunActionId?: string;
      /** 本次挂载由用户点击生成触发，即使有上次额度恢复记录也应执行。 */
      explicitRun?: boolean;
      iconSrc?: string;
      showGrounding?: boolean;
      streaming?: boolean;
      plainStream?: boolean;
      /** 只改变纯文本流的显示，例如隐藏材料编号；不影响最终结果。 */
      formatStream?: (content: string) => string;
      showResultActions?: boolean;
      clearPromptOnSend?: boolean;
      /** 保留问答供回看和追问，并按账号存在本机，下次打开接着问。配合 clearPromptOnSend 使用。 */
      keepTurns?: boolean;
      reserveResultSpace?: boolean;
      disabled?: boolean;
      promptDisabled?: boolean;
    }>(),
    {
      description: '',
      resourceRefs: () => [],
      scopeLabel: '',
      actions: () => [],
      actionsLabel: '',
      showPrompt: false,
      promptKey: 'question',
      placeholder: '',
      submitLabel: '',
      processingText: '',
      promptMaxLength: 500,
      promptRows: 2,
      presentation: 'default',
      composerVariant: 'default',
      showHeader: true,
      emptyText: '',
      initialInput: () => ({}),
      initialPrompt: '',
      autoRunActionId: '',
      iconSrc: '',
      showGrounding: true,
      streaming: false,
      showResultActions: true,
      keepTurns: false,
      reserveResultSpace: false,
      disabled: false,
      promptDisabled: false,
    },
  );

  const emit = defineEmits<{
    result: [response: AiSkillResponse];
    analysis: [response: AiSkillResponse];
    turn: [active:boolean];
    busy: [active:boolean];
    'source-select': [source: Record<string, unknown>];
    error: [error: { code: string; message: string }];
    'result-action': [action: Record<string, unknown>, response: AiSkillResponse];
  }>();
  const { t, locale } = useI18n();
  const user = useUserStore();
  const resourceAnalysis = computed(() =>
    ['note.batch_summarize', 'note.batch_compare', 'search.summarize_selected', 'search.compare_selected'].includes(
      props.skillId,
    ),
  );
  const usesResourceAllowance = computed(() => resourceAnalysis.value || props.surface === 'tag_detail');
  const resourceAllowance = useMemberToolRemaining('resource', () => usesResourceAllowance.value);
  const remaining = computed(() => resourceAllowance.unavailable.value ? null : resourceAllowance.remaining.value);
  const quota = useAiQuotaStatus({ autoLoad: false });
  const presets = computed(() => {
    const tag = props.surface === 'tag_detail';
    const compare = props.actions.find((action) => action.id === 'compare');
    const summary = props.actions.find((action) => action.id === 'summarize');
    return [
      {
        ...summary,
        id: 'summarize',
        image: icon.ai.summary,
        label: t(tag ? 'materialReview.overview' : 'materialReview.summary'),
      },
      compare && props.resourceRefs.length > 1 && !compare.disabled
        ? {
            ...compare,
            image: icon.toolbox.comparison,
            label: t('materialReview.compare'),
          }
        : {
            id: 'keywords',
            image: icon.resource.tag,
            label: t('materialReview.keywords'),
            input: { question: t('materialReview.keywordPrompt') },
            disabled: false,
            reason: '',
          },
    ];
  });
  const hasResourceAnswer = ref(Boolean(props.initialResult?.threadId && props.initialResult.sources.length));
  const answeringQuestion = ref(false);
  const processingLabel = computed(() => resourceAnalysis.value
    ? t(answeringQuestion.value ? 'aiSkills.answeringResource' : 'aiSkills.readingResources')
    : props.processingText || t('aiSkills.processing'));
  const acquireVisible = ref(false);
  const quotaBlocked = ref(false);
  const recoveryKey = computed(() => JSON.stringify([props.skillId, props.resourceRefs, props.scopeSelector]));
  const savedJourney = readEntitlementJourney(user.id);
  const prompt = ref(
    savedJourney?.recoveryKey === recoveryKey.value ? savedJourney.prompt || props.initialPrompt : props.initialPrompt,
  );
  let lastTagAnswer: AiSkillResponse | null = null;
  const turns = ref<SkillTurn[]>([]);
  const submittedPrompt = ref('');
  const submittedAction = ref<AiSkillPanelAction | null>(null);
  const loading = ref(false);
  const streamContent = ref('');
  const plainStreamText = computed(() => props.formatStream?.(streamContent.value) ?? streamContent.value);
  const { text: typedText, typing } = useTypedText(
    () => (props.plainStream ? '' : streamContent.value),
    () => loading.value,
  );
  /** 请求结束后可能还在写，写完再给出来源和后续操作。 */
  const answering = computed(() => loading.value || typing.value);
  const response = ref<AiSkillResponse | null>(props.initialResult || null);
  const shownResult = computed(() => {
    const result = response.value?.result;
    return result && typing.value ? { ...result, content: typedText.value } : result;
  });
  const error = ref<{ code: string; message: string; title?: string; retryable: boolean; loginRequired?: boolean } | null>(null);
  watch(loading, (value) => emit('busy', value));
  const inTurn = computed(() =>
    Boolean(loading.value || submittedPrompt.value || response.value || turns.value.length),
  );
  watch(inTurn, (value) => emit('turn', value), { immediate: true });
  const feature = useAiSkillAvailability(() => props.skillId);
  const threads = new Map<string, string>();
  const recoverableThreadErrorCodes = new Set(['AI_SKILL_THREAD_SCOPE_CONFLICT', 'AI_SKILL_THREAD_UNAVAILABLE']);
  let sequence = 0;
  let controller: AbortController | null = null;

  const placeholder = computed(() => props.placeholder || t('aiSkills.promptPlaceholder'));
  const panelIcon = computed(() => props.iconSrc || icon.common.magicWand);
  const submitLabel = computed(() => props.submitLabel || t('aiSkills.send'));
  const coverageNotes = (answer: SkillTurn['response'] | null) =>
    formatAiSkillCoverageWarnings(answer?.coverage?.warnings, (key) => t(key));
  const coverageWarnings = computed(() => coverageNotes(response.value));
  const effectiveResourceCount = computed(() => {
    const declared = Number(props.scopeResourceCount);
    return Number.isFinite(declared) && declared >= 0 ? Math.floor(declared) : props.resourceRefs.length;
  });
  const tagCounts = computed(() => tagReadingCounts(response.value?.coverage));
  const displayedScope = computed(() => {
    if (!props.resourceRefs.length && !props.scopeSelector) return '';
    return tagCounts.value && !loading.value && !error.value ? t('tagManage.aiReadingScope', tagCounts.value) : props.scopeLabel;
  });
  const scopeInHeader = computed(() => props.showHeader && props.surface === 'tag_detail' && Boolean(displayedScope.value));
  const coverageSummary = computed(() => {
    if (tagCounts.value) return '';
    const total = Number(response.value?.coverage?.requestedResources);
    const analyzed = Number(response.value?.coverage?.analyzedResources);
    if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(analyzed) || analyzed < 0) return '';
    return t('aiSkills.coverageSummary', { analyzed, total });
  });
  const coverageDetails = computed(() => {
    const coverage = response.value?.coverage;
    if ((!coverageSummary.value && !tagCounts.value) || !coverage) return [];
    const details: string[] = [];
    const unreadable = Number(coverage.unreadableResources || 0);
    const metadataOnly = Number(coverage.metadataOnlyResources || 0);
    const truncated = Number(coverage.truncatedResources || 0);
    if (unreadable > 0) details.push(t('aiSkills.coverageUnreadable', { count: unreadable }));
    if (metadataOnly > 0) details.push(t('aiSkills.coverageMetadataOnly', { count: metadataOnly }));
    if (truncated > 0) details.push(t('aiSkills.coverageTruncated', { count: truncated }));
    return details;
  });
  const errorTitle = computed(() => error.value?.title || t('aiSkills.errorTitle'));
  const scopeKey = computed(() =>
    [
      props.resourceRefs.map((item) => `${item.type}:${item.id}:${item.version || ''}`).join('|'),
      props.scopeSelector ? JSON.stringify(props.scopeSelector) : '',
    ].join('@'),
  );
  const initialInputKey = computed(() => JSON.stringify(props.initialInput));
  if (props.initialResult?.threadId) threads.set(`${props.skillId}@${scopeKey.value}`, props.initialResult.threadId);
  function actionLabel(action: AiSkillPanelAction) {
    if (resourceAnalysis.value && (response.value || hasResourceAnswer.value) && action.id === 'analyze') return t('ai.entry.analyzeAgain');
    return action.label;
  }
  const autoRunAction = computed(() =>
    props.autoRunActionId ? props.actions.find((action) => action.id === props.autoRunActionId) || null : null,
  );
  const visibleActions = computed(() => {
    if (props.explicitRun && resourceAnalysis.value && !loading.value &&
        (response.value || hasResourceAnswer.value || remaining.value === 0)) return props.actions;
    const autoRunId = autoRunAction.value?.id;
    return autoRunId ? props.actions.filter((action) => action.id !== autoRunId) : props.actions;
  });
  const resourceConversation = computed(() => resourceAnalysis.value && props.showPrompt && (props.surface === 'search' || !!props.review));
  const singleTurnConversation = computed(() => resourceConversation.value || (props.surface === 'tag_detail' && props.showPrompt));
  const scopeAction = computed(() => resourceConversation.value && displayedScope.value
    ? visibleActions.value.find(action => action.id === 'analyze') : undefined);
  const menuActions = computed(() => visibleActions.value.filter(action => action !== scopeAction.value));
  const conversation = ref<HTMLElement>();
  const autoRunKey = computed(() => {
    const action = autoRunAction.value;
    if (!action) return '';
    return JSON.stringify({
      actionId: action.id,
      skillId: action.skillId || props.skillId,
      scope: scopeKey.value,
      initialInput: props.initialInput,
      actionInput: action.input || {},
      promptKey: action.promptKey || '',
      promptValue: action.promptValue || '',
    });
  });
  const skillAvailable = computed(() => feature.available.value);
  const previewing = computed(() => Boolean(user.adminContext || user.adminPreview || user.visitorWorkspace));
  const showBilling = computed(() =>
    skillAvailable.value && !feature.loading.value && !quota.loginRequired.value && !previewing.value &&
    (usesResourceAllowance.value || props.skillId === 'help.answer'),
  );
  const showBalance = computed(() => showBilling.value && (
    !usesResourceAllowance.value || remaining.value === 0 ||
    (!resourceAllowance.unavailable.value && resourceAllowance.membershipActive.value === false)
  ));
  watch(showBalance, (visible) => {
    if (visible) void quota.load();
  }, { immediate: true });
  const billingHint = computed(() => {
    if (!showBilling.value) return '';
    if (remaining.value != null && remaining.value > 0) return t('aiGuide.resourceFree');
    if (!showBalance.value) return t('aiGuide.resourceDefault');
    const rule = remaining.value === 0 ? t('aiGuide.resourceUsed') : t('toolbox.workbench.aiQuotaActualUsage');
    if (quota.unavailable.value) return rule + ' · ' + t('aiGuide.unknown');
    const status = quota.status.value;
    if (!status || quota.loading.value) return rule;
    if (status.exempt) return t('settings.ai.quotaUnlimited');
    const available = status.availableRemaining ?? status.remaining;
    const amount = formatAiQuotaTokens(available, locale.value);
    const parts = [rule, t('aiGuide.available', { amount })];
    if (status.pendingReservedTokens) {
      parts.push(t('personCenter.aiQuotaSettling', { amount: formatAiQuotaTokens(status.pendingReservedTokens, locale.value) }));
    }
    return parts.join(' · ');
  });
  const panelDisabled = computed(() => props.disabled || feature.loading.value || !skillAvailable.value);
  const interactionDisabled = computed(() => panelDisabled.value || loading.value);
  const promptInteractionDisabled = computed(() => interactionDisabled.value || props.promptDisabled);
  const promptInputDisabled = computed(
    () => panelDisabled.value || props.promptDisabled || (loading.value && !props.clearPromptOnSend),
  );
  const telemetryDimensions = computed(() => {
    const types = [...new Set(props.resourceRefs.map((item) => item.type))];
    return {
      skillId: props.skillId,
      surface: props.surface as any,
      resourceType: (types.length > 1
        ? 'mixed'
        : types[0] ||
          (props.skillId.startsWith('help.')
            ? 'help'
            : props.skillId.startsWith('search.')
              ? 'search'
              : 'none')) as any,
      resourceCountBucket: aiResourceCountBucket(effectiveResourceCount.value),
    };
  });

  function sourceKey(source: Record<string, unknown>, index: number) {
    return String(source.sourceId || source.id || `${index}`);
  }

  function sourceTitle(source: Record<string, unknown>, index: number) {
    return String(source.title || source.name || t('aiSkills.sourceFallback', { index: index + 1 }));
  }

  const stopped = ref(false);
  function stopPreview() {
    cancel();
    stopped.value = true;
  }

  /** 没有得到回答的问题退回输入框，已经写了下一问时不覆盖。 */
  function returnQuestion() {
    if (submittedAction.value || !submittedPrompt.value || prompt.value) return;
    prompt.value = submittedPrompt.value;
    if (props.keepTurns) submittedPrompt.value = '';
  }

  function cancel() {
    const wasLoading = loading.value;
    if (wasLoading) returnQuestion();
    if ((props.review || props.keepTurns || (resourceConversation.value && answeringQuestion.value)) && wasLoading) submittedPrompt.value = '';
    sequence += 1;
    controller?.abort();
    controller = null;
    loading.value = false;
    streamContent.value = '';
    if (wasLoading)
      void recordAiProductEvent('ai_skill_cancelled', { ...telemetryDimensions.value, outcome: 'cancelled' });
  }

  async function execute(skillId: string, input: Record<string, unknown>) {
    answeringQuestion.value = Boolean(input.question);
    stopped.value = false;
    if (singleTurnConversation.value && conversation.value) {
      conversation.value.scrollTop = 0;
      const scroll = conversation.value.closest('.drawerScroll');
      if (scroll) scroll.scrollTop = 0;
    }
    const current = ++sequence;
    controller?.abort();
    controller = new AbortController();
    const requestController = controller;
    loading.value = true;
    streamContent.value = '';
    error.value = null;
    const threadKey = `${skillId}@${scopeKey.value}`;
    try {
      const previousFocus = skillId === 'tag.ask' ? previousTagFocus(lastTagAnswer, String(input.question || '')) : undefined;
      const payload = createAiSkillRequest({
        skillId,
        threadId: resourceAnalysis.value && !input.question ? null : threads.get(threadKey) || null,
        input: previousFocus ? { ...input, previousFocus } : input,
        resourceRefs: props.resourceRefs,
        scopeSelector: props.scopeSelector,
        surface: props.surface,
      });
      const executionOptions = {
        signal: requestController.signal,
        dailyLimitConsent: usesResourceAllowance.value ? true : undefined,
      };
      const result = props.streaming
        ? await executeAiSkillStream(payload, {
            ...executionOptions,
            onDelta: (content) => {
              if (current === sequence && !requestController.signal.aborted) streamContent.value += content;
            },
            onReset: () => {
              if (current === sequence && !requestController.signal.aborted) streamContent.value = '';
            },
          })
        : await executeAiSkill(payload, executionOptions);
      if (current !== sequence || requestController.signal.aborted) return null;
      streamContent.value =
        props.streaming && result.result?.kind === 'grounded_markdown' ? String(result.result.content) : '';
      response.value = result;
      if (resourceAnalysis.value) {
        hasResourceAnswer.value = Boolean(result.threadId && result.sources.length);
        if (!input.question) emit('analysis', result);
      }

      if (skillId === 'tag.ask' || skillId === 'tag.analyze') {
        if (result.result?.kind === 'grounded_markdown') lastTagAnswer = result;
        if (skillId === 'tag.analyze') threads.delete(`tag.ask@${scopeKey.value}`);
      }
      if (result.threadId) threads.set(threadKey, result.threadId);
      if (props.keepTurns && result.result) {
        writeSkillConversation(skillId, savedOwner.value, {
          turns: [...turns.value, { question: submittedPrompt.value, response: result }],
          threadId: result.threadId,
        });
      }
      emit('result', result);
      return result;
    } catch (cause: any) {
      if (current !== sequence || requestController.signal.aborted) return null;
      streamContent.value = '';
      if (recoverableThreadErrorCodes.has(String(cause?.code || ''))) threads.delete(threadKey);
      const quotaFailure = getAiQuotaErrorPresentation(cause, (key, params) => t(key, params));
      // 没发出去，或要先登录、补充额度才能再问的，不提供原样重试，把问题还给用户。
      if (quotaFailure || ['NETWORK_ERROR', 'OFFLINE'].includes(cause?.code)) returnQuestion();
      if (quotaFailure?.billingMode === 'permanent_only' && (!user.id || user.role === 'visitor' || user.id === 'visitor')) {
        const failure = { code: quotaFailure.code, title: t('personCenter.aiQuotaLoginRequired'), message: t('aiQuotaOneTime.loginRequired'), retryable: false, loginRequired: true };
        quotaBlocked.value = false;
        error.value = failure;
        window.dispatchEvent(new CustomEvent('light-note:preview-blocked', { detail: { msg: failure.message } }));
        emit('error', failure);
        return null;
      }
      quotaBlocked.value = Boolean(quotaFailure);
      if (quotaFailure) {
        const journey = saveEntitlementJourney({
          userId: user.id,
          asset: 'ai',
          source: props.surface,
          returnPath: window.location.pathname + window.location.search,
          recoveryKey: recoveryKey.value,
          prompt: submittedPrompt.value || prompt.value,
          task: {
            title: props.title,
            showGrounding: props.showGrounding,
            promptKey: props.showPrompt ? props.promptKey : undefined,
            skillId,
            surface: props.surface,
            input,
            resourceRefs: [...props.resourceRefs],
            scopeSelector: props.scopeSelector,
          },
        });
        recordEntitlementEvent('quota_insufficient', journey);
      }
      const failure = quotaFailure || {
        code: String(cause?.code || 'AI_SKILL_FAILED'),
        message: String(cause?.message || t('aiSkills.retryLater')),
        retryable: true,
      };
      error.value = failure;
      emit('error', failure);
      return null;
    } finally {
      if (current === sequence) {
        loading.value = false;
        if (usesResourceAllowance.value) void resourceAllowance.refresh();
        if (showBalance.value) void quota.load({ force: true });
      }
      if (controller === requestController) controller = null;
    }
  }

  function retryAutoAction() {
    if (error.value?.retryable && autoRunAction.value) return runAction(autoRunAction.value);
  }

  function openAcquisition() {
    acquireVisible.value = true;
  }

  function runAction(action: AiSkillPanelAction) {
    if (action.disabled || interactionDisabled.value) return null;
    const input: Record<string, unknown> = { ...props.initialInput, ...(action.input || {}) };
    if (action.promptKey) input[action.promptKey] = action.promptValue ?? prompt.value.trim();
    if (singleTurnConversation.value) response.value = null;
    submittedAction.value = props.review ? action : null;
    submittedPrompt.value = props.review ? action.label : '';
    return execute(action.skillId || props.skillId, input);
  }

  /** 把最后一个问题滚到对话顶部，回答从这里往下读。 */
  function showLatestQuestion() {
    const question = Array.from(conversation.value?.querySelectorAll('.ai-skill-panel__question') || []).pop();
    if (!conversation.value || !question) return;
    conversation.value.scrollTop +=
      question.getBoundingClientRect().top - conversation.value.getBoundingClientRect().top;
  }

  function sendSubmittedPrompt(value: string) {
    if (promptInteractionDisabled.value) return;
    if (props.keepTurns && submittedPrompt.value && response.value?.result) {
      turns.value.push({ question: submittedPrompt.value, response: response.value });
    }
    submittedAction.value = null;
    submittedPrompt.value = value;
    response.value = null;

    // 追问常省略主题，带上前几问，服务端才能找对文章。
    const previousQuestions = turns.value.slice(-3).map((turn) => turn.question);
    const running = execute(props.skillId, {
      ...props.initialInput,
      [props.promptKey]: value,
      ...(previousQuestions.length ? { previousQuestions } : {}),
    });
    // 重试时只有 execute 会改动页面，要在它之后等更新，才能滚到位。
    if (turns.value.length) void nextTick(showLatestQuestion);
    return running;
  }

  async function runPrompt() {
    const value = prompt.value.trim();
    if (!value || promptInteractionDisabled.value) return;
    if (props.clearPromptOnSend) {
      prompt.value = '';
      return sendSubmittedPrompt(value);
    }
    const result = await execute(props.skillId, { ...props.initialInput, [props.promptKey]: value });
    if (resourceAnalysis.value && result?.status === 'completed') submittedPrompt.value = value;
  }

  /** 在当前页面登录，登录后接着提问。 */
  function openLogin() {
    bookmarkStore().openAuthModal('登录', 'write_ai', window.location.pathname + window.location.search);
  }

  /** 带入待用户确认的内容，不影响已有问答。 */
  function fillPrompt(value: string) {
    prompt.value = value;
  }

  function handleResultAction(action: Record<string, unknown>, result: AiSkillResponse) {
    if (interactionDisabled.value) return;
    emit('result-action', action, result);
    void recordAiProductEvent('ai_skill_result_action', {
      ...telemetryDimensions.value,
      skillId: result.skillId,
      requestId: result.requestId,
      measurementVersion: '2',
    });
  }

  function resetAnswers() {
    lastTagAnswer = null;
    submittedAction.value = null;
    hasResourceAnswer.value = false;
    response.value = null;
    error.value = null;
    quotaBlocked.value = false;
    turns.value = [];
    submittedPrompt.value = '';
  }

  const accountId = computed(() => (user.role === 'visitor' ? '' : user.id));
  // 访客共用账号，管理员代看时也不是本人，都不在本机留下问答。
  const savedOwner = computed(() => (previewing.value ? '' : accountId.value));

  function restoreConversation() {
    const saved = props.keepTurns ? readSkillConversation(props.skillId, savedOwner.value) : null;
    if (!saved) return;
    turns.value = saved.turns;
    if (saved.threadId) threads.set(`${props.skillId}@${scopeKey.value}`, saved.threadId);
    void nextTick(showLatestQuestion);
  }

  /** 清空问答和本机保存，已经写了一半的问题保留。 */
  function startOver() {
    submittedPrompt.value = '';
    cancel();
    resetAnswers();
    threads.clear();
    removeSkillConversation(props.skillId, savedOwner.value);
  }

  watch(() => user.id, () => threads.clear());
  watch([accountId, () => props.skillId, scopeKey, initialInputKey, () => props.initialPrompt], (current, previous) => {
    // 刚登录或账号信息晚于页面返回时，已经写好的问题保留；换账号、退出或换了资料才清空。
    if (!previous[0] && current.slice(1).every((value, index) => value === previous[index + 1])) {
      if (error.value?.loginRequired) error.value = null;
      if (!inTurn.value) restoreConversation();
      return;
    }
    cancel();
    resetAnswers();
    prompt.value = props.initialPrompt;
    restoreConversation();
  });

  let handledAutoRunKey = '';
  watch(
    [() => feature.loading.value, skillAvailable, autoRunKey],
    ([featureLoading, available, key]) => {
      if (
        (!props.explicitRun && savedJourney?.recoveryKey === recoveryKey.value) ||
        featureLoading ||
        !available ||
        !key ||
        key === handledAutoRunKey
      )
        return;
      const action = autoRunAction.value;
      if (!action) return;
      handledAutoRunKey = key;
      if (!props.initialResult) void runAction(action);
    },
    { immediate: true },
  );

  onMounted(() => {
    void recordAiProductEvent('ai_skill_opened', telemetryDimensions.value);
    restoreConversation();
  });
  onBeforeUnmount(cancel);
  const showingError = computed(() => Boolean(error.value) && !loading.value && skillAvailable.value);
  defineExpose({ execute, cancel, fillPrompt, startOver, response, showingError });
</script>

<style scoped lang="less">
  .panel-output { display: contents; }

  .resource-scope-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
  }

  .resource-scope-row .ai-skill-panel__scope { flex-shrink: 1; }
  .resource-scope-row :deep(button) { flex: none; }
  .resource-conversation {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    min-height: 0;
    overflow-y: auto;
    max-height: 60vh;
  }
  .ai-skill-panel.is-sidebar .resource-conversation { flex: 1; max-height: none; }
  .ai-skill-panel.has-conversation .resource-conversation > :is(.ai-skill-panel__question, .ai-skill-panel__result, .ai-skill-panel__state) {
    flex: none;
    max-height: none;
    overflow: visible;
    order: 0;
  }
  .ai-skill-panel.has-conversation .ai-skill-panel__composer { order: 3; }

  /* 连续问答：问题靠右成气泡，回答直接铺在底色上，不再套一层框。 */
  .ai-skill-panel.keeps-turns .resource-conversation > :is(.is-loading, .is-empty, .ai-skill-panel__result) {
    padding: 0;
    border: 0;
    background: transparent;
  }

  .ai-skill-panel.keeps-turns .resource-conversation > .ai-skill-panel__state.is-empty {
    justify-content: flex-start;
    font-size: var(--ui-font-13, 13px);
    text-align: start;
  }

  /* 问题最多占一半高度，再长也能看到下面的进度和回答。 */
  .ai-skill-panel.keeps-turns .resource-conversation > .ai-skill-panel__question {
    max-width: 88%;
    max-height: 50%;
    overflow: auto;
    font-size: var(--ui-font-14, 14px);
    line-height: 1.6;
    background: var(--workspace-purple-selected);
  }

  .ai-skill-panel.keeps-turns .ai-skill-panel__result + .ai-skill-panel__question {
    margin-top: var(--ui-space-14, 14px);
  }

  /* 追问时平滑推上去，看得出之前的问答还在上方。再次打开时直接停在上次的位置。 */
  @media (prefers-reduced-motion: no-preference) {
    .ai-skill-panel.keeps-turns.is-answering .resource-conversation { scroll-behavior: smooth; }
  }

  /* 追问时下面留足一屏，新问题才能停在顶部，回答变长时不会把它顶走。 */
  .ai-skill-panel.is-following-up .resource-conversation > :is(.is-loading, .ai-skill-panel__result):last-child {
    min-height: calc(100% - var(--ui-layout-44, 44px));
  }

  .ai-skill-panel__preview {
    min-width: 0;
    padding: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    border-radius: 10px;
    background: var(--workspace-panel-bg-color);
  }

  .ai-skill-panel__preview-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    min-height: var(--ui-control-32, 32px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }

  .ai-skill-panel__preview-bar .ai-skill-panel__stop {
    flex: none;
    width: var(--ui-control-28, 28px);
    height: var(--ui-control-28, 28px);
    padding: 0;
    border: 1px solid var(--surface-border-color);
    border-radius: 50%;
    color: var(--text-color);
    background: var(--card-background);
  }

  @media (hover: hover) and (pointer: fine) {
    .ai-skill-panel__preview-bar .ai-skill-panel__stop:hover {
      border-color: var(--primary-color);
      color: var(--primary-color);
    }
  }

  @media (pointer: coarse) {
    .ai-skill-panel__preview-bar .b_btn {
      position: relative;
    }
    .ai-skill-panel__preview-bar .b_btn::after {
      content: '';
      position: absolute;
      inset: calc(0px - var(--ui-space-8, 8px));
    }
  }

  .ai-skill-panel__plain-stream {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .ai-skill-panel__preview .ai-skill-panel__plain-stream {
    padding: var(--ui-space-4, 4px) 0 var(--ui-space-8, 8px);
    line-height: 1.6;
  }
  .ai-skill-panel {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: var(--ai-skill-panel-gap, var(--ui-space-12, 12px));
    padding: var(--ai-skill-panel-padding, var(--ui-space-15, 15px));
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    color: var(--text-color);
    background: var(--card-background);
  }

  .ai-skill-panel__billing {
    display: block;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .composerArea .ai-skill-panel__billing {
    margin-bottom: var(--ui-space-6, 6px);
  }
  .ai-skill-panel__header {
    display: flex;
    flex: 0 0 auto;
    align-items: flex-start;
    gap: var(--ui-space-10, 10px);
  }

  .ai-skill-panel__header > span:last-child {
    display: flex;
    flex: 1;
    min-width: 0;
    flex-direction: column;
    gap: var(--ui-space-3, 3px);
  }

  .ai-skill-panel__header strong {
    font-size: var(--ui-font-15, 15px);
  }

  .ai-skill-panel__title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 var(--ui-space-8, 8px);
  }

  .ai-skill-panel__count {
    max-width: 100%;
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
  }

  .ai-skill-panel__header small,
  .ai-skill-panel__state,
  .ai-skill-panel__coverage {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;
  }

  .ai-skill-panel.is-sidebar {
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .ai-skill-panel.is-sidebar .ai-skill-panel__composer {
    order: 3;
    margin-top: auto;
    grid-template-columns: 1fr;
  }

  .ai-skill-panel.is-sidebar .ai-skill-panel__composer :deep(.b-textarea) {
    min-height: var(--ui-layout-80, 80px);
    max-height: var(--ui-layout-160, 160px);
  }

  .ai-skill-panel.is-sidebar .ai-skill-panel__composer :deep(.b_btn) {
    width: 100%;
  }

  .ai-skill-panel.is-sidebar .ai-skill-panel__state,
  .ai-skill-panel.is-sidebar .ai-skill-panel__result {
    order: 2;
    min-height: 0;
    flex: 1 1 auto;
    overflow: auto;
  }

  .ai-skill-panel.is-sidebar .ai-skill-panel__state.is-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }

  .ai-skill-panel__icon {
    display: inline-flex;
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-36, 36px);
    flex: 0 0 var(--ui-layout-36, 36px);
    align-items: center;
    justify-content: center;
    border: 1px solid #8b84ff;
    border-radius: 11px;
    color: #fff;
    background: linear-gradient(145deg, #8078ff 0%, #615ced 52%, #4d47cf 100%);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 28%),
      0 5px 14px rgb(80 72 211 / 20%);
  }

  .ai-skill-panel__question {
    align-self: flex-end;
    max-width: 100%;
    max-height: 25%;
    overflow: auto;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    padding: var(--ui-space-6, 6px) var(--ui-space-10, 10px);
    box-sizing: border-box;
    border-radius: var(--ui-space-8, 8px);
    background: var(--workspace-panel-bg-color);
  }

  .ai-skill-panel__scope {
    max-width: 100%;
    min-height: var(--ui-layout-27, 27px);
    flex: 0 0 auto;
    align-self: flex-start;
    padding: var(--ui-space-4, 4px) var(--ui-space-9, 9px);
    box-sizing: border-box;
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: 999px;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    background: var(--workspace-panel-bg-color);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ai-skill-panel__action-section {
    display: grid;
    flex: 0 0 auto;
    gap: var(--ai-skill-action-section-gap, var(--ui-space-8, 8px));
  }

  .ai-skill-panel__member-count {
    align-self: center;
    margin-inline-start: auto;
  }

  .ai-skill-panel__actions-label {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    font-weight: 600;
  }

  .ai-skill-panel__actions,
  .ai-skill-panel__sources {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-7, 7px);
  }

  .ai-skill-panel__actions {
    flex: 0 0 auto;
    flex-wrap: var(--ai-skill-actions-wrap, wrap);
    gap: var(--ai-skill-actions-gap, var(--ui-space-7, 7px));
    overflow-x: var(--ai-skill-actions-overflow-x, visible);
    scrollbar-width: var(--ai-skill-actions-scrollbar-width, auto);
  }

  .ai-skill-panel__actions::-webkit-scrollbar {
    height: var(--ai-skill-actions-scrollbar-height, initial);
  }

  .ai-skill-panel__actions :deep(.b_btn) {
    min-height: var(--ai-skill-action-min-height, var(--ui-control-34, 34px));
    height: auto;
    padding: var(--ai-skill-action-padding, var(--ui-space-6, 6px) var(--ui-space-10, 10px));
    border-color: var(--surface-border-color);
    border-radius: 9px;
    color: var(--text-color);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ai-skill-action-font-size, var(--ui-font-12, 12px));
    line-height: 1.35;
    white-space: var(--ai-skill-action-white-space, normal);
  }

  .ai-skill-panel__actions :deep(.b_btn:hover),
  .ai-skill-panel__actions :deep(.b_btn:focus-visible) {
    border-color: var(--primary-color);
    color: var(--primary-color);
    background: var(--primary-btn-bg-color);
  }

  .ai-skill-panel__composer {
    display: grid;
    flex: 0 0 auto;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
    gap: var(--ui-space-8, 8px);
  }

  .ai-skill-panel__composer :deep(.b-textarea) {
    min-height: var(--ui-layout-68, 68px);
    border-color: var(--surface-border-color);
    color: var(--text-color);
    background: var(--bl-input-noBorder-bg-color);
  }

  .ai-skill-panel__composer.is-chat {
    position: relative;
    display: block;
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: 15px;
    background: var(--workspace-panel-bg-color);
    transition:
      border-color 0.16s ease,
      box-shadow 0.16s ease;
  }

  .ai-skill-panel__composer.is-chat:focus-within {
    border-color: var(--resource-bookmark-color);
    box-shadow: 0 0 0 2px var(--primary-btn-bg-color);
  }

  .ai-skill-panel__composer.is-chat :deep(.input-container) {
    min-width: 0;
  }

  .ai-skill-panel__composer.is-chat :deep(.b-textarea) {
    min-height: var(--ai-skill-chat-composer-min-height, var(--ui-layout-112, 112px));
    max-height: var(--ai-skill-chat-composer-max-height, var(--ui-layout-180, 180px));
    padding: var(--ai-skill-chat-composer-padding, var(--ui-space-13, 13px) var(--ui-space-14, 14px) var(--ui-space-50, 50px)) !important;
    resize: none;
    border: 0 !important;
    border-radius: 15px;
    // 聊天容器统一呈现焦点边框，避免与 BInput 的 focus outline 叠加。
    outline: none;
    background: transparent !important;
    box-shadow: none !important;
    line-height: 1.6;
  }

  /* 盖住输入框底部留给按钮的一行，长问题滚动时不会和说明叠在一起；点这里仍能输入。 */
  .ai-skill-panel__composer.is-chat .ai-skill-panel__billing {
    position: absolute;
    inset: auto 0 0;
    display: flex;
    align-items: center;
    height: var(--ui-layout-50, 50px);
    padding: 0 var(--ui-layout-80, 80px) 0 var(--ui-space-14, 14px);
    box-sizing: border-box;
    background: var(--workspace-panel-bg-color);
    pointer-events: none;
  }

  .ai-skill-panel__composer.is-chat :deep(.b_btn) {
    position: absolute;
    right: var(--ai-skill-chat-composer-action-right, var(--ui-space-10, 10px));
    bottom: var(--ai-skill-chat-composer-action-bottom, var(--ui-space-10, 10px));
    width: auto;
    height: var(--ui-control-32, 32px);
    padding: 0 var(--ui-space-14, 14px);
    border-radius: 9px;
    font-size: var(--ui-font-12, 12px);
    line-height: var(--ui-control-32, 32px);
  }

  .ai-skill-panel.is-sidebar .ai-skill-panel__composer.is-chat :deep(.b-textarea) {
    min-height: var(--ai-skill-chat-composer-min-height, var(--ui-layout-112, 112px));
    max-height: var(--ai-skill-chat-composer-max-height, var(--ui-layout-180, 180px));
  }

  .ai-skill-panel.is-sidebar .ai-skill-panel__composer.is-chat :deep(.b_btn) {
    width: auto;
  }

  .ai-skill-panel__state,
  .ai-skill-panel__result {
    min-width: 0;
    max-width: 100%;
    padding: var(--ui-space-12, 12px);
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    background: var(--workspace-panel-bg-color);
  }

  .ai-skill-panel__state.is-error {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
    border-color: var(--danger-color);
    color: var(--danger-color);
  }

  .ai-skill-panel.has-reserved-result-space .ai-skill-panel__state,
  .ai-skill-panel.has-reserved-result-space .ai-skill-panel__result {
    min-height: min(var(--ui-layout-370, 370px), 50vh);
  }

  .ai-skill-panel.has-reserved-result-space .ai-skill-panel__state.is-loading {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .ai-skill-panel__retry {
    align-self: flex-start;
    margin-top: var(--ui-space-4, 4px);
  }

  .ai-skill-panel__state.is-unavailable {
    display: grid;
    gap: var(--ui-space-4, 4px);
  }

  .ai-skill-panel__result-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--ui-space-8, 8px);
    margin-top: var(--ui-space-12, 12px);
  }

  .ai-skill-panel__result-actions:empty {
    display: none;
  }

  .ai-skill-panel__sources {
    align-items: center;
    margin-top: var(--ui-space-12, 12px);
    padding-top: var(--ui-space-10, 10px);
    border-top: 1px solid var(--surface-divider-color);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .ai-skill-panel__source {
    padding: var(--ui-space-3, 3px) var(--ui-space-7, 7px);
    border: 1px solid var(--surface-border-color);
    border-radius: 999px;
    color: var(--text-color);
    background: var(--card-background);
  }

  .ai-skill-panel__coverage.is-complete {
    border-left-color: var(--primary-color);
    color: var(--desc-color);
  }

  .ai-skill-panel__coverage.is-complete strong {
    color: var(--primary-color);
  }

  .ai-skill-panel__coverage {
    display: flex;
    margin-top: var(--ui-space-8, 8px);
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    flex-direction: column;
    gap: var(--ui-space-3, 3px);
    border: 1px solid var(--surface-border-color);
    border-left: 3px solid var(--warning-color);
    border-radius: 8px;
    color: var(--warning-color);
    background: var(--card-background);
  }

  html.light-note-mobile-rendering .ai-skill-panel__icon,
  html.light-note-mobile-rendering .ai-skill-panel__state.is-error {
    box-shadow: none;
  }

  @media (max-width: 720px) {
    .ai-skill-panel {
      padding: 12px;
      border-radius: 12px;
    }

    .ai-skill-panel__composer:not(.is-chat) {
      grid-template-columns: 1fr;
    }

    .ai-skill-panel__composer:not(.is-chat) :deep(.b_btn) {
      width: 100%;
    }

    .ai-skill-panel__composer.is-chat :deep(.b_btn) {
      width: auto;
    }
  }
</style>
