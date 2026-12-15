<template>
  <component
    :is="mobile ? BDrawer : 'aside'"
    v-bind="
      mobile
        ? { open: true, title, placement: 'bottom', height: 'min(54vh, 460px)', zIndex: 960, showHandle: true }
        : { class: 'pdf-explanation', role: 'dialog', 'aria-labelledby': titleId }
    "
    @close="emit('close')"
    @keydown.esc.stop.prevent="emit('close')"
  >
    <header v-if="!mobile">
      <h2 :id="titleId" ref="titleRef" tabindex="-1">
        <SvgIcon :src="icon.common.magicWand" size="18" aria-hidden="true" />{{ title }}
      </h2>
      <BButton size="small" :aria-label="t('common.close')" @click="emit('close')">
        <SvgIcon :src="icon.common.close" size="16" aria-hidden="true" />
      </BButton>
    </header>
    <div class="pdf-explanation__body">
      <blockquote>
        <small>{{ [pdfExcerptPageLabel(excerpt, t), t('cloudSpace.previewPanel.selectedSource')].filter(Boolean).join(' · ') }}</small>
        <p>{{ excerpt.text }}</p>
      </blockquote>
      <p v-if="excerpt.text.length > AI_EXCERPT_MAX_CHARS" role="status">
        {{ t('cloudSpace.previewPanel.shortenSelection', { count: AI_EXCERPT_MAX_CHARS }) }}
      </p>
      <template v-else-if="answer">
        <p class="pdf-explanation__answer" aria-live="polite">{{ answer.result?.content }}</p>
        <BButton v-if="answer.result?.needsContext" @click="emit('close')">{{
          t('cloudSpace.previewPanel.expandSelection')
        }}</BButton>
        <BButton v-else @click="copyAnswer">
          <SvgIcon :src="icon.cloudSpace.preview.copy" size="16" aria-hidden="true" />
          {{ t(copied ? 'cloudSpace.previewPanel.pdfExcerptCopied' : 'cloudSpace.previewPanel.copyExplanation') }}
        </BButton>
      </template>
      <AiSkillPanel
        v-else
        :skill-id="`${resourceType}.explain_excerpt`"
        :surface="surface"
        :title="title"
        :initial-input="{ text: excerpt.text }"
        :actions="[{ id: 'explain', label: title }]"
        auto-run-action-id="explain"
        streaming
        plain-stream
        explicit-run
        :show-header="false"
        :show-result-actions="false"
        :show-grounding="false"
        @result="remember"
      />
    </div>
  </component>
</template>

<script setup lang="ts">
  import { computed, onMounted, ref, shallowRef, useId } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { AI_EXCERPT_MAX_CHARS, type AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import AiSkillPanel from '@/components/aiSkills/AiSkillPanel.vue';
  import icon from '@/config/icon';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import { pdfExcerptPageLabel, type ContentExcerpt } from '@/utils/pdfExcerpt';
  import { recordAiSkillApplied } from '@/api/aiTelemetry';

  const props = defineProps<{
    excerpt: ContentExcerpt;
    mobile: boolean;
    resourceType: 'note' | 'file';
    cached?: AiSkillResponse;
  }>();
  const emit = defineEmits<{ close: []; resolved: [response: AiSkillResponse] }>();
  const { t } = useI18n();
  const title = computed(() => t('cloudSpace.previewPanel.explanation'));
  const surface = computed(() => props.resourceType === 'note' ? 'note.preview' : 'file.preview');
  const answer = shallowRef(props.cached);
  const copied = ref(false);
  const titleId = useId();
  const titleRef = ref<HTMLHeadingElement | null>(null);
  onMounted(() => titleRef.value?.focus({ preventScroll: true }));
  function remember(response: AiSkillResponse) {
    answer.value = response;
    emit('resolved', response);
  }
  async function copyAnswer() {
    const value = answer.value;
    if (!value || !(await copyTextToClipboard(String(value.result?.content || '')))) {
      message.warning(t('cloudSpace.previewPanel.pdfExcerptCopyFailed'));
      return;
    }
    copied.value = true;
    void recordAiSkillApplied({
      skillId: value.skillId,
      requestId: value.requestId,
      adoptionKind: 'copy',
      surface: surface.value,
      resourceType: props.resourceType,
    });
  }
</script>

<style scoped lang="less">
  .pdf-explanation {
    --panel-gap: var(--ui-space-12, 12px);
    --panel-top: calc(var(--explanation-inset-top, 0px) + var(--panel-gap));
    position: absolute;
    z-index: 7;
    inset-inline-end: var(--panel-gap);
    top: var(--panel-top);
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: min(var(--ui-layout-360, 360px), calc(100% - var(--ui-space-24, 24px)));
    max-height: min(
      var(--ui-layout-640, 640px),
      calc(100% - var(--panel-top) - var(--explanation-inset-bottom, 0px) - var(--panel-gap))
    );
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    background: var(--card-background);
    color: var(--text-color);
    box-shadow: var(--modal-shadow);
  }
  header,
  header h2 {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  header {
    flex: none;
    justify-content: space-between;
    border-bottom: 1px solid var(--surface-border-color);
    padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
  }
  header h2 {
    margin: 0;
    font-size: inherit;
  }
  header h2 :deep(.svg-icon) {
    color: var(--primary-color);
  }
  .pdf-explanation__body {
    display: grid;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--text-color);
    line-height: 1.6;
  }
  .pdf-explanation .pdf-explanation__body {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--ui-space-14, 14px);
  }
  .pdf-explanation__body > :deep(.b_btn) {
    justify-self: start;
  }
  .pdf-explanation__body :deep(.ai-skill-panel) {
    border: 0;
    padding: 0;
    background: transparent;
  }
  .pdf-explanation__answer,
  .pdf-explanation__body :deep(.ai-skill-panel__preview) {
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    border-radius: 10px;
    background: var(--workspace-panel-bg-color);
  }
  .pdf-explanation__answer,
  .pdf-explanation__body :deep(.ai-skill-panel__preview .ai-skill-panel__plain-stream) {
    font-size: var(--ui-font-14, 14px);
    line-height: 1.75;
  }
  .pdf-explanation__body :deep(.ai-skill-panel__preview .ai-skill-panel__plain-stream) {
    padding: var(--ui-space-4, 4px) 0 0;
  }
  blockquote {
    margin: 0;
    border-inline-start: 3px solid var(--primary-color);
    background: var(--workspace-panel-bg-color);
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
  }
  blockquote small {
    color: var(--desc-color);
  }
  blockquote p {
    max-height: var(--ui-layout-96, 96px);
    overflow: auto;
  }
  p {
    margin: 0;
    white-space: pre-wrap;
  }
</style>
