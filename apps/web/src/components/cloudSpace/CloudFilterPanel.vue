<template>
  <div class="filter-menu" :class="{ 'filter-menu--mobile': sortOptions }">
    <div class="filter-body">
      <BSelect
        v-if="sortOptions"
        class="filter-sort"
        variant="row"
        :row-label="t('inbox.sortTitle')"
        :aria-label="t('cloudSpace.sort')"
        :value="sort"
        :options="sortOptions"
        @change="(value) => (sort = String(value))"
      />
      <div class="filter-header">
        <strong>{{ t('cloudSpace.fileType') }}</strong>
        <span :class="{ 'has-selection': types.length }" aria-live="polite">
          {{ types.length ? t('cloudSpace.selectedFileTypes', { count: types.length }) : t('cloudSpace.anyFileType') }}
        </span>
      </div>
      <div class="filter-options" role="group" :aria-label="t('cloudSpace.fileType')">
        <BButton
          v-for="type in categories"
          :key="type"
          class="filter-option"
          :aria-pressed="types.includes(type)"
          @click="toggle(type)"
        >
          <SvgIcon :src="icon.cloudSpace.fileIcon[type]" size="22" aria-hidden="true" />
          <span>{{ t(labels[type]) }}</span>
          <SvgIcon v-if="types.includes(type)" :src="icon.filterPanel.check" size="16" aria-hidden="true" />
        </BButton>
      </div>
      <div class="filter-pending">
        {{ t('inbox.pendingFilter') }}
        <BSwitch v-model:checked="pending" :aria-label="t('inbox.pendingFilter')" />
      </div>
    </div>
    <div class="filter-footer">
      <BButton @click="reset">{{ t('cloudSpace.resetFilter') }}</BButton>
      <BButton type="primary" @click="apply">{{ t('cloudSpace.applyFilter') }}</BButton>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import icon from '@/config/icon';
  import { cloudSpaceStore } from '@/store';
  import {
    CLOUD_FILE_CATEGORY_LABEL_KEY as labels,
    CLOUD_FILE_CATEGORY_ORDER as categories,
    type CloudFileCategory,
  } from '@/constants/cloudFileCategory';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';

  const props = defineProps<{ sortValue?: string; sortOptions?: { label: string; value: string }[] }>();
  const emit = defineEmits<{ apply: [sort?: string] }>();
  const cloud = cloudSpaceStore();
  const { t } = useI18n();
  // 只有面板草稿用空选表示不限。查询与批量操作都要求传完整类型列表，空数组会匹配零个文件。
  const types = ref<CloudFileCategory[]>(
    cloud.typeCheckValue.length === categories.length ? [] : [...cloud.typeCheckValue],
  );
  const pending = ref(cloud.pendingOnly);
  const sort = ref(props.sortValue);

  function toggle(type: CloudFileCategory) {
    types.value = types.value.includes(type) ? types.value.filter((item) => item !== type) : [...types.value, type];
  }
  function reset() {
    types.value = [];
    pending.value = false;
    sort.value = props.sortOptions?.[0]?.value;
  }
  function apply() {
    const selected = types.value.length ? types.value : categories;
    if (
      selected.length !== cloud.typeCheckValue.length ||
      selected.some((type) => !cloud.typeCheckValue.includes(type))
    ) {
      cloud.typeCheckValue = [...selected];
    }
    cloud.pendingOnly = pending.value;
    emit('apply', sort.value !== props.sortValue ? sort.value : undefined);
  }
</script>
<style scoped lang="less">
  .filter-menu {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: var(--ui-layout-320, 320px);
    max-height: 76vh;
    padding: var(--ui-space-14, 14px);
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
  }
  .filter-body {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .filter-header,
  .filter-pending {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
  }
  .filter-header {
    margin-bottom: var(--ui-space-12, 12px);
    span {
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
    }
    .has-selection {
      color: var(--workspace-purple-text);
      font-weight: 600;
    }
  }
  .filter-options {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }
  .filter-option.b_btn {
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
    width: 100%;
    height: var(--ui-control-44, 44px);
    padding: 0 var(--ui-space-10, 10px);
    border: 1px solid transparent;
    border-radius: 8px;
    background: var(--bl-input-noBorder-bg-color);
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    font-weight: 500;
    span {
      flex: 1;
      min-width: 0;
      text-align: left;
    }
    &[aria-pressed='true'] {
      border-color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
    }
    &:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: -2px;
    }
    @media (hover: hover) {
      &:hover {
        border-color: var(--workspace-purple-text);
      }
    }
  }
  .filter-pending {
    position: relative;
    border-top: 1px solid var(--surface-divider-color);
    margin-top: var(--ui-space-14, 14px);
    min-height: var(--ui-control-48, 48px);
    .b-switch::before {
      content: '';
      position: absolute;
      inset: 0;
    }
    .b-switch:focus-visible::before {
      outline: 2px solid var(--primary-color);
      outline-offset: -2px;
      border-radius: 8px;
    }
  }
  .filter-footer {
    flex: none;
    display: flex;
    gap: var(--ui-space-10, 10px);
    padding-top: var(--ui-space-4, 4px);
    .b_btn {
      flex: 1;
      height: var(--ui-control-36, 36px);
    }
  }
  .filter-menu--mobile {
    width: 100%;
    padding: 0;
    max-height: calc(100vh - var(--ui-layout-100, 100px) - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    max-height: calc(100dvh - var(--ui-layout-100, 100px) - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    .filter-sort {
      padding-bottom: var(--ui-space-8, 8px);
      margin-bottom: var(--ui-space-14, 14px);
      border-bottom: 1px solid var(--surface-divider-color);
    }
    .filter-footer .b_btn {
      height: var(--ui-control-44, 44px);
    }
  }
</style>
