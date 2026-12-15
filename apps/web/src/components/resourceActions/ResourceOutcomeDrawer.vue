<template>
  <BDrawer
    :open="open"
    :title="review ? t(selectedTool ? 'materialReview.draft' : 'materialReview.title') : t('resourceOutcome.title')"
    :panel-class="review ? 'reviewDrawer' : ''"
    :width="review ? 'min(var(--ui-layout-580,580px),100vw)' : 'var(--ui-layout-620,620px)'"
    :mobile-full-screen="true"
    body-padding="0"
    @close="closeDrawer"
    @after-close="handleAfterClose"
  >
    <template v-if="review" #header-leading>
      <BButton
        v-if="selectedTool"
        icon-only
        class="backBtn"
        :aria-label="t('materialReview.title')"
        :disabled="quoting || starting"
        @click="backToCatalog"
      >
        <SvgIcon :src="icon.arrow_left" size="20" />
      </BButton>
      <SvgIcon v-else class="drawerMark" :src="icon.ai.organize" size="23" />
    </template>
    <div :class="review ? 'reviewBody' : 'resource-outcome-drawer'">
      <div
        ref="drawerScrollRef"
        v-auto-scrollbar
        :class="review ? ['drawerScroll', { reading: inTurn && !selectedTool }] : 'resource-outcome-drawer__scroll'"
      >
        <template v-if="review">
          <ReviewScope :key="resourcesKey" :surface="surface" :items="resources" />
          <section v-if="selectedTool" class="workFlow surface">
            <fieldset class="formatGroup">
              <legend>{{ t('materialReview.layout') }}</legend>
              <div class="formats">
                <BButton
                  v-for="(style, key) in formats"
                  :key="key"
                  block
                  :aria-pressed="format === key"
                  :class="{ formatActive: format === key }"
                  :disabled="quoting || starting"
                  @click="format = key"
                >
                  <span class="formatSample" :class="style" aria-hidden="true"><i /><i /><i /><i /></span>
                  {{ t('materialReview.' + key) }}
                  <span v-if="format === key" class="selectedMark"
                    ><SvgIcon :src="icon.organize.check" size="14"
                  /></span>
                </BButton>
              </div>
            </fieldset>
            <div class="requestHeader">
              <label for="workRequest"
                >{{ t('materialReview.request') }} <small>{{ t('materialReview.optional') }}</small></label
              >
              <small>{{ question.length }} / {{ requestMax }}</small>
            </div>
            <BInput
              id="workRequest"
              type="textarea"
              v-model:value="question"
              :rows="4"
              :maxlength="requestMax"
              :disabled="quoting || starting"
              :placeholder="t('materialReview.example')"
            />
            <div v-if="flowError" class="resource-outcome-state is-error" role="alert">{{ flowError }}</div>
            <div class="generateFoot">
              <div class="generationCost">
                <ReviewQuota tool="workshop" :remaining="workshopRemaining" />
                <small v-if="freeCandidate">{{ t('materialReview.freeHint') }}</small>
                <small v-else-if="!quote">{{ billingHint }}</small>
                <strong v-if="quote">{{ quoteCostLabel }}</strong>
                <small v-if="insufficientBilling">{{ insufficientBillingReason }}</small>
              </div>
              <BButton
                type="primary"
                :loading="starting || quoting"
                :disabled="starting || quoting || !canQuote || insufficientBilling"
                @click="quote ? startJob() : requestQuote()"
                >{{
                  t(
                    quote
                      ? 'resourceOutcome.confirmGenerate'
                      : freeCandidate
                        ? 'materialReview.generate'
                        : 'resourceOutcome.prepareQuote',
                  )
                }}</BButton
              >
            </div>
          </section>
          <template v-if="open && follow && summary">
            <AiSkillPanel
              v-show="!selectedTool"
              :key="resourcesKey"
              class="surface askSection"
              :review="follow"
              :title="
                t(
                  surface === 'note_library' && resources.length === 1
                    ? 'materialReview.noteAsk'
                    : 'materialReview.ask',
                )
              "
              :show-header="false"
              :skill-id="summary.skillId"
              :surface="surface"
              :resource-refs="aiResourceRefs"
              :actions="reviewActions"
              :disabled="!!summary.reason"
              :empty-text="summary.reason"
              :initial-result="initialResult"
              :placeholder="t('materialReview.placeholder')"
              :show-grounding="false"
              show-prompt
              streaming
              clear-prompt-on-send
              @turn="inTurn = $event"
              @busy="reviewBusy = $event"
              @analysis="emit('analysis', $event)"
            >
              <template #result-actions="{ response, result }">
                <BButton
                  v-if="
                    result?.kind === 'grounded_markdown' &&
                    response.sources.length &&
                    user.id &&
                    !user.adminContext &&
                    user.role !== 'visitor'
                  "
                  type="soft"
                  size="inline"
                  :leading-icon="icon.resource.note"
                  :loading="creatingQuickNote"
                  @click="saveQuickResult(response)"
                >
                  {{ t('aiSkills.saveAsNote') }}
                </BButton>
              </template>
            </AiSkillPanel>
            <section v-show="!selectedTool" class="workSection">
              <div class="sectioncap">
                <h2><SvgIcon :src="icon.toolbox.home" size="19" />{{ t('materialReview.workshop') }}</h2>
                <ReviewQuota tool="workshop" :remaining="workshopRemaining" />
              </div>
              <BLoading v-if="catalogLoading" inline loading :title="t('resourceOutcome.loadingCatalog')" />
              <BButton v-else-if="catalogError" @click="loadCatalog"
                >{{ t('resourceOutcome.catalogFailed') }} · {{ t('common.retry') }}</BButton
              >
              <BButton
                v-else-if="noteOption"
                class="workLink"
                :disabled="reviewBusy || !noteOption.eligible"
                @click="selectTool(noteOption.tool)"
              >
                <span class="workIcon"><SvgIcon :src="icon.toolbox.materialNote" size="26" /></span>
                <span class="workLabel"
                  ><strong>{{ t(resources.length > 1 ? 'materialReview.merge' : 'materialReview.draft') }}</strong>
                  <small>{{ noteOption.reason || t('materialReview.draftHint') }}</small></span
                >
                <SvgIcon :src="icon.arrow_right" size="18" />
              </BButton>
              <p v-else>{{ t('resourceOutcome.noAvailableTools') }}</p>
              <p v-if="workshopRemaining && resources.length > 3" class="subnote">{{ t('materialReview.limit') }}</p>
            </section>
          </template>
        </template>
        <template v-else>
        <header class="resource-outcome-drawer__intro">
          <span class="resource-outcome-drawer__intro-icon" aria-hidden="true">
            <SvgIcon :src="icon.ai.organize" size="22" />
          </span>
          <div>
            <strong>{{ t('resourceOutcome.subtitle') }}</strong>
            <p>{{ t('resourceOutcome.description') }}</p>
          </div>
        </header>

        <section
          class="resource-outcome-section resource-outcome-materials"
          :aria-label="t('resourceOutcome.materials')"
        >
          <div class="resource-outcome-section__heading">
            <div>
              <h3>{{ t('resourceOutcome.materials') }}</h3>
              <p>{{ materialSummary }}</p>
            </div>
            <BButton
              v-if="resources.length > materialPreviewLimit"
              size="small"
              class="resource-outcome-link"
              @click="materialsExpanded = !materialsExpanded"
            >
              {{
                t(materialsExpanded ? 'resourceOutcome.collapseMaterials' : 'resourceOutcome.expandMaterials', {
                  count: resources.length,
                })
              }}
            </BButton>
          </div>
          <div class="resource-outcome-materials__list">
            <article
              v-for="resource in visibleResources"
              :key="`${resource.type}:${resource.id}`"
              class="resource-chip"
            >
              <span class="resource-chip__icon" :class="`is-${resource.type}`" aria-hidden="true">
                <SvgIcon :src="resourceIcon(resource.type)" size="16" />
              </span>
              <span class="resource-chip__copy">
                <strong>{{ resource.title || t('inbox.untitled') }}</strong>
                <small>{{ resourceTypeLabel(resource.type) }}</small>
              </span>
            </article>
          </div>
        </section>

        <template v-if="selectedQuickAction">
          <BButton class="resource-outcome-back" @click="backToCatalog">
            {{ t('resourceOutcome.backToOutcomes') }}
          </BButton>
          <AiSkillPanel
            class="resource-outcome-quick-panel"
            :title="selectedQuickAction.label"
            :description="selectedQuickAction.description"
            :skill-id="selectedQuickAction.skillId"
            :surface="surface"
            :resource-refs="aiResourceRefs"
            :scope-label="t('resourceOutcome.selectedScope', { count: resources.length })"
            :actions="quickPanelActions"
            :show-prompt="false"
            :show-grounding="false"
            :auto-run-action-id="selectedQuickAction.skillId.startsWith('search.') ? undefined : selectedQuickAction.id"
            :icon-src="selectedQuickAction.icon || icon.ai.organize"
            @result-action="handleQuickResultAction"
          >
            <template #result-actions="{ response, result }">
              <BButton
                v-if="result?.kind === 'grounded_markdown' && response.sources.length"
                type="primary"
                :loading="creatingQuickNote"
                :disabled="creatingQuickNote"
                @click="saveQuickResult(response)"
              >
                {{ t('aiSkills.saveAsNote') }}
              </BButton>
            </template>
          </AiSkillPanel>
        </template>

        <template v-else-if="selectedTool">
          <BButton class="resource-outcome-back" :disabled="quoting || starting" @click="backToCatalog">
            {{ t('resourceOutcome.backToOutcomes') }}
          </BButton>

          <section class="resource-outcome-selected-tool">
            <span class="outcome-tool-card__icon" aria-hidden="true">
              <SvgIcon :src="toolIcon(selectedTool)" size="20" />
            </span>
            <span class="outcome-tool-card__copy">
              <strong>{{ toolName(selectedTool) }}</strong>
              <small>{{ toolDescription(selectedTool) }}</small>
            </span>
            <span class="outcome-tool-card__price">{{ toolPriceLabel(selectedTool) }}</span>
            <SvgIcon
              class="resource-outcome-selected-tool__check"
              :src="icon.message.success"
              size="17"
              aria-hidden="true"
            />
          </section>

          <section v-if="selectedWorkflow" class="resource-outcome-section">
            <div class="resource-outcome-section__heading">
              <div>
                <h3>{{ workflowText('designTitle') }}</h3>
                <p>{{ workflowText('designDescription') }}</p>
              </div>
            </div>
            <div class="resource-outcome-intents" role="radiogroup" :aria-label="workflowText('designTitle')">
              <BButton
                v-for="intent in selectedWorkflow.intents"
                :key="intent"
                class="resource-outcome-intent"
                :class="{ 'is-selected': selectedIntent === intent }"
                :aria-checked="selectedIntent === intent"
                role="radio"
                :disabled="quoting || starting"
                @click="selectedIntent = intent"
              >
                <strong>{{ workflowText(`intents.${intent}.label`) }}</strong>
                <small>{{ workflowText(`intents.${intent}.description`) }}</small>
                <SvgIcon v-if="selectedIntent === intent" :src="icon.message.success" size="16" aria-hidden="true" />
              </BButton>
            </div>
          </section>

          <section class="resource-outcome-section resource-outcome-options">
            <div class="resource-outcome-field">
              <label for="resource-outcome-question">{{ t('toolbox.workbench.requestLabel') }}</label>
              <BInput
                id="resource-outcome-question"
                v-model:value="question"
                type="textarea"
                :rows="3"
                :maxlength="TOOLBOX_PROCESSING_REQUIREMENT_MAX_CHARS"
                :disabled="quoting || starting"
                :placeholder="requestPlaceholder"
              />
              <small>{{ t('toolbox.workbench.requestHint') }}</small>
            </div>
            <div class="resource-outcome-field">
              <span id="resource-outcome-detail-label" class="resource-outcome-field__label">
                {{ t('toolbox.workbench.detailLabel') }}
              </span>
              <div class="resource-outcome-detail-options" role="group" aria-labelledby="resource-outcome-detail-label">
                <BButton
                  v-for="option in detailOptions"
                  :key="option.value"
                  size="small"
                  :class="{ 'is-selected': detailLevel === option.value }"
                  :aria-pressed="detailLevel === option.value"
                  :disabled="quoting || starting"
                  @click="detailLevel = option.value"
                >
                  {{ option.label }}
                </BButton>
              </div>
            </div>
          </section>

          <section class="resource-outcome-section">
            <div class="resource-outcome-section__heading">
              <div>
                <h3>{{ toolPriceLabel(selectedTool) }}</h3>
                <p>{{ billingHint }}</p>
              </div>
            </div>
          </section>

          <div v-if="flowError" class="resource-outcome-state is-error" role="alert">
            <SvgIcon :src="icon.message.error" size="18" aria-hidden="true" />
            <span>{{ flowError }}</span>
          </div>

          <section v-if="quote" class="resource-outcome-quote" aria-live="polite">
            <span class="resource-outcome-quote__icon" aria-hidden="true">
              <SvgIcon :src="quote.billingMedium === 'ai_quota' ? icon.settings.ai : icon.toolbox.coin" size="20" />
            </span>
            <div>
              <strong>{{ t('toolbox.workbench.quoteTitle') }}</strong>
              <span>{{ quoteCostLabel }}</span>
              <small>{{ t('toolbox.workbench.quoteExpires', { time: formatQuoteExpiry(quote.expiresAt) }) }}</small>
              <small v-if="insufficientBilling" class="is-danger">{{ insufficientBillingReason }}</small>
            </div>
          </section>
        </template>

        <template v-else>
          <section class="resource-outcome-section" :aria-label="t('resourceOutcome.chooseOutcome')">
            <div class="resource-outcome-section__heading">
              <div>
                <h3>{{ t('resourceOutcome.chooseOutcome') }}</h3>
                <p>{{ t('resourceOutcome.chooseOutcomeHint') }}</p>
              </div>
            </div>

            <BLoading v-if="catalogLoading" inline loading :title="t('resourceOutcome.loadingCatalog')" />
            <div v-else-if="catalogError" class="resource-outcome-state is-error" role="alert">
              <SvgIcon :src="icon.message.error" size="18" aria-hidden="true" />
              <span>{{ t('resourceOutcome.catalogFailed') }}</span>
              <BButton size="small" @click="loadCatalog">{{ t('common.retry') }}</BButton>
            </div>
            <div v-else-if="!toolOptions.length" class="resource-outcome-state" role="status">
              <SvgIcon :src="icon.message.info" size="18" aria-hidden="true" />
              <span>{{ t('resourceOutcome.noAvailableTools') }}</span>
            </div>
            <div v-else class="resource-outcome-grid">
              <BTooltip
                v-for="option in visibleToolOptions"
                :key="option.tool.id"
                :title="option.reason"
                :disabled="!option.reason"
              >
                <span class="outcome-tool-card__tooltip-anchor">
                  <BButton
                    class="outcome-tool-card"
                    :class="{ 'is-disabled': !option.eligible }"
                    :disabled="!option.eligible"
                    @click="selectTool(option.tool)"
                  >
                    <span class="outcome-tool-card__icon" aria-hidden="true">
                      <SvgIcon :src="toolIcon(option.tool)" size="20" />
                    </span>
                    <span class="outcome-tool-card__copy">
                      <strong>{{ toolName(option.tool) }}</strong>
                      <small>{{ toolDescription(option.tool) }}</small>
                      <em>{{ toolPriceLabel(option.tool) }}</em>
                    </span>
                    <span v-if="!option.eligible" class="outcome-tool-card__reason">{{ option.reason }}</span>
                  </BButton>
                </span>
              </BTooltip>
            </div>
            <BButton
              v-if="toolOptions.length > toolPreviewLimit"
              class="resource-outcome-more"
              @click="toolsExpanded = !toolsExpanded"
            >
              {{ t(toolsExpanded ? 'resourceOutcome.showRecommended' : 'resourceOutcome.showAllOutcomes') }}
            </BButton>
          </section>

          <section v-if="quickActions.length" class="resource-outcome-section resource-outcome-quick-section">
            <div class="resource-outcome-section__heading">
              <div>
                <h3>{{ t('resourceOutcome.quickTitle') }}</h3>
                <p>{{ t('resourceOutcome.quickHint') }}</p>
              </div>
            </div>
            <div class="resource-outcome-quick-actions">
              <BTooltip
                v-for="action in quickActions"
                :key="action.id"
                :title="quickActionReason(action)"
                :disabled="!quickActionReason(action)"
              >
                <span class="resource-outcome-quick-action__anchor">
                  <BButton
                    class="resource-outcome-quick-action"
                    :disabled="Boolean(quickActionReason(action))"
                    @click="selectQuickAction(action)"
                  >
                    <SvgIcon :src="action.icon || icon.ai.materials" size="17" aria-hidden="true" />
                    <span>
                      <strong>{{ action.label }}</strong>
                      <small>{{ quickActionReason(action) || action.description }}</small>
                    </span>
                  </BButton>
                </span>
              </BTooltip>
            </div>
          </section>
        </template>
        </template>
      </div>
      <div v-if="review" v-show="!selectedTool" ref="follow" class="reviewFollow"/>
      <footer v-if="!review && selectedTool" class="resource-outcome-drawer__footer">
        <div class="resource-outcome-drawer__footer-copy">
          <strong>{{ quote ? quoteCostLabel : toolPriceLabel(selectedTool) }}</strong>
          <small>{{ quote ? t('resourceOutcome.readyToStart') : t('resourceOutcome.quoteBeforeStart') }}</small>
        </div>
        <BButton v-if="quote" :disabled="starting" @click="clearQuote">
          {{ t('toolbox.workbench.changeInput') }}
        </BButton>
        <BButton
          type="primary"
          :loading="quote ? starting : quoting"
          :disabled="quote ? insufficientBilling || starting : !canQuote || quoting"
          @click="quote ? startJob() : requestQuote()"
        >
          {{ quote ? t('resourceOutcome.confirmGenerate') : t('resourceOutcome.prepareQuote') }}
        </BButton>
      </footer>
    </div>
  </BDrawer>
</template>

<script lang="ts">
  import { buildNoteDetailRequestScope } from '@/api/noteDetailPrefetch';
  import type { ToolboxResourceRef } from '@/api/toolbox';
  import type { AiSkillPanelAction } from '@/components/aiSkills/types';

  export interface ResourceOutcomeResource extends ToolboxResourceRef {
    title: string;
    quickReadable?: boolean;
  }

  export interface ResourceOutcomeQuickAction extends AiSkillPanelAction {
    description: string;
    minItems?: number;
    maxItems?: number;
    supportedTypes?: readonly ResourceOutcomeResource['type'][];
    requireReadable?: boolean;
    icon?: string;
    generatedNoteTitle?: string;
  }
</script>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { TOOLBOX_PROCESSING_REQUIREMENT_MAX_CHARS, type ToolboxToolId } from '@lightnote/shared/toolbox-protocol';
  import type { AiSkillResourceRef, AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';
  import {
    createToolboxClientRequestId,
    createToolboxJob,
    createToolboxQuote,
    fetchToolboxCatalog,
    type ToolboxCatalogItem,
    type ToolboxQuote,
  } from '@/api/toolbox';
  import { aiResourceCountBucket, recordAiProductEvent } from '@/api/aiTelemetry';
  import ReviewScope from '@/components/aiSkills/review/ReviewScope.vue';
  import ReviewQuota from '@/components/aiSkills/review/ReviewQuota.vue';
  import {useMemberToolRemaining} from '@/composables/useMemberToolRemaining';
  import AiSkillPanel from '@/components/aiSkills/AiSkillPanel.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { formatAiQuotaTokens, useAiQuotaStatus } from '@/composables/useAiQuotaStatus';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { useGrowth } from '@/composables/useGrowth';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import icon from '@/config/icon';
  import {
    isToolboxWorkflowTool,
    TOOLBOX_PRESENTATION,
    TOOLBOX_WORKFLOW_PRESENTATION,
    type ToolboxWorkflowPresentation,
  } from '@/config/toolbox';
  import { useUserStore } from '@/store';
  import { persistAiMarkdownResultAsNote, persistAiNotePreview } from '@/utils/aiNoteDraft';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { toolboxErrorMessageKey, toolboxQuoteInvalidated } from '@/utils/toolboxErrorPresentation';

  type BillingMedium = 'points' | 'ai_quota';
  type DetailLevel = 'concise' | 'balanced' | 'detailed';
  type ToolOption = { tool: ToolboxCatalogItem; eligible: boolean; reason: string };


  const props = withDefaults(
    defineProps<{
      open: boolean;
      resources: readonly ResourceOutcomeResource[];
      surface: 'cloud_space' | 'search' | 'bookmark_manage' | 'note_library' | 'workspace';
      sourceWorkspaceId?: string;
      initialToolId?: string;
      initialResult?: AiSkillResponse;
      quickActions?: readonly ResourceOutcomeQuickAction[];
    }>(),
    { quickActions: () => [] },
  );
  const emit = defineEmits<{
    'update:open': [open: boolean];
    analysis:[result: AiSkillResponse];
    'job-created': [jobId: string];
  }>();

  const { t, locale } = useI18n();
  const router = useRouter();
  const user = useUserStore();
  const { growth, load: loadGrowth } = useGrowth();
  const { status: aiQuotaStatus, load: loadAiQuota } = useAiQuotaStatus({ autoLoad: false });
  const materialPreviewLimit = 3;
  const toolPreviewLimit = 4;
  const materialsExpanded = ref(false);
  const toolsExpanded = ref(false);
  const catalog = ref<ToolboxCatalogItem[]>([]);
  const catalogLoading = ref(false);
  const catalogError = ref(false);
  const selectedToolId = ref<ToolboxToolId | ''>('');
  const selectedQuickActionId = ref('');
  const selectedIntent = ref('');
  const question = ref('');
  const detailLevel = ref<DetailLevel>('balanced');
  const quote = ref<ToolboxQuote | null>(null);
  const quoting = ref(false);
  const starting = ref(false);
  const creatingQuickNote = ref(false);
  const flowError = ref('');
  const drawerScrollRef = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(drawerScrollRef);
  let stateVersion = 0;
  let afterCloseResolver: (() => void) | null = null;

  const visibleResources = computed(() =>
    materialsExpanded.value ? props.resources : props.resources.slice(0, materialPreviewLimit),
  );
  const aiResourceRefs = computed<AiSkillResourceRef[]>(() =>
    props.resources.map((resource) => ({ type: resource.type, id: resource.id, version: resource.version })),
  );
  const resourceTypes = computed(() => [...new Set(props.resources.map((resource) => resource.type))]);
  const telemetryResourceType = computed(() =>
    resourceTypes.value.length > 1 ? 'mixed' : resourceTypes.value[0] || 'none',
  );
  const materialSummary = computed(() => {
    const counts = props.resources.reduce<Record<string, number>>((result, resource) => {
      result[resource.type] = (result[resource.type] || 0) + 1;
      return result;
    }, {});
    const detail = (['bookmark', 'note', 'file'] as const)
      .filter((type) => counts[type])
      .map((type) => t('resourceOutcome.typeCount', { type: resourceTypeLabel(type), count: counts[type] }))
      .join(' · ');
    return t('resourceOutcome.materialSummary', { count: props.resources.length, detail });
  });
  const selectedTool = computed(() => catalog.value.find((tool) => tool.id === selectedToolId.value) || null);
  const selectedWorkflow = computed<ToolboxWorkflowPresentation | null>(() => {
    const toolId = selectedToolId.value;
    return toolId && isToolboxWorkflowTool(toolId) ? TOOLBOX_WORKFLOW_PRESENTATION[toolId] : null;
  });
  const selectedQuickAction = computed(
    () => props.quickActions.find((action) => action.id === selectedQuickActionId.value) || null,
  );
  const quickPanelActions = computed(() => (selectedQuickAction.value ? [selectedQuickAction.value] : []));
  const toolOptions = computed<ToolOption[]>(() => {
    return catalog.value
      .filter(
        (tool) =>
          tool.availability.enabled &&
          tool.input.kind === 'resources' &&
          tool.executionMode === 'ai_skill' &&
          isToolboxWorkflowTool(tool.id),
      )
      .map((tool) => {
        const reason = toolEligibilityReason(tool);
        return { tool, eligible: !reason, reason };
      });
  });
  const review = computed(() => ['note_library', 'search'].includes(props.surface) && !props.initialToolId);
  const follow = ref<HTMLElement | null>(null);
  const inTurn = ref(false);
  const reviewBusy = ref(false);
  const formats = { abstract: 'summary', outline: 'outline', excerpts: 'quotes' };
  const format = ref<keyof typeof formats>('abstract');
  const requestMax = TOOLBOX_PROCESSING_REQUIREMENT_MAX_CHARS - 40;
  const noteOption = computed(() => toolOptions.value.find((item) => item.tool.id === 'material_to_note'));
  const reviewActions = computed(() =>
    props.quickActions.map((action) => {
      const reason = quickActionReason(action);
      return { ...action, reason, disabled: !!reason || action.disabled };
    }),
  );
  const summary = computed(() => reviewActions.value.find((action) => action.id === 'summarize'));
  const { remaining: workshopRemaining } = useMemberToolRemaining('workshop', () => props.open && review.value);
  const freeCandidate = computed(
    () =>
      !!workshopRemaining.value &&
      props.resources.length <= 3 &&
      (!quote.value || quote.value.billingMedium === 'membership'),
  );
  const visibleToolOptions = computed(() =>
    toolsExpanded.value ? toolOptions.value : toolOptions.value.slice(0, toolPreviewLimit),
  );
  const aiQuotaBalanceLabel = computed(() =>
    aiQuotaStatus.value?.exempt
      ? t('settings.ai.quotaUnlimited')
      : formatAiQuotaTokens(aiQuotaStatus.value?.availableRemaining ?? aiQuotaStatus.value?.remaining, locale.value),
  );
  const billingMedium = computed<BillingMedium>(() =>
    selectedTool.value?.billingMedia.includes('ai_quota') ? 'ai_quota' : 'points',
  );
  const billingHint = computed(() =>
    billingMedium.value === 'ai_quota'
      ? t('toolbox.workbench.aiQuotaBillingHint', { balance: aiQuotaBalanceLabel.value })
      : t('toolbox.pointsRule'),
  );
  const detailOptions = computed<Array<{ value: DetailLevel; label: string }>>(() => [
    { value: 'concise', label: t('toolbox.workbench.detailConcise') },
    { value: 'balanced', label: t('toolbox.workbench.detailBalanced') },
    { value: 'detailed', label: t('toolbox.workbench.detailDetailed') },
  ]);
  const requestPlaceholder = computed(() => {
    if (!selectedWorkflow.value) return t('toolbox.workbench.questionPlaceholder');
    return t('toolbox.workbench.requestPlaceholder', {
      primary: workflowText('questionPlaceholder'),
      secondary: workflowText('instructionPlaceholder'),
    });
  });
  const canQuote = computed(() => Boolean(selectedTool.value && !toolEligibilityReason(selectedTool.value)));
  const insufficientBilling = computed(() => {
    if (!quote.value || quote.value.billingMedium==='membership') return false;
    if (quote.value.billingMedium === 'points') {
      return growth.value?.points != null && Number(growth.value.points) < quote.value.quotedPoints;
    }
    const available = aiQuotaStatus.value?.availableRemaining ?? aiQuotaStatus.value?.remaining;
    return aiQuotaStatus.value?.exempt !== true && aiQuotaStatus.value != null && Number(available) <= 0;
  });
  const insufficientBillingReason = computed(() =>
    t(
      quote.value?.billingMedium === 'ai_quota'
        ? 'toolbox.workbench.insufficientAiQuota'
        : 'toolbox.workbench.insufficientPoints',
    ),
  );
  const quoteCostLabel = computed(() =>
    quote.value?.billingMedium === 'membership'
      ? t('materialReview.benefit')
      : quote.value?.billingMedium === 'ai_quota'
        ? t('toolbox.workbench.aiQuotaActualUsage')
        : t('toolbox.pointsExact', { points: quote.value?.quotedPoints || 0 }),
  );
  const resourcesKey = computed(() =>
    props.resources.map((resource) => `${resource.type}:${resource.id}:${resource.version || ''}`).join('|'),
  );

  function resourceTypeLabel(type: ResourceOutcomeResource['type']) {
    return t(`resourceOutcome.type.${type}`);
  }

  function resourceIcon(type: ResourceOutcomeResource['type']) {
    if (type === 'note') return icon.resource.note;
    if (type === 'file') return icon.resource.file;
    return icon.resource.bookmark;
  }

  function toolName(tool: ToolboxCatalogItem) {
    return t(`toolbox.tool.${tool.id}.name`);
  }

  function toolDescription(tool: ToolboxCatalogItem) {
    return t(`toolbox.tool.${tool.id}.description`);
  }

  function toolIcon(tool: ToolboxCatalogItem) {
    return TOOLBOX_PRESENTATION[tool.id]?.icon || icon.toolbox.materialNote;
  }

  function toolPriceLabel(tool: ToolboxCatalogItem) {
    if (tool.price.kind === 'free') return t('toolbox.free');
    if (tool.billingMedia.includes('ai_quota')) {
      return t('toolbox.workbench.aiQuotaBilling');
    }
    return t('toolbox.points', { min: tool.price.min, max: tool.price.max });
  }

  function toolEligibilityReason(tool: ToolboxCatalogItem) {
    const count = props.resources.length;
    if (count < tool.input.minItems) return t('toolbox.workbench.validationMin', { min: tool.input.minItems });
    if (count > tool.input.maxItems) return t('toolbox.workbench.validationMax', { max: tool.input.maxItems });
    const allowed = new Set<string>(tool.input.resourceTypes || []);
    if (props.resources.some((resource) => !allowed.has(resource.type))) {
      return t('resourceOutcome.unsupportedResourceType');
    }
    return '';
  }

  function quickActionReason(action: ResourceOutcomeQuickAction) {
    const count = props.resources.length;
    if (count < (action.minItems || 1)) {
      return t('toolbox.workbench.validationMin', { min: action.minItems || 1 });
    }
    if (action.maxItems && count > action.maxItems) {
      return t('toolbox.workbench.validationMax', { max: action.maxItems });
    }
    if (action.supportedTypes?.length) {
      const allowed = new Set(action.supportedTypes);
      if (props.resources.some((resource) => !allowed.has(resource.type))) {
        return t('resourceOutcome.unsupportedResourceType');
      }
    }
    if (action.requireReadable && props.resources.some((resource) => resource.quickReadable === false)) {
      return t('resourceOutcome.quickUnreadable');
    }
    return action.reason || '';
  }

  function workflowText(path: string) {
    return t(`toolbox.workbench.workflow.${selectedToolId.value}.${path}`);
  }

  function resetDrawerScroll() {
    void nextTick(() => {
      if (drawerScrollRef.value) drawerScrollRef.value.scrollTop = 0;
    });
  }

  function selectTool(tool: ToolboxCatalogItem) {
    if (toolEligibilityReason(tool)) return;
    selectedQuickActionId.value = '';
    selectedToolId.value = tool.id;
    selectedIntent.value = isToolboxWorkflowTool(tool.id) ? TOOLBOX_WORKFLOW_PRESENTATION[tool.id].defaultIntent : '';
    question.value = '';
    detailLevel.value = 'balanced';
    quote.value = null;
    flowError.value = '';
    resetDrawerScroll();
    if (billingMedium.value === 'ai_quota') void loadAiQuota();
  }

  function selectQuickAction(action: ResourceOutcomeQuickAction) {
    if (quickActionReason(action)) return;
    selectedToolId.value = '';
    selectedQuickActionId.value = action.id;
    flowError.value = '';
    resetDrawerScroll();
  }

  function backToCatalog() {
    if (quoting.value || starting.value) return;
    selectedToolId.value = '';
    selectedQuickActionId.value = '';
    quote.value = null;
    flowError.value = '';
    resetDrawerScroll();
  }

  function clearQuote() {
    quote.value = null;
    flowError.value = '';
  }

  async function loadCatalog() {
    const version = stateVersion;
    catalogLoading.value = true;
    catalogError.value = false;
    try {
      const result = await fetchToolboxCatalog();
      if (version !== stateVersion) return;
      catalog.value = result.tools;
      const initial = toolOptions.value.find((option) => option.tool.id === props.initialToolId && option.eligible);
      if (initial) selectTool(initial.tool);
    } catch {
      if (version === stateVersion) catalogError.value = true;
    } finally {
      if (version === stateVersion) catalogLoading.value = false;
    }
  }

  async function requestQuote() {
    const tool = selectedTool.value;
    if (!tool || !canQuote.value || quoting.value) return;
    if (blockGuestWrite('toolbox-paid', t('inbox.guestPrompt'))) return;
    const version = stateVersion;
    quoting.value = true;
    flowError.value = '';
    quote.value = null;
    try {
      const result = await createToolboxQuote({
        toolId: tool.id,
        billingMedium: billingMedium.value,
        clientRequestId: createToolboxClientRequestId('quote'),
        input: {
          resourceRefs: props.resources.map((resource) => ({
            type: resource.type,
            id: resource.id,
            version: resource.version,
          })),
          options: {
            question: review.value ? [t('materialReview.layout')+' · '+t('materialReview.'+format.value),question.value.trim()].join('\n').trim() : question.value.trim(),
            intent: selectedIntent.value || undefined,
            detailLevel: detailLevel.value,
          },
        },
      });
      if (version !== stateVersion) return;
      quote.value = result;
      if (review.value && result.billingMedium==='membership') {
        await startJob();
        return;
      }
      await Promise.all([
        loadGrowth(true),
        result.billingMedium === 'ai_quota' ? loadAiQuota({ force: true }) : Promise.resolve(),
      ]);
    } catch (error: any) {
      if (version !== stateVersion) return;
      flowError.value = t(toolboxErrorMessageKey(error, 'toolbox.workbench.quoteFailed'));
      message.error(flowError.value);
    } finally {
      if (version === stateVersion) quoting.value = false;
    }
  }

  async function startJob() {
    if (!quote.value || starting.value || insufficientBilling.value) return;
    if (new Date(quote.value.expiresAt).getTime() <= Date.now()) {
      quote.value = null;
      flowError.value = t('toolbox.workbench.quoteExpired');
      message.warning(flowError.value);
      return;
    }
    const version = stateVersion;
    const activeQuote = quote.value;
    starting.value = true;
    flowError.value = '';
    void recordAiProductEvent('ai_prompt_submitted', {
      surface: props.surface,
      intent: 'organize',
      resourceType: telemetryResourceType.value,
      resourceCountBucket: aiResourceCountBucket(props.resources.length),
      selectedCount: props.resources.length,
    });
    try {
      const job = await createToolboxJob({
        quoteId: activeQuote.id,
        sourceWorkspaceId: props.sourceWorkspaceId,
        clientRequestId: createToolboxClientRequestId('job'),
      });
      if (version !== stateVersion) return;
      await Promise.all([
        loadGrowth(true),
        activeQuote.billingMedium === 'ai_quota' ? loadAiQuota({ force: true }) : Promise.resolve(),
      ]);
      if (version !== stateVersion) return;
      emit('job-created', job.id);
      await closeAndNavigate(`/toolbox/task/${job.id}`);
    } catch (error: any) {
      if (version !== stateVersion) return;
      if (toolboxQuoteInvalidated(error)) quote.value = null;
      flowError.value = t(toolboxErrorMessageKey(error, 'toolbox.workbench.startFailed'));
      message.error(flowError.value);
    } finally {
      if (version === stateVersion) starting.value = false;
    }
  }

  async function saveQuickResult(response: AiSkillResponse) {
    const version = stateVersion;
    const action = review.value ? summary.value : selectedQuickAction.value;
    if (!action || creatingQuickNote.value) return;
    creatingQuickNote.value = true;
    try {
      const handoff = await persistAiMarkdownResultAsNote(
        response,
        action.generatedNoteTitle || t('resourceOutcome.quickGeneratedNoteTitle'),
        () => version === stateVersion,
      );
      if (version !== stateVersion || !handoff) return;
      message.success(t('aiSkills.noteCreated'));
      if (handoff.openAfterSave) await closeAndNavigate(handoff.route.path);
    } catch (error: any) {
      if (version !== stateVersion) return;
      message.error(String(error?.message || t('aiSkills.noteCreateFailed')));
    } finally {
      if (version === stateVersion) creatingQuickNote.value = false;
    }
  }

  async function handleQuickResultAction(action: Record<string, unknown>, response: AiSkillResponse) {
    const version = stateVersion;
    if (String(action.id || '') !== 'create_note_from_preview' || creatingQuickNote.value) return;
    creatingQuickNote.value = true;
    try {
      const handoff = await persistAiNotePreview(
        response,
        selectedQuickAction.value?.generatedNoteTitle || t('resourceOutcome.quickGeneratedNoteTitle'),
        () => version === stateVersion,
      );
      if (version !== stateVersion || !handoff) return;
      message.success(t('aiSkills.noteCreated'));
      if (handoff.openAfterSave) await closeAndNavigate(handoff.route.path);
    } catch (error: any) {
      if (version !== stateVersion) return;
      message.error(String(error?.message || t('aiSkills.noteCreateFailed')));
    } finally {
      if (version === stateVersion) creatingQuickNote.value = false;
    }
  }

  function formatQuoteExpiry(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? '—'
      : new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit' }).format(date);
  }

  function closeDrawer() {
    emit('update:open', false);
  }

  function waitForVisualClose() {
    return new Promise<void>((resolve) => {
      afterCloseResolver = resolve;
    });
  }

  async function closeAndNavigate(path: string) {
    const from = router.currentRoute.value.fullPath;
    const scope = buildNoteDetailRequestScope(user);
    const visuallyClosed = waitForVisualClose();
    await closeCurrentMobileOverlayThen(closeDrawer, async () => {
      await Promise.race([visuallyClosed, new Promise<void>((resolve) => window.setTimeout(resolve, 260))]);
      if (from !== router.currentRoute.value.fullPath || scope !== buildNoteDetailRequestScope(user)) return;
      await router.push(path);
    });
  }

  function resetState() {
    stateVersion += 1;
    materialsExpanded.value = false;
    toolsExpanded.value = false;
    selectedToolId.value = '';
    selectedQuickActionId.value = '';
    selectedIntent.value = '';
    question.value = '';
    detailLevel.value = 'balanced';
    quote.value = null;
    quoting.value = false;
    starting.value = false;
    creatingQuickNote.value = false;
    flowError.value = '';
  }

  function handleAfterClose() {
    afterCloseResolver?.();
    afterCloseResolver = null;
    if (!props.open) resetState();
  }

  watch(
    [() => props.open, resourcesKey],
    ([open]) => {
      if (!open) {
        stateVersion += 1;
        return;
      }
      resetState();
      inTurn.value=false;
      reviewBusy.value=false;
      format.value='abstract';
      resetDrawerScroll();
      void loadCatalog();
      if (user.id && user.role !== 'visitor') {
        void loadGrowth();
        void loadAiQuota();
      }
      void recordAiProductEvent('ai_entry_opened', {
        surface: props.surface,
        scopeMode: 'selected',
        resourceType: telemetryResourceType.value,
        resourceCountBucket: aiResourceCountBucket(props.resources.length),
        selectedCount: props.resources.length,
      });
    },
    { immediate: true },
  );

  watch(
    () => buildNoteDetailRequestScope(user),
    () => {
      stateVersion += 1;
      if (props.open) closeDrawer();
    },
    { flush: 'sync' },
  );

  watch([format, question, detailLevel, selectedIntent, billingMedium], () => {
    quote.value = null;
    flowError.value = '';
  });

  onBeforeUnmount(() => {
    stateVersion += 1;
    afterCloseResolver?.();
    afterCloseResolver = null;
  });
</script>

<style scoped lang="less">
  .resource-outcome-drawer {
    font-size: var(--ui-font-16, 16px);
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    color: var(--text-color);
  }

  .resource-outcome-drawer__scroll {
    min-height: 0;
    flex: 1 1 auto;
    overflow: hidden auto;
    padding: var(--ui-space-18, 18px) var(--ui-space-20, 20px) var(--ui-space-24, 24px);
    box-sizing: border-box;
  }

  .resource-outcome-drawer__intro {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-16, 16px);
  }

  .resource-outcome-drawer__intro-icon,
  .resource-outcome-quote__icon {
    width: var(--ui-layout-42, 42px);
    height: var(--ui-layout-42, 42px);
    flex: 0 0 var(--ui-layout-42, 42px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--primary-color);
    border-radius: 13px;
    background: var(--workspace-panel-bg-color);
    color: var(--primary-color);
  }

  .resource-outcome-drawer__intro strong {
    display: block;
    margin-bottom: var(--ui-space-3, 3px);
    font-size: var(--ui-font-16, 16px);
  }

  .resource-outcome-drawer__intro p,
  .resource-outcome-section__heading p {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;
  }

  .resource-outcome-section {
    margin-top: var(--ui-space-14, 14px);
    padding: var(--ui-space-15, 15px);
    border: 1px solid var(--surface-border-color);
    border-radius: 15px;
    background: var(--card-background);
  }

  .resource-outcome-materials {
    background: var(--workspace-panel-bg-color);
  }

  .resource-outcome-section__heading {
    min-width: 0;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-12, 12px);
  }

  .resource-outcome-section__heading h3 {
    margin: 0 0 var(--ui-space-3, 3px);
    font-size: var(--ui-font-14, 14px);
  }

  .resource-outcome-link,
  .resource-outcome-back,
  .resource-outcome-more {
    color: var(--primary-color);
    background: transparent;
  }

  .resource-outcome-back {
    margin-top: var(--ui-space-16, 16px);
  }

  .resource-outcome-materials__list {
    display: grid;
    gap: var(--ui-space-7, 7px);
  }

  .resource-chip {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    background: var(--card-background);
  }

  .resource-chip__icon {
    width: var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    flex: 0 0 var(--ui-layout-30, 30px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 9px;
    color: var(--resource-bookmark-color, var(--primary-color));
    background: var(--workspace-panel-bg-color);
  }

  .resource-chip__icon.is-note {
    color: var(--resource-note-color, var(--primary-color));
  }

  .resource-chip__icon.is-file {
    color: var(--resource-file-color, var(--primary-color));
  }

  .resource-chip__copy,
  .outcome-tool-card__copy {
    min-width: 0;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
  }

  .resource-chip__copy strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-font-13, 13px);
  }

  .resource-chip__copy small {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .resource-outcome-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-9, 9px);
  }

  .outcome-tool-card__tooltip-anchor,
  .resource-outcome-quick-action__anchor {
    width: 100%;
    height: 100%;
    display: flex;
  }

  .outcome-tool-card.b_btn {
    position: relative;
    width: 100%;
    min-width: 0;
    height: 100%;
    min-height: var(--ui-layout-132, 132px);
    align-items: flex-start;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-13, 13px);
    border: 1px solid var(--surface-border-color);
    border-radius: 13px;
    background: var(--card-background);
    line-height: 1.4;
    text-align: left;
    white-space: normal;
  }

  .outcome-tool-card.b_btn:not(:disabled):hover,
  .outcome-tool-card.b_btn:focus-visible {
    border-color: var(--primary-color);
  }

  .outcome-tool-card.b_btn.is-disabled {
    opacity: 0.72;
  }

  .outcome-tool-card__icon {
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-36, 36px);
    flex: 0 0 var(--ui-layout-36, 36px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--surface-border-color);
    border-radius: 11px;
    background: var(--workspace-panel-bg-color);
    color: var(--primary-color);
  }

  .outcome-tool-card__copy {
    gap: var(--ui-space-3, 3px);
  }

  .outcome-tool-card__copy strong {
    font-size: var(--ui-font-14, 14px);
    line-height: 1.35;
  }

  .outcome-tool-card__copy small {
    display: -webkit-box;
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.45;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
  }

  .outcome-tool-card__copy em {
    margin-top: auto;
    color: var(--primary-color);
    font-size: var(--ui-font-11, 11px);
    font-style: normal;
    font-weight: 650;
  }

  .outcome-tool-card__reason {
    position: absolute;
    right: var(--ui-space-9, 9px);
    bottom: var(--ui-space-8, 8px);
    max-width: calc(100% - var(--ui-space-18, 18px));
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .resource-outcome-more {
    width: 100%;
    margin-top: var(--ui-space-10, 10px);
  }

  .resource-outcome-quick-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }

  .resource-outcome-quick-action.b_btn {
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: var(--ui-layout-62, 62px);
    justify-content: flex-start;
    gap: var(--ui-space-9, 9px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 11px;
    background: var(--workspace-panel-bg-color);
    line-height: 1.4;
    text-align: left;
    white-space: normal;
  }

  .resource-outcome-quick-action > span {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .resource-outcome-quick-action strong {
    font-size: var(--ui-font-13, 13px);
  }

  .resource-outcome-quick-action small {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
    line-height: 1.4;
  }

  .resource-outcome-quick-panel {
    margin-top: var(--ui-space-12, 12px);
  }

  .resource-outcome-selected-tool {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-11, 11px);
    margin-top: var(--ui-space-10, 10px);
    padding: var(--ui-space-13, 13px);
    border: 2px solid var(--primary-color);
    border-radius: 14px;
    background: var(--card-background);
  }

  .resource-outcome-selected-tool .outcome-tool-card__copy small {
    -webkit-line-clamp: 2;
  }

  .outcome-tool-card__price {
    flex: 0 0 auto;
    color: var(--primary-color);
    font-size: var(--ui-font-11, 11px);
    font-weight: 650;
  }

  .resource-outcome-selected-tool__check {
    flex: 0 0 auto;
    color: var(--primary-color);
  }

  .resource-outcome-intents {
    display: grid;
    gap: var(--ui-space-7, 7px);
  }

  .resource-outcome-intent.b_btn {
    position: relative;
    width: 100%;
    height: auto;
    min-height: var(--ui-layout-62, 62px);
    justify-content: flex-start;
    align-items: flex-start;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
    padding: var(--ui-space-10, 10px) var(--ui-space-38, 38px) var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 11px;
    background: var(--workspace-panel-bg-color);
    line-height: 1.4;
    text-align: left;
    white-space: normal;
  }

  .resource-outcome-intent.b_btn.is-selected,
  .resource-outcome-detail-options :deep(.b_btn.is-selected) {
    border: 2px solid var(--primary-color);
    color: var(--primary-color);
    background: var(--card-background);
    font-weight: 650;
  }

  .resource-outcome-intent small {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    font-weight: 400;
    line-height: 1.45;
  }

  .resource-outcome-intent > :deep(svg) {
    position: absolute;
    top: var(--ui-space-12, 12px);
    right: var(--ui-space-12, 12px);
  }

  .resource-outcome-options,
  .resource-outcome-field {
    display: grid;
    gap: var(--ui-space-8, 8px);
  }

  .resource-outcome-field + .resource-outcome-field {
    margin-top: var(--ui-space-14, 14px);
  }

  .resource-outcome-field label,
  .resource-outcome-field__label {
    font-size: var(--ui-font-13, 13px);
    font-weight: 650;
  }

  .resource-outcome-field > small {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
  }

  .resource-outcome-detail-options {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-7, 7px);
  }

  .resource-outcome-detail-options :deep(.b_btn) {
    width: 100%;
    height: auto;
    min-height: var(--ui-control-38, 38px);
    border-radius: 10px;
  }

  .resource-outcome-state {
    min-height: var(--ui-layout-48, 48px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 11px;
    color: var(--desc-color);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-12, 12px);
  }

  .resource-outcome-state.is-error {
    border-color: var(--danger-color);
    color: var(--danger-color);
  }

  .resource-outcome-state > span {
    min-width: 0;
    flex: 1 1 auto;
  }

  .resource-outcome-quote {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-11, 11px);
    margin-top: var(--ui-space-14, 14px);
    padding: var(--ui-space-14, 14px);
    border: 2px solid var(--primary-color);
    border-radius: 14px;
    background: var(--card-background);
  }

  .resource-outcome-quote > div {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
  }

  .resource-outcome-quote span {
    color: var(--primary-color);
    font-weight: 650;
  }

  .resource-outcome-quote small {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .resource-outcome-quote small.is-danger {
    color: var(--danger-color);
  }

  .resource-outcome-drawer__footer {
    min-height: var(--ui-layout-76, 76px);
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-9, 9px);
    padding: var(--ui-space-10, 10px) var(--ui-space-16, 16px)
      max(var(--ui-space-10, 10px), env(safe-area-inset-bottom));
    box-sizing: border-box;
    border-top: 1px solid var(--surface-divider-color);
    background: var(--card-background);
  }

  .resource-outcome-drawer__footer-copy {
    min-width: 0;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
  }

  .resource-outcome-drawer__footer-copy strong {
    font-size: var(--ui-font-14, 14px);
  }

  .resource-outcome-drawer__footer-copy small {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
  }

  .resource-outcome-drawer__footer :deep(.b_btn) {
    min-height: var(--ui-control-42, 42px);
    border-radius: 11px;
  }

  @media (max-width: 767px) {
    .resource-outcome-drawer__scroll {
      padding: 14px 14px 22px;
    }

    .resource-outcome-drawer__intro {
      margin-bottom: 12px;
    }

    .resource-outcome-grid,
    .resource-outcome-quick-actions {
      grid-template-columns: minmax(0, 1fr);
    }

    .outcome-tool-card.b_btn {
      min-height: 104px;
    }

    .resource-outcome-selected-tool {
      align-items: flex-start;
      flex-wrap: wrap;
    }

    .resource-outcome-selected-tool .outcome-tool-card__copy {
      flex-basis: calc(100% - 50px);
    }

    .outcome-tool-card__price {
      margin-left: 47px;
    }

    .resource-outcome-drawer__footer {
      min-height: 70px;
      flex-wrap: wrap;
      padding-right: max(12px, env(safe-area-inset-right));
      padding-left: max(12px, env(safe-area-inset-left));
    }

    .resource-outcome-drawer__footer-copy {
      flex: 1 0 100%;
    }

    .resource-outcome-drawer__footer-copy small {
      display: none;
    }

    .resource-outcome-drawer__footer :deep(.b_btn) {
      flex: 1 1 0;
    }
  }

  :global(html.light-note-mobile-rendering .resource-outcome-section),
  :global(html.light-note-mobile-rendering .resource-outcome-selected-tool),
  :global(html.light-note-mobile-rendering .resource-outcome-quote),
  :global(html.light-note-mobile-rendering .resource-outcome-drawer__footer) {
    background: var(--card-background);
    box-shadow: none;
  }

  :global(html.light-note-mobile-rendering .resource-outcome-intent.b_btn.is-selected),
  :global(html.light-note-mobile-rendering .resource-outcome-detail-options .b_btn.is-selected) {
    border-color: var(--primary-color);
    color: var(--primary-color);
    background: var(--card-background);
  }
</style>
