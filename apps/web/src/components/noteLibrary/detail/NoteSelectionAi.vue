<template>
  <component
    :is="touch ? BDrawer : BPopover"
    v-bind="containerProps"
    @update:open="onOpenChange"
    @close="emit('close')"
  >
    <template #[contentSlot]>
      <div v-if="!expanded" class="selection-tools" @mousedown.prevent>
        <BButton size="small" type="ghost" class="selection-ai-open" :aria-label="t('selectionAi.title')" @click="expand">
          <SvgIcon :src="icon.common.magicWand" size="16" color="var(--focus-ring-color, var(--primary-color))" aria-hidden="true" /> AI <SvgIcon :src="icon.noteTree.chevron" size="11" aria-hidden="true" />
        </BButton>
        <BButton type="ghost" size="small" @click="copy(selection.text)">
          <SvgIcon :src="icon.toolbox.copy" size="15" aria-hidden="true" /> {{ t('selectionAi.copy') }}
        </BButton>
      </div>
      <section
        v-else
        ref="panel"
        tabindex="-1"
        class="selection-panel"
        :class="{ 'is-sheet': touch }"
        :aria-label="t('selectionAi.title')"
      >
        <header v-if="!touch">
          <strong><SvgIcon :src="icon.common.magicWand" size="16" /> {{ t('selectionAi.title') }}</strong>
          <BButton size="small" :aria-label="t('common.close')" @click="emit('close')"
            ><SvgIcon :src="icon.common.close" size="15"
          /></BButton>
        </header>
        <div class="selection-body">
          <blockquote>{{ selection.text }}</blockquote>
          <small class="selection-cost">{{ t('toolbox.workbench.aiQuotaActualUsage') }}</small>
          <div class="selection-tools">
            <BButton
              v-for="op in operations"
              :key="op"
              size="small"
              :aria-pressed="operation === op"
              :type="operation === op ? 'soft' : 'ghost'"
              @click="choose(op)"
              >{{ t(op === 'explain' ? 'cloudSpace.previewPanel.explainAction' : 'selectionAi.' + op) }}</BButton
            >
          </div>
          <div v-if="operation === 'translate'" class="selection-language">
            <span>{{ t('selectionAi.target') }}</span>
            <BSelect
              variant="compact"
              :leading-icon="icon.cloudSpace.filter"
              v-model:value="language"
              :options="languages"
              :aria-label="t('selectionAi.target')"
              dropdown-class-name="selection-ai-language"
            />
            <BButton v-if="!input" type="primary" @click="generate">{{ t('selectionAi.generate') }}</BButton>
          </div>
          <p v-if="explanationTooLong" role="status">
            {{ t('cloudSpace.previewPanel.shortenSelection', { count: AI_EXCERPT_MAX_CHARS }) }}
          </p>
          <AiSkillPanel
            v-else-if="input"
            ref="skillPanel"
            :key="generation"
            :initial-input="input"
            :skill-id="skillId"
            surface="note.editor.selection"
            :title="t('selectionAi.title')"
            :actions="[
              { id: 'run', label: t(explaining ? 'cloudSpace.previewPanel.explainAction' : 'selectionAi.generate') },
            ]"
            auto-run-action-id="run"
            explicit-run
            streaming
            plain-stream
            :show-header="false"
            :show-grounding="false"
            :show-result-actions="false"
          >
            <template #result="{ response }">
              <p class="selection-result">{{ response.result?.content }}</p>
            </template>
          </AiSkillPanel>
        </div>
        <footer v-if="result && resultText" class="selection-footer">
          <BButton v-if="explaining && result.result?.needsContext" size="small" @click="emit('close')">
            {{ t('cloudSpace.previewPanel.expandSelection') }}
          </BButton>
          <BButton size="small" :type="explaining ? 'primary' : undefined" @click="copy(resultText, result)">
            {{ t(explaining ? 'cloudSpace.previewPanel.copyExplanation' : 'selectionAi.copy') }}
          </BButton>
          <BButton v-if="!explaining" size="small" type="primary" @click="apply(result)">{{
            t('selectionAi.replace')
          }}</BButton>
        </footer>
      </section>
    </template>
  </component>
</template>
<script lang="ts">
  export interface NoteTextSelection {
    text: string;
    rect: () => DOMRect | null;
    replace: (value: string) => boolean;
  }
</script>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { AI_EXCERPT_MAX_CHARS, type AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';
  import { TOOLBOX_TRANSLATION_LANGUAGES } from '@lightnote/shared/toolbox-protocol';
  import AiSkillPanel from '@/components/aiSkills/AiSkillPanel.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import { recordAiSkillApplied } from '@/api/aiTelemetry';

  const props = defineProps<{ selection: NoteTextSelection; touch: boolean; expanded: boolean }>();
  const emit = defineEmits<{ close: []; expand: [] }>();
  const { t, locale } = useI18n();
  const operations = ['explain', 'polish', 'translate', 'summarize', 'expand'] as const;
  const operation = ref<(typeof operations)[number]>();
  const explaining = computed(() => operation.value === 'explain');
  const skillId = computed(() => (explaining.value ? 'note.explain_excerpt' : 'note.transform_text'));
  const explanationTooLong = computed(
    () => explaining.value && props.selection.text.trim().length > AI_EXCERPT_MAX_CHARS,
  );
  const generation = ref(0);
  const input = shallowRef<Record<string, unknown>>();
  const contentSlot = computed(() => (props.touch ? 'default' : 'content'));
  const visible = ref(false);
  const panel = ref<HTMLElement>();
  const skillPanel = ref<InstanceType<typeof AiSkillPanel> | null>(null);
  const result = computed(() => skillPanel.value?.response);
  const resultText = computed(() => String(result.value?.result?.content || ''));
  function focusPanel() {
    if (props.expanded && !props.touch) nextTick(() => panel.value?.focus({ preventScroll: true }));
  }
  watch(() => props.expanded, focusPanel);
  const anchor = shallowRef({ top: '0px', left: '0px', height: '0px' });
  const containerProps = computed(() =>
    props.touch
      ? {
          open: true,
          title: t('selectionAi.title'),
          placement: 'bottom' as const,
          height: 'min(72vh, var(--ui-layout-520, 520px))',
          showHandle: true,
          bodyPadding: '0 0 env(safe-area-inset-bottom, 0px)',
        }
      : {
          open: visible.value,
          trigger: 'manual' as const,
          overlayClassName: 'note-selection-ai-overlay',
          style: { position: 'fixed' as const, pointerEvents: 'none' as const, ...anchor.value },
        },
  );

  const storeKey = 'lightnote.note-selection.target-language';
  function initialLanguage() {
    try {
      const last = localStorage.getItem(storeKey);
      if (last && TOOLBOX_TRANSLATION_LANGUAGES.includes(last)) return last;
    } catch {}
    return /\p{Script=Han}/u.test(props.selection.text) ? 'en' : locale.value.startsWith('zh') ? 'zh-CN' : 'en';
  }
  const language = ref(initialLanguage());
  const languages = computed(() => {
    const names = new Intl.DisplayNames([locale.value], { type: 'language' });
    return TOOLBOX_TRANSLATION_LANGUAGES.map((value) => ({ value, label: names.of(value) || value }));
  });
  watch(language, (value) => {
    input.value = undefined;
    try {
      localStorage.setItem(storeKey, value);
    } catch {}
  });
  watch(
    () => props.selection,
    () => {
      input.value = undefined;
      operation.value = undefined;
      updateAnchor();
    },
  );
  function expand() {
    emit('expand');
  }
  function choose(op: (typeof operations)[number]) {
    if (op === 'explain' && explaining.value) return;
    operation.value = op;
    input.value = undefined;
    if (op !== 'translate') generate();
  }
  function generate() {
    if (explanationTooLong.value) return;
    generation.value++;
    input.value = explaining.value
      ? { text: props.selection.text }
      : {
          text: props.selection.text,
          operation: operation.value,
          ...(operation.value === 'translate' ? { targetLanguage: language.value } : {}),
        };
  }
  function apply(response: AiSkillResponse) {
    if (response.skillId !== 'note.transform_text') return;
    const text = String(response.result?.content || '').trim();
    if (!text || !props.selection.replace(text)) {
      message.warning(t('noteDetail.editor.aiSelectionChanged'));
      return;
    }
    void recordAiSkillApplied({
      skillId: response.skillId,
      requestId: response.requestId,
      adoptionKind: 'insert',
      surface: 'note.editor.selection',
      resourceType: 'note',
      resourceCount: 1,
    });
    emit('close');
  }
  async function copy(text: string, response?: AiSkillResponse) {
    if (!(await copyTextToClipboard(text))) {
      message.warning(t('selectionAi.copyFailed'));
      return;
    }
    message.success(t('selectionAi.copied'));
    if (response?.skillId === 'note.explain_excerpt') {
      void recordAiSkillApplied({
        skillId: response.skillId,
        requestId: response.requestId,
        adoptionKind: 'copy',
        surface: 'note.editor.selection',
        resourceType: 'note',
        resourceCount: 1,
      });
    }
  }
  function updateAnchor() {
    if (props.touch) return;
    const rect = props.selection.rect();
    if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) {
      emit('close');
      return;
    }
    anchor.value = { top: rect.top + 'px', left: rect.left + 'px', height: rect.height + 'px' };
  }
  function outside(e: PointerEvent) {
    const target = e.target;
    if (
      target instanceof Element &&
      !props.touch &&
      !target.closest('.note-selection-ai-overlay, .selection-ai-language, .tox-pop, [data-selection-ai-trigger]')
    )
      emit('close');
  }
  function onOpenChange(open: boolean) {
    if (!open) emit('close');
  }
  onMounted(() => {
    updateAnchor();
    visible.value = true;
    focusPanel();
    window.addEventListener('scroll', updateAnchor, true);
    window.addEventListener('resize', updateAnchor);
    document.addEventListener('pointerdown', outside, true);
  });
  onBeforeUnmount(() => {
    window.removeEventListener('scroll', updateAnchor, true);
    window.removeEventListener('resize', updateAnchor);
    document.removeEventListener('pointerdown', outside, true);
  });
</script>
<style scoped lang="less">
  .selection-panel {
    --selection-result-font-size: var(--ui-font-14, 14px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    max-height: 75vh;
    overflow: hidden;
    width: min(var(--ui-layout-360, 360px), calc(100vw - var(--ui-space-48, 48px)));
    max-width: 100%;
    overflow-wrap: anywhere;
    color: var(--text-color);
  }
  .selection-panel.is-sheet {
    --selection-result-font-size: var(--ui-font-15, 15px);
    width: 100%;
    height: 100%;
    max-height: none;
  }
  .selection-body {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    padding: var(--ui-space-12, 12px);
  }
  .selection-cost {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .selection-body > * {
    flex-shrink: 0;
  }
  .is-sheet .selection-body {
    flex: 1;
  }
  header,
  footer,
  .selection-tools,
  .selection-language,
  strong {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }
  header {
    flex: none;
    justify-content: space-between;
    padding: var(--ui-space-12, 12px) var(--ui-space-12, 12px) 0;
  }
  .selection-footer {
    flex: none;
    justify-content: flex-end;
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    border-top: 1px solid var(--surface-border-color);
  }
  .selection-tools,
  .selection-language {
    flex-wrap: wrap;
  }
  .selection-language > :nth-child(2) {
    flex: 1;
    min-width: var(--ui-layout-100, 100px);
  }
  blockquote {
    margin: 0;
    padding: var(--ui-space-8, 8px);
    border-inline-start: 3px solid var(--primary-color);
    background: var(--workspace-panel-bg-color);
    max-height: var(--ui-layout-80, 80px);
    overflow: auto;
    white-space: pre-wrap;
  }
  .selection-result {
    margin: 0;
    white-space: pre-wrap;
  }
  .selection-body .selection-result,
  .selection-body :deep(.ai-skill-panel__preview .ai-skill-panel__plain-stream) {
    font-family: var(--app-font-family);
    font-size: var(--selection-result-font-size);
    font-weight: 400;
    line-height: 1.75;
  }
  .selection-tools {
    padding: var(--ui-space-4, 4px);
  }
  .selection-tools .b_btn {
    gap: var(--ui-space-5, 5px);
    height: var(--ui-control-30, 30px);
    padding-inline: var(--ui-space-9, 9px);
    font-size: var(--ui-font-13, 13px);
    &.selection-ai-open, &[aria-pressed='true'] { color: var(--workspace-purple-text); background: var(--workspace-purple-selected); }
  }
  .selection-panel .selection-tools {
    padding: 0;
  }
  .selection-panel :deep(.ai-skill-panel) {
    border: 0;
    padding: 0;
  }
  :global(.note-selection-ai-overlay) {
    overflow: hidden;
  }
</style>
