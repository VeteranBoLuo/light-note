<template>
  <div class="settings-section-stack settings-columns" id="set-notification">
    <div class="settings-lane">
      <SettingsSectionCard :title="t('settingsRefine.channels')">
        <SettingsPreferenceField
          pref-key="notificationsInApp"
          :label="t('settings.notificationsInApp')"
          :description="t('settings.notificationsInAppDesc')"
          kind="switch"
          :default-value="true"
        />
        <SettingsFieldRow
          v-if="isGuestUser()"
          data-pref="notificationsEmail"
          :label="t('settings.notificationsEmail')"
          :description="t('settingsRefine.emailGuest')"
        >
          <BButton type="text" @click="bookmark.openAuthModal('登录', 'preview_guide', route.fullPath)">
            {{ t('auth.login') }}
          </BButton>
        </SettingsFieldRow>
        <SettingsPreferenceField
          v-else
          pref-key="notificationsEmail"
          :label="t('settings.notificationsEmail')"
          :description="t('settings.notificationsEmailDesc')"
          kind="switch"
          :default-value="true"
        />
        <NativeNotificationStatus />
      </SettingsSectionCard>
      <SettingsSectionCard v-if="desktop && !bookmark.isMobileDevice" class="settings-push-card">
        <BrowserPushSettings><BrowserPushQuietHoursSettings /></BrowserPushSettings>
      </SettingsSectionCard>
      <SettingsSectionCard v-if="!isGuestUser()">
        <CommunityChatNotificationSettingsPanel class="settings-chat-panel" compact />
      </SettingsSectionCard>
    </div>
    <div class="settings-lane">
      <SettingsSectionCard :title="t('settingsRefine.types')">
        <div class="settings-notification-grid">
          <SettingsPreferenceField
            v-for="key in types"
            :key="key"
            :pref-key="key"
            :label="t(`settings.${key}`)"
            :description="t(`settings.${key}Desc`)"
            kind="switch"
            :default-value="true"
          />
        </div>
      </SettingsSectionCard>
      <SettingsSectionCard
        v-if="manorVisible"
        id="set-manor"
        :title="t('settings.manorTitle')"
        :description="t('settings.manorDescription')"
      >
        <ManorReminderPreferences />
      </SettingsSectionCard>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { notificationTypes } from '../settingsRegistry';
  import { computed } from 'vue';
  import NativeNotificationStatus from '@/components/notification/NativeNotificationStatus.vue';
  import { useRoute } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import { bookmarkStore, useUserStore } from '@/store';
  import { useGrowth } from '@/composables/useGrowth';
  import { canOpenManor } from '@/utils/manorAccess';
  import { isGuestUser } from '@/utils/savePreference';
  import ManorReminderPreferences from '@/components/manor/ManorReminderPreferences.vue';
  import { useBrowserPushDesktop } from '@/utils/browserPushPlatform';
  import BrowserPushSettings from '@/components/notification/BrowserPushSettings.vue';
  import BrowserPushQuietHoursSettings from '@/components/notification/BrowserPushQuietHoursSettings.vue';
  import CommunityChatNotificationSettingsPanel from '@/components/communityChat/CommunityChatNotificationSettingsPanel.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SettingsFieldRow from './SettingsFieldRow.vue';
  import SettingsSectionCard from './SettingsSectionCard.vue';
  import SettingsPreferenceField from './SettingsPreferenceField.vue';
  const { t } = useI18n();
  const route = useRoute();
  const user = useUserStore();
  const { growth } = useGrowth();
  const manorVisible = computed(() => !isGuestUser() && canOpenManor(growth.value, user.adminContext));
  const desktop = useBrowserPushDesktop(),
    bookmark = bookmarkStore();
  const types = computed(() => notificationTypes(isGuestUser()));
</script>
<style scoped lang="less">
  #set-notification :deep(.settings-field-row) {
    padding: var(--ui-space-8, 8px) 0;
    min-height: var(--ui-layout-52, 52px);
    border-bottom: 0;
  }
  #set-notification :deep(.browser-push-status) {
    background: var(--settings-rail);
    border-radius: 12px;
    padding: var(--ui-space-14, 14px);
  }
  #set-notification :deep(.push-facts) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    overflow-wrap: anywhere;
    gap: var(--ui-space-8, 8px);
    > div + div {
      padding-left: var(--ui-space-10, 10px);
    }
  }
  .settings-chat-panel {
    container: chat-alerts / inline-size;
    padding: 0 0 var(--ui-space-14, 14px);
  }
  .settings-chat-panel :deep(.community-notification-settings__rail) {
    margin-top: var(--ui-space-16, 16px);
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .settings-chat-panel :deep(.community-notification-settings__option) {
    gap: var(--ui-space-4, 4px);
    padding-inline: var(--ui-space-4, 4px);
    line-height: 1.4;
    text-wrap: balance;
    font-size: var(--ui-font-12, 12px);
  }
  .settings-chat-panel :deep(.community-notification-settings__option.is-current) {
    color: var(--workspace-purple-text);
  }
  .settings-chat-panel :deep(.community-notification-settings__head-copy > span) {
    font-size: var(--ui-font-12, 12px);
  }
  // 以设置栏的实际宽度为准。优先放下完整选项，较短的选项平分剩余空间。
  @container chat-alerts (min-width: 31em) {
    .settings-chat-panel:lang(zh) :deep(.community-notification-settings__rail) {
      column-gap: var(--ui-space-4, 4px);
      grid-template-columns: repeat(4, minmax(max-content, 1fr));
    }
  }
  @container chat-alerts (max-width: 28em) {
    .settings-chat-panel:lang(en) :deep(.community-notification-settings__rail) {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 767px) {
    #set-notification .settings-chat-panel :deep(.community-notification-settings__option) {
      min-height: var(--ui-control-44, 44px);
    }
  }
  .settings-chat-panel :deep(.community-notification-settings__compact-results) {
    display: grid;
    font-size: var(--ui-font-12, 12px);
    gap: var(--ui-space-7, 7px);
  }
  .settings-chat-panel.community-notification-settings {
    border: 0;
    padding: 0;
    background: transparent;
  }
</style>
