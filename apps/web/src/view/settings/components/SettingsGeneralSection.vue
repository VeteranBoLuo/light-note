<template>
  <div class="settings-section-stack" id="set-general">
    <SettingsSectionCard v-if="!isGuestUser()" :title="t('settings.home.workbench')">
      <SettingsPreferenceField
        pref-key="dailyReviewEnabled"
        :label="t('growth.dailyReviewTitle')"
        :description="t('settings.dailyReviewDesc')"
        kind="switch"
        :default-value="true"
        :disabled="Boolean(user.adminContext)"
      />
      <SettingsDailyBriefFields v-if="!user.adminContext" />
    </SettingsSectionCard>
    <SettingsSectionCard :title="t('settingsRefine.opening')" :description="t('settingsRefine.openingDesc')">
      <SettingsPreferenceField
        pref-key="homePage"
        :label="t('settings.defaultHome')"
        :description="t('settings.defaultHomeDesc')"
        kind="select"
        default-value="workbench"
        :options="homeOpts"
        v-if="!bookmark.isMobile && !isGuestUser()"
        :selected-value="selectedHomePage" />
      <SettingsPreferenceField
        pref-key="openBookmarkIn"
        :label="t('settings.bookmarkOpen')"
        :description="t('settings.bookmarkOpenDesc')"
        kind="choice"
        default-value="newTab"
        :options="bookmarkOpenOpts" />
      <SettingsPreferenceField
        pref-key="noteDirectEdit"
        :label="t('settings.noteDirectEdit')"
        :description="t('settings.noteDirectEditDesc')"
        kind="switch"
        :default-value="false"
        v-if="!bookmark.isMobile" />
      <SettingsPreferenceField
        pref-key="noteParentOpenMode"
        :label="t('settings.noteParentOpenMode')"
        :description="t('settings.noteParentOpenModeDesc')"
        kind="choice"
        default-value="children"
        :options="noteParentOpenOpts"
        v-if="!bookmark.isMobile"
        :selected-value="selectedNoteParentOpenMode" />
      <SettingsPreferenceField
        pref-key="noteCreatePosition"
        :label="t('settings.noteCreatePosition')"
        :description="t('settings.noteCreatePositionDesc')"
        kind="choice"
        default-value="bottom"
        :selected-value="user.preferences.noteCreatePosition === 'top' ? 'top' : 'bottom'"
        :options="noteCreatePositionOpts"
        v-if="!isGuestUser()"
        :disabled="Boolean(user.adminContext)" /></SettingsSectionCard
    ><SettingsSectionCard :title="t('settingsRefine.views')" :description="t('settingsRefine.viewsDesc')"
      ><SettingsPreferenceField
        pref-key="todoView"
        :label="t('settings.todoView')"
        :description="t('settings.todoViewDesc')"
        kind="select"
        default-value="list"
        :options="todoViewOpts" />
      <SettingsPreferenceField
        id="todo-subitems-preference"
        pref-key="todoSubitemsExpanded"
        :label="t('settings.todoSubitemsExpanded')"
        :description="t('settings.todoSubitemsExpandedDesc')"
        kind="switch"
        :default-value="false"
        :disabled="Boolean(user.adminContext)" />
      <SettingsPreferenceField
        pref-key="noteViewMode"
        :label="t('settings.noteView')"
        :description="t('settings.noteViewDesc')"
        kind="choice"
        default-value="card"
        :options="viewOpts" />
      <SettingsPreferenceField
        pref-key="resourceView"
        :label="t('settings.resourceView')"
        :description="t('settings.resourceViewDesc')"
        kind="choice"
        default-value="card"
        :options="resourceViewOpts"
        v-if="!bookmark.isMobile" />
      <SettingsPreferenceField
        pref-key="resourceSort"
        :label="t('settings.resourceSort')"
        :description="t('settings.resourceSortDesc')"
        kind="select"
        default-value="relevance"
        :options="resourceSortOpts" />
      <SettingsPreferenceField
        pref-key="tagView"
        :label="t('settings.tagView')"
        :description="t('settings.tagViewDesc')"
        kind="choice"
        default-value="card"
        :options="tagViewOpts"
        v-if="!bookmark.isMobile" />
      <SettingsPreferenceField
        pref-key="bookmarkIncludeDescendants"
        :label="t('bookmarkHierarchy.scopeLabel')"
        :description="t('bookmarkHierarchy.scopeDesktopTreeHint')"
        kind="switch"
        :default-value="false"
        :disabled="Boolean(user.adminContext)" />
      <SettingsPreferenceField
        pref-key="cloudView"
        :label="t('settings.cloudView')"
        :description="t('settings.cloudViewDesc')"
        kind="choice"
        default-value="card"
        :options="cloudViewOpts" />
      <SettingsFieldRow :label="t('cloudSpace.scopeLabel')">
        <CloudFileScopeControl
          :all-files="false"
          :counts="null"
          :include-descendants="cloudScope.includeDescendants.value"
          :local-only="cloudScope.localOnly.value"
          :disabled="cloudScope.loading.value || cloudScope.saving.value || Boolean(user.adminContext)"
          :error="cloudScope.error.value"
          @change="cloudScope.save"
          @retry="cloudScope.retry" />
      </SettingsFieldRow>
      <SettingsPreferenceField
        pref-key="hideEmptyTags"
        :label="t('settings.hideEmptyTags')"
        :description="t('settings.hideEmptyTagsDesc')"
        kind="switch"
        :default-value="false" /></SettingsSectionCard
    ><SettingsSectionCard
      v-if="!bookmark.isMobile"
      :title="t('settingsRefine.install')"
      :description="t('settings.installDesc')"
      id="set-install"
    >
      <div class="fields"
        ><div v-if="!isAndroidApp" class="field"
          ><div class="field-head"
            ><span class="field-label">{{ t('settings.installTitle') }}</span
            ><span class="field-desc">{{ pwaStateLabel }} · {{ t('settings.installStateDesc') }}</span></div
          ><BButton type="primary" :disabled="isStandalone" @click="openGuide('settings')">{{
            isStandalone ? t('pwa.installed') : t('pwa.install')
          }}</BButton></div
        >
        <div v-for="item in shortcutItems" :key="item.id" class="field shortcut-field">
          <div class="field-head">
            <span class="field-label">{{ item.title }}</span>
            <span class="field-desc">{{ item.description }}</span>
          </div>
          <div class="shortcut-keys" :aria-label="`${item.title}: ${item.label}`">
            <template v-for="(key, index) in item.keys" :key="`${item.id}-${key}-${index}`">
              <span v-if="index" class="shortcut-plus" aria-hidden="true">+</span>
              <kbd class="shortcut-key">{{ key }}</kbd>
            </template>
          </div>
        </div>
      </div></SettingsSectionCard
    >
  </div>
</template>
<script setup lang="ts">
  import { computed, onMounted } from 'vue';
  import CloudFileScopeControl from '@/components/cloudSpace/CloudFileScopeControl.vue';
  import SettingsFieldRow from './SettingsFieldRow.vue';
  import { useCloudFileScope } from '@/composables/useCloudFileScope';
  import { useI18n } from 'vue-i18n';
  import { bookmarkStore, useUserStore } from '@/store';
  import { isGuestUser } from '@/utils/savePreference';
  import { getHomePagePreference, getMobileHomePreference, DEFAULT_NOTE_PARENT_OPEN_MODE } from '@/utils/preferences';
  import { isLightNoteAndroidApp } from '@/utils/androidBridge';
  import { getGlobalShortcutKeys, getGlobalShortcutLabel } from '@/config/keyboardShortcuts';
  import { usePwaInstall } from '@/composables/usePwaInstall';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SettingsSectionCard from './SettingsSectionCard.vue';
  import SettingsPreferenceField from './SettingsPreferenceField.vue';
  import SettingsDailyBriefFields from './SettingsDailyBriefFields.vue';
  const { t } = useI18n();
  const cloudScope = useCloudFileScope();
  onMounted(cloudScope.load);
  const user = useUserStore(),
    bookmark = bookmarkStore();
  const isAndroidApp = isLightNoteAndroidApp();
  const { installState, isStandalone, openGuide } = usePwaInstall();
  const selectedHomePage = computed(() =>
    bookmark.isMobile ? getMobileHomePreference(user.preferences) : getHomePagePreference(user.preferences),
  );
  const selectedNoteParentOpenMode = computed(
    () => user.preferences.noteParentOpenMode || DEFAULT_NOTE_PARENT_OPEN_MODE,
  );

  const pwaStateLabel = computed(() =>
    installState.value === 'installed'
      ? t('pwa.installed')
      : installState.value === 'prompt-ready'
        ? t('pwa.directAvailable')
        : t('pwa.manualAvailable'),
  );

  const shortcutItems = computed(() => [
    {
      id: 'globalSearch',
      title: t('settings.shortcutSearch'),
      description: t('settings.shortcutSearchDesc'),
      keys: getGlobalShortcutKeys('globalSearch'),
      label: getGlobalShortcutLabel('globalSearch'),
    },
  ]);

  const homeOpts = computed(() => {
    const options = [
      { v: 'workbench', label: bookmark.isMobile ? t('settings.home.today') : t('settings.home.workbench') },
      { v: 'resourceCenter', label: t('settings.home.resourceCenter') },
      { v: 'bookmark', label: t('settings.home.bookmark') },
      { v: 'noteLibrary', label: t('settings.home.noteLibrary') },
      { v: 'cloudSpace', label: t('settings.home.cloudSpace') },
    ];
    // 资源中心在移动端是二级页面，不能作为默认首页
    return bookmark.isMobile ? options.filter((option) => option.v !== 'resourceCenter') : options;
  });
  const bookmarkOpenOpts = computed(() => [
    { v: 'newTab', label: t('settings.bookmarkOpenNew') },
    { v: 'current', label: t('settings.bookmarkOpenCurrent') },
  ]);
  const todoViewOpts = computed(() => [
    { v: 'list', label: t('inbox.todoViewList') },
    { v: 'agenda', label: t('inbox.todoViewAgenda') },
    { v: 'calendar', label: t('inbox.todoViewCalendar') },
    { v: 'matrix', label: t('inbox.todoViewMatrix') },
  ]);
  const viewOpts = computed(() => [
    { v: 'card', label: t('settings.cardView') },
    { v: 'list', label: t('settings.listView') },
  ]);
  const noteParentOpenOpts = computed(() => [
    { v: 'children', label: t('settings.noteParentOpenChildren') },
    { v: 'preview', label: t('settings.noteParentOpenPreview') },
  ]);
  const noteCreatePositionOpts = computed(() => [
    { v: 'top', label: t('settings.noteCreatePositionTop') },
    { v: 'bottom', label: t('settings.noteCreatePositionBottom') },
  ]);
  const resourceViewOpts = computed(() => [
    { v: 'card', label: t('resourceCenter.view.card') },
    { v: 'list', label: t('resourceCenter.view.list') },
  ]);
  const tagViewOpts = computed(() => [
    { v: 'card', label: t('tagGraph.viewMode.card') },
    { v: 'graph', label: t('tagGraph.viewMode.graph') },
  ]);
  const cloudViewOpts = computed(() => [
    { v: 'card', label: t('settings.cardView') },
    { v: 'table', label: t('settings.tableView') },
  ]);
  const resourceSortOpts = computed(() => [
    { v: 'relevance', label: t('resourceCenter.sort.relevance') },
    { v: 'updated', label: t('resourceCenter.sort.updated') },
    { v: 'name', label: t('resourceCenter.sort.name') },
  ]);
</script>
