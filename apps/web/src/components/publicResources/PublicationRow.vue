<template>
  <div
    v-range-select="{ controller: selecting ? range : undefined, key: rowKey }"
    class="publication-row"
    :class="{
      'is-current': current,
      'is-selected': selecting && checked,
      'is-unavailable': selecting && !selectable,
      'has-trailing': $slots.trailing,
    }"
  >
    <!-- 整行都能点；勾选框与类型图标占用同一位置，切换批量时行内不位移。 -->
    <BButton
      class="publication-row__main"
      :disabled="disabled || (selecting && !selectable)"
      :tabindex="selecting ? -1 : undefined"
      :aria-current="current || undefined"
      data-range-select
      @click="emit('activate', $event)"
    >
      <span class="publication-row__copy">
        <strong>{{ title }}</strong>
        <small><slot /></small>
      </span>
    </BButton>
    <span class="publication-row__mark" :class="[selecting ? 'is-check' : 'is-' + kind]">
      <BCheckbox
        v-if="selecting"
        controlled
        :checked="checked"
        :disabled="disabled || !selectable"
        :aria-label="t('publicResources.batch.selectResource', { title })"
        @change="emit('activate')"
      />
      <SvgIcon v-else :src="icon.resource[kind]" size="19" aria-hidden="true" />
    </span>
    <span v-if="$slots.trailing" class="publication-row__trailing"><slot name="trailing" /></span>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import type { PublicResourceKind } from '@lightnote/shared/public-resources';
  import type { RangeSelectionController } from '@/composables/useRangeSelection';
  import { vRangeSelect } from '@/directives/rangeSelection';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  withDefaults(
    defineProps<{
      rowKey: string;
      kind: PublicResourceKind;
      title: string;
      current?: boolean;
      selecting?: boolean;
      checked?: boolean;
      selectable?: boolean;
      disabled?: boolean;
      range?: RangeSelectionController;
    }>(),
    { selectable: true },
  );
  const emit = defineEmits<{ activate: [event?: MouseEvent] }>();
  const { t } = useI18n();
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .publication-row {
    position: relative;
    border: 1px solid transparent;
    border-radius: 11px;
  }
  .publication-row.is-selected {
    background: var(--workspace-purple-selected);
  }
  .publication-row.is-current {
    border-color: var(--workspace-purple-text);
  }
  .publication-row.is-unavailable {
    opacity: 0.55;
  }
  .publication-row__main.b_btn {
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: .ui-control(58px) [];
    justify-content: flex-start;
    padding: .ui-space(8px) [] .ui-space(12px) [] .ui-space(8px) [] .ui-space(57px) [];
    border-radius: 10px;
    background: transparent;
    text-align: start;
    white-space: normal;
  }
  .publication-row__mark {
    position: absolute;
    left: .ui-space(11px) [];
    top: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    width: .ui-control(34px) [];
    height: .ui-control(34px) [];
    border-radius: 9px;
    transform: translateY(-50%);
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    pointer-events: none;
  }
  .publication-row__mark.is-note {
    color: var(--workspace-note-text);
    background: var(--workspace-note-selected);
  }
  .publication-row__mark.is-check {
    background: transparent;
    pointer-events: auto;
  }
  .publication-row__copy {
    display: block;
    min-width: 0;
    flex: 1;
  }
  .publication-row__copy strong,
  .publication-row__copy small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .publication-row__copy strong {
    color: var(--text-color);
    font-size: .ui-font(14px) [];
    font-weight: 600;
    line-height: 1.5;
  }
  .publication-row__copy small {
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    line-height: 1.6;
  }
  .publication-row__trailing {
    position: absolute;
    top: 50%;
    right: .ui-space(8px) [];
    transform: translateY(-50%);
  }
  .has-trailing .publication-row__main.b_btn {
    padding-inline-end: .ui-space(52px) [];
  }
  @media (hover: hover) and (pointer: fine) {
    .publication-row:not(.is-selected):hover {
      background: var(--workspace-hover);
    }
    .has-trailing:not(:hover):not(:focus-within) .publication-row__main.b_btn {
      padding-inline-end: .ui-space(12px) [];
    }
    .publication-row__trailing {
      opacity: 0;
    }
    .publication-row:hover .publication-row__trailing,
    .publication-row:focus-within .publication-row__trailing {
      opacity: 1;
    }
  }
  @media (max-width: 767px) {
    .publication-row__main.b_btn {
      min-height: .ui-control(64px) [];
    }
    .publication-row__copy strong {
      font-size: .ui-font(15px) [];
    }
    .is-check :deep(.b-checkbox) {
      min-width: .ui-control(44px) [];
      min-height: .ui-control(44px) [];
      justify-content: center;
    }
  }
</style>
