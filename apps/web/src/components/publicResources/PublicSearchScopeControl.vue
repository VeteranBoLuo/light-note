<template>
  <div
    v-if="scope.eligible && scope.caps.enabled"
    class="public-search-scope"
    :class="{ 'public-search-scope--quick': publicationEntry }"
  >
    <BSwitch :checked="scope.included" controlled :aria-label="t('publicResources.include')" @update:checked="change" />
    <BButton
      v-if="publicationEntry"
      class="public-search-scope__label"
      type="text"
      tabindex="-1"
      :aria-pressed="scope.included"
      @mousedown.prevent
      @click="change(!scope.included)"
    >
      <span>{{ t('publicResources.include') }}</span>
      <small v-if="hint">{{ t('publicResources.quickScopeHint') }}</small>
    </BButton>
    <template v-else>
      <span>{{ t('publicResources.include') }}</span>
      <small v-if="hint">{{ t('publicResources.scopeHint') }}</small>
    </template>
    <slot v-if="!hint" />
    <BButton
      v-if="publicationEntry && scope.caps.submissionsEnabled"
      type="text"
      tone="muted"
      class="public-search-scope__publish"
      @click="emit('publish')"
    >
      {{ t('publicResources.publishMine') }}
      <SvgIcon :src="icon.arrow_right" size="12" aria-hidden="true" />
    </BButton>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { usePublicResourceScope } from '@/store/publicResourceScope';
  withDefaults(defineProps<{ hint?: boolean; publicationEntry?: boolean }>(), { hint: true, publicationEntry: false });
  const emit = defineEmits<{ change: [value: boolean]; publish: [] }>(),
    scope = usePublicResourceScope(),
    { t } = useI18n();
  function change(value: boolean) {
    scope.setIncluded(value, { remember: true });
    emit('change', value);
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .public-search-scope {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    flex-wrap: wrap;
    color: var(--text-color);
    font-size: .ui-font(13px) [];
  }
  .public-search-scope > :first-child {
    flex-shrink: 0;
  }
  .public-search-scope > span {
    white-space: nowrap;
  }
  small {
    font-size: .ui-font(12px) [];
    color: var(--desc-color);
  }
  .public-search-scope__label.b_btn {
    padding: 0;
    gap: .ui-space(8px) [];
    height: auto;
    min-height: .ui-control(32px) [];
    color: var(--text-color);
    font: inherit;
    text-align: left;
  }
  .public-search-scope__publish.b_btn {
    margin-left: auto;
    flex-shrink: 0;
    font-size: .ui-font(12px) [];
    padding-inline: 0;
    gap: .ui-space(2px) [];
  }
  .public-search-scope--quick {
    row-gap: .ui-space(2px) [];
  }
  .public-search-scope--quick > :first-child {
    min-height: .ui-control(32px) [];
  }
  @media (max-width: 767px) {
    .public-search-scope--quick {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      column-gap: .ui-space(6px) [];
      line-height: 1.4;
    }
    .public-search-scope--quick .public-search-scope__label {
      width: 100%;
      min-height: .ui-control(44px) [];
      flex-direction: column;
      align-items: flex-start;
      white-space: normal;
      gap: .ui-space(2px) [];
    }
    .public-search-scope--quick small {
      font-size: .ui-font(11px) [];
    }
    .public-search-scope--quick .public-search-scope__publish {
      grid-column: 3;
      max-width: .ui-layout(100px) [];
      white-space: normal;
      height: auto;
      min-height: .ui-control(36px) [];
      line-height: 1.4;
    }
    .public-search-scope > :first-child {
      min-width: .ui-layout(44px) [];
      min-height: .ui-control(44px) [];
      justify-content: center;
    }
  }
  @media (max-width: 355px) {
    .public-search-scope--quick {
      column-gap: .ui-space(4px) [];
      font-size: .ui-font(12px) [];
    }
    .public-search-scope--quick .public-search-scope__publish {
      font-size: .ui-font(11px) [];
    }
  }
</style>
