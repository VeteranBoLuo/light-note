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
    <div class="manual-grid" :class="{
      'manual-grid--doubao-fill': activeStep?.key === 'doubaoFill',
      'manual-grid--other': otherPlatform,
    }">
      <section v-if="otherPlatform" class="manual-diagram manual-other-guide" aria-labelledby="manual-other-title">
        <h3 id="manual-other-title">{{ t('agentIntegration.manual.otherTitle') }}</h3>
        <ol class="manual-other-steps">
          <li v-for="(step, index) in otherSteps" :key="step">
            <span class="manual-step-number" aria-hidden="true">{{ index + 1 }}</span>
            <div>
              <strong>{{ t('agentIntegration.manual.otherSteps.' + step + '.title') }}</strong>
              <p class="manual-path">{{ t('agentIntegration.manual.otherSteps.' + step + '.description') }}</p>
            </div>
          </li>
        </ol>
        <aside class="manual-other-auth">
          <strong>{{ t('agentIntegration.manual.otherAuthTitle') }}</strong>
          <p class="manual-note">{{ t('agentIntegration.manual.otherAuth') }}</p>
        </aside>
        <p class="manual-note">{{ t('agentIntegration.manual.reuse') }}</p>
      </section>
      <figure v-else-if="activeStep" class="manual-diagram">
        <figcaption class="manual-screenshot-caption">
          <strong>{{ t('agentIntegration.manual.stepsLabel') }}</strong>
          <BButton type="text" size="small" @click="openPreview">{{ t('agentIntegration.manual.enlarge') }}</BButton>
        </figcaption>
        <nav class="manual-steps" :aria-label="t('agentIntegration.manual.stepsLabel')">
          <ol class="manual-step-list" :class="{ 'manual-step-list--compact': steps.length > 2 }">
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
                <span>{{ stepTitle(step.key) }}</span>
              </BButton>
            </li>
          </ol>
        </nav>
        <div id="manual-step-guide" class="manual-step-guide">
          <div class="manual-instructions" aria-live="polite">
            <p class="manual-path">{{ t('agentIntegration.manual.steps.' + activeStep.key + '.instruction') }}</p>
            <p v-if="lastStep" class="manual-restart">
              <strong>{{ t('agentIntegration.manual.restartLabel', { client: clientLabel }) }}</strong>
              {{ t('agentIntegration.manual.restartHint') }}
            </p>
          </div>
          <BButton
            class="manual-screenshot"
            :class="{
              'manual-screenshot--workbuddy': workBuddy,
              'manual-screenshot--doubao-fill': activeStep.key === 'doubaoFill',
              'manual-screenshot--wide': activeStep.key === 'workBuddyList' || activeStep.key === 'workBuddyEnable',
            }"
            :style="{ aspectRatio: screenshotAspect }"
            :aria-label="t('agentIntegration.manual.enlarge') + ' · ' + stepTitle(activeStep.key)"
            @click="openPreview"
          >
            <span class="manual-screenshot-image" :style="{ width: screenshotWidth }">
              <img :src="activeStep.image" :width="activeStep.width" :height="activeStep.height" alt="" />
              <template v-if="activeStep.key === 'codexFill'">
                <span class="manual-marker manual-marker-url" aria-hidden="true">1</span>
                <span class="manual-marker manual-marker-name" aria-hidden="true">2</span>
                <span class="manual-marker manual-marker-value" aria-hidden="true">3</span>
              </template>
              <span v-if="activeStep.key === 'workBuddyList'" class="manual-highlight manual-highlight-workBuddySidebar" aria-hidden="true"></span>
              <span v-if="activeStep.highlight" class="manual-highlight" :class="'manual-highlight-' + activeStep.key" aria-hidden="true"></span>
            </span>
          </BButton>
          <p v-if="['codexFill', 'workBuddyFill', 'doubaoFill'].includes(activeStep.key)" class="manual-note">
            {{ t('agentIntegration.manual.screenshotHint') }}
          </p>
          <p v-else-if="['workBuddyEnable', 'doubaoEnable'].includes(activeStep.key)" class="manual-note">
            {{ t('agentIntegration.manual.enabledExample') }}
          </p>
        </div>
      </figure>

      <section class="manual-fields" aria-labelledby="manual-config-title">
        <h3 id="manual-config-title">{{ t('agentIntegration.manual.values') }}</h3>
        <!-- Chromium 仍允许拖选禁用框里的文字，阻止按下时开始选区，避免复制掩码。 -->
        <template v-if="!workBuddy">
          <div class="manual-field">
            <label for="manual-mcp-name">{{ t('agentIntegration.manual.suggestedName') }}</label>
            <div class="manual-input-row">
              <BInput id="manual-mcp-name" :value="serverName" disabled @pointerdown.prevent />
              <SettingsAgentManualCopyButton
                :label="t('agentIntegration.manual.copyServerName')"
                :copied="copiedField === 'name'"
                compact-label
                @click="copyValue('name', serverName)"
              />
            </div>
          </div>
          <div class="manual-field">
            <label for="manual-mcp-url">URL</label>
            <div class="manual-input-row">
              <BInput
                id="manual-mcp-url"
                :type="isMobileLayout ? 'textarea' : 'text'"
                :rows="2"
                :value="mcpUrl"
                placeholder="…"
                disabled
                @pointerdown.prevent
              />
              <SettingsAgentManualCopyButton
                :label="t('agentIntegration.manual.copyUrl')"
                :copied="copiedField === 'url'"
                compact-label
                :disabled="!mcpUrl"
                @click="copyValue('url', mcpUrl)"
              />
            </div>
          </div>
        </template>
        <div
          :class="workBuddy ? 'manual-header-fields' : 'manual-header-pair'"
          :role="workBuddy ? undefined : 'group'"
          :aria-labelledby="workBuddy ? undefined : 'manual-header-title'"
        >
          <h4 v-if="!workBuddy" id="manual-header-title">
            <SvgIcon :src="icon.toolbox.local" :size="16" aria-hidden="true" />
            {{ t('agentIntegration.manual.httpHeader') }}
          </h4>
          <div v-if="!workBuddy" class="manual-field">
            <label for="manual-mcp-header">{{ t('agentIntegration.manual.headerName') }}</label>
            <div class="manual-input-row">
              <BInput id="manual-mcp-header" :value="headerName" disabled @pointerdown.prevent />
              <SettingsAgentManualCopyButton
                :label="t('agentIntegration.manual.copyName')"
                :copied="copiedField === 'headerName'"
                compact-label
                @click="copyValue('headerName', headerName)"
              />
            </div>
          </div>
          <div class="manual-field">
            <label for="manual-mcp-secret">
              {{ t(workBuddy ? 'agentIntegration.manual.config' : 'agentIntegration.manual.headerValue') }}
            </label>
            <div :class="workBuddy ? 'manual-config-block' : 'manual-input-row'">
              <BInput
                id="manual-mcp-secret"
                :key="client"
                :type="workBuddy || showValue ? 'textarea' : 'text'"
                :rows="workBuddy ? (isMobileLayout ? 7 : 11) : 4"
                :value="visibleValue"
                disabled
                @pointerdown.prevent
              />
              <SettingsAgentManualCopyButton
                :label="t('agentIntegration.manual.' + copyAction)"
                :copied="copiedField === 'config'"
                :compact-label="!workBuddy"
                :loading="issuing"
                :disabled="!mcpUrl || !token"
                @click="copyConfigValue"
              />
            </div>
            <div v-if="token || issueFailed" class="manual-actions">
              <BButton v-if="token" type="text" size="small" @click="showValue = !showValue">
                {{ t('agentIntegration.manual.' + (showValue ? 'hide' : 'show')) }}
              </BButton>
              <BButton v-else size="small" :loading="issuing" @click="loadToken">
                {{ t('agentIntegration.retry') }}
              </BButton>
            </div>
          </div>
        </div>
        <p v-if="replacedLegacy" class="manual-note" role="status">{{ t('agentIntegration.manual.legacyUpdated') }}</p>
        <div v-if="activeGuide.configNote" class="manual-config-notes">
          <p class="manual-note">{{ t('agentIntegration.manual.' + activeGuide.configNote) }}</p>
          <p class="manual-note">{{ t('agentIntegration.manual.reuse') }}</p>
        </div>
        <div v-if="guideError" class="manual-actions">
          <span class="manual-error" role="status">{{ t('agentIntegration.manual.guideError') }}</span>
          <BButton size="small" @click="loadGuide">{{ t('agentIntegration.retry') }}</BButton>
        </div>
        <p v-if="issueFailed" class="manual-feedback manual-error" role="status">{{ t('agentIntegration.manual.issueFailed') }}</p>
        <p v-if="copyFailed" class="manual-feedback manual-error" role="status">{{ t('agentIntegration.manual.copyFailed') }}</p>
      </section>
    </div>
  </BModal>
  <BImageViewer
    v-if="previewOpen && activeStep"
    v-model:visible="previewOpen"
    :title="clientLabel + ' · ' + t('agentIntegration.manual.screenshot')"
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
  import workBuddyTrust from '@/assets/img/agent-integration/workbuddy-mcp-trust.webp';
  import workBuddyEnabled from '@/assets/img/agent-integration/workbuddy-mcp-enabled.webp';
  import doubaoConnectors from '@/assets/img/agent-integration/doubao-work-connectors.webp';
  import doubaoScreenshot from '@/assets/img/agent-integration/doubao-work-mcp-settings.webp';
  import doubaoEnabled from '@/assets/img/agent-integration/doubao-work-mcp-enabled.webp';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import icon from '@/config/icon';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import SettingsAgentManualCopyButton from './SettingsAgentManualCopyButton.vue';

  const BImageViewer = defineAsyncComponent(() => import('@/components/base/Viewer/BImageViewer.vue'));

  const props = defineProps<{
    grantId: string;
    loadGrant: (id: string) => Promise<ManualAgentGrant>;
  }>();
  defineEmits<{ close: [] }>();
  const { t } = useI18n();
  const isMobileLayout = useMobileLayout();
  const client = ref('Codex');
  const stepIndex = ref(0);
  const previewOpen = ref(false);
  let previewTrigger: HTMLElement | null = null;
  const otherSteps = ['add', 'fill', 'verify'] as const;
  const codexSteps = [
    { key: 'codexAdd', width: 1902, height: 827, image: codexAdd, highlight: true },
    { key: 'codexFill', width: 1536, height: 1024, image: codexScreenshot, highlight: false },
  ];
  const workBuddySteps = [
    { key: 'workBuddyList', width: 1756, height: 800, image: workBuddyConnectors, highlight: true },
    { key: 'workBuddyManage', width: 1734, height: 818, image: workBuddyManage, highlight: true },
    { key: 'workBuddyFill', width: 1718, height: 802, image: workBuddyScreenshot, highlight: false },
    { key: 'workBuddyTrust', width: 1728, height: 822, image: workBuddyTrust, highlight: false },
    { key: 'workBuddyEnable', width: 1750, height: 859, image: workBuddyEnabled, highlight: false },
  ];
  const doubaoSteps = [
    { key: 'doubaoAdd', width: 2060, height: 763, image: doubaoConnectors, highlight: false },
    { key: 'doubaoFill', width: 1448, height: 1086, image: doubaoScreenshot, highlight: false },
    { key: 'doubaoEnable', width: 1774, height: 887, image: doubaoEnabled, highlight: false },
  ];
  const clientGuides = {
    Codex: { steps: codexSteps, configNote: 'codexSave' },
    WorkBuddy: { steps: workBuddySteps, configNote: 'mergeConfig' },
    doubaoWork: { steps: doubaoSteps, configNote: 'doubaoSave' },
    other: { steps: [], configNote: null },
  };
  const clients = computed(() => [
    { key: 'Codex', label: 'Codex' },
    { key: 'WorkBuddy', label: 'WorkBuddy' },
    { key: 'doubaoWork', label: t('agentIntegration.manual.doubaoWork') },
    { key: 'other', label: t('agentIntegration.manual.otherPlatform') },
  ]);
  const clientLabel = computed(() => clients.value.find(({ key }) => key === client.value)?.label ?? client.value);
  const serverName = 'LightNote';
  const headerName = 'Authorization';
  const sampleHeader = 'Bearer <token>';
  const mcpUrl = ref('');
  const showValue = ref(false);
  const token = ref('');
  const replacedLegacy = ref(false);
  const guideError = ref(false);
  const issuing = ref(false);
  const issueFailed = ref(false);
  const copyFailed = ref(false);
  type CopyField = 'name' | 'url' | 'headerName' | 'config';
  const copiedField = ref<CopyField>();
  let copySequence = 0;
  let copyLabelTimer: number | undefined;
  const controller = new AbortController();

  const workBuddy = computed(() => client.value === 'WorkBuddy');
  const otherPlatform = computed(() => client.value === 'other');
  const activeGuide = computed(() => clientGuides[client.value as keyof typeof clientGuides] ?? clientGuides.Codex);
  const steps = computed(() => activeGuide.value.steps);
  const activeStep = computed(() => steps.value[stepIndex.value] ?? steps.value[0]);
  const lastStep = computed(() => stepIndex.value === steps.value.length - 1);
  const stepTitle = (key: string) => t('agentIntegration.manual.steps.' + key + '.title');
  const previewImages = computed(() => steps.value.map(({ key, image, width, height }) => ({
    id: key,
    src: image,
    width,
    height,
    alt: stepTitle(key),
    fileName: key + '.webp',
  })));
  const screenshotRatio = computed(() => {
    const step = activeStep.value;
    return step ? step.width / step.height : 1;
  });
  const screenshotAspect = computed(() => client.value === 'Codex' ? Math.max(8 / 5, screenshotRatio.value) : screenshotRatio.value);
  const screenshotWidth = computed(() => `${Math.min(1, screenshotRatio.value / screenshotAspect.value) * 100}%`);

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

  function resetCopyLabel() {
    window.clearTimeout(copyLabelTimer);
    copyLabelTimer = undefined;
    copiedField.value = undefined;
  }

  async function copyValue(field: CopyField, value: string) {
    const sequence = ++copySequence;
    const copied = await copyTextToClipboard(value).catch(() => false);
    if (controller.signal.aborted || sequence !== copySequence) return;
    resetCopyLabel();
    copyFailed.value = !copied;
    if (!copied) return;
    copiedField.value = field;
    copyLabelTimer = window.setTimeout(resetCopyLabel, 2000);
  }

  async function loadToken() {
    if (issuing.value) return;
    issuing.value = true;
    issueFailed.value = false;
    try {
      const grant = await props.loadGrant(props.grantId);
      if (controller.signal.aborted) return;
      token.value = grant.accessToken;
      replacedLegacy.value = !!grant.replacedLegacy;
    } catch {
      if (!controller.signal.aborted) issueFailed.value = true;
    } finally {
      issuing.value = false;
    }
  }

  async function copyConfigValue() {
    if (!mcpUrl.value || !token.value) return;
    const headerValue = `Bearer ${token.value}`;
    await copyValue('config', workBuddy.value ? workBuddyConfig(headerValue) : headerValue);
  }

  watch(client, () => {
    stepIndex.value = 0;
    showValue.value = false;
    copySequence++;
    resetCopyLabel();
    copyFailed.value = false;
  });
  onMounted(() => {
    void loadGuide();
    void loadToken();
  });
  onBeforeUnmount(() => {
    controller.abort();
    window.clearTimeout(copyLabelTimer);
  });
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

  .manual-step-list--compact {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-4, 4px);

    > li {
      flex: 1 0 auto;
    }

    .manual-step.b_btn {
      justify-content: center;
    }
  }

  .manual-step.b_btn {
    justify-content: flex-start;
    gap: var(--ui-space-4, 4px);
    height: 100%;
    min-height: var(--ui-control-32, 32px);
    padding: var(--ui-space-4, 4px) var(--ui-space-6, 6px);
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
    width: var(--ui-layout-18, 18px);
    height: var(--ui-layout-18, 18px);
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

  .manual-grid--doubao-fill,
  .manual-grid--other {
    padding-block-end: var(--ui-space-16, 16px);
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
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
  }

  .manual-field :deep(textarea:disabled) {
    resize: none;
  }

  .manual-header-fields {
    display: contents;
  }

  .manual-header-pair {
    display: grid;
    gap: var(--ui-space-10, 10px);
    min-width: 0;
    margin-inline: calc(-1 * var(--ui-space-10, 10px));
    padding: var(--ui-space-12, 12px) var(--ui-space-10, 10px) var(--ui-space-8, 8px);
    border-radius: var(--ui-space-10, 10px);
    background: var(--surface-panel-bg);
    box-shadow: inset 0 0 0 1px var(--surface-border-color);
  }

  .manual-header-pair h4 {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    margin: 0;
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-14, 14px);
    font-weight: 650;
  }

  .manual-input-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-88, 88px);
    align-items: center;
    gap: var(--ui-space-8, 8px);

    > .b_btn {
      width: 100%;
      height: auto;
      min-height: var(--ui-control-32, 32px);
      padding-inline: var(--ui-space-4, 4px);
      line-height: 1.25;
      white-space: normal;
    }
  }

  .manual-config-block {
    display: grid;
    gap: var(--ui-space-8, 8px);

    > .b_btn {
      justify-self: end;
      min-width: var(--ui-layout-112, 112px);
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
  .manual-restart,
  .manual-note,
  .manual-feedback {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .manual-path {
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }

  .manual-instructions,
  .manual-config-notes {
    display: grid;
    gap: var(--ui-space-6, 6px);
    min-width: 0;
  }

  .manual-config-notes {
    padding-block-start: var(--ui-space-10, 10px);
    border-block-start: 1px solid var(--surface-border-color);
  }

  .manual-restart,
  .manual-note {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.6;
  }

  .manual-restart strong {
    color: var(--text-color);
    font-weight: 650;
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

  .manual-other-guide {
    align-self: start;
  }

  .manual-other-guide h3 {
    margin: 0;
    font-size: var(--ui-font-14, 14px);
    font-weight: 650;
  }

  .manual-other-steps {
    display: grid;
    gap: var(--ui-space-14, 14px);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .manual-other-steps li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: var(--ui-space-8, 8px);
  }

  .manual-other-steps .manual-step-number {
    margin-block-start: var(--ui-space-2, 2px);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
  }

  .manual-other-steps strong,
  .manual-other-auth strong {
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }

  .manual-other-auth {
    padding-block-start: var(--ui-space-10, 10px);
    border-block-start: 1px solid var(--surface-border-color);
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

  .manual-screenshot.b_btn {
    display: grid;
    place-items: center;
    width: 100%;
    height: auto;
    padding: 0;
    background: var(--workspace-content);
    line-height: normal;
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-8, 8px);
    cursor: zoom-in;
  }

  .manual-screenshot--workbuddy.b_btn,
  .manual-screenshot--doubao-fill.b_btn {
    max-width: var(--ui-layout-320, 320px);
    justify-self: start;
  }

  .manual-screenshot--wide.b_btn {
    max-width: var(--ui-layout-360, 360px);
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
  .manual-highlight-workBuddySidebar { left: 0.2%; top: 36.6%; width: 27.2%; height: 10.3%; }
  .manual-highlight-workBuddyList { left: 83.4%; top: 5.4%; width: 16.1%; height: 8.5%; }
  .manual-highlight-workBuddyManage { left: 72.6%; top: 10%; width: 18.6%; height: 12%; }

  :global(html.light-note-mobile-rendering .manual-grid) {
    grid-template-columns: minmax(0, 1fr);
    padding-inline: var(--ui-space-16, 16px);
    padding-bottom: var(--ui-space-16, 16px);
  }

  :global(html.light-note-mobile-rendering .manual-client-tabs) {
    margin-inline: var(--ui-space-16, 16px);
    column-gap: var(--ui-space-12, 12px);
    overflow-x: auto;
  }

  :global(html.light-note-mobile-rendering .manual-fields),
  :global(html.light-note-mobile-rendering .manual-diagram) {
    grid-area: auto;
  }

  :global(html.light-note-mobile-rendering .manual-step-list--compact) {
    gap: var(--ui-space-2, 2px);
  }

  :global(html.light-note-mobile-rendering .manual-step-list--compact .manual-step.b_btn) {
    gap: var(--ui-space-3, 3px);
    padding-inline: var(--ui-space-4, 4px);
  }

  :global(html.light-note-mobile-rendering .manual-grid .b_btn) {
    min-height: var(--ui-control-44, 44px);
  }
</style>
