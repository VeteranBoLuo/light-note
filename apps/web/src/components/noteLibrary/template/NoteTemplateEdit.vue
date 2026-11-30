<template>
  <form class="note-template-edit" @submit.prevent="submit">
    <div class="note-template-edit__metadata">
      <header class="note-template-edit__header">
        <div class="note-template-edit__heading-row">
          <SvgIcon class="note-template-edit__format-icon" :src="formatIcon" size="22" aria-hidden="true" />
          <h2>{{ template ? t('note.templateManager.edit') : t('note.templateManager.create') }}</h2>
          <BChip tone="neutral" size="small">{{ typeLabel }}</BChip>
          <span class="note-template-edit__format-locked">
            <SvgIcon :src="icon.growth.lock" size="13" aria-hidden="true" />
            {{ t('note.templateManager.formatLocked') }}
          </span>
        </div>
        <div v-if="!mobile" class="note-template-edit__actions">
          <BButton :disabled="saving" @click="emit('cancel')">{{ t('common.cancel') }}</BButton>
          <BButton native-type="submit" type="primary" :loading="saving" :disabled="!canSubmit">
            {{ t('common.save') }}
          </BButton>
        </div>
      </header>

      <div class="note-template-edit__fields">
        <label>
          <span>{{ t('note.tplNameLabel') }}</span>
          <BInput
            v-model:value="draft.name"
            height="34px"
            :maxlength="60"
            :placeholder="t('note.tplNamePlaceholder')"
          />
          <small>{{ draft.name.length }}/60</small>
        </label>
        <label>
          <span>{{ t('note.tplTitleLabel') }}</span>
          <BInput
            v-model:value="draft.titleTemplate"
            height="34px"
            :maxlength="255"
            :placeholder="t('note.tplTitlePlaceholder')"
          />
        </label>
        <label v-if="descriptionExpanded" class="note-template-edit__description">
          <span>{{ t('note.tplDescLabel') }}</span>
          <BInput
            ref="descriptionInput"
            v-model:value="draft.description"
            height="34px"
            :maxlength="255"
            :placeholder="t('note.tplDescPlaceholder')"
          />
        </label>
        <BButton v-else type="text" class="note-template-edit__add-description" @click="expandDescription">
          <SvgIcon :src="icon.common.add" size="14" aria-hidden="true" />
          {{ t('note.templateManager.addDescription') }}
        </BButton>
      </div>
    </div>

    <div class="note-template-edit__workspace">
      <section class="note-template-edit__content">
        <NoteTemplateContentEditor
          :key="editorKey"
          v-model:content="draft.content"
          :type="draft.type"
          :revision="template?.revision || 1"
          @ready="handleEditorReady"
        />
      </section>
      <p class="note-template-edit__hint">{{ t('note.templateManager.editorHint') }}</p>
    </div>

    <MobileStickyActionBar v-if="mobile" :above-navigation="false">
      <BButton :disabled="saving" @click="emit('cancel')">{{ t('common.cancel') }}</BButton>
      <BButton native-type="submit" type="primary" :loading="saving" :disabled="!canSubmit">
        {{ t('common.save') }}
      </BButton>
    </MobileStickyActionBar>
  </form>
</template>

<script setup lang="ts">
  import { computed, nextTick, reactive, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MobileStickyActionBar from '@/components/mobile/MobileStickyActionBar.vue';
  import icon from '@/config/icon';
  import type { NoteTemplateDetail, NoteTemplateType, NoteTemplateWritePayload } from '@/types/noteTemplate';
  import NoteTemplateContentEditor from './NoteTemplateContentEditor.vue';

  const props = withDefaults(
    defineProps<{
      template?: NoteTemplateDetail | null;
      initialType?: NoteTemplateType;
      saving?: boolean;
      mobile?: boolean;
    }>(),
    { template: null, initialType: 'html', saving: false, mobile: false },
  );
  const emit = defineEmits<{
    save: [payload: NoteTemplateWritePayload];
    cancel: [];
    'dirty-change': [dirty: boolean];
  }>();
  const { t } = useI18n();
  const draft = reactive<NoteTemplateWritePayload>({
    name: '',
    titleTemplate: '',
    description: '',
    type: 'html',
    content: '',
  });
  const baseline = ref('');
  const editorKey = ref(0);
  const descriptionExpanded = ref(false);
  const descriptionInput = ref<InstanceType<typeof BInput> | null>(null);
  const serialize = () => JSON.stringify(draft);
  const dirty = computed(() => serialize() !== baseline.value);
  const canSubmit = computed(() => draft.name.trim().length > 0 && !props.saving);
  const typeLabel = computed(() => (draft.type === 'markdown' ? t('note.tplTypeMd') : t('note.tplTypeHtml')));
  const formatIcon = computed(() => (draft.type === 'markdown' ? icon.resource.noteMarkdown : icon.resource.noteHtml));

  function resetDraft() {
    const template = props.template;
    draft.name = template?.name || '';
    draft.titleTemplate = template?.titleTemplate || '';
    draft.description = template?.description || '';
    draft.type = template?.type || props.initialType;
    draft.content = template?.content || '';
    descriptionExpanded.value = Boolean(draft.description);
    editorKey.value += 1;
    baseline.value = serialize();
  }
  async function expandDescription() {
    descriptionExpanded.value = true;
    await nextTick();
    descriptionInput.value?.focus();
  }
  function resetBaseline() {
    baseline.value = serialize();
  }
  function handleEditorReady() {
    nextTick(() => {
      if (!dirty.value) resetBaseline();
    });
  }
  function submit() {
    if (!canSubmit.value) return;
    emit('save', {
      name: draft.name.trim(),
      titleTemplate: draft.titleTemplate.trim(),
      description: draft.description.trim(),
      type: draft.type,
      content: draft.content || '',
    });
  }

  watch(() => [props.template?.id, props.template?.revision, props.initialType] as const, resetDraft, {
    immediate: true,
  });
  watch(dirty, (value) => emit('dirty-change', value), { immediate: true });
  defineExpose({ resetBaseline });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';

  .note-template-edit {
    .workspace-canvas-surface();
    min-width: 0;
    min-height: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .note-template-edit__metadata {
    .workspace-content-surface();
    flex: 0 0 auto;
    padding: var(--ui-space-18, 18px) var(--ui-space-24, 24px) var(--ui-space-14, 14px);
    border-bottom: 1px solid var(--workspace-divider);
  }
  .note-template-edit__header {
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px) var(--ui-space-16, 16px);
    margin-bottom: var(--ui-space-14, 14px);
  }
  .note-template-edit__heading-row {
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .note-template-edit__format-icon {
    color: var(--workspace-note-text);
  }
  .note-template-edit__header h2 {
    margin: 0;
    font-size: var(--ui-font-20, 20px);
    font-weight: 700;
    line-height: 1.35;
  }
  .note-template-edit__format-locked {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
  }
  .note-template-edit__actions {
    display: flex;
    flex-shrink: 0;
    gap: var(--ui-space-10, 10px);
  }
  .note-template-edit__fields {
    display: grid;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
    gap: var(--ui-space-10, 10px) var(--ui-space-16, 16px);
  }
  .note-template-edit__fields label {
    position: relative;
    min-width: 0;
    display: grid;
    gap: var(--ui-space-4, 4px);
    color: var(--workspace-text);
    font-size: var(--ui-font-12, 12px);
    font-weight: 550;
  }
  .note-template-edit__fields small {
    position: absolute;
    right: 0;
    top: 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-11, 11px);
    font-weight: 400;
  }
  .note-template-edit__fields label:first-child > span {
    padding-right: var(--ui-space-40, 40px);
  }
  .note-template-edit__fields .note-template-edit__description {
    grid-column: 1 / -1;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--ui-space-16, 16px);
  }
  .note-template-edit__add-description {
    grid-column: 1 / -1;
    justify-self: start;
  }
  .note-template-edit__workspace {
    min-width: 0;
    min-height: 0;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: var(--ui-space-20, 20px) var(--ui-space-24, 24px) var(--ui-space-12, 12px);
  }
  .note-template-edit__content {
    min-width: 0;
    min-height: 0;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    overflow: hidden;
  }
  .note-template-edit__hint {
    flex: 0 0 auto;
    margin: var(--ui-space-6, 6px) 0 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.5;
  }
  @media (max-width: 767px) {
    .note-template-edit__metadata {
      padding: var(--ui-space-10, 10px) var(--mobile-page-gutter, var(--ui-space-14, 14px));
    }
    .note-template-edit__header {
      margin-bottom: var(--ui-space-8, 8px);
    }
    .note-template-edit__heading-row {
      gap: var(--ui-space-6, 6px);
    }
    .note-template-edit__header h2 {
      font-size: var(--ui-font-15, 15px);
    }
    .note-template-edit__format-locked {
      font-size: var(--ui-font-11, 11px);
    }
    .note-template-edit__fields {
      gap: var(--ui-space-8, 8px);
    }
    .note-template-edit__fields .note-template-edit__description {
      gap: var(--ui-space-8, 8px);
    }
    .note-template-edit__workspace {
      padding: var(--ui-space-8, 8px) 0 calc(var(--ui-space-80, 80px) + env(safe-area-inset-bottom));
    }
    .note-template-edit__hint {
      margin-inline: var(--mobile-page-gutter, var(--ui-space-14, 14px));
    }
  }
</style>
