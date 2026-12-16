<template>
  <div class="filter-container">
    <template v-if="sortOptions">
      <BButton
        class="filter-button filter-button--mobile"
        :class="{ 'filter-button--active': filtered }"
        :aria-label="label"
        :aria-expanded="open"
        icon-only
        @click="open = true"
      >
        <SvgIcon :src="icon.cloudSpace.filter" size="18" />
      </BButton>
      <BDrawer
        :open="open"
        :title="t('cloudSpace.filterFiles')"
        placement="bottom"
        height="auto"
        body-padding="0 16px max(18px, env(safe-area-inset-bottom))"
        show-handle
        @close="open = false"
      >
        <CloudFilterPanel v-if="open" :sort-value="sortValue" :sort-options="sortOptions" @apply="apply" />
      </BDrawer>
    </template>
    <BPopover
      v-else
      v-model:open="open"
      trigger="click"
      placement="bottom-right"
      overlay-class-name="cloud-file-type-filter-popover"
    >
      <BButton
        class="filter-button"
        :class="{ 'filter-button--active': open || filtered }"
        :aria-expanded="open"
        :aria-label="label"
        v-click-log="{ module: '云空间', operation: '切换文件类型筛选' }"
      >
        <SvgIcon :src="icon.cloudSpace.filter" size="15" />
        <span>{{ label }}</span>
        <SvgIcon :src="icon.pagination.chevron" size="10" />
      </BButton>
      <template #content><CloudFilterPanel v-if="open" @apply="apply" /></template>
    </BPopover>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { cloudSpaceStore } from '@/store';
  import icon from '@/config/icon';
  import {
    CLOUD_FILE_CATEGORY_ORDER as categories,
    CLOUD_FILE_CATEGORY_LABEL_KEY as labels,
  } from '@/constants/cloudFileCategory';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import CloudFilterPanel from './CloudFilterPanel.vue';

  defineProps<{ sortValue?: string; sortOptions?: { label: string; value: string }[] }>();
  const emit = defineEmits<{ sort: [value: string] }>();
  const { t } = useI18n();
  const cloud = cloudSpaceStore();
  const open = ref(false);
  const filtered = computed(() => cloud.pendingOnly || cloud.typeCheckValue.length !== categories.length);
  const label = computed(() => {
    const types = cloud.typeCheckValue;
    if (cloud.pendingOnly) {
      const pending = t('inbox.pendingBadge');
      if (types.length === categories.length) return pending;
      const summary =
        types.length === 1 ? t(labels[types[0]]) : t('cloudSpace.filterTypeCount', { count: types.length });
      return pending + ' · ' + summary;
    }
    if (types.length === 1) return t(labels[types[0]]);
    return t('cloudSpace.filterFiles') + (filtered.value ? ' · ' + types.length : '');
  });
  function apply(sort?: string) {
    open.value = false;
    if (sort) emit('sort', sort);
  }
</script>
<style scoped lang="less">
  .filter-container {
    flex: none;
  }
  .filter-button.b_btn {
    display: flex;
    align-items: center;
    height: var(--ui-control-36, 36px);
    padding: 0 var(--ui-space-12, 12px);
    gap: var(--ui-space-7, 7px);
    border: 1px solid transparent;
    border-radius: 10px;
    background: var(--bl-input-noBorder-bg-color);
    color: var(--catalog-color);
    font-size: var(--ui-font-14, 14px);
    &:hover {
      background: var(--primary-btn-h-bg-color);
    }
  }
  .filter-button--mobile.b_btn {
    position: relative;
    width: var(--ui-control-40, 40px);
    min-width: 0;
    height: var(--ui-control-44, 44px);
    padding: 0;
    background: transparent;
  }
  .filter-button--mobile.filter-button--active::after {
    content: '';
    position: absolute;
    top: var(--ui-space-5, 5px);
    right: var(--ui-space-5, 5px);
    width: var(--ui-space-6, 6px);
    height: var(--ui-space-6, 6px);
    background: var(--workspace-purple-text);
    border-radius: 50%;
  }
  .filter-button--active.b_btn {
    color: var(--workspace-purple-text);
    border-color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
</style>
