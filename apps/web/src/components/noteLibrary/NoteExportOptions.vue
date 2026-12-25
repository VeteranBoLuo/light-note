<template>
  <div class="note-export-options" :class="{ 'is-mobile': mobile }" :aria-busy="busy">
    <div class="export-field">
      <strong>{{ t('noteExportSettings.packaging') }}</strong>
      <BRadio
        v-model:value="packaging"
        variant="segment"
        block
        :options="methods"
        :disabled="busy"
        :aria-label="t('noteExportSettings.packaging')"
      />
    </div>
    <div class="export-field">
      <strong>{{ t('noteExportSettings.format') }}</strong>
      <NoteExportFormats v-model="format" :formats="formats" :disabled="busy" />
    </div>
    <template v-if="settings.packaging === 'merged'">
      <div class="export-field export-name-field">
        <label :for="nameId">{{ t('noteExportSettings.exportName') }}</label>
        <BInput
          :id="nameId"
          :value="settings.exportName"
          :placeholder="settings.defaultName"
          :disabled="busy"
          @update:value="updateTitleSettings({ exportName: String($event ?? '') })"
        />
      </div>
      <div class="export-title-options">
        <BCheckbox
          :model-value="settings.showDocumentTitle"
          controlled
          :disabled="busy"
          @update:model-value="updateTitleSettings({ showDocumentTitle: $event })"
          >{{ t('noteExportSettings.showDocumentTitle') }}</BCheckbox
        >
        <BCheckbox
          :model-value="settings.keepNoteTitles"
          controlled
          :disabled="busy"
          @update:model-value="updateTitleSettings({ keepNoteTitles: $event })"
          >{{ t('noteExportSettings.keepNoteTitles') }}</BCheckbox
        >
      </div>
      <p v-if="drawings.length" class="export-error" role="alert">{{
        t('noteExportSettings.drawingBlocked', {
          titles: drawings.map((n) => n.title || t('noteExportSettings.unnamed')).join(locale.startsWith('zh') ? '、' : ', '),
        })
      }}</p>
      <div class="export-order-heading">
        <div class="export-order-title"
          ><strong>{{ t('noteExportSettings.order') }}</strong
          ><span>{{ notes.length }}</span></div
        >
        <div class="export-order-actions">
          <BTooltip :title="t('noteExportSettings.reverse')">
            <BButton
              class="export-icon-action"
              :disabled="busy || notes.length < 2"
              :aria-label="t('noteExportSettings.reverse')"
              @click="setOrder([...settings.orderedIds].reverse())"
            >
              <SvgIcon :src="icon.toolbox.swap" class="export-reverse-icon" size="17" aria-hidden="true" />
            </BButton>
          </BTooltip>
          <BTooltip :title="t('noteExportSettings.restore')">
            <BButton
              class="export-icon-action"
              :disabled="busy || notes.length < 2"
              :aria-label="t('noteExportSettings.restore')"
              @click="setOrder(notes.map((n) => n.id))"
            >
              <SvgIcon :src="icon.infrastructure.refresh" size="17" aria-hidden="true" />
            </BButton>
          </BTooltip>
        </div>
      </div>
      <VueDraggable
        v-model="orderedNotes"
        :disabled="busy"
        handle=".export-drag"
        :animation="160"
        ghost-class="export-row-ghost"
        chosen-class="export-row-chosen"
        :fallback-tolerance="5"
        class="export-order"
        role="list"
      >
        <div v-for="(note, index) in orderedNotes" :key="note.id" class="export-row" role="listitem">
          <span
            class="export-drag"
            :class="{ 'is-disabled': busy }"
            :title="t('noteExportSettings.drag')"
            aria-hidden="true"
          >
            <SvgIcon :src="icon.todo.drag" size="18" />
          </span>
          <span class="export-number">{{ index + 1 }}</span>
          <div class="export-note">
            <strong>{{ note.title || t('noteExportSettings.unnamed') }}</strong>
            <small>{{
              t(
                `noteExportSettings.${note.type === 'drawing' ? 'drawing' : ['md', 'markdown'].includes(note.type || '') ? 'markdown' : 'html'}`,
              )
            }}</small>
          </div>
          <div class="export-row-actions">
            <BTooltip :title="t('noteExportSettings.up')">
              <BButton
                class="export-icon-action"
                :disabled="busy || index === 0"
                :aria-label="t('noteExportSettings.moveUp', { title: note.title || t('noteExportSettings.unnamed') })"
                @click="move(index, -1)"
              >
                <SvgIcon :src="icon.noteTree.chevron" class="export-up-icon" size="17" aria-hidden="true" />
              </BButton>
            </BTooltip>
            <BTooltip :title="t('noteExportSettings.down')">
              <BButton
                class="export-icon-action"
                :disabled="busy || index === orderedNotes.length - 1"
                :aria-label="t('noteExportSettings.moveDown', { title: note.title || t('noteExportSettings.unnamed') })"
                @click="move(index, 1)"
              >
                <SvgIcon :src="icon.noteTree.chevron" size="17" aria-hidden="true" />
              </BButton>
            </BTooltip>
          </div>
        </div>
      </VueDraggable>
    </template>
    <p v-else-if="drawings.length && format !== 'original'" class="export-notice" role="status">{{
      t('noteExportSettings.drawingSkipped', { count: drawings.length })
    }}</p>
  </div>
</template>
<script setup lang="ts">
  import { computed, useId } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { VueDraggable } from 'vue-draggable-plus';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import NoteExportFormats from './transfer/NoteExportFormats.vue';
  import {
    noteExportFormat,
    type BatchExportNote,
    type NoteExportCard,
    type NoteExportSettings,
  } from '@/utils/noteBatchExport';
  const props = defineProps<{ notes: BatchExportNote[]; busy?: boolean }>();
  const settings = defineModel<NoteExportSettings>({ required: true });
  const { t, locale } = useI18n();
  const nameId = useId();
  function updateTitleSettings(
    value: Partial<Pick<NoteExportSettings, 'exportName' | 'showDocumentTitle' | 'keepNoteTitles'>>,
  ) {
    if (!props.busy) settings.value = { ...settings.value, ...value };
  }
  const mobile = useMobileLayout();
  const methods = computed(() => ['archive', 'merged'].map((value) => ({ value, label: t(`noteExportSettings.${value}`) })));
  const packaging = computed({
    get: () => settings.value.packaging,
    set: (value: string | number) => {
      if (!props.busy && (value === 'archive' || value === 'merged'))
        settings.value = { ...settings.value, packaging: value };
    },
  });
  const format = computed({
    get: (): NoteExportCard => noteExportFormat(settings.value),
    set: (value: NoteExportCard) => {
      if (props.busy || (settings.value.packaging === 'merged' && value === 'original')) return;
      settings.value = {
        ...settings.value,
        [settings.value.packaging === 'merged' ? 'mergedFormat' : 'archiveFormat']: value,
      };
    },
  });
  const formats = computed<NoteExportCard[]>(() =>
    settings.value.packaging === 'merged' ? ['pdf', 'html', 'markdown'] : ['pdf', 'html', 'markdown', 'original'],
  );
  const drawings = computed(() => props.notes.filter((n) => n.type === 'drawing'));
  const orderedNotes = computed({
    get: () => {
      const byId = new Map(props.notes.map((n) => [n.id, n]));
      return settings.value.orderedIds.map((id) => byId.get(id)).filter((n): n is BatchExportNote => !!n);
    },
    set: (notes: BatchExportNote[]) => setOrder(notes.map((n) => n.id)),
  });
  function setOrder(ids: string[]) {
    if (!props.busy) settings.value = { ...settings.value, orderedIds: ids };
  }
  function move(index: number, delta: number) {
    const ids = [...settings.value.orderedIds];
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setOrder(ids);
  }
</script>
<style scoped lang="less">
  .note-export-options {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-16, 16px);
    min-width: 0;
    color: var(--text-color);
  }
  .export-field {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
    font-size: var(--ui-font-13, 13px);
  }
  .export-field label {
    color: var(--desc-color);
  }
  .export-title-options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px) var(--ui-space-24, 24px);
    font-size: var(--ui-font-13, 13px);
  }
  .is-mobile .export-title-options {
    flex-direction: column;
    gap: 0;
  }
  .is-mobile .export-title-options :deep(.b-checkbox) {
    min-height: 44px;
  }
  .export-order-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: var(--ui-space-6, 6px);
  }
  .export-order-title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-13, 13px);
  }
  .export-order-title span {
    color: var(--desc-color);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }
  .export-order-actions,
  .export-row-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2, 2px);
    flex-shrink: 0;
  }
  .export-order {
    border-top: 1px solid var(--surface-border-color);
  }
  .export-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-12, 12px) 0;
    border-bottom: 1px solid var(--surface-divider-color, var(--surface-border-color));
    border-radius: 4px;
  }
  .export-drag {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 var(--ui-layout-24, 24px);
    height: var(--ui-control-32, 32px);
    color: var(--desc-color);
    cursor: grab;
    touch-action: none;
  }
  .export-drag:active {
    cursor: grabbing;
  }
  .export-drag.is-disabled {
    cursor: default;
    opacity: 0.4;
  }
  .export-number {
    flex: 0 0 var(--ui-layout-20, 20px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .export-note {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
  }
  .export-note strong {
    font-size: var(--ui-font-14, 14px);
    line-height: 1.5;
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .export-note small {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.4;
  }
  .export-icon-action {
    width: var(--ui-control-32, 32px);
    height: var(--ui-control-32, 32px);
    padding: 0;
    background: transparent;
    color: var(--desc-color);
    border-radius: 6px;
  }
  .export-icon-action:not(:disabled):hover,
  .export-icon-action:focus-visible {
    background: var(--primary-btn-h-bg-color);
    color: var(--text-color);
  }
  .export-up-icon {
    transform: rotate(180deg);
  }
  .export-reverse-icon {
    transform: rotate(90deg);
  }
  .export-row-ghost {
    opacity: 0.3;
    background: var(--primary-btn-bg-color);
    outline: 1px dashed var(--primary-color);
  }
  .export-row-chosen {
    background: var(--primary-btn-bg-color);
  }
  .export-error {
    margin: 0;
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
    color: var(--error-color);
    overflow-wrap: anywhere;
  }
  .export-notice {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .is-mobile .export-row {
    gap: 4px;
    padding: 8px 0;
  }
  .is-mobile .export-drag {
    flex-basis: 28px;
    height: 44px;
  }
  .is-mobile .export-number {
    flex-basis: 18px;
  }
  .is-mobile .export-icon-action {
    width: 44px;
    height: 44px;
  }
</style>
