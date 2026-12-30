<template>
  <section class="community-notification-settings" :class="{ 'is-compact': compact, 'is-sidebar': sidebar }">
    <div class="community-notification-settings__head">
      <span v-if="compact && !sidebar" class="community-notification-settings__head-icon" aria-hidden="true">
        <SvgIcon :src="icon.settings.notification" size="17" />
      </span>
      <h2 v-if="sidebar" class="community-notification-settings__section-title">
        <SvgIcon :src="icon.ai.conversations" size="17" aria-hidden="true" />
        {{ t('communityChat.history.settingsHeading') }}
      </h2>
      <div v-else class="community-notification-settings__head-copy">
        <strong>{{ t('communityChat.notifications.title') }}</strong>
        <span>
          {{
            isRoot && settings.rootAllMessages
              ? t('communityChat.notifications.rootDescription')
              : compact
                ? t('communityChat.notifications.compactDescription')
                : t('communityChat.notifications.description')
          }}
        </span>
      </div>
      <BSwitch
        :checked="settings.enabled"
        :disabled="loading || saving || Boolean(error)"
        :aria-label="t('communityChat.notifications.masterSwitch')"
        @change="changeEnabled"
      />
    </div>

    <div v-if="loading && !returning" class="community-notification-settings__state" role="status">
      <BLoading inline loading :title="t('communityChat.notifications.loading')" />
    </div>
    <div v-else-if="error" class="community-notification-settings__state is-error" role="status">
      <span>{{ t('communityChat.notifications.loadFailed') }}</span>
      <BButton size="small" @click="loadSettings()">{{ t('communityChat.notifications.retry') }}</BButton>
    </div>
    <template v-else>
      <div
        v-if="(!sidebar || settings.enabled) && isRoot && typeof settings.rootAllMessages === 'boolean'"
        class="community-notification-settings__head community-chat-subscription"
      >
        <div class="community-notification-settings__head-copy">
          <strong>{{ subscriptionLabel }}</strong>
          <span>{{
            t(mobileList ? 'community.feed.subscribeAllChatHint' : 'communityChat.notifications.rootAllMessagesDescription')
          }}</span>
          <span v-if="!settings.enabled || user.preferences.notificationsInApp === false">{{
            t('communityChat.notifications.rootAllMessagesPaused')
          }}</span>
          <span v-if="rootSaveFailed" class="community-notification-settings__root-error" role="alert">{{
            t('communityChat.notifications.rootAllMessagesFailed')
          }}</span>
        </div>
        <BSwitch
          :checked="settings.rootAllMessages"
          :disabled="loading || saving || !settings.enabled"
          :aria-label="subscriptionLabel"
          @change="changeRootAllMessages"
        />
      </div>
      <template v-if="sidebar">
        <template v-if="settings.enabled">
          <div class="community-notification-settings__badge-label">{{ t('community.feed.badgeScope') }}</div>
          <BRadio
            class="community-badge-options"
            vertical
            :value="settings.level"
            :options="badgeOptions"
            :aria-label="t('community.feed.badgeScope')"
            :disabled="loading"
            :aria-busy="saving"
            @update:value="changeLevel"
          />
        </template>
        <p class="community-notification-settings__scope-note" aria-live="polite">{{ sidebarNotice }}</p>
      </template>
      <div
        v-else
        class="community-notification-settings__rail"
        :class="{ 'is-disabled': !settings.enabled || saving }"
        role="radiogroup"
        :aria-label="t('communityChat.notifications.levelLabel')"
      >
        <BButton
          v-for="option in levelOptions"
          :key="option.value"
          class="community-notification-settings__option"
          :class="{ 'is-current': settings.level === option.value }"
          :disabled="loading || !settings.enabled || saving"
          role="radio"
          :aria-checked="settings.level === option.value"
          @click="changeLevel(option.value)"
        >
          <span class="community-notification-settings__dot" aria-hidden="true"></span>
          <span>{{ option.label }}</span>
        </BButton>
      </div>

      <div v-if="!sidebar && compact" class="community-notification-settings__compact-results" aria-live="polite">
        <span class="community-notification-settings__compact-result is-badge">
          <i aria-hidden="true"></i>{{ currentCompactBadgeDescription }}
        </span>
        <span class="community-notification-settings__compact-result" :class="{ 'is-active': settings.enabled }">
          <i aria-hidden="true"></i>{{ currentCompactInAppChannelLabel }}
        </span>
      </div>

      <div v-else-if="!sidebar" class="community-notification-settings__explanation" aria-live="polite">
        <strong>{{ currentExplanationLabel }}</strong>
        <span>{{ currentExplanationDescription }}</span>
      </div>

      <div v-if="!compact" class="community-notification-settings__channels">
        <span :class="{ 'is-active': settings.enabled }">
          <i aria-hidden="true"></i>{{ currentInAppChannelLabel }}
        </span>
      </div>
      <p v-if="!compact" class="community-notification-settings__hint">
        {{
          t(
            isRoot && settings.rootAllMessages
              ? 'communityChat.notifications.rootVisibilityHint'
              : 'communityChat.notifications.visibilityHint',
          )
        }}
      </p>
    </template>
  </section>
</template>

<script lang="ts">
  import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  const settingsEntry = createRecentPageRead<Awaited<ReturnType<typeof getCommunityChatNotificationSettings>>>(RESOURCE_ENTRY_MAX_AGE_MS);
</script>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useUserStore } from '@/store';
  import { useI18n } from 'vue-i18n';
  import {
    getCommunityChatNotificationSettings,
    updateCommunityChatNotificationSettings,
    type CommunityChatNotificationLevel,
    type CommunityChatNotificationSettings,
  } from '@/api/communityChatApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useNotification } from '@/composables/useNotification';
  import icon from '@/config/icon';

  const user = useUserStore();
  const isRoot = computed(() => user.role === 'root' && !user.adminContext);
  const rootSaveFailed = ref(false);
  const props = withDefaults(defineProps<{ compact?: boolean; sidebar?: boolean }>(), { compact: false });
  const emit = defineEmits<{ saved: [settings: CommunityChatNotificationSettings] }>();
  const { t } = useI18n();
  const isMobile = useMobileLayout();
  const mobileList = computed(() => props.sidebar && isMobile.value);
  const subscriptionLabel = computed(() =>
    t(mobileList.value ? 'community.feed.subscribeAllChat' : 'communityChat.notifications.rootAllMessages'),
  );
  const communityUnread = useCommunityChatUnread();
  const { refreshUnread } = useNotification();

  const DEFAULT_SETTINGS: CommunityChatNotificationSettings = {
    enabled: true,
    level: 'mentions',
    defaultEnabled: true,
    replyCountsAsMention: true,
    channels: {
      inApp: { available: true, enabled: true },
      browser: { available: false, enabled: false },
      android: { available: false, enabled: false },
    },
  };
  const settings = ref<CommunityChatNotificationSettings>({ ...DEFAULT_SETTINGS });
  const loading = ref(true);
  const returning = ref(false);
  const saving = ref(false);
  const error = ref(false);
  let loadGeneration = 0;

  const levelOptions = computed(() => [
    {
      value: 'official' as const,
      label: t('communityChat.notifications.levelOfficial'),
      description: t('communityChat.notifications.levelOfficialDescription'),
    },
    {
      value: 'mentions_only' as const,
      label: t('communityChat.notifications.levelMentionsOnly'),
      description: t('communityChat.notifications.levelMentionsOnlyDescription'),
    },
    {
      value: 'mentions' as const,
      label: t('communityChat.notifications.levelMentions'),
      description: t('communityChat.notifications.levelMentionsDescription'),
    },
    {
      value: 'all' as const,
      label: t('communityChat.notifications.levelAll'),
      description: t('communityChat.notifications.levelAllDescription'),
    },
  ]);
  const badgeOptions = computed(() => levelOptions.value.map(({ value, label }) => ({ value, label })));
  const sidebarNotice = computed(() => {
    if (!settings.value.enabled) return t('communityChat.notifications.disabledCompactDescription');
    if (user.preferences?.notificationsInApp === false) return t('community.feed.chatCenterPaused');
    if (isRoot.value && settings.value.rootAllMessages) {
      return t(
        mobileList.value ? 'community.feed.subscribedBadgeHint' : 'communityChat.notifications.rootAllMessagesChannel',
      );
    }
    return t('community.feed.chatCenter_' + settings.value.level);
  });
  const activeLevelIndex = computed(() =>
    Math.max(
      0,
      levelOptions.value.findIndex((item) => item.value === settings.value.level),
    ),
  );
  const currentLevel = computed(
    () => levelOptions.value[activeLevelIndex.value] || levelOptions.value.find((item) => item.value === 'mentions')!,
  );
  const currentLevelLabel = computed(() => currentLevel.value.label);
  const currentLevelDescription = computed(() => currentLevel.value.description);
  const currentExplanationLabel = computed(() =>
    settings.value.enabled ? currentLevelLabel.value : t('communityChat.notifications.disabledLabel'),
  );
  const currentExplanationDescription = computed(() =>
    settings.value.enabled
      ? currentLevelDescription.value
      : t(
          props.compact
            ? 'communityChat.notifications.disabledCompactDescription'
            : 'communityChat.notifications.disabledDescription',
        ),
  );
  const currentCompactBadgeDescription = computed(() =>
    settings.value.enabled
      ? currentLevelDescription.value
      : t('communityChat.notifications.disabledCompactBadgeDescription'),
  );
  const currentCompactInAppChannelLabel = computed(() =>
    t(
      settings.value.enabled
        ? isRoot.value && settings.value.rootAllMessages
          ? 'communityChat.notifications.rootAllMessagesChannel'
          : 'communityChat.notifications.compactInAppChannel'
        : 'communityChat.notifications.compactInAppChannelDisabled',
    ),
  );
  const currentInAppChannelLabel = computed(() =>
    t(
      settings.value.enabled
        ? isRoot.value && settings.value.rootAllMessages
          ? 'communityChat.notifications.rootAllMessagesChannel'
          : 'communityChat.notifications.inAppChannel'
        : 'communityChat.notifications.inAppChannelDisabled',
    ),
  );

  function normalizeSettings(value: Partial<CommunityChatNotificationSettings> | null | undefined) {
    const level: CommunityChatNotificationLevel = ['official', 'mentions_only', 'mentions', 'all'].includes(
      String(value?.level),
    )
      ? (value?.level as CommunityChatNotificationLevel)
      : 'mentions';
    const enabled = value?.enabled === undefined ? true : value.enabled === true;
    return {
      ...DEFAULT_SETTINGS,
      ...value,
      enabled,
      level,
      channels: {
        ...DEFAULT_SETTINGS.channels,
        ...(value?.channels || {}),
        inApp: { available: true, enabled },
        browser: value?.channels?.browser || DEFAULT_SETTINGS.channels.browser,
        android: { available: false, enabled: false },
      },
    } as CommunityChatNotificationSettings;
  }

  async function loadSettings(entry = false) {
    const generation = ++loadGeneration;
    loading.value = true;
    error.value = false;
    try {
      const key = resourceEntryKey(user);
      const recent = entry ? settingsEntry.peek(key) : undefined;
      returning.value = Boolean(recent?.data);
      if (recent?.data) settings.value = normalizeSettings(recent.data as CommunityChatNotificationSettings);
      const response = await settingsEntry.read(key, getCommunityChatNotificationSettings, !entry);
      if (generation !== loadGeneration) return;
      settings.value = normalizeSettings(response.data as CommunityChatNotificationSettings);
    } catch {
      if (generation === loadGeneration) error.value = true;
    } finally {
      if (generation === loadGeneration) loading.value = false;
    }
  }

  async function save(next: { enabled: boolean; level: CommunityChatNotificationLevel; rootAllMessages?: boolean }) {
    if (loading.value || saving.value) return;
    const generation = loadGeneration;
    const previous = settings.value;
    rootSaveFailed.value = false;
    settings.value = normalizeSettings({ ...settings.value, ...next });
    saving.value = true;
    try {
      const response = await updateCommunityChatNotificationSettings(next);
      settingsEntry.clear();
      if (generation !== loadGeneration) return;
      settings.value = normalizeSettings(response.data as CommunityChatNotificationSettings);
      emit('saved', settings.value);
      if (!settings.value.enabled) communityUnread.reset();
      await Promise.allSettled([refreshUnread(), communityUnread.refresh()]);
      if (next.rootAllMessages === undefined) {
        const content = t('communityChat.notifications.saved');
        if (props.sidebar) message.open({ key: 'community-chat-settings', type: 'success', content });
        else message.success(content);
      }
    } catch (saveError: any) {
      if (generation !== loadGeneration) return;
      settings.value = previous;
      rootSaveFailed.value = next.rootAllMessages !== undefined;
      if (!rootSaveFailed.value) message.error(saveError?.message || t('communityChat.notifications.saveFailed'));
    } finally {
      if (generation === loadGeneration) saving.value = false;
    }
  }

  function changeEnabled(enabled: boolean) {
    void save({ enabled, level: settings.value.level });
  }

  function changeLevel(level: CommunityChatNotificationLevel) {
    if (!settings.value.enabled || level === settings.value.level) return;
    void save({ enabled: true, level });
  }

  function changeRootAllMessages(rootAllMessages: boolean) {
    if (!isRoot.value || !settings.value.enabled) return;
    void save({ enabled: settings.value.enabled, level: settings.value.level, rootAllMessages });
  }
  watch(
    () => [user.id, user.role, user.adminContext],
    () => {
      settings.value = { ...DEFAULT_SETTINGS };
      saving.value = false;
      rootSaveFailed.value = false;
      void loadSettings(true);
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    loadGeneration++;
  });
</script>

<style scoped lang="less">
  .community-notification-settings {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    display: grid;
    gap: var(--ui-space-16, 16px);
    color: var(--text-color);
  }

  .community-notification-settings__head {
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-18, 18px);
  }

  .community-notification-settings__head-copy,
  .community-notification-settings__explanation {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-4, 4px);
  }

  .community-notification-settings__head strong,
  .community-notification-settings__explanation strong {
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
  }

  .community-notification-settings__head-copy > span,
  .community-notification-settings__explanation span,
  .community-notification-settings__hint {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.6;
  }

  .community-notification-settings__head-copy > .community-notification-settings__root-error {
    color: var(--danger-color);
  }

  .community-notification-settings__state {
    min-height: var(--ui-layout-112, 112px);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-10, 10px);
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--workspace-panel-bg-color);
  }

  .community-notification-settings__state.is-error {
    flex-direction: column;
    color: var(--danger-color);
    font-size: var(--ui-font-12, 12px);
  }

  .community-notification-settings__rail {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-8, 8px);
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .community-notification-settings__option {
    width: 100%;
    height: auto;
    min-height: var(--ui-layout-42, 42px);
    padding: var(--ui-space-8, 8px) var(--ui-space-7, 7px);
    display: flex;
    justify-content: center;
    gap: var(--ui-space-7, 7px);
    border: 1px solid var(--surface-border-color) !important;
    border-radius: 10px;
    color: var(--desc-color);
    background: var(--card-background) !important;
    font-size: var(--ui-font-11, 11px);
    white-space: normal;
  }

  .community-notification-settings__dot {
    flex-shrink: 0;
    width: var(--ui-space-12, 12px);
    height: var(--ui-space-12, 12px);
    box-sizing: border-box;
    border: 2px solid var(--surface-border-color);
    border-radius: 50%;
    background: var(--card-background);
    transition:
      border-color 0.18s ease,
      background 0.18s ease,
      transform 0.18s ease;
  }

  .community-notification-settings__option.is-current {
    border-color: var(--primary-color) !important;
    color: var(--primary-color);
    background: var(--mobile-selected-bg, var(--workspace-panel-bg-color)) !important;
    font-weight: 700;
  }

  .community-notification-settings__option.is-current .community-notification-settings__dot {
    border-color: var(--primary-color);
    background: var(--primary-color);
    transform: scale(1.08);
  }

  .community-notification-settings__rail.is-disabled {
    opacity: 0.48;
  }

  .community-notification-settings__explanation {
    min-height: var(--ui-layout-58, 58px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    box-sizing: border-box;
    border: 1px solid var(--primary-color);
    border-radius: 12px;
    background: var(--mobile-selected-bg, var(--workspace-panel-bg-color));
  }

  .community-notification-settings__channels {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }

  .community-notification-settings__channels span {
    min-height: var(--ui-layout-26, 26px);
    padding: var(--ui-space-3, 3px) var(--ui-space-9, 9px);
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    border: 1px solid var(--surface-border-color);
    border-radius: 999px;
    color: var(--desc-color);
    background: var(--card-background);
    font-size: var(--ui-font-10, 10px);
  }

  .community-notification-settings__channels span.is-active {
    border-color: var(--success-color);
    color: var(--success-color);
  }

  .community-notification-settings__channels i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
  }

  .community-notification-settings__hint {
    margin: calc(-1 * var(--ui-space-6, 6px)) 0 0;
  }

  .community-notification-settings.is-compact {
    gap: var(--ui-space-11, 11px);
    padding: var(--ui-space-14, 14px);
    border: 1px solid var(--surface-border-color);
    border-radius: 16px;
    background: var(--card-background);
  }

  .is-compact .community-notification-settings__head {
    align-items: flex-start;
    gap: var(--ui-space-10, 10px);
  }

  .community-notification-settings__head-icon {
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    flex: 0 0 var(--ui-layout-32, 32px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--primary-color);
    border-radius: 10px;
    color: var(--primary-color);
    background: var(--mobile-selected-bg, var(--workspace-panel-bg-color));
  }

  .is-compact .community-notification-settings__head-copy {
    flex: 1;
    gap: var(--ui-space-2, 2px);
  }

  .is-compact .community-notification-settings__head-copy > span {
    line-height: 1.45;
  }

  .is-compact .community-notification-settings__rail {
    gap: var(--ui-space-6, 6px);
  }

  .is-compact .community-notification-settings__option {
    min-height: var(--ui-layout-40, 40px);
    padding: var(--ui-space-7, 7px) var(--ui-space-6, 6px);
  }

  .community-notification-settings__compact-results {
    min-width: 0;
    min-height: var(--ui-layout-36, 36px);
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-5, 5px) var(--ui-space-16, 16px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    color: var(--desc-color);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-10, 10px);
    line-height: 1.5;
  }

  .community-notification-settings.is-sidebar {
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    gap: var(--ui-space-8, 8px);
  }

  .community-notification-settings__section-title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin: 0;
    font-size: var(--ui-font-14, 14px);
  }

  .is-sidebar > .community-notification-settings__head:first-child {
    align-items: center;
    min-height: var(--ui-control-28, 28px);
  }

  .community-notification-settings__badge-label {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }

  .community-badge-options {
    gap: var(--ui-space-2, 2px);
    margin-inline: calc(-1 * var(--ui-space-8, 8px));
  }
  .community-badge-options :deep(.b-radio-option.b_btn) {
    min-height: var(--ui-control-34, 34px);
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    align-items: center;
    border: 0;
    border-radius: var(--ui-space-8, 8px);
    color: var(--text-color);
  }
  .community-badge-options :deep(.b-radio-option__indicator) {
    flex-basis: var(--ui-layout-14, 14px);
    width: var(--ui-layout-14, 14px);
    height: var(--ui-layout-14, 14px);
    margin: 0;
  }
  .community-badge-options :deep(.b-radio-option__body strong) {
    font-size: var(--ui-font-13, 13px);
    font-weight: 400;
  }
  .community-badge-options :deep(.b-radio-option.b_btn.is-selected) {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .community-badge-options :deep(.is-selected .b-radio-option__body strong) {
    font-weight: 600;
  }

  .community-notification-settings__scope-note {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.6;
  }

  .community-notification-settings__compact-result {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }

  .community-notification-settings__compact-result.is-badge {
    color: var(--desc-color);
  }

  .community-notification-settings__compact-result.is-active {
    color: var(--success-color);
  }

  .community-notification-settings__compact-result i {
    width: 6px;
    height: 6px;
    flex: 0 0 6px;
    border-radius: 50%;
    background: currentColor;
  }

  .community-notification-settings__compact-result.is-badge i {
    background: var(--primary-color);
  }

  @media (max-width: 767px) {
    .community-notification-settings__rail {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .community-notification-settings__option {
      min-height: 44px;
      font-size: 11px;
    }

    .community-notification-settings__head-copy > span {
      max-width: 260px;
    }

    .community-notification-settings.is-compact:not(.is-sidebar) {
      gap: 9px;
      padding: 11px;
      border-radius: 14px;
    }

    .is-compact .community-notification-settings__head-copy > span {
      max-width: none;
    }

    .is-compact:not(.is-sidebar) .community-notification-settings__option {
      min-height: 42px;
    }

    .community-notification-settings:not(.is-sidebar) .community-notification-settings__compact-results {
      min-height: 34px;
      padding: 7px 9px;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
      gap: 5px;
    }

    .community-notification-settings:not(.is-sidebar) .community-notification-settings__compact-result {
      min-width: 0;
      max-width: 100%;
      white-space: normal;
      overflow-wrap: anywhere;
    }

    .community-badge-options :deep(.b-radio-option.b_btn) {
      min-height: var(--ui-control-44, 44px);
    }
    .is-sidebar > .community-notification-settings__head:first-child {
      min-height: var(--ui-control-44, 44px);
    }
    .is-sidebar .community-notification-settings__head {
      position: relative;
    }
    .is-sidebar .community-notification-settings__head .b-switch::after {
      content: '';
      position: absolute;
      inset-inline: 0;
      top: 0;
      height: var(--ui-control-44, 44px);
    }
    .community-notification-settings__section-title {
      font-size: var(--ui-font-16, 16px);
      font-weight: 600;
    }
    .is-sidebar .community-chat-subscription {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      row-gap: var(--ui-space-4, 4px);
    }
    .is-sidebar .community-chat-subscription .community-notification-settings__head-copy {
      display: contents;
    }
    .is-sidebar .community-chat-subscription .b-switch {
      grid-area: 1 / 2;
    }
    .is-sidebar .community-chat-subscription strong {
      font-size: var(--ui-font-15, 15px);
      font-weight: 500;
    }
    .is-sidebar .community-notification-settings__head-copy > span,
    .community-notification-settings__scope-note {
      grid-column: 1 / -1;
      font-size: var(--ui-font-13, 13px);
      line-height: 1.6;
    }
    .community-notification-settings__badge-label {
      margin-top: var(--ui-space-6, 6px);
      font-size: var(--ui-font-14, 14px);
    }
    .community-badge-options :deep(.b-radio-option__body strong) {
      font-size: var(--ui-font-15, 15px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .community-notification-settings__dot {
      transition: none;
    }
  }
</style>
