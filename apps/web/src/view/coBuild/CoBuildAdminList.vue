<template>
  <div class="co-build-admin" :class="{ 'is-mobile': bookmark.isMobile }">
    <div v-if="!bookmark.isMobile" class="co-build-admin__head">
      <BButton type="ghost" icon-only class="co-build-admin__back" :aria-label="t('common.back')" @click="emit('back')">
        <SvgIcon :src="icon.arrow_left" size="18" />
      </BButton>
      <h2>{{ t('coBuild.allRequests') }}</h2>
      <CoBuildSearch
        v-model="browsing.adminKeyword"
        class="co-build-admin__search"
        :label="t('coBuild.searchPlaceholder')"
      />
    </div>
    <CoBuildSearch
      v-else-if="browsing.adminFinding"
      v-model="browsing.adminKeyword"
      height="42px"
      focus-on-mount
      :label="t('coBuild.searchPlaceholder')"
    />
    <BTabs
      class="co-build-admin__tabs"
      variant="line"
      :active-tab="browsing.adminGroup"
      :options="tabs"
      @change="changeGroup"
    />
    <RouterLink v-for="item in list.items" :key="item.id" class="co-build-admin__row" :to="`/co-build/${item.id}`">
      <CoBuildStatus :status="requestStatus(item)" />
      <span class="co-build-admin__title">{{ item.title }}</span>
      <span class="co-build-admin__info">
        <template v-if="item.moderationStatus !== 'pending_review'"
          >{{ t('coBuild.supporters', { count: item.voteCount }, item.voteCount) }} ·
        </template>
        {{ publicResourceDay(item.updateTime, locale) }}
      </span>
    </RouterLink>
    <p v-if="list.loaded && !list.items.length && !list.failed" class="co-build-admin__empty">
      {{ t(browsing.adminKeyword.trim() ? 'coBuild.searchNoMatch' : 'coBuild.admin.groupEmpty') }}
    </p>
    <CoBuildListTail :list="list" @more="lists.admin.load(true)" @retry="lists.admin.retry" />
  </div>
</template>

<script setup lang="ts">
  import { computed, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { RouterLink } from 'vue-router';
  import type { FeatureAdminGroup } from '@/api/featureRequestApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import CoBuildListTail from './CoBuildListTail.vue';
  import CoBuildSearch from './CoBuildSearch.vue';
  import CoBuildStatus from './CoBuildStatus.vue';
  import { requestStatus } from './coBuildData';
  import { useCoBuildLists } from './useCoBuildLists';

  const emit = defineEmits<{ back: [] }>();
  const { t, locale } = useI18n();
  const bookmark = bookmarkStore();
  const lists = useCoBuildLists();
  const { browsing, adminCounts } = lists;
  const list = lists.admin.state;
  const tabs = computed(() => [
    { key: 'pending', label: `${t('coBuild.admin.groupPending')} ${adminCounts.pending}` },
    { key: 'public', label: `${t('coBuild.admin.groupPublic')} ${adminCounts.public}` },
    { key: 'closed', label: `${t('coBuild.admin.groupClosed')} ${adminCounts.closed}` },
  ]);

  function changeGroup(group: string) {
    browsing.adminGroup = group as FeatureAdminGroup;
    lists.admin.reset();
    void lists.admin.load();
  }
  watch(
    () => browsing.adminKeyword,
    (keyword, _previous, onCleanup) => {
      const timer = window.setTimeout(() => void lists.admin.load(), keyword.trim() ? 300 : 0);
      onCleanup(() => window.clearTimeout(timer));
    },
  );
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-admin__head {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    min-height: var(--ui-layout-34, 34px);

    h2 {
      margin: 0;
      font-size: var(--ui-font-17, 17px);
      font-weight: var(--scene-strong);
      line-height: 1.5;
    }
  }
  .co-build-admin__back.b_btn {
    margin-left: calc(0px - var(--ui-space-8, 8px));
    color: var(--workspace-muted);
  }
  .co-build-admin__search {
    width: var(--ui-layout-196, 196px);
    margin-left: auto;
  }
  .co-build-admin__tabs {
    margin: var(--ui-space-10, 10px) 0 0;
    border-color: var(--workspace-divider);

    :deep(.tab) {
      font-variant-numeric: tabular-nums;
    }
    :deep(.tab.is-active) {
      color: var(--workspace-purple-text);
      font-weight: var(--scene-strong);
    }
  }
  .co-build-admin__row {
    .co-build-row-hover(1px calc(0px - var(--ui-space-12, 12px)), 10px);
    display: grid;
    grid-template-columns: var(--ui-layout-86, 86px) minmax(0, 1fr) auto;
    align-items: center;
    gap: 0 var(--ui-space-14, 14px);
    min-height: var(--ui-layout-50, 50px);
    color: var(--workspace-text);
    text-decoration: none;
  }
  .co-build-admin__row + .co-build-admin__row {
    border-top: 1px solid var(--workspace-divider);
  }
  .co-build-admin__row:focus-visible {
    outline: none;

    &::before {
      .co-build-focus-ring();
      opacity: 1;
    }
  }
  .co-build-admin__title {
    overflow: hidden;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .co-build-admin__info {
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }
  .co-build-admin__empty {
    margin: var(--ui-space-14, 14px) 0 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
  }

  .co-build-admin.is-mobile {
    .co-build-admin__tabs {
      gap: var(--ui-space-20, 20px);
      overflow-x: auto;
      scrollbar-width: none;

      :deep(.tab) {
        min-height: var(--ui-control-44, 44px);
        box-sizing: border-box;
      }
    }
    .co-build-admin__row {
      grid-template-columns: var(--ui-layout-74, 74px) minmax(0, 1fr);
      align-items: start;
      gap: var(--ui-space-2, 2px) var(--ui-space-14, 14px);
      padding: var(--ui-space-11, 11px) 0;
      line-height: var(--ui-layout-22, 22px);
    }
    .co-build-status {
      line-height: inherit;
    }
    .co-build-admin__title {
      overflow-wrap: anywhere;
      white-space: normal;
    }
    .co-build-admin__info {
      grid-column: 2;
      line-height: 1.6;
    }
  }
</style>
