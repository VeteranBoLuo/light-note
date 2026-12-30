<template>
  <div class="community-settings-panel" :class="{ 'is-sidebar': sidebar }">
    <CommunityChatNotificationSettingsPanel compact :sidebar="sidebar" @saved="$emit('notificationSaved', $event)" />
    <section v-if="enabled" class="community-feed-notifications">
      <h2>
        <SvgIcon v-if="sidebar" :src="icon.settings.notification" size="17" aria-hidden="true" />
        {{ t('community.feed.feedNotifications') }}
      </h2>
      <BLoading class="community-section-loading" :loading="loading && !options" :title="t('community.feed.loading')">
        <template v-if="options">
          <div v-for="field in fields" :key="field.key" class="community-settings-row"
            ><span>{{ t(field.label) }}</span
            ><BSwitch
              class="feed-setting-switch"
              controlled
              :checked="options[field.key]"
              :disabled="busy || loading || error"
              :aria-label="t(field.label)"
              @change="save(field.key, $event)"
          /></div>
        </template>
        <p v-if="error" role="alert"
          >{{ t('community.feed.error') }} <BButton @click="load()">{{ t('community.feed.retry') }}</BButton></p
        >
      </BLoading>
    </section>
    <slot />
  </div>
</template>
<script lang="ts">
  import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  const capabilityEntry = createRecentPageRead<{ feedEnabled: boolean }>();
  const settingsEntry = createRecentPageRead<Record<string, unknown>>(RESOURCE_ENTRY_MAX_AGE_MS);
</script>

<script setup lang="ts">
  import { onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import { feedGet, feedOperation } from '@/api/communityFeedApi';
  import type { CommunityChatNotificationSettings } from '@/api/communityChatApi';
  import CommunityChatNotificationSettingsPanel from '@/components/communityChat/CommunityChatNotificationSettingsPanel.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  defineProps<{ sidebar?: boolean }>();
  const emit = defineEmits<{
    notificationSaved: [settings: CommunityChatNotificationSettings];
    feedRevision: [revision: number];
  }>();
  const { t } = useI18n(),
    user = useUserStore();
  const fields = [
    { key: 'commentNotificationsEnabled', label: 'community.feed.commentNotifications' },
    { key: 'mentionNotificationsEnabled', label: 'community.feed.mentionNotifications' },
    { key: 'likeNotificationsEnabled', label: 'community.feed.likeNotifications' },
  ];
  const enabled = ref(false),
    options = ref<any>(null),
    loading = ref(false),
    busy = ref(false),
    error = ref(false);
  let generation = 0;
  async function load(entry = false) {
    const current = ++generation;
    loading.value = true;
    error.value = false;
    try {
      const key = resourceEntryKey(user);
      const recent = entry ? settingsEntry.peek(key) : undefined;
      if (recent) {
        options.value = recent;
        enabled.value = true;
      }
      const caps = await capabilityEntry.read(key, () => feedGet('feed/capabilities'), !entry);
      if (current !== generation) return;
      enabled.value = caps.feedEnabled;
      if (!caps.feedEnabled) {
        settingsEntry.clear();
        options.value = null;
        return;
      }
      const data = await settingsEntry.read(key, () => feedGet('profiles/options/me'), !entry);
      if (current === generation) options.value = data;
    } catch {
      if (current === generation) {
        enabled.value = true;
        error.value = true;
      }
    } finally {
      if (current === generation) loading.value = false;
    }
  }
  async function save(field: string, value: boolean) {
    if (busy.value || loading.value || error.value || !options.value) return;
    const current = generation;
    busy.value = true;
    try {
      const result = await feedOperation(
        'profiles/options/me',
        { expectedRevision: options.value.revision, [field]: value },
        'put',
      )();
      if (current !== generation) return;
      settingsEntry.clear();
      options.value = { ...options.value, [field]: value, revision: result.revision };
      emit('feedRevision', result.revision);
    } catch {
      if (current === generation) error.value = true;
    } finally {
      if (current === generation) busy.value = false;
    }
  }
  watch(
    () => `${user.id}|${user.role}|${user.adminContext?.id || ''}`,
    () => {
      generation++;
      options.value = null;
      enabled.value = false;
      busy.value = false;
      if (user.id && user.role !== 'visitor' && !user.adminContext) void load(true);
    },
    { immediate: true },
  );
  onBeforeUnmount(() => generation++);
</script>
<style scoped lang="less">
  .community-settings-panel {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-24, 24px);
  }
  .community-feed-notifications {
    padding: var(--ui-space-20, 20px) 0;
    border-top: 1px solid var(--workspace-divider);
  }
  .community-feed-notifications h2 {
    font-size: var(--ui-font-16, 16px);
    margin: 0 0 var(--ui-space-16, 16px);
  }
  .community-settings-row {
    position: relative;
    display: flex;
    min-height: var(--ui-control-44, 44px);
    box-sizing: border-box;
    margin-inline: calc(-1 * var(--ui-space-8, 8px));
    justify-content: space-between;
    align-items: center;
    gap: var(--ui-space-20, 20px);
    padding: var(--ui-space-12, 12px) var(--ui-space-8, 8px);
    font-size: var(--ui-font-14, 14px);
  }
  .feed-setting-switch::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  .community-settings-row:focus-within {
    background: var(--workspace-purple-selected);
  }
  @media (hover: hover) and (pointer: fine) {
    .community-settings-row:hover {
      background: var(--workspace-hover);
    }
  }
  .community-feed-notifications p {
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
  }
  .community-settings-panel.is-sidebar {
    gap: var(--ui-space-16, 16px);
  }
  .is-sidebar .community-feed-notifications {
    padding: var(--ui-space-16, 16px) 0 0;
  }
  .is-sidebar .community-feed-notifications h2 {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin-bottom: var(--ui-space-6, 6px);
    font-size: var(--ui-font-14, 14px);
  }
  .is-sidebar .community-settings-row {
    min-height: var(--ui-control-38, 38px);
    border-radius: var(--ui-space-8, 8px);
    padding-block: var(--ui-space-5, 5px);
    font-size: var(--ui-font-13, 13px);
  }
</style>

<style scoped>
  .community-section-loading {
    height: auto;
    min-height: var(--ui-layout-120, 120px);
  }
  .is-sidebar .community-section-loading {
    min-height: var(--ui-layout-40, 40px);
  }
  .community-section-loading[aria-busy='true'] :deep(.b-loading-content) {
    pointer-events: none;
  }
</style>
