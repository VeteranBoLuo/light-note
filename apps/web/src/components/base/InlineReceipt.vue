<template>
  <div
    v-if="value"
    class="inline-receipt"
    :class="{ 'with-suffix': $slots.suffix }"
    @pointerenter="hovered = $event.pointerType === 'mouse'"
    @pointerleave="hovered = false"
    @focusin="focused = true"
    @focusout="focused = false"
  >
    <SvgIcon
      class="receipt-icon"
      :src="icon.message[value.tone || 'success']"
      :color="
        value.tone === 'warning'
          ? 'var(--warning-color)'
          : value.tone === 'info'
            ? 'var(--desc-color)'
            : 'var(--success-color)'
      "
      size="16"
      aria-hidden="true"
    />
    <div class="receipt-copy">
      <div role="status" aria-atomic="true">
        <div v-for="(line, i) in lines" :key="i" class="receipt-line" :class="{ 'receipt-hint': i }">
          <span v-for="(part, index) in line" :key="index" class="receipt-part">{{ part }}</span>
          <slot v-if="i === 0" name="suffix" />
        </div>
      </div>
      <div v-if="value.action || value.details" class="receipt-actions">
        <BButton
          v-if="value.action"
          class="receipt-next"
          type="text"
          size="small"
          trailing-chevron
          @click="value.action.run"
        >
          {{ value.action.label }}
        </BButton>
        <BButton v-if="value.details" type="text" size="small" :aria-expanded="expanded" @click="expanded = !expanded">
          {{ t(expanded ? 'common.collapse' : 'common.receiptDetails') }}
        </BButton>
      </div>
      <div v-if="expanded && value.details" class="receipt-hint">{{ value.details }}</div>
      <slot />
    </div>
    <BButton type="text" tone="muted" icon-only size="small" :aria-label="t('common.close')" @click="value = null">
      <SvgIcon :src="icon.common.close" size="14" />
    </BButton>
  </div>
</template>

<script lang="ts">
  export interface Receipt {
    text: string;
    hint?: string;
    details?: string;
    tone?: 'success' | 'warning' | 'info';
    persistent?: boolean;
    /** 结果之后的下一步 */
    action?: { label: string; run: () => void };
  }
</script>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from './BasicComponents/BButton.vue';
  import SvgIcon from './SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = withDefaults(defineProps<{ autoCloseMs?: number }>(), { autoCloseMs: 12000 });
  const value = defineModel<Receipt | null>({ required: true });
  const { t } = useI18n();
  const expanded = ref(false);
  const lines = computed(() =>
    [value.value?.text, value.value?.hint].flatMap((line) => (line ? [line.split(' · ')] : [])),
  );
  const hovered = ref(false);
  const focused = ref(false);
  watch(value, () => {
    expanded.value = false;
    if (!value.value) {
      hovered.value = false;
      focused.value = false;
    }
  });
  watch(
    [value, expanded, hovered, focused],
    ([receipt, open, hover, focus], _, cleanup) => {
      if (!receipt || receipt.persistent || receipt.tone === 'warning' || open || hover || focus) return;
      const timer = setTimeout(() => {
        value.value = null;
      }, props.autoCloseMs);
      cleanup(() => clearTimeout(timer));
    },
    { immediate: true },
  );
</script>

<style scoped>
  .inline-receipt {
    display: flex;
    align-items: flex-start;
    flex: none;
    gap: var(--ui-space-8, 8px);
    padding-block: var(--ui-space-6, 6px);
    min-width: 0;
    max-width: 100%;
    box-sizing: border-box;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    text-align: start;
    line-height: 1.65;
    white-space: normal;
  }
  .receipt-icon {
    flex: none;
    margin-top: var(--ui-space-6, 6px);
  }
  .receipt-copy {
    min-width: 0;
    flex: 1;
    padding-top: var(--ui-space-4, 4px);
    overflow-wrap: anywhere;
  }
  .receipt-line {
    display: flex;
    flex-wrap: wrap;
    column-gap: var(--ui-space-12, 12px);
  }
  .inline-receipt.with-suffix,
  .with-suffix .receipt-line:first-child {
    align-items: center;
  }
  .with-suffix .receipt-icon {
    margin-top: 0;
  }
  .with-suffix .receipt-copy {
    padding-top: 0;
  }
  .with-suffix .receipt-line:first-child {
    gap: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
  }
  .receipt-part {
    max-width: 100%;
    flex: none;
  }
  .receipt-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
  }
  /* 抵消文字按钮的内边距，与上方结果左对齐 */
  .receipt-next {
    margin-inline-start: calc(var(--ui-space-4, 4px) * -1);
  }
  .receipt-hint {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
</style>
