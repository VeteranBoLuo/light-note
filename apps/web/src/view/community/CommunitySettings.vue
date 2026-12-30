<template>
  <div class="community-settings-page community-surface" v-auto-scrollbar>
    <CommunityLayout>
      <template #navigation><CommunityNavigation active="feed" /></template>
      <section class="settings-content">
        <h1 class="community-page-title">{{ t('community.feed.settings') }}</h1>
        <p v-if="!isMobile" class="settings-description">{{ t('community.settingsScope') }}</p>
        <template v-if="authenticated">
          <CommunitySettingsPanel :sidebar="isMobile" />
          <CommunityBlockedMembers :sidebar="isMobile" />
        </template>
        <p v-else>{{ t('community.preferenceUnavailable') }}</p>
      </section>
    </CommunityLayout>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useUserStore } from '@/store';
  import CommunityLayout from '@/components/community/CommunityLayout.vue';
  import CommunityNavigation from '@/components/community/CommunityNavigation.vue';
  import CommunitySettingsPanel from '@/components/community/CommunitySettingsPanel.vue';
  import CommunityBlockedMembers from '@/components/community/CommunityBlockedMembers.vue';
  const { t } = useI18n();
  const user = useUserStore();
  const isMobile = useMobileLayout();
  const authenticated = computed(() => Boolean(user.id && user.role !== 'visitor' && !user.adminContext));
</script>
<style scoped>
  .community-settings-page {
    width: 100%;
    height: 100%;
    overflow: auto;
  }
  .settings-content {
    max-width: var(--ui-layout-980, 980px);
    margin: 0;
  }
  h1 {
    margin: 0;
    font-size: var(--ui-font-24, 24px);
  }
  .settings-description {
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.7;
    margin: var(--ui-space-12, 12px) 0 var(--ui-space-28, 28px);
  }
  @media (min-width: 768px) {
    .settings-content :deep(.community-notification-settings.is-compact),
    .settings-content :deep(.community-feed-notifications),
    .settings-content :deep(.community-blocked-members) {
      padding: var(--ui-space-24, 24px);
      border: 1px solid var(--workspace-border);
      border-radius: 10px;
      background: var(--workspace-content);
      box-sizing: border-box;
    }
    .settings-content :deep(.community-settings-panel) {
      gap: var(--ui-space-16, 16px);
    }
    .settings-content :deep(.community-blocked-members) {
      margin-top: var(--ui-space-16, 16px);
    }
    .settings-content :deep(.community-notification-settings__head-icon) {
      display: none;
    }
    .settings-content :deep(.community-notification-settings__head strong) {
      font-size: var(--ui-font-16, 16px);
    }
    .settings-content :deep(.community-notification-settings__head-copy > span) {
      font-size: var(--ui-font-13, 13px);
    }
    .settings-content :deep(.community-notification-settings__rail) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--ui-space-10, 10px);
    }
    .settings-content :deep(.community-notification-settings__option) {
      justify-content: flex-start;
      padding: var(--ui-space-14, 14px);
      font-size: var(--ui-font-13, 13px);
      min-height: var(--ui-layout-48, 48px);
      border-radius: 8px;
    }
    .settings-content :deep(.community-notification-settings__compact-results) {
      background: transparent;
      border: 0;
      padding: var(--ui-space-4, 4px) 0;
      display: grid;
      gap: var(--ui-space-6, 6px);
    }
    .settings-content :deep(.community-notification-settings__compact-result) {
      white-space: normal;
      font-size: var(--ui-font-12, 12px);
      overflow: visible;
    }
    .settings-content :deep(.community-settings-row + .community-settings-row) {
      border-top: 1px solid var(--workspace-divider);
    }
    .settings-content :deep(.community-section-loading) {
      min-height: var(--ui-layout-70, 70px);
    }
    .settings-content :deep(.community-blocked-members h2) {
      margin: 0 0 var(--ui-space-16, 16px);
    }
    .settings-content :deep(.community-blocked-members p:not([role='alert'])) {
      text-align: center;
      padding: var(--ui-space-16, 16px) 0;
    }
  }

  @media (max-width: 767px) {
    .settings-content :deep(.community-settings-panel .community-feed-notifications),
    .settings-content :deep(.community-blocked-members) {
      padding: var(--ui-space-12, 12px) 0 0;
    }
    .settings-content :deep(.community-blocked-members) {
      margin-top: var(--ui-space-16, 16px);
    }
    .settings-content :deep(.community-blocked-members h2) {
      margin: 0;
    }
    .settings-content :deep(.community-settings-panel .community-feed-notifications h2),
    .settings-content :deep(.community-blocked-members h2) {
      font-size: var(--ui-font-16, 16px);
      font-weight: 600;
    }
    .settings-content :deep(.community-settings-panel .community-settings-row) {
      min-height: var(--ui-control-46, 46px);
      padding-inline: 0;
      margin-inline: 0;
      font-size: var(--ui-font-15, 15px);
    }
    .settings-content :deep(.blocked-members-toggle.b_btn),
    .settings-content :deep(.blocked-members-summary) {
      min-height: var(--ui-control-44, 44px);
    }
    .settings-content :deep(.blocked-count) {
      font-size: var(--ui-font-14, 14px);
    }
  }
</style>
