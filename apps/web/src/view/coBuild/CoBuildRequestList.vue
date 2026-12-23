<template>
  <div class="co-build-requests">
    <RouterLink v-for="item in shownItems" :key="item.id" class="co-build-request" :to="`/co-build/${item.id}`">
      <span class="co-build-request__head">
        <CoBuildStatus :status="requestStatus(item)" />
        <time :datetime="shownTime(item)">{{ publicResourceDay(shownTime(item), locale) }}</time>
      </span>
      <span class="co-build-request__title">{{ item.title }}</span>
    </RouterLink>
    <BButton v-if="collapsed" type="text" class="co-build-requests__all" @click="expanded = true">{{
      t('coBuild.showAll', { count: list.total })
    }}</BButton>
    <CoBuildListTail v-else :list="list" @more="emit('more')" @retry="emit('retry')" />
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { RouterLink } from 'vue-router';
  import type { FeatureRequestItem } from '@/api/featureRequestApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import CoBuildListTail from './CoBuildListTail.vue';
  import CoBuildStatus from './CoBuildStatus.vue';
  import { requestStatus } from './coBuildData';
  import type { CoBuildList } from './useCoBuildLists';

  const props = defineProps<{
    list: CoBuildList<FeatureRequestItem>;
    /** 右栏先显示最近几条，手机整页时不限制。 */
    limit?: number;
  }>();
  const emit = defineEmits<{ more: []; retry: [] }>();
  const { t, locale } = useI18n();
  const expanded = defineModel<boolean>('expanded', { default: false });
  const collapsed = computed(() => Boolean(props.limit) && !expanded.value && props.list.items.length > props.limit!);
  const shownItems = computed(() => (collapsed.value ? props.list.items.slice(0, props.limit) : props.list.items));
  const shownTime = (item: FeatureRequestItem) =>
    (requestStatus(item) === 'released' && item.releasedAt) || item.updateTime;
</script>

<style scoped lang="less">
  .co-build-request {
    display: block;
    padding: var(--ui-space-12, 12px);
    border-radius: 12px;
    color: var(--workspace-text);
    font-weight: 400;
    text-decoration: none;
  }
  .co-build-request:focus-visible {
    outline: 2px solid var(--focus-ring-color, #615ced);
    outline-offset: -2px;
  }
  @media (hover: hover) and (pointer: fine) {
    .co-build-request:hover {
      background: var(--workspace-hover);
    }
  }
  .co-build-request__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    margin-bottom: var(--ui-space-4, 4px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }
  .co-build-request__title {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .co-build-requests__all.b_btn {
    margin-left: var(--ui-space-2, 2px);
    font-size: var(--ui-font-13, 13px);
    font-weight: var(--scene-strong);
  }
</style>
