<template>
  <BPopover
    v-model:open="open"
    :trigger="trigger"
    overlay-class-name="search-usage-popover"
    @pointerenter="trigger = $event.pointerType === 'mouse' ? 'hover' : 'click'"
  >
    <BButton
      class="search-usage-button"
      type="text"
      :aria-label="t('featureShortcut.searchHelp')"
      :aria-expanded="open"
      :aria-describedby="open ? descriptionId : undefined"
      @focus="onFocus"
      @blur="open = false"
      @click="trigger === 'hover' && (open = true)"
    >
      <SvgIcon :src="icon.drawingNote.help" size="18" aria-hidden="true" />
    </BButton>
    <template #content>
      <SearchUsageExamples :id="descriptionId" role="tooltip" />
    </template>
  </BPopover>
</template>

<script setup lang="ts">
  import { ref, useId } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import SearchUsageExamples from './SearchUsageExamples.vue';

  const { t } = useI18n();
  const descriptionId = useId();
  const open = ref(false);
  const trigger = ref<'hover' | 'click'>('click');
  function onFocus(event: FocusEvent) {
    if ((event.target as HTMLElement).matches(':focus-visible')) open.value = true;
  }
</script>

<style scoped lang="less">
  .search-usage-button.b_btn {
    min-width: 0;
    padding: 0;
    width: var(--ui-control-24, 24px);
    height: var(--ui-control-28, 28px);
    color: var(--desc-color);
  }
</style>
<style>
  .b-popover-panel.search-usage-popover {
    z-index: 2100;
  }
</style>
