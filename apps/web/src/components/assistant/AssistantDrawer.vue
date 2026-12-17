<template>
  <BDrawer
    :key="fullscreen ? 'full' : 'side'"
    :open="open"
    :title="t('assistant.title')"
    panel-class="lightnote-assistant"
    :width="dimension(width, 'layout') + 'px'"
    :resizable="!fullscreen"
    :min-width="dimension(440, 'layout')"
    :max-width="dimension(720, 'layout')"
    :full-screen="fullscreen"
    :mobile-full-screen="mobile"
    :modal="fullscreen"
    :keyboard="mobile"
    body-padding="0"
    @resize="saveWidth"
    @close="emit('close')"
  >
    <template #header-actions>
      <BButton
        v-if="windowData"
        type="soft"
        size="small"
        :disabled="busy || Boolean(unresolved)"
        :aria-label="t('assistant.preferences')"
        @click="pane = pane === 'preferences' || pane === 'memory' ? 'chat' : 'preferences'"
        >{{ t('assistant.' + (windowData.effectiveMode ?? 'view_only')) }} ⌄</BButton
      >
      <BButton
        v-if="!mobile && pane === 'chat'"
        type="text"
        icon-only
        :aria-label="t(maximized ? 'assistant.restore' : 'assistant.maximize')"
        @click="resize"
      >
        <SvgIcon :src="maximized ? icon.ai.restoreWindow : icon.ai.maximize" :size="16" />
      </BButton>
    </template>
    <div class="assistant-inner" :class="{ mobile }">
      <AssistantPreferences
        v-if="windowData && (pane === 'preferences' || (pane === 'memory' && memoryPreview))"
        :value="windowData"
        :preview="pane === 'memory' ? memoryPreview : undefined"
        @update="save"
        @close="pane = 'chat'"
      />
      <AssistantSources
        v-else-if="pane === 'sources' && windowData"
        :policy-revision="windowData.policyRevision"
        :allow-file="allowFiles && sources.length === 0"
        :selected="sources"
        :lists-only="supplement || pickList"
        @picked="add"
        @close="pane = 'chat'"
      />
      <template v-else>
        <div ref="timeline" class="timeline" @scroll="scroll">
          <div v-if="loading && !turns.length" v-show="historyHint" class="notice" role="status">{{ historyHint }}</div>
          <div v-else-if="windowData && !turns.length && !sending && !error" class="intro">
            <SvgIcon :src="icon.organize.spark" :size="32" class="star" />
            <div class="guide-line"
              ><h2>{{ t('assistant.welcome') }}</h2>
              <BButton v-if="bridge" type="text" size="small" trailing-chevron @click="emit('guide')">{{
                t('aiGuide.link')
              }}</BButton>
            </div>
            <p>{{ t('assistant.hint') }}</p>
            <BButton
              v-for="{ idea, label, next } in examples"
              :key="idea"
              type="text"
              class="suggest"
              trailing-chevron
              :disabled="busy || !!unresolved || next === null"
              @click="suggest(idea)"
              >{{ label }}</BButton
            >
          </div>
          <article v-for="turn in turns" :key="turn.taskId">
            <p v-for="(message, i) in turn.messages" :key="i" class="mine">{{ message }}</p>
            <AssistantReply
              v-if="snapshots[turn.requestId]"
              :value="snapshots[turn.requestId]"
              :active="current?.taskId === turn.taskId && !busy"
              :selected="selection"
              @choose="choose"
            />
            <BButton
              v-if="replyNote && replyNote.parent.taskId === turn.taskId && !sources.length && !busy && !supplement"
              size="small"
              type="soft"
              @click="add(replyNote)"
              >{{ t('assistant.askNote') }}</BButton
            >
            <BButton
              v-if="memoryPreview && current?.taskId === turn.taskId && !busy && !unresolved"
              size="small"
              type="soft"
              @click="pane = 'memory'"
              >{{ t('assistant.previewMemory') }}</BButton
            >
            <AssistantReview
              v-if="current?.taskId === turn.taskId && card && windowData"
              :key="card.decisionId"
              v-model="reviewForm"
              :card="card"
              :retry="!!current.retry"
              :policy-revision="windowData.policyRevision"
              :reschedule="current.reason === 'reminder_past'"
              :busy="busy || !!unresolved"
              @decide="decide"
              @refresh="retry"
            />
            <div class="actions">
              <BButton
                v-if="turn.taskId !== current?.taskId"
                type="text"
                size="small"
                :disabled="busy"
                @click="inspect(turn.requestId)"
              >
                {{ t(turn.state === 'waiting' ? 'assistant.waiting' : 'assistant.check') }}
              </BButton>
              <template
                v-else-if="!sending && !current.reconciling && ['paused', 'waiting', 'running'].includes(current.state)"
              >
                <BButton
                  v-if="current.state === 'paused' && !current.receipts"
                  type="soft"
                  :disabled="busy"
                  @click="resume"
                  >{{ t('assistant.resume') }}</BButton
                >
                <BButton
                  v-if="
                    !current.receipts &&
                    !supplement &&
                    (current.state === 'paused' || current.pending?.kind === 'clarification')
                  "
                  type="soft"
                  :disabled="busy"
                  @click="beginSupplement()"
                  >{{ t('assistant.supplement') }}</BButton
                >
                <BButton v-if="!card || current.retry" type="text" :disabled="stopping" @click="stop">{{
                  t('assistant.stop')
                }}</BButton>
              </template>
              <BButton
                v-if="['completed', 'stopped'].includes(turn.state)"
                type="text"
                size="small"
                tone="muted"
                :disabled="busy"
                @click="forget(turn)"
                >{{ t('assistant.forget') }}</BButton
              >
            </div>
          </article>
          <div v-if="sending" role="status">
            <p v-if="pendingText" class="mine">{{ pendingText }}</p>
            <div class="actions"
              >{{ t('assistant.running')
              }}<BButton type="text" :loading="stopping" @click="stop">{{ t('assistant.stop') }}</BButton></div
            >
          </div>
        </div>
        <div v-if="error" class="notice" role="alert">
          {{ t('assistant.' + error) }}
          <BButton
            v-if="!['invalidInstruction', 'independentOnly'].includes(error)"
            type="text"
            :disabled="busy"
            @click="retry"
            >{{ t('assistant.check') }}</BButton
          >
          <BButton v-if="unresolved" type="text" :disabled="busy" @click="stop">{{ t('assistant.stop') }}</BButton>
        </div>
        <div v-if="guideText" class="guide-insert">
          <b><SvgIcon :src="icon.organize.spark" :size="16" /> {{ t('aiGuide.source') }}</b>
          <strong>{{ guideText }}</strong>
          <span>{{ t(!canAppend ? 'aiGuide.busy' : guideNext === null ? 'aiGuide.full' : 'aiGuide.keep') }}</span>
          <div class="guide-line">
            <BButton @click="guideText = ''">{{ t('aiGuide.cancel') }}</BButton>
            <BButton type="primary" :disabled="!canAppend || guideNext === null" @click="appendGuide">{{
              t('aiGuide.append')
            }}</BButton>
          </div>
        </div>
        <div
          v-if="windowData && !sending && !unresolved && card && reviewForm.instruction !== undefined"
          class="composer"
        >
          <div class="actions">
            <BButton type="soft" size="small" @click="leaveDraftReply">{{ t('assistant.replyDraft') }} ×</BButton>
          </div>
          <BInput
            ref="revisionInput"
            v-model:value="reviewForm.instruction"
            type="textarea"
            :rows="2"
            :aria-invalid="instructionExcess > 0"
            autocomplete="off"
            :submit-on-enter="!mobile"
            :aria-label="t('assistant.replyDraft')"
            :placeholder="t('assistant.instructionSample')"
            @enter="sendRevision"
          />
          <div class="tools">
            <span v-if="instructionExcess > 0" role="alert" class="length-error">{{
              t('assistant.overLimit', { n: instructionExcess })
            }}</span>
            <BButton
              class="send"
              type="primary"
              :disabled="busy || instructionExcess > 0 || !reviewForm.instruction.trim()"
              @click="sendRevision"
              >{{ t('assistant.updateDraft') }}</BButton
            >
          </div>
        </div>
        <div v-else-if="windowData && !sending && !unresolved" class="composer">
          <div v-if="sources.length || supplement || replying || newTopic" class="actions">
            <BButton v-if="supplement" type="soft" size="small" @click="cancelReply"
              >{{ t('assistant.supplement') }} ×</BButton
            >
            <BButton v-else-if="newTopic || replying" type="soft" size="small" @click="newTopic = !newTopic"
              >{{ t(newTopic ? 'assistant.switchTopic' : 'assistant.reply') }} ×</BButton
            >
            <BButton v-for="(source, i) in sources" :key="i" type="soft" size="small" @click="removeSource(i)">
              <span class="source-title">{{ source.title }}</span> ×
            </BButton>
          </div>
          <BInput
            v-model:value="text"
            type="textarea"
            :rows="2"
            autocomplete="off"
            :aria-invalid="messageExcess > 0"
            :submit-on-enter="!mobile"
            :placeholder="t(supplement ? 'assistant.supplement' : 'assistant.placeholder')"
            @enter="send()"
          />
          <div v-if="messageExcess > 0" role="alert" class="length-error">{{
            t('assistant.overLimit', { n: messageExcess })
          }}</div>
          <div class="tools">
            <BButton
              v-if="
                !supplement ||
                (current?.pending?.kind === 'clarification' &&
                  current.pending.reason === 'scope' &&
                  !current.pending.candidates?.length)
              "
              type="text"
              size="small"
              :leading-icon="icon.ai.materials"
              :disabled="sources.length >= 50 || hasFile || busy"
              @click="showSources(false)"
              >{{ t('assistant.pick') }}</BButton
            >
            <BButton v-if="canExtract" type="text" size="small" :disabled="!canSend" @click="send('extractTodos')">{{
              t('assistant.extractAction')
            }}</BButton>
            <BCheckbox v-if="windowData.memory && !supplement" v-model:checked="ignoreMemory">{{
              t('assistant.ignore')
            }}</BCheckbox>
            <template v-if="pickedPosition">
              <BButton size="small" type="soft" :disabled="!canSend" @click="send()">
                {{ t('assistant.onlyTitle') }}
              </BButton>
              <BButton
                v-if="selection?.type === 'note'"
                size="small"
                type="primary"
                :disabled="!canSend"
                @click="send('read')"
              >
                {{ t('assistant.readSelected') }}
              </BButton>
            </template>
            <BButton
              v-else
              type="primary"
              class="send"
              icon-only
              :disabled="!canSend"
              :aria-label="t('assistant.send')"
              @click="send()"
            >
              <SvgIcon :src="icon.ai.scrollUp" :size="18" />
            </BButton>
          </div>
        </div>
      </template>
    </div>
  </BDrawer>
</template>
<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { computed, ref, watch, nextTick, onBeforeUnmount, onMounted } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { shouldIgnoreBackgroundEscape } from '@/utils/topLayerEscape';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { assistantTextLimits, type AssistantWindow, type MaterialKey, type Setting } from '@/api/assistantStatus';
  import AssistantPreferences from './AssistantPreferences.vue';
  import AssistantSources from './AssistantSources.vue';
  import AssistantReply from './AssistantReply.vue';
  import AssistantReview from './AssistantReview.vue';
  import { useAssistant, withExample, type Source } from './useAssistant';
  import { useGuideBridge } from './guide';
  import type { GuideKey } from '@/api/assistantStatus';
  const bridge = useGuideBridge();
  const props = defineProps<{ open: boolean; mobile: boolean; guideKey?: GuideKey }>();
  const emit = defineEmits<{ close: []; waiting: [value: boolean]; denied: []; guide: []; consumed: [] }>();
  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const {
    loading,
    sending,
    stopping,
    windowData,
    turns,
    snapshots,
    current,
    card,
    reviewForm,
    decide,
    unresolved,
    error,
    text,
    pendingText,
    sources,
    ignoreMemory,
    newTopic,
    awaiting,
    canExtract,
    pickedPosition,
    supplement,
    selection,
    beginSupplement,
    cancelReply,
    replying,
    memoryPreview,
    replyNote,
    open: load,
    close,
    inspect,
    refresh,
    setPreference,
    submit,
    resume,
    stop,
  } = useAssistant();
  const timeline = ref<HTMLElement>();
  const maximized = ref(false);
  const width = ref(560);
  const fullscreen = computed(() => props.mobile || maximized.value);
  const pane = ref<'chat' | 'preferences' | 'memory' | 'sources'>('chat');
  watch(memoryPreview, () => {
    if (pane.value === 'memory') pane.value = 'chat';
  });
  const pickList = ref(false);
  const historyHint = useLoadingHint(() => loading.value, 'assistant.loading');
  const busy = computed(() => loading.value || sending.value || stopping.value);
  const hasFile = computed(() =>
    sources.value.some((source) => source.kind === 'material' && source.ref.type === 'file'),
  );
  watch(error, (v) => {
    if (v === 'denied') emit('denied');
  });
  const guideText = ref('');
  const guideNext = computed(() => withExample(text.value, guideText.value));
  const canAppend = computed(
    () => !busy.value && !supplement.value && !unresolved.value && !card.value && !awaiting.value,
  );
  function appendGuide() {
    if (!canAppend.value || !guideText.value || guideNext.value === null) return;
    text.value = guideNext.value;
    guideText.value = '';
  }
  function offerGuide() {
    const key = props.guideKey;
    if (!key || !props.open || !['extract', 'today', 'links'].includes(key)) return;
    emit('consumed');
    if (!windowData.value || error.value) return;
    guideText.value = t('aiGuide.' + key + 'Prompt');
    if (!text.value && !sources.value.length && !replying.value) appendGuide();
  }
  const messageExcess = computed(() => text.value.length - assistantTextLimits.message);
  const instructionExcess = computed(
    () => (reviewForm.value.instruction?.length ?? 0) - assistantTextLimits.instruction,
  );
  const canSend = computed(() =>
    Boolean(
      !guideText.value &&
      messageExcess.value <= 0 &&
      text.value.trim() &&
      !busy.value &&
      (!supplement.value || current.value),
    ),
  );
  let position: number | undefined;
  function jump(top?: number) {
    void nextTick(() => {
      if (timeline.value) timeline.value.scrollTop = top ?? timeline.value.scrollHeight;
    });
  }
  function resize() {
    const top = timeline.value?.scrollTop;
    maximized.value = !maximized.value;
    jump(top);
  }
  function saveWidth(value: number) {
    width.value = Math.round((value * 560) / dimension(560, 'layout'));
  }
  function key(event: KeyboardEvent) {
    if (!props.open || shouldIgnoreBackgroundEscape(event) || event.key !== 'Escape' || props.mobile) return;
    if (document.querySelector('.b-modal-mask,.b-modal-wrapper,[aria-modal="true"]:not(.lightnote-assistant)')) return;
    event.preventDefault();
    if (pane.value !== 'chat') pane.value = 'chat';
    else if (maximized.value) resize();
    else emit('close');
  }
  onMounted(() => document.addEventListener('keydown', key));
  onBeforeUnmount(() => document.removeEventListener('keydown', key));
  watch(awaiting, (v) => emit('waiting', v));
  watch(
    () => props.open,
    async (show, _, onCleanup) => {
      if (show) {
        let current = true;
        onCleanup(() => {
          current = false;
        });
        await load();
        if (current && props.open) {
          offerGuide();
          jump(position);
        }
      } else {
        guideText.value = '';
        position = timeline.value?.scrollTop;
        pane.value = 'chat';
        close();
      }
    },
    { immediate: true },
  );
  async function scroll() {
    const el = timeline.value;
    if (!el || el.scrollTop > 20 || busy.value || !windowData.value?.before) return;
    const height = el.scrollHeight;
    await refresh('', true);
    await nextTick();
    if (timeline.value === el) el.scrollTop += el.scrollHeight - height;
  }
  function showSources(list: boolean) {
    pickList.value = list;
    pane.value = 'sources';
  }
  const examples = computed(() =>
    ['todoPrompt', 'notePrompt', 'helpPrompt'].map((idea) => {
      const prompt = t('assistant.' + idea);
      const label = text.value ? t('assistant.appendExample', { prompt }) : prompt;
      return { idea, label, next: withExample(text.value, prompt) };
    }),
  );
  function suggest(idea: string) {
    const next = examples.value.find((item) => item.idea === idea)?.next;
    if (!next || busy.value || unresolved.value) return;
    const empty = !text.value && !sources.value.length;
    text.value = next;
    if (empty && idea !== 'helpPrompt') showSources(idea === 'todoPrompt');
  }
  function choose(key: MaterialKey, index: number) {
    if (busy.value || !current.value?.pending) return;
    beginSupplement(key, t('assistant.selected', { n: index }));
  }
  const allowFiles = computed(() => {
    const mode = windowData.value?.effectiveMode;
    return mode === 'request_approval' || mode === 'auto_execute';
  });
  function add(value: Source) {
    if (value.kind === 'material' && value.ref.type === 'file') {
      if (sources.value.length || !allowFiles.value) return;
      if (!text.value.trim()) text.value = t('assistant.filePrompt');
    }
    if (value.kind === 'list' || sources.value[0]?.kind === 'list') sources.value = [value];
    else sources.value.push(value);
    pane.value = 'chat';
  }
  function removeSource(index: number) {
    const [source] = sources.value.splice(index, 1);
    if (source?.kind === 'material' && source.ref.type === 'file' && text.value === t('assistant.filePrompt'))
      text.value = '';
  }
  const revisionInput = ref<InstanceType<typeof BInput>>();
  watch(
    () => reviewForm.value.instruction,
    async (value, previous) => {
      if (error.value === 'invalidInstruction') error.value = '';
      if (previous === undefined && value !== undefined) {
        await nextTick();
        revisionInput.value?.focus();
      }
    },
  );
  function leaveDraftReply() {
    reviewForm.value.instruction = undefined;
  }
  async function sendRevision() {
    const instruction = reviewForm.value.instruction?.trim();
    if (busy.value || !instruction || instructionExcess.value > 0 || !card.value) return;
    await decide({ action: 'revise', instruction }, card.value.decisionId);
    if (error.value === 'invalidInstruction') revisionInput.value?.focus();
  }
  async function send(action?: 'extractTodos' | 'read') {
    if (!canSend.value) return;
    const work = submit(action);
    jump();
    const offer = await work;
    jump();
    if (offer && props.open) {
      const { quote, start } = offer;
      Alert.alert({
        title: t('assistant.extractAction'),
        content: t(quote.unit === 'workshop' ? 'assistant.extractMember' : 'assistant.extractTokens', {
          n: quote.limit,
        }),
        okText: t('assistant.extractConfirm'),
        cancelText: t('common.cancel'),
        onOk: async () => {
          await start();
          jump();
        },
      });
    }
  }
  async function save(setting: Setting) {
    pane.value = 'chat';
    await setPreference(setting);
    jump();
  }
  function forget(item: AssistantWindow['turns'][number]) {
    const basis = windowData.value;
    Alert.alert({
      title: t('assistant.forget'),
      content: t('assistant.forgetHint'),
      okText: t('assistant.forget'),
      okType: 'danger',
      onOk: async () => {
        if (basis && basis === windowData.value && props.open)
          await save({ action: 'forget', taskId: item.taskId, taskVersion: item.taskVersion });
      },
    });
  }
  async function retry() {
    await refresh(current.value?.requestId);
    jump();
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .assistant-inner {
    height: 100%;
    max-width: .ui-layout(880px) [];
    margin: auto;
    padding: 0 .ui-space(22px) [];
    display: flex;
    flex-direction: column;
    min-width: 0;
    box-sizing: border-box;
    color: var(--text-color);
    font-size: .ui-font(14px) [];
  }
  .timeline {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    padding: .ui-space(20px) [] 0;
    scrollbar-width: thin;
    overflow-wrap: anywhere;
  }
  .guide-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: .ui-space(8px) [];
  }
  .guide-insert {
    display: grid;
    gap: .ui-space(6px) [];
    font-size: .ui-font(13px) [];
    margin-bottom: .ui-space(10px) [];
    padding: .ui-space(14px) [];
    border-radius: 12px;
    background: var(--workspace-purple-selected);
    overflow: auto;
    max-height: 45%;
    b {
      color: var(--workspace-purple-text);
    }
    span {
      color: var(--desc-color);
    }
    .guide-line {
      justify-content: flex-end;
      margin-top: .ui-space(6px) [];
    }
  }
  .intro {
    padding-top: .ui-space(60px) [];
  }
  .star {
    color: var(--button-soft-fg);
  }
  h2 {
    font-size: .ui-font(20px) [];
    margin: .ui-space(10px) [] 0;
  }
  .intro p {
    color: var(--desc-color);
    line-height: 1.7;
    margin: 0 0 .ui-space(28px) [];
  }
  .suggest.b_btn {
    width: 100%;
    color: var(--text-color);
    height: auto;
    line-height: 1.6;
    white-space: normal;
    text-align: left;
    justify-content: space-between;
    padding: .ui-space(16px) [] 0;
    border-radius: 0;
    border-top: 1px solid var(--surface-divider-color);
  }
  .suggest.b_btn:hover {
    color: var(--button-soft-fg);
  }
  .mine {
    margin: 0 0 .ui-space(16px) [] auto;
    width: fit-content;
    max-width: 88%;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    background: var(--button-soft-bg);
    border-radius: 14px;
    padding: .ui-space(10px) [] .ui-space(14px) [];
    line-height: 1.65;
  }
  article {
    margin-bottom: .ui-space(24px) [];
  }
  .notice {
    color: var(--desc-color);
    padding: .ui-space(12px) [] 0;
    line-height: 1.6;
  }
  .composer {
    border: 1px solid var(--surface-border-color);
    box-shadow: var(--surface-card-shadow);
    background: var(--surface-card-bg);
    border-radius: 16px;
    padding: .ui-space(10px) [] .ui-space(12px) [];
    margin-bottom: calc(var(--ui-space-20, 20px) + env(safe-area-inset-bottom, 0px));
  }
  .composer:focus-within {
    border-color: var(--primary-color);
  }
  .assistant-inner :deep(.length-error) {
    color: var(--button-danger-fg);
    font-size: .ui-font(13px) [];
    line-height: 1.6;
  }
  .composer :deep(.b-textarea) {
    padding-block: 0;
    border: 0;
    box-shadow: none;
    background: transparent;
    resize: none;
    line-height: 1.6;
    min-height: 0;
  }
  .actions,
  .tools {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(6px) [];
    margin-top: .ui-space(6px) [];
  }
  .composer .actions {
    margin: 0 0 .ui-space(8px) [];
    max-height: .ui-layout(96px) [];
    overflow: auto;
  }
  .actions .b_btn {
    max-width: 100%;
  }
  .source-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .tools {
    font-size: .ui-font(12px) [];
    color: var(--desc-color);
  }
  .send {
    margin-left: auto;
  }
  .mobile {
    padding: 0 .ui-space(14px) [];
  }
  .mobile .intro {
    padding-top: .ui-space(32px) [];
  }
  .mobile .composer {
    margin-bottom: calc(var(--ui-space-12, 12px) + env(safe-area-inset-bottom, 0px));
  }
</style>
