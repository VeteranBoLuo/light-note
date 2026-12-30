<template>
  <div class="trash-finder">
    <BInput
      v-model:value="keyword"
      variant="search"
      class="trash-finder__search"
      clearable
      :placeholder="t('trash.searchPlaceholder')"
      :aria-label="t('trash.searchPlaceholder')"
    >
      <template #prefix><SvgIcon :src="icon.navigation.phone_search" size="16" aria-hidden="true" /></template>
    </BInput>
    <BSelect
      v-if="sortable"
      class="trash-finder__sort"
      variant="compact"
      dropdown-width="content"
      :value="sort"
      :highlighted="sort !== 'recent'"
      :aria-label="t('trash.sort.label')"
      :options="options"
      @update:value="emit('sort', $event as TrashSort)"
    >
      <template #prefix><SvgIcon :src="icon.cloudSpace.sort" size="16" /></template>
    </BSelect>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { TrashSort } from '@/utils/trashPresentation';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  /** 长期保留的账号没有到期时间，不提供排序。 */
  defineProps<{ sort: TrashSort; sortable?: boolean }>();
  const keyword = defineModel<string>('keyword', { required: true });
  const emit = defineEmits<{ sort: [value: TrashSort] }>();
  const { t } = useI18n();
  const options = computed(() =>
    (['recent', 'expiring'] as const).map((value) => ({ value, label: t(`trash.sort.${value}`) })),
  );
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .trash-finder {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    min-width: 0;
  }
  .trash-finder__search {
    flex: 1 1 auto;
    width: .ui-layout(216px) [];
    min-width: 0;
  }
  .trash-finder__sort {
    flex: none;
    width: auto;
  }
</style>
