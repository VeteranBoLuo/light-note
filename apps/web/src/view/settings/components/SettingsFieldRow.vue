<template>
  <div class="settings-field-row" :class="{ 'is-stacked': stacked }">
    <div class="settings-field-row__copy">
      <div v-if="help" class="field-help-label">
        <strong>{{ label }}</strong>
        <BPopover
          v-model:open="helpOpen"
          :trigger="helpTrigger"
          @pointerenter="helpTrigger = $event.pointerType === 'mouse' ? 'hover' : 'click'"
        >
          <BButton
            type="text"
            tone="muted"
            icon-only
            class="field-help-button"
            :aria-label="$t('settingsRefine.fieldHelp', { field: help.title })"
            :aria-expanded="helpOpen"
            :aria-describedby="helpOpen ? helpId : undefined"
            @click="helpTrigger === 'hover' && (helpOpen = true)"
            @blur="helpOpen = false"
          >
            <SvgIcon :src="icon.drawingNote.help" size="16" aria-hidden="true" />
          </BButton>
          <template #content>
            <div :id="helpId" class="field-help-text" role="tooltip">{{ help.text }}</div>
          </template>
        </BPopover>
      </div>
      <strong v-else>{{ label }}</strong>
      <p v-if="description">{{ description }}</p>
      <slot name="feedback" />
    </div>
    <div class="settings-field-row__control"><slot /></div>
  </div>
</template>
<script setup lang="ts">
  import { ref, useId } from 'vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  defineProps<{ label: string; description?: string; stacked?: boolean; help?: { title: string; text: string } }>();
  const helpId = useId();
  const helpOpen = ref(false);
  const helpTrigger = ref<'hover' | 'click'>('click');
</script>
<style scoped lang="less">
  .settings-field-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-24, 24px);
    padding: var(--ui-space-18, 18px) 0;
    min-height: var(--ui-layout-78, 78px);
    border-bottom: 1px solid var(--surface-divider-color, var(--border-color));
    box-sizing: border-box;
  }
  .settings-field-row:last-child {
    border-bottom: 0;
  }
  .settings-field-row__copy {
    min-width: 0;
    flex: 1;
    max-width: var(--ui-layout-660, 660px);
  }
  .field-help-label {
    display: flex;
    align-items: center;
  }
  .field-help-button.b_btn {
    width: var(--ui-control-28, 28px);
    height: var(--ui-control-28, 28px);
    padding: 0;
    border-radius: 50%;
    &:focus-visible,
    &[aria-expanded='true'] {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
    }
  }
  :global(html.light-note-mobile-rendering .settings-field-row .field-help-button.b_btn) {
    width: var(--mobile-touch-size);
    height: var(--mobile-touch-size);
  }
  .field-help-text {
    box-sizing: border-box;
    width: min(var(--ui-layout-280, 280px), calc(100vw - var(--ui-space-24, 24px)));
    padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.65;
    overflow-wrap: anywhere;
  }
  strong {
    font-size: var(--ui-font-14, 14px);
    font-weight: 500;
    color: var(--text-color);
  }
  p {
    margin: var(--ui-space-5, 5px) 0 0;
    font-size: var(--ui-font-12, 12px);
    line-height: 1.7;
    color: var(--desc-color);
    overflow-wrap: anywhere;
  }
  .settings-field-row__control {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    flex-shrink: 0;
    max-width: 55%;
  }
  .is-stacked {
    flex-wrap: wrap;
  }
  .is-stacked .settings-field-row__control {
    max-width: 100%;
  }
  :global(.settings-page .is-mobile-sub .settings-field-row) {
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-14, 14px) 0;
    min-height: var(--ui-layout-72, 72px);
  }
  :global(.settings-page .is-mobile-sub .is-stacked .settings-field-row__control) {
    width: 100%;
  }
</style>
