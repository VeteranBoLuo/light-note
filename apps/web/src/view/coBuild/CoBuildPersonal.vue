<template>
  <div class="personal" :class="{ 'is-mobile': mobile }">
    <BTabs :options="options" :active-tab="browsing.personalScope" :variant="mobile ? 'line' : 'pill'" @change="change">
      <template #label="{ tab }">
        {{ tab.label }}
        <span v-if="countFor(tab.key) != null" class="count">{{ countFor(tab.key) }}</span>
      </template>
    </BTabs>
    <CoBuildRequestList
      v-model:expanded="browsing.requestsOpen"
      :list="list"
      :limit="mobile ? undefined : 5"
      @more="mine.load(true)"
      @retry="mine.retry"
    />
    <p v-if="list.loaded && !list.failed && !list.items.length" class="empty">
      {{ t(browsing.personalScope === 'mine' ? 'coBuild.myRequestsEmpty' : 'coBuild.supportedEmpty') }}
    </p>
    <RouterLink class="notification" to="/settings?section=notification">
      <SvgIcon :src="icon.settings.notification" size="17" />
      {{ t('coBuild.progressNotifications') }}
      <span :class="{ off: disabled }">{{ t(disabled ? 'coBuild.notifyDisabled' : 'coBuild.notifyEnabled') }}</span>
      <SvgIcon :src="icon.arrow_right" size="15" />
    </RouterLink>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { RouterLink } from 'vue-router';
  import type { PersonalScope } from '@/api/featureRequestApi';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useUserStore } from '@/store';
  import CoBuildRequestList from './CoBuildRequestList.vue';
  import { useCoBuildLists } from './useCoBuildLists';
  defineProps<{ mobile?: boolean }>();
  const emit = defineEmits<{ scope: [scope: PersonalScope] }>();
  const { t } = useI18n();
  const user = useUserStore();
  const { browsing, personalCounts, mine } = useCoBuildLists();
  const list = mine.state;
  const disabled = computed(() => user.preferences?.notifyFeatureRequest === false);
  const countFor = (key?: string) => (key === 'mine' ? personalCounts.mine : personalCounts.supported);
  const options = computed(() => [
    { key: 'mine', label: t('coBuild.submittedTab') },
    { key: 'supported', label: t('coBuild.supportedTab') },
  ]);
  function change(key: string) {
    if (key === 'mine' || key === 'supported') emit('scope', key);
  }
</script>
<style lang="less" scoped>
  @import (reference) './coBuildShared.less';
  .personal :deep(.tab-container.is-pill) {
    background: var(--workspace-hover);
    border: 1px solid var(--workspace-border);
    border-radius: 11px;
    padding: var(--ui-space-3, 3px);
  }
  .personal :deep(.tab-container .tab) {
    flex: 1;
    justify-content: center;
    min-width: 0;
    padding: 0;
    min-height: var(--ui-control-32, 32px);
    font-size: var(--ui-font-14, 14px);
    color: var(--workspace-muted);
    &:focus-visible {
      .co-build-focus-ring();
    }
    &.is-active {
      color: var(--workspace-purple-text);
      font-weight: var(--scene-strong);
    }
  }
  .personal :deep(.is-pill .tab.is-active) {
    background: var(--workspace-content);
    border-color: var(--workspace-border);
    box-shadow: var(--surface-raised-shadow);
  }
  .count {
    font-variant-numeric: tabular-nums;
    font-size: var(--ui-font-13, 13px);
    display: inline-block;
    min-width: 2ch;
    text-align: center;
  }
  .personal :deep(.co-build-requests) {
    margin-top: var(--ui-space-8, 8px);
  }
  .personal :deep(.co-build-request) {
    padding: var(--ui-space-14, 14px) 0;
    border-radius: 0;
    &:hover {
      background: transparent;
      color: var(--workspace-purple-text);
    }
  }
  .personal :deep(.co-build-request__title) {
    font-weight: 500;
  }
  .personal :deep(.co-build-request + .co-build-request) {
    border-top: 1px solid var(--workspace-divider);
  }
  .personal :deep(.co-build-requests__all.b_btn) {
    margin-left: 0;
  }
  .empty {
    margin: var(--ui-space-16, 16px) 0;
    font-size: var(--ui-font-13, 13px);
    color: var(--workspace-muted);
  }
  .notification {
    display: flex;
    gap: var(--ui-space-6, 6px);
    align-items: center;
    margin-top: var(--ui-space-5, 5px);
    padding: var(--ui-space-16, 16px) 0;
    border-top: 1px solid var(--workspace-border);
    font-size: var(--ui-font-13, 13px);
    color: var(--workspace-text);
    text-decoration: none;
    &:focus-visible {
      .co-build-focus-ring();
    }
    span {
      margin-left: auto;
      text-align: right;
    }
    span,
    i,
    svg {
      color: var(--workspace-muted);
    }
    .off {
      color: var(--workspace-purple-text);
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .notification:hover,
    .notification:hover span {
      color: var(--workspace-purple-text);
      text-decoration: none;
    }
  }
  .is-mobile {
    :deep(.tab-container.is-line) {
      gap: 0;
      padding: 0;
      margin: 0 calc(0px - var(--ui-space-16, 16px)) var(--ui-space-2, 2px);
    }
    :deep(.tab-container.is-line .tab) {
      min-height: var(--ui-control-46, 46px);
      font-size: var(--ui-font-15, 15px);
    }
    :deep(.co-build-request__title) {
      font-size: var(--ui-font-15, 15px);
    }
    .notification {
      font-size: var(--ui-font-14, 14px);
    }
  }
</style>
