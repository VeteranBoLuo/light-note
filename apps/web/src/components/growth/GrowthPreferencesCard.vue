<template>
  <section class="growth-preferences" :aria-busy="loading">
    <header v-if="showHeader">
      <span class="growth-preferences__icon"><SvgIcon :src="icon.userCenter.settingsGear" size="20" /></span>
      <div><h2>{{ t('growth.preferencesTitle') }}</h2><p>{{ t('growth.preferencesSubtitle') }}</p></div>
    </header>
    <div v-if="loading && !preferences" class="growth-preferences__loading"><BLoading delayed inline loading /></div>
    <div v-else-if="error && !preferences" class="growth-preferences__error">
      <span>{{ t('growth.preferencesLoadFailed') }}</span>
      <BButton size="small" @click="$emit('retry')">{{ t('common.retry') }}</BButton>
    </div>
    <div class="growth-preferences__form" :inert="!preferences">
      <div class="growth-preferences__target">
        <BSelect
          variant="row"
          :row-label="t('growth.weeklyTargetTitle')"
          :leading-icon="icon.todoWorkspace.calendar"
          v-model:value="draft.weeklyActiveTarget"
          :options="weeklyOptions"
          :disabled="readOnly || saving"
        />
        <p>{{ t('growth.weeklyTargetDesc') }}</p>
      </div>
      <div class="growth-preferences__row">
        <div><strong>{{ t('growth.streakReminderTitle') }}</strong><span>{{ t('growth.streakReminderDesc') }}</span></div>
        <BSwitch v-model:checked="draft.streakReminderEnabled" :aria-label="t('growth.streakReminderTitle')" :disabled="readOnly || saving" />
      </div>
      <div class="growth-preferences__row">
        <div><strong>{{ t('growth.celebrationTitle') }}</strong><span>{{ t('growth.celebrationDesc') }}</span></div>
        <BSwitch v-model:checked="draft.celebrationEnabled" :aria-label="t('growth.celebrationTitle')" :disabled="readOnly || saving" />
      </div>
      <div class="growth-preferences__row">
        <div><strong>{{ t('growth.lowPressureTitle') }}</strong><span>{{ t('growth.lowPressureDesc') }}</span></div>
        <BSwitch v-model:checked="draft.lowPressureMode" :aria-label="t('growth.lowPressureTitle')" :disabled="readOnly || saving" />
      </div>
      <footer v-if="!readOnly">
        <span v-if="saveFailed" role="alert">{{ t('growth.preferencesRetry') }}</span>
        <span v-else-if="dirty && !saving" role="status">{{ t('growth.preferencesDirty') }}</span>
        <BButton :disabled="saving" @click="$emit('cancel')">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :disabled="!dirty || saving" :loading="saving" @click="save">
          {{ t(saveFailed ? 'growth.preferencesRetryAction' : 'common.save') }}
        </BButton>
      </footer>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, reactive, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import type { GrowthPreferences } from '@/composables/useGrowth.ts';

  const props = withDefaults(
    defineProps<{
      preferences: GrowthPreferences | null;
      loading?: boolean;
      error?: boolean;
      saving?: boolean;
      saveFailed?: boolean;
      readOnly?: boolean;
      /** 放进带标题的弹框时由弹框提供标题，避免重复。 */
      showHeader?: boolean;
    }>(),
    { loading: false, error: false, saving: false, readOnly: false, showHeader: true },
  );
  const emit = defineEmits<{ save: [value: Partial<GrowthPreferences>]; retry: []; cancel: []; edit: [] }>();
  const { t } = useI18n();
  const draft = reactive<GrowthPreferences>({
    weeklyActiveTarget: 5,
    streakReminderEnabled: true,
    celebrationEnabled: true,
    lowPressureMode: false,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    utcOffsetMinutes: -new Date().getTimezoneOffset(),
  });
  watch(
    () => props.preferences,
    (value) => value && Object.assign(draft, value),
    { immediate: true, deep: true },
  );
  const weeklyOptions = computed(() => [
    { label: t('growth.weeklyTargetOff'), value: 0 },
    { label: t('growth.weeklyTargetDays', { n: 3 }), value: 3 },
    { label: t('growth.weeklyTargetDays', { n: 5 }), value: 5 },
    { label: t('growth.weeklyTargetDays', { n: 7 }), value: 7 },
  ]);
  const dirty = computed(() => {
    const value = props.preferences;
    return Boolean(
      value &&
        (value.weeklyActiveTarget !== Number(draft.weeklyActiveTarget) ||
          value.streakReminderEnabled !== draft.streakReminderEnabled ||
          value.celebrationEnabled !== draft.celebrationEnabled ||
          value.lowPressureMode !== draft.lowPressureMode),
    );
  });
  watch(draft, () => {
    if (props.saveFailed) emit('edit');
  });
  function save() {
    if (props.readOnly || props.saving || !dirty.value) return;
    emit('save', {
      weeklyActiveTarget: Number(draft.weeklyActiveTarget) as 0 | 3 | 5 | 7,
      streakReminderEnabled: draft.streakReminderEnabled,
      celebrationEnabled: draft.celebrationEnabled,
      lowPressureMode: draft.lowPressureMode,
    });
  }
</script>

<style scoped lang="less">
  .growth-preferences { display: grid; grid-template-columns: minmax(0, 1fr); }
  header { display: flex; align-items: center; gap: var(--ui-space-10, 10px); margin-bottom: var(--ui-space-12, 12px); }
  // 用实际表单撑开弹窗，加载和重试时不暴露默认值。
  .growth-preferences__form, .growth-preferences__loading, .growth-preferences__error { grid-area: 2 / 1; }
  .growth-preferences__form { display: flex; flex-direction: column; gap: var(--ui-space-12, 12px); }
  .growth-preferences__form[inert] { visibility: hidden; }
  h2 { margin: 0; color: var(--text-color); font-size: var(--ui-font-16, 16px); }
  p { margin: var(--ui-space-2, 2px) 0 0; color: var(--desc-color); font-size: var(--ui-font-12, 12px); }
  .growth-preferences__icon { display: grid; width: var(--ui-layout-36, 36px); height: var(--ui-layout-36, 36px); place-items: center; border: 1px solid var(--primary-color); border-radius: 10px; color: var(--primary-color); }
  .growth-preferences__row { display: flex; align-items: center; justify-content: space-between; gap: var(--ui-space-14, 14px); padding: var(--ui-space-10, 10px) 0; border-top: 1px solid var(--surface-divider-color); }
  .growth-preferences__row > div { display: flex; min-width: 0; flex-direction: column; }
  .growth-preferences__row strong { color: var(--text-color); font-size: var(--ui-font-13, 13px); }
  .growth-preferences__loading { display: grid; min-height: var(--ui-layout-100, 100px); place-items: center; }
  .growth-preferences__error { display: flex; min-height: var(--ui-layout-100, 100px); align-items: center; justify-content: center; gap: var(--ui-space-8, 8px); color: var(--desc-color); font-size: var(--ui-font-12, 12px); }
  .growth-preferences__target p { margin-top: var(--ui-space-6, 6px); }
  .growth-preferences__row span {
    color: var(--desc-color);
    margin-top: var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px);
    padding-top: var(--ui-space-16, 16px);
    border-top: 1px solid var(--surface-divider-color);
    span { margin-right: auto; font-size: var(--ui-font-13, 13px); color: var(--desc-color); }
    [role="alert"] { color: var(--danger-color); }
    .b_btn { min-width: var(--ui-layout-80, 80px); }
  }
  @media (max-width: 420px) {
    footer span { flex: 1; min-width: 0; }
    footer .b_btn { min-width: var(--ui-layout-64, 64px); padding-inline: var(--ui-space-10, 10px); }
  }
</style>
