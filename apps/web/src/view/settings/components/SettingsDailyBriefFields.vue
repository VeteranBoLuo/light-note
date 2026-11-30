<template>
  <SettingsFieldRow id="daily-brief-preference" :label="t('settings.ai.dailyBriefTitle')">
    <template #feedback>
      <p class="brief-setting-description" :class="{ 'is-error': error }" :role="error ? 'status' : undefined">
        {{ description }}
      </p>
    </template>
    <BSwitch
      :checked="enabled"
      :disabled="controlsDisabled"
      :aria-label="t('settings.ai.dailyBriefTitle')"
      @change="setEnabled"
    />
  </SettingsFieldRow>
  <SettingsFieldRow
    v-if="enabled"
    class="brief-auto-update"
    :label="t('settings.ai.dailyBriefAutoTitle')"
    :description="t('settings.ai.dailyBriefAutoDescription')"
  >
    <BSwitch
      :checked="autoUpdate"
      :disabled="controlsDisabled"
      :aria-label="t('settings.ai.dailyBriefAutoTitle')"
      @change="setAutoUpdate"
    />
  </SettingsFieldRow>
  <div class="brief-setting-explanation">
    <BButton type="text" class="brief-setting-toggle" :aria-expanded="expanded"
      aria-controls="daily-brief-explanation" @click="expanded = !expanded"
    >
      {{ t('settings.ai.generationDetails') }}
      <SvgIcon :src="icon.arrow_right" :size="14" :class="{ 'is-open': expanded }" aria-hidden="true" />
    </BButton>
    <div v-show="expanded" id="daily-brief-explanation">
      <dl>
        <div>
          <dt>{{ t('settings.ai.triggerTitle') }}</dt>
          <dd>{{ t('settings.ai.triggerDescription') }}</dd>
        </div>
        <div>
          <dt>{{ t('settings.ai.scopeTitle') }}</dt>
          <dd>{{ t('settings.ai.scopeDescription') }}</dd>
        </div>
        <div>
          <dt>{{ t('settings.ai.formatTitle') }}</dt>
          <dd>{{ t('settings.ai.formatDescription') }}</dd>
        </div>
      </dl>
      <ul>
        <li>{{ t('settings.ai.boundaryDescription') }}</li>
        <li>{{ t('settings.ai.boundaryNoGuess') }}</li>
        <li>{{ t('settings.ai.boundaryControl') }}</li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import SettingsFieldRow from './SettingsFieldRow.vue';
  import { useDailyBriefPreference } from '../useDailyBriefPreference';

  const { t } = useI18n();
  const user = useUserStore();
  const expanded = ref(false);
  const writable = computed(() => Boolean(user.id && user.role !== 'visitor' && !user.adminContext));
  const ownerKey = computed(() => writable.value ? [user.id, user.role].join('|') : '');
  const { enabled, autoUpdate, featureEnabled, loading, saving, error, description, load, setEnabled, setAutoUpdate } =
    useDailyBriefPreference({ ownerKey, writable });
  const controlsDisabled = computed(() => loading.value || saving.value || !featureEnabled.value);

  watch(ownerKey, (owner) => {
    expanded.value = false;
    if (owner) void load();
  }, { immediate: true });
</script>

<style scoped lang="less">
  .brief-setting-description {
    margin: var(--ui-space-5, 5px) 0 0;
    color: var(--desc-color);
    line-height: 1.7;
    font-size: var(--ui-font-12, 12px);
  }
  .brief-setting-description.is-error {
    color: var(--error-color);
  }
  .brief-auto-update {
    padding-inline-start: var(--ui-space-16, 16px);
    border-inline-start: 2px solid var(--surface-divider-color);
  }
  .brief-setting-explanation {
    padding: var(--ui-space-6, 6px) 0 var(--ui-space-9, 9px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.7;
  }
  .brief-setting-toggle.b_btn {
    color: var(--workspace-purple-text);
  }
  .brief-setting-toggle .is-open {
    transform: rotate(90deg);
  }
  .brief-setting-explanation dl,
  .brief-setting-explanation ul {
    margin: var(--ui-space-6, 6px) 0 var(--ui-space-8, 8px);
  }
  .brief-setting-explanation dl > div {
    margin-block-end: var(--ui-space-8, 8px);
  }
  .brief-setting-explanation dt {
    color: var(--text-color);
    font-weight: 600;
  }
  .brief-setting-explanation dd {
    margin: 0;
  }
  .brief-setting-explanation ul {
    padding-inline-start: var(--ui-space-20, 20px);
  }
</style>
