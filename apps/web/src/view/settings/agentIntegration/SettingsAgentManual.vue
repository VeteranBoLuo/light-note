<template>
  <BModal
    :visible="true"
    :title="t('agentIntegration.manual.title')"
    :width="'var(--ui-layout-900, 900px)'"
    :height="'var(--ui-layout-640, 640px)'"
    content-class="agent-manual-modal-content"
    :show-footer="false"
    :close-disabled="issuing"
    fullscreen-mobile
    @close="$emit('close')"
  >
    <BTabs
      class="manual-client-tabs"
      v-model:active-tab="client"
      :options="clients"
      :aria-label="t('agentIntegration.manual.client')"
      variant="line"
    />
    <div class="manual-grid">
      <figure class="manual-diagram">
        <figcaption class="manual-screenshot-caption">
          <strong>{{ t('agentIntegration.manual.stepsLabel') }}</strong>
          <BButton type="text" size="small" @click="openPreview">{{ t('agentIntegration.manual.enlarge') }}</BButton>
        </figcaption>
        <nav class="manual-steps" :aria-label="t('agentIntegration.manual.stepsLabel')">
          <ol class="manual-step-list" :class="{ 'manual-step-list--three': workBuddy }">
            <li v-for="(step, index) in steps" :key="step.key">
              <BButton
                type="text"
                block
                class="manual-step"
                :aria-current="stepIndex === index ? 'step' : undefined"
                aria-controls="manual-step-guide"
                @click="stepIndex = index"
              >
                <span class="manual-step-number">{{ index + 1 }}</span>
                <span>{{ t('agentIntegration.manual.steps.' + step.key + '.title') }}</span>
              </BButton>
            </li>
          </ol>
        </nav>
        <div id="manual-step-guide" class="manual-step-guide">
          <BButton
            class="manual-screenshot"
            :aria-label="t('agentIntegration.manual.enlarge') + ' · ' + stepTitle(activeStep.key)"
            @click="openPreview"
          >
            <span class="manual-screenshot-image" :style="{ width: screenshotWidth }">
              <img :src="activeStep.image" alt="" />
              <template v-if="activeStep.key === 'codexFill'">
                <span class="manual-marker manual-marker-url" aria-hidden="true">1</span>
                <span class="manual-marker manual-marker-name" aria-hidden="true">2</span>
                <span class="manual-marker manual-marker-value" aria-hidden="true">3</span>
              </template>
              <span v-if="activeStep.highlight" class="manual-highlight" :class="'manual-highlight-' + activeStep.key" aria-hidden="true"></span>
            </span>
          </BButton>
          <p class="manual-path" aria-live="polite">{{ t('agentIntegration.manual.steps.' + activeStep.key + '.instruction') }}</p>
          <p class="manual-note">{{ t('agentIntegration.manual.screenshotHint') }}</p>
        </div>
      </figure>

      <section class="manual-fields" aria-labelledby="manual-config-title">
        <h3 id="manual-config-title">{{ t('agentIntegration.manual.values') }}</h3>
        <template v-if="!workBuddy">
          <div class="manual-field">
            <label for="manual-mcp-name">{{ t('agentIntegration.manual.suggestedName') }}</label>
            <div class="manual-input-row">
              <BInput id="manual-mcp-name" :value="serverName" readonly />
              <BButton @click="copyValue(serverName)">{{ t('agentIntegration.manual.copyServerName') }}</BButton>
            </div>
          </div>
          <div class="manual-field">
            <label for="manual-mcp-url">1. URL</label>
            <div class="manual-input-row">
              <BInput id="manual-mcp-url" :value="mcpUrl" readonly />
              <BButton :disabled="!mcpUrl" @click="copyValue(mcpUrl)">{{ t('agentIntegration.manual.copyUrl') }}</BButton>
            </div>
          </div>
          <div class="manual-field">
            <label for="manual-mcp-header">2. {{ t('agentIntegration.manual.headerName') }}</label>
            <div class="manual-input-row">
              <BInput id="manual-mcp-header" :value="headerName" readonly />
              <BButton @click="copyValue(headerName)">{{ t('agentIntegration.manual.copyName') }}</BButton>
            </div>
          </div>
        </template>
        <div class="manual-field">
          <label for="manual-mcp-secret">
            {{ workBuddy ? t('agentIntegration.manual.config') : '3. ' + t('agentIntegration.manual.headerValue') }}
          </label>
          <div :class="workBuddy ? 'manual-config-block' : 'manual-input-row'">
            <BInput
              id="manual-mcp-secret"
              :key="client"
              :type="workBuddy ? 'textarea' : 'text'"
              :rows="7"
              :value="visibleValue"
              readonly
            />
            <BButton
              type="primary"
              :loading="issuing"
              :disabled="!mcpUrl || !token"
              @click="copyConfigValue"
            >
              {{ t('agentIntegration.manual.' + copyAction) }}
            </BButton>
          </div>
          <div v-if="token || feedback === 'issueFailed'" class="manual-actions">
            <BButton v-if="token" type="text" size="small" @click="showValue = !showValue">
              {{ t('agentIntegration.manual.' + (showValue ? 'hide' : 'show')) }}
            </BButton>
            <BButton v-else size="small" :loading="issuing" @click="loadToken">
              {{ t('agentIntegration.retry') }}
            </BButton>
          </div>
        </div>
        <p v-if="replacedLegacy" class="manual-note" role="status">{{ t('agentIntegration.manual.legacyUpdated') }}</p>
        <p class="manual-note">{{ t('agentIntegration.manual.reuse') }}</p>
        <p class="manual-note">{{ t(workBuddy ? 'agentIntegration.manual.mergeConfig' : 'agentIntegration.manual.codexSave') }}</p>
        <div v-if="guideError" class="manual-actions">
          <span class="manual-error" role="status">{{ t('agentIntegration.manual.guideError') }}</span>
          <BButton size="small" @click="loadGuide">{{ t('agentIntegration.retry') }}</BButton>
        </div>
        <p
          v-if="feedback"
          class="manual-feedback"
          :class="{ 'manual-error': feedback !== 'copied' }"
          role="status"
        >{{ t('agentIntegration.manual.' + feedback) }}</p>
      </section>
    </div>
  </BModal>
  <BImageViewer
    v-if="previewOpen"
    v-model:visible="previewOpen"
    :title="client + ' · ' + t('agentIntegration.manual.screenshot')"
    :images="previewImages"
    :initial-id="activeStep.key"
  />
</template>

<script setup lang="ts">
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { getAgentMcpUrl, type ManualAgentGrant } from '@/api/agentIntegrationApi';
  import codexAdd from '@/assets/img/agent-integration/codex-mcp-add.webp';
  import codexScreenshot from '@/assets/img/agent-integration/codex-mcp-settings.webp';
  import workBuddyConnectors from '@/assets/img/agent-integration/workbuddy-connectors.webp';
  import workBuddyManage from '@/assets/img/agent-integration/workbuddy-mcp-manage.webp';
  import workBuddyScreenshot from '@/assets/img/agent-integration/workbuddy-mcp-settings.webp';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import { copyTextToClipboard } from '@/utils/clipboard';

  const BImageViewer = defineAsyncComponent(() => import('@/components/base/Viewer/BImageViewer.vue'));

  const props = defineProps<{
    grantId: string;
    loadGrant: (id: string) => Promise<ManualAgentGrant>;
  }>();
  defineEmits<{ close: [] }>();
  const { t } = useI18n();
  const clients = ['Codex', 'WorkBuddy'];
  const client = ref('Codex');
  const stepIndex = ref(0);
  const previewOpen = ref(false);
  let previewTrigger: HTMLElement | null = null;
  const codexSteps = [
    { key: 'codexAdd', width: 1902, height: 827, image: codexAdd, highlight: true },
    { key: 'codexFill', width: 1536, height: 1024, image: codexScreenshot, highlight: false },
  ];
  const workBuddySteps = [
    { key: 'workBuddyList', width: 1903, height: 826, image: workBuddyConnectors, highlight: true },
    { key: 'workBuddyManage', width: 1727, height: 911, image: workBuddyManage, highlight: true },
    { key: 'workBuddyFill', width: 1578, height: 996, image: workBuddyScreenshot, highlight: false },
  ];
  const serverName = 'LightNote';
  const headerName = 'Authorization';
  const sampleHeader = 'Bearer <token>';
  const mcpUrl = ref('');
  const showValue = ref(false);
  const token = ref('');
  const replacedLegacy = ref(false);
  const guideError = ref(false);
  const issuing = ref(false);
  const feedback = ref<'copied' | 'copyFailed' | 'issueFailed'>();
  const controller = new AbortController();

  const workBuddy = computed(() => client.value === 'WorkBuddy');
  const steps = computed(() => workBuddy.value ? workBuddySteps : codexSteps);
  const activeStep = computed(() => steps.value[stepIndex.value] ?? steps.value[0]);
  const stepTitle = (key: string) => t('agentIntegration.manual.steps.' + key + '.title');
  const previewImages = computed(() => steps.value.map(({ key, image, width, height }) => ({
    id: key,
    src: image,
    width,
    height,
    alt: stepTitle(key),
    fileName: key + '.webp',
  })));
  const screenshotWidth = computed(() => {
    const { width, height } = activeStep.value;
    return `${Math.min(100, (width / height) * 5 / 8 * 100)}%`;
  });

  function openPreview(event: MouseEvent) {
    previewTrigger = event.currentTarget as HTMLElement;
    previewOpen.value = true;
  }

  watch(previewOpen, async (open) => {
    if (open) return;
    await nextTick();
    previewTrigger?.focus({ preventScroll: true });
    previewTrigger = null;
  });

  const copyAction = computed(() => workBuddy.value ? 'copyConfig' : 'copyHeader');

  function workBuddyConfig(headerValue: string) {
    return JSON.stringify({
      mcpServers: {
        [serverName]: {
          type: 'streamableHttp',
          url: mcpUrl.value || '…/api/agent/v1/mcp',
          headers: { [headerName]: headerValue },
        },
      },
    }, null, 2);
  }

  const visibleValue = computed(() => {
    const headerValue = !token.value ? sampleHeader : showValue.value ? `Bearer ${token.value}` : 'Bearer ••••••••';
    return workBuddy.value ? workBuddyConfig(headerValue) : headerValue;
  });

  async function loadGuide() {
    guideError.value = false;
    try {
      mcpUrl.value = await getAgentMcpUrl(controller.signal);
    } catch {
      if (!controller.signal.aborted) guideError.value = true;
    }
  }

  async function copyValue(value: string) {
    const copied = await copyTextToClipboard(value).catch(() => false);
    if (!controller.signal.aborted) feedback.value = copied ? 'copied' : 'copyFailed';
  }

  async function loadToken() {
    if (issuing.value) return;
    issuing.value = true;
    feedback.value = undefined;
    try {
      const grant = await props.loadGrant(props.grantId);
      if (controller.signal.aborted) return;
      token.value = grant.accessToken;
      replacedLegacy.value = !!grant.replacedLegacy;
    } catch {
      if (!controller.signal.aborted) feedback.value = 'issueFailed';
    } finally {
      issuing.value = false;
    }
  }

  async function copyConfigValue() {
    if (!mcpUrl.value || !token.value) return;
    const headerValue = `Bearer ${token.value}`;
    await copyValue(workBuddy.value ? workBuddyConfig(headerValue) : headerValue);
  }

  watch(client, () => {
    stepIndex.value = 0;
    showValue.value = false;
    if (feedback.value !== 'issueFailed') feedback.value = undefined;
  });
  onMounted(() => {
    void loadGuide();
    void loadToken();
  });
  onBeforeUnmount(() => controller.abort());
</script>

<style scoped lang="less">
  :global(.agent-manual-modal-content.modal-content) {
    scrollbar-gutter: stable;
  }

  :global(.modal-view.is-mobile-fullscreen .agent-manual-modal-content.modal-content) {
    overflow: auto;
  }

  .manual-step-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .manual-step-list--three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .manual-step.b_btn {
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    height: 100%;
    min-height: var(--ui-control-44, 44px);
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-8, 8px);
    background: var(--surface-card-bg);
    color: var(--text-color);
    text-align: start;
    font-size: var(--ui-font-12, 12px);
    line-height: 1.35;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .manual-step-number {
    display: grid;
    flex: 0 0 auto;
    place-items: center;
    width: var(--ui-control-24, 24px);
    height: var(--ui-control-24, 24px);
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color);
    border-radius: 50%;
    background: var(--surface-panel-bg);
    color: var(--desc-color);
    font-variant-numeric: tabular-nums;
    font-weight: 650;
  }

  .manual-step.b_btn[aria-current='step'] {
    border-color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-weight: 650;
  }

  .manual-step[aria-current='step'] .manual-step-number {
    border-color: var(--workspace-purple-text);
    background: var(--workspace-purple-text);
    color: var(--surface-card-bg);
  }

  @media (hover: hover) and (pointer: fine) {
    .manual-step.b_btn:hover {
      text-decoration: none;
    }
    .manual-step.b_btn:not([aria-current]):hover {
      background: var(--workspace-hover);
    }
  }

  .manual-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--ui-space-20, 20px);
    padding-block-start: var(--ui-space-16, 16px);
  }

  .manual-fields {
    grid-column: 2;
    grid-row: 1;
    display: grid;
    align-content: start;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
    padding: var(--ui-space-16, 16px);
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-12, 12px);
  }

  .manual-fields h3 {
    display: flex;
    align-items: center;
    min-height: var(--ui-control-24, 24px);
    margin: 0;
    font-size: var(--ui-font-14, 14px);
    font-weight: 650;
  }

  .manual-field {
    display: grid;
    gap: var(--ui-space-6, 6px);
    min-width: 0;
  }

  .manual-field label {
    font-weight: 600;
  }

  .manual-input-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-112, 112px);
    gap: var(--ui-space-8, 8px);

    > .b_btn {
      width: 100%;
      height: auto;
      min-height: var(--ui-control-32, 32px);
      padding-inline: var(--ui-space-8, 8px);
      line-height: 1.25;
      white-space: normal;
    }
  }

  .manual-config-block {
    display: grid;
    gap: var(--ui-space-8, 8px);

    > .b_btn {
      justify-self: end;
    }
  }

  .manual-actions,
  .manual-screenshot-caption {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }

  .manual-path,
  .manual-note,
  .manual-feedback {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .manual-path,
  .manual-note {
    color: var(--desc-color);
  }

  .manual-feedback {
    color: var(--workspace-purple-text);
  }

  .manual-error {
    color: var(--danger-color);
  }

  .manual-diagram {
    grid-column: 1;
    grid-row: 1;
    display: grid;
    align-content: start;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
    margin: 0;
    padding: var(--ui-space-16, 16px);
    background: var(--surface-panel-bg);
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-12, 12px);
  }

  .manual-screenshot-caption {
    justify-content: space-between;
    font-size: var(--ui-font-13, 13px);
  }

  .manual-step-guide {
    display: grid;
    gap: var(--ui-space-10, 10px);
    min-width: 0;
  }

  .manual-diagram .manual-note {
    font-size: var(--ui-font-12, 12px);
  }

  .manual-screenshot.b_btn {
    display: grid;
    place-items: center;
    width: 100%;
    height: auto;
    padding: 0;
    aspect-ratio: 8 / 5;
    background: var(--workspace-content);
    line-height: normal;
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-8, 8px);
    cursor: zoom-in;
  }

  .manual-screenshot-image {
    position: relative;
    overflow: hidden;
    border-radius: inherit;
  }

  .manual-screenshot img {
    display: block;
    width: 100%;
    height: auto;
  }

  .manual-marker {
    position: absolute;
    display: grid;
    place-items: center;
    width: var(--ui-layout-20, 20px);
    height: var(--ui-layout-20, 20px);
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: var(--workspace-purple-selected);
    border: 1px solid var(--workspace-purple-text);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
    font-weight: 700;
  }

  .manual-marker-url { left: 90%; top: 50%; }
  .manual-marker-name { left: 44%; top: 81%; }
  .manual-marker-value { left: 90%; top: 81%; }

  .manual-highlight {
    position: absolute;
    box-sizing: border-box;
    border: 2px solid var(--workspace-purple-text);
    border-radius: var(--ui-space-6, 6px);
    pointer-events: none;
  }

  .manual-highlight-codexAdd { left: 75%; top: 37%; width: 17%; height: 9%; }
  .manual-highlight-workBuddyList { left: 84%; top: 10%; width: 14.5%; height: 9%; }
  .manual-highlight-workBuddyManage { left: 72.5%; top: 6%; width: 19%; height: 11.5%; }

  :global(html.light-note-mobile-rendering .manual-grid) {
    grid-template-columns: minmax(0, 1fr);
    padding-inline: var(--ui-space-16, 16px);
    padding-bottom: var(--ui-space-16, 16px);
  }

  :global(html.light-note-mobile-rendering .manual-client-tabs) {
    margin-inline: var(--ui-space-16, 16px);
  }

  :global(html.light-note-mobile-rendering .manual-fields),
  :global(html.light-note-mobile-rendering .manual-diagram) {
    grid-area: auto;
  }

  :global(html.light-note-mobile-rendering .manual-step.b_btn) {
    flex-direction: column;
    justify-content: flex-start;
    gap: var(--ui-space-4, 4px);
    height: 100%;
    padding-inline: var(--ui-space-6, 6px);
    text-align: center;
  }

  :global(html.light-note-mobile-rendering .manual-grid .b_btn) {
    min-height: var(--ui-control-44, 44px);
  }
</style>
