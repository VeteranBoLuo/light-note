<template>
  <div class="manor-reminder-preferences" :class="{ 'is-game': game }">
    <SettingsPreferenceField
      pref-key="manorEntryDot"
      :label="t('settings.manorEntryDot')"
      :description="description('manorEntryDot')"
      kind="switch"
      :default-value="true"
      :selected-value="user.preferences.manorEntryDot !== false"
    >
      <template v-if="game" #switch-label="{ checked }">
        <span class="manor-reminder-status" :class="{ 'is-on': checked }" aria-hidden="true">{{
          t(checked ? 'settings.switchOn' : 'settings.switchOff')
        }}</span>
      </template>
    </SettingsPreferenceField>
    <SettingsPreferenceField
      pref-key="notifyManor"
      :label="t('settings.notifyManor')"
      :description="description('notifyManor')"
      kind="switch"
      :default-value="false"
      :selected-value="manorEnabled"
    >
      <template v-if="game" #switch-label="{ checked }">
        <span class="manor-reminder-status" :class="{ 'is-on': checked }" aria-hidden="true">{{
          t(checked ? 'settings.switchOn' : 'settings.switchOff')
        }}</span>
      </template>
    </SettingsPreferenceField>
    <div
      v-if="game || manorEnabled"
      class="manor-reminder-options"
      role="group"
      :aria-label="t('settings.manorReminderTypes')"
    >
      <h3 v-if="!game">{{ t('settings.manorReminderTypes') }}</h3>
      <SettingsPreferenceField
        v-for="key in ['notifyManorDigest', 'notifyManorWater']"
        :key="key"
        :pref-key="key"
        :label="t(`${game ? 'manor.reminders' : 'settings'}.${key}`)"
        :description="description(key)"
        kind="switch"
        :default-value="true"
        :disabled="!manorEnabled || pending('notifyManor')"
      >
        <template v-if="game" #switch-label="{ checked }">
          <span class="manor-reminder-status" :class="{ 'is-on': checked }" aria-hidden="true">{{
            t(!manorEnabled ? 'manor.reminders.inactive' : checked ? 'settings.switchOn' : 'settings.switchOff')
          }}</span>
        </template>
      </SettingsPreferenceField>
    </div>
    <footer v-if="game">
      <span v-if="manorEnabled && user.preferences.notificationsInApp === false" role="status">{{
        t('manor.reminders.inAppOff')
      }}</span>
      <span v-else>{{ t('manor.reminders.schedule') }}</span>
      <strong>{{ t('manor.reminders.sync') }}</strong>
    </footer>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import { usePreferenceSaveState } from '@/utils/savePreference';
  import SettingsPreferenceField from '@/view/settings/components/SettingsPreferenceField.vue';

  const { t } = useI18n();
  const props = withDefaults(defineProps<{ appearance?: 'settings' | 'game' }>(), { appearance: 'settings' });
  const game = computed(() => props.appearance === 'game');
  const user = useUserStore();
  const { pending, states } = usePreferenceSaveState();
  function description(key: string) {
    if (!game.value) return t(`settings.${key}Desc`);
    // In the fixed-size menu, retry feedback takes the description's place.
    if (states[key]?.phase === 'failed') return '';
    return t(`manor.reminders.${key === 'manorEntryDot' ? 'entryDot' : key}Desc`);
  }
  const manorEnabled = computed(() => user.preferences.notifyManor === true);
</script>

<style scoped>
  .manor-reminder-preferences :deep(.b-switch) {
    min-width: var(--ui-control-44, 44px);
    min-height: var(--ui-control-44, 44px);
    justify-content: center;
  }
  .manor-reminder-options {
    padding-inline-start: var(--ui-space-16, 16px);
  }
  .manor-reminder-options h3 {
    margin: var(--ui-space-14, 14px) 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
  }
  .is-game {
    --card-border-color: #c7b792;
    --primary-btn-bg-color: #f0e2bf;
    --primary-btn-h-bg-color: #e8d5a9;
    display: grid;
    height: 100%;
    grid-template-rows: 1fr 1fr 1.9fr auto;
    gap: var(--ui-space-6, 6px);
  }
  .is-game :deep(.settings-field-row) {
    gap: var(--ui-space-10, 10px);
    padding: 0 var(--ui-space-10, 10px);
    min-height: min-content;
    border-bottom: 1px dashed #dbb57c;
  }
  .is-game :deep(.settings-save-error) {
    display: flex;
    flex-wrap: nowrap;
    margin-top: 0;
  }
  .is-game :deep(.settings-save-error .b_btn) {
    flex: none;
    min-height: var(--ui-control-44, 44px);
    padding-inline: var(--ui-space-6, 6px);
  }
  .is-game :deep(.settings-field-row::before) {
    content: '';
    flex: none;
    width: var(--ui-layout-36, 36px);
    aspect-ratio: 1;
    background: url('/manor/knowledge-garden-v19/farm/game-ui-r53.webp') no-repeat;
    background-size: 633.57% 316.79%;
    background-position: 59.97% 11.53%;
  }
  .is-game :deep([data-pref='notifyManor']::before) {
    background-size: 649.82% 324.91%;
    background-position: 1.93% 56.68%;
  }
  .is-game :deep([data-pref='notifyManorDigest']::before) {
    background-size: 624.65% 312.32%;
    background-position: 20.54% 11.61%;
  }
  .is-game :deep([data-pref='notifyManorWater']::before) {
    background-size: 657.04% 328.52%;
    background-position: 20.74% 56.73%;
  }
  .is-game :deep(.settings-field-row__control) {
    flex-direction: row-reverse;
    gap: var(--ui-space-6, 6px);
    max-width: none;
  }
  .is-game :deep(.settings-field-row strong) {
    font-size: var(--ui-font-16, 16px);
    font-weight: 800;
    line-height: 1.3;
  }
  .is-game :deep(.settings-field-row p) {
    margin-top: var(--ui-space-3, 3px);
    line-height: 1.4;
    font-weight: 550;
  }
  .is-game .manor-reminder-options {
    display: grid;
    grid-template-rows: 1fr 1fr;
    padding: 0;
    background: #f9eccf;
    border: 1px solid #e9cc93;
    border-radius: var(--ui-space-12, 12px);
  }
  .is-game .manor-reminder-options :deep(strong) {
    font-size: var(--ui-font-14, 14px);
  }
  .is-game .manor-reminder-options :deep(.settings-field-row:last-child) {
    border: 0;
  }
  .is-game footer {
    text-align: center;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .is-game footer [role='status'] {
    color: var(--error-color);
  }
  .is-game footer strong {
    display: block;
    color: #496420;
  }
  .manor-reminder-status {
    min-width: calc(3 * var(--ui-font-13, 13px));
    text-align: right;
    white-space: nowrap;
    color: #795a30;
    font-size: var(--ui-font-13, 13px);
    font-weight: 700;
  }
  .manor-reminder-status.is-on {
    color: #496420;
  }
  .is-game :deep(.b-switch.is-disabled + .manor-reminder-status) {
    color: #806142;
  }
  @media (max-width: 540px) {
    .is-game :deep(.settings-field-row) {
      gap: var(--ui-space-6, 6px);
      padding: 0 var(--ui-space-4, 4px);
    }
    .is-game :deep(.settings-save-error) {
    display: flex;
    flex-wrap: nowrap;
    margin-top: 0;
  }
  .is-game :deep(.settings-save-error .b_btn) {
    flex: none;
    min-height: var(--ui-control-44, 44px);
    padding-inline: var(--ui-space-6, 6px);
  }
  .is-game :deep(.settings-field-row::before) {
      width: var(--ui-layout-28, 28px);
    }
    .is-game :deep(.settings-field-row strong) {
      font-size: var(--ui-font-14, 14px);
    }
    .is-game :deep(.settings-field-row__control) {
      flex-direction: column;
      gap: 0;
    }
    .manor-reminder-status {
      text-align: center;
      font-size: var(--ui-font-12, 12px);
    }
  }
  @media (max-height: 480px) {
    .is-game {
      gap: var(--ui-space-2, 2px);
    }
    .is-game footer strong {
      display: inline;
      margin-left: var(--ui-space-8, 8px);
    }
    .is-game :deep(.settings-field-row strong) {
      font-size: var(--ui-font-14, 14px);
    }
    .is-game :deep(.settings-field-row p) {
      margin-top: 0;
    }
  }
</style>
