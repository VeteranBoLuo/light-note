<template>
  <div id="set-general" class="settings-section-stack settings-columns" :class="{ 'is-guest': isGuestUser() }">
    <div class="settings-lane">
      <SettingsSectionCard class="general-group-1" v-if="!isGuestUser()">
        <template #title>
          <SvgIcon
            :src="icon.userCenter.workbenches"
            size="20"
            style="color: var(--primary-color)"
            aria-hidden="true"
          />
          {{ t('generalFields.startup') }}
        </template>
        <SettingsPreferenceField
          pref-key="homePage"
          :help="t('settings.defaultHomeDesc')"
          :label="t('settings.defaultHome')"
          kind="select"
          default-value="workbench"
          :options="homeOpts"
          v-if="!bookmark.isMobile"
          :selected-value="selectedHomePage"
        />
        <SettingsPreferenceField
          pref-key="dailyReviewEnabled"
          :help="t('settings.dailyReviewDesc')"
          :label="t('growth.dailyReviewTitle')"
          kind="switch"
          :default-value="true"
          :disabled="Boolean(user.adminContext)"
        />
        <!-- 简报设置异步加载，使用稳定容器定位，避免关闭简报后高亮随自动更新行一起消失。 -->
        <div v-if="!user.adminContext" id="set-brief-options">
          <SettingsDailyBriefFields />
        </div>
      </SettingsSectionCard>
      <SettingsSectionCard class="general-group-3">
        <template #title>
          <SvgIcon :src="icon.resource.note" size="20" style="color: var(--resource-note-color)" aria-hidden="true" />
          {{ t('navigation.note') }}
        </template>
        <SettingsPreferenceField
          pref-key="noteViewMode"
          :label="t('generalFields.view')"
          kind="choice"
          default-value="card"
          :options="viewOpts"
        />
        <SettingsPreferenceField
          pref-key="noteDirectEdit"
          :help="t('settings.noteDirectEditDesc')"
          :label="t('settings.noteDirectEdit')"
          kind="switch"
          :default-value="false"
          v-if="!bookmark.isMobile"
        />
        <SettingsPreferenceField
          pref-key="parentNoteClickBehavior"
          :help="t('settings.noteParentOpenModeDesc')"
          :label="t('settings.noteParentOpenMode')"
          kind="select"
          :default-value="DEFAULT_NOTE_PARENT_OPEN_MODE"
          :options="noteParentOpenOpts"
          v-if="!bookmark.isMobile"
          :selected-value="selectedNoteParentOpenMode"
        />
        <SettingsPreferenceField
          pref-key="noteCreatePosition"
          :help="t('settings.noteCreatePositionDesc')"
          :label="t('settings.noteCreatePosition')"
          kind="select"
          default-value="bottom"
          :selected-value="user.preferences.noteCreatePosition === 'top' ? 'top' : 'bottom'"
          :options="noteCreatePositionOpts"
          v-if="!isGuestUser()"
          :disabled="Boolean(user.adminContext)"
        />
      </SettingsSectionCard>
      <SettingsSectionCard class="general-group-5">
        <template #title>
          <SvgIcon
            :src="icon.todoWorkspace.checkSquare"
            size="20"
            style="color: var(--info-color)"
            aria-hidden="true"
          />
          {{ t('navigation.todo') }}
        </template>
        <SettingsPreferenceField
          pref-key="todoView"
          :label="t('generalFields.view')"
          kind="select"
          default-value="list"
          :options="todoViewOpts"
        />
        <SettingsPreferenceField
          id="todo-subitems-preference"
          pref-key="todoSubitemsExpanded"
          :help="t('settings.todoSubitemsExpandedDesc')"
          :label="t('settings.todoSubitemsExpanded')"
          kind="switch"
          :default-value="false"
          :disabled="Boolean(user.adminContext)"
        />
      </SettingsSectionCard>
      <SettingsSectionCard class="general-group-7">
        <template #title>
          <SvgIcon :src="icon.ai.materials" size="20" style="color: var(--primary-color)" aria-hidden="true" />
          {{ t('navigation.resourceCenter') }}
        </template>
        <SettingsPreferenceField
          pref-key="resourceView"
          :label="t('generalFields.view')"
          kind="choice"
          default-value="card"
          :options="resourceViewOpts"
          v-if="!bookmark.isMobile"
        />
        <SettingsPreferenceField
          pref-key="resourceSort"
          :help="t('settings.resourceSortDesc')"
          :label="t('generalFields.sort')"
          kind="select"
          default-value="relevance"
          :options="resourceSortOpts"
        />
      </SettingsSectionCard>
    </div>
    <div class="settings-lane">
      <SettingsSectionCard class="general-group-2">
        <template #title>
          <SvgIcon
            :src="icon.resource.bookmark"
            size="20"
            style="color: var(--resource-bookmark-color)"
            aria-hidden="true"
          />
          {{ t('navigation.bookmark') }}
        </template>
        <SettingsPreferenceField
          pref-key="openBookmarkIn"
          :label="t('generalFields.open')"
          kind="choice"
          default-value="newTab"
          :options="bookmarkOpenOpts"
        />
        <SettingsFieldRow
          id="set-bookmark-scope"
          stacked
          :label="t('generalFields.scope')"
          :help="{ title: t('settingsRefine.bookmarkScope'), text: t('settingsRefine.bookmarkScopeHelp') }"
        >
          <TagScopeControl kind="bookmark" compact :counts="null" />
        </SettingsFieldRow>
        <SettingsPreferenceField
          pref-key="hideEmptyTags"
          :help="t('settings.hideEmptyTagsDesc')"
          :label="t('settings.hideEmptyTags')"
          kind="switch"
          :default-value="false"
        />
        <SettingsPreferenceField
          v-if="bookmark.isMobile"
          pref-key="mobileBookmarkView"
          :label="t('generalFields.view')"
          kind="choice"
          default-value="card"
          :options="viewOpts"
        />
      </SettingsSectionCard>
      <SettingsSectionCard class="general-group-4">
        <template #title>
          <SvgIcon :src="icon.resource.cloud" size="20" style="color: var(--resource-file-color)" aria-hidden="true" />
          {{ t('navigation.cloudSpace') }}
        </template>
        <SettingsPreferenceField
          pref-key="cloudView"
          :label="t('generalFields.view')"
          kind="choice"
          default-value="card"
          :options="cloudViewOpts"
        />
        <SettingsFieldRow
          id="set-file-scope"
          stacked
          :label="t('generalFields.scope')"
          :help="{ title: t('settingsRefine.fileScope'), text: t('settingsRefine.fileScopeHelp') }"
        >
          <CloudFileScopeControl
            compact
            :all-files="false"
            :counts="null"
            :include-descendants="cloudScope.includeDescendants.value"
            :local-only="cloudScope.localOnly.value"
            :disabled="
              cloudScope.loading.value ||
              cloudScope.saving.value ||
              cloudScope.error.value === 'load' ||
              Boolean(user.adminContext)
            "
            :error="cloudScope.error.value"
            @change="cloudScope.save"
            @retry="cloudScope.retry"
          />
        </SettingsFieldRow>
      </SettingsSectionCard>
      <SettingsSectionCard class="general-group-6">
        <template #title>
          <SvgIcon :src="icon.resource.tag" size="20" style="color: var(--resource-tag-color)" aria-hidden="true" />
          {{ t('navigation.tag') }}
        </template>
        <SettingsPreferenceField
          pref-key="tagView"
          :label="t('settings.tagView')"
          kind="select"
          :selected-value="getTagViewPreference(user.preferences.tagView)"
          :options="tagViewOpts"
        />
        <SettingsFieldRow
          id="set-tag-scope"
          stacked
          :label="t('generalFields.resources')"
          :help="{ title: t('generalFields.resources'), text: t('settingsRefine.tagScopeHelp') }"
        >
          <TagScopeControl kind="tag" compact :counts="null" />
        </SettingsFieldRow>
      </SettingsSectionCard>
      <SettingsSectionCard class="general-group-8" v-if="!bookmark.isMobile" id="set-install">
        <template #title>
          <SvgIcon :src="icon.settings.shortcuts" size="20" style="color: var(--primary-color)" aria-hidden="true" />
          {{ t('settingsRefine.install') }}
        </template>
        <div class="fields">
          <div v-if="!isAndroidApp" class="field">
            <div class="field-head">
              <span class="field-label">{{ t('settings.installTitle') }}</span>
              <span class="field-desc">{{ pwaStateLabel }} · {{ t('settings.installStateDesc') }}</span>
            </div>
            <BButton type="primary" :disabled="isStandalone" @click="startInstall('settings')">
              {{ isStandalone ? t('pwa.installed') : t('pwa.install') }}
            </BButton>
          </div>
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
        </div>
      </SettingsSectionCard>
    </div>
  </div>
</template>
<script setup lang="ts">
  import icon from '@/config/icon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import TagScopeControl from '@/components/workspace/TagScopeControl.vue';
  import { computed, onMounted } from 'vue';
  import CloudFileScopeControl from '@/components/cloudSpace/CloudFileScopeControl.vue';
  import SettingsFieldRow from './SettingsFieldRow.vue';
  import { useCloudFileScope } from '@/composables/useCloudFileScope';
  import { useI18n } from 'vue-i18n';
  import { bookmarkStore, useUserStore } from '@/store';
  import { isGuestUser } from '@/utils/savePreference';
  import { getTagViewPreference, getHomePagePreference, getMobileHomePreference, DEFAULT_NOTE_PARENT_OPEN_MODE } from '@/utils/preferences';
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
  const { installState, isStandalone, startInstall } = usePwaInstall();
  const selectedHomePage = computed(() =>
    bookmark.isMobile ? getMobileHomePreference(user.preferences) : getHomePagePreference(user.preferences),
  );
  const selectedNoteParentOpenMode = computed(
    () => user.preferences.parentNoteClickBehavior || DEFAULT_NOTE_PARENT_OPEN_MODE,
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
    { v: 'preview', label: t('settings.noteParentOpenPreview') },
    { v: 'children', label: t('settings.noteParentOpenChildren') },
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
    { v: 'resources', label: t('tagSpace.relatedResourcesTab') },
    { v: 'todos', label: t('todoWorkspace.tagTodos') },
    { v: 'related', label: t('tagSpace.relatedTagsTab') },
    { v: 'graph', label: t('tagSpace.graphTab') },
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

<style lang="less">
  .settings-page #set-general {
    .settings-section-card__head h2 {
      display: flex;
      align-items: center;
      gap: var(--ui-space-10, 10px);
    }
    .settings-field-row,
    .field {
      min-height: clamp(var(--ui-layout-42, 42px), 3vw, var(--ui-layout-50, 50px));
      padding-block: var(--ui-space-4, 4px);
      gap: var(--ui-space-10, 10px);
      flex-wrap: wrap;
      align-items: center;
      border: 0;
    }
    .settings-field-row__copy,
    .field-head {
      flex: 1 1 var(--ui-layout-90, 90px);
      overflow-wrap: anywhere;
    }
    .settings-field-row__control {
      max-width: 100%;
      width: auto;
    }
    .field-label {
      font-weight: 500;
    }
    .brief-setting-toggle.b_btn {
      color: var(--desc-color);
    }
    .general-select.b-select {
      width: auto;
      max-width: 100%;
    }
    .general-select.b-select .select-trigger,
    .cloud-scope-trigger.b_btn {
      padding-block: var(--ui-space-4, 4px);
      min-height: var(--ui-control-32, 32px);
      height: auto;
      font-size: var(--ui-font-13, 13px);
      border-radius: 7px;
      background: transparent;
      border-color: transparent;
      box-shadow: none;
      &:hover,
      &:focus-visible,
      &[aria-expanded='true'] {
        background: var(--workspace-purple-selected);
      }
    }
    .cloud-scope-trigger.b_btn {
      padding-inline: var(--ui-space-7, 7px);
      color: var(--workspace-purple-text);
      gap: var(--ui-space-6, 6px);
      .cloud-scope-trigger-value {
        font-weight: 500;
        color: inherit;
      }
    }
    .general-select .select-trigger:focus-visible,
    .cloud-scope-trigger.b_btn:focus-visible {
      outline: 2px solid var(--focus-ring-color);
    }
    .shortcut-field,
    .field {
      padding-block: var(--ui-space-7, 7px);
    }
    .field-desc {
      font-size: var(--ui-font-12, 12px);
    }
  }
  .settings-page.is-mobile #set-general {
    .settings-field-row {
      min-height: var(--ui-layout-50, 50px);
    }
    .general-select.b-select .select-trigger,
    .cloud-scope-trigger.b_btn {
      min-height: var(--ui-control-40, 40px);
    }
  }
  // 平板折为单列时保持和手机相同的阅读顺序。
  @media (max-width: 1023px) {
    .settings-page #set-general {
      grid-template-columns: minmax(0, 1fr);
      .settings-lane {
        display: contents;
      }
      each(range(8), { .general-group-@{value}{order:@value;} });
      .settings-section-card:not(.general-group-1) {
        border-top: 1px solid var(--surface-divider-color);
        padding-top: var(--section-gap);
      }
      &.is-guest .general-group-2 {
        border-top: 0;
        padding-top: 0;
      }
    }
  }
</style>
