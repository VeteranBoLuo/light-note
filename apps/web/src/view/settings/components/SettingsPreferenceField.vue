<template>
  <SettingsFieldRow
    :data-pref="prefKey"
    :label="label"
    :description="description"
    :help="help ? { title: label, text: help } : undefined"
    :stacked="kind !== 'switch'"
  >
    <template #feedback><SettingsSaveStatus :keys="[prefKey]" /></template>
    <BSelect
      v-if="kind === 'select'"
      variant="row"
      class="general-select"
      :aria-label="label"
      :value="value"
      :options="selectOptions"
      :disabled="disabled || pending(prefKey)"
      @change="save"
    />
    <BSwitch
      controlled
      v-else-if="kind === 'switch'"
      :checked="Boolean(value)"
      :disabled="disabled || pending(prefKey)"
      :aria-label="label"
      @change="save"
    />
    <BRadio
      v-else
      variant="segment"
      :value="value"
      :options="selectOptions"
      :aria-label="label"
      :disabled="disabled || pending(prefKey)"
      @update:value="save"
    />
    <slot v-if="kind === 'switch'" name="switch-label" :checked="Boolean(value)" />
  </SettingsFieldRow>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useUserStore } from '@/store';
  import { updatePreference, usePreferenceSaveState, isGuestUser } from '@/utils/savePreference';
  import { recordOperation } from '@/api/commonApi';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import SettingsFieldRow from './SettingsFieldRow.vue';
  import SettingsSaveStatus from './SettingsSaveStatus.vue';
  const props = withDefaults(
    defineProps<{
      prefKey: string;
      label: string;
      description?: string;
      help?: string;
      kind?: 'switch' | 'select' | 'choice';
      defaultValue?: any;
      selectedValue?: any;
      options?: { v: string; label: string }[];
      disabled?: boolean;
    }>(),
    { kind: 'choice', options: () => [] },
  );
  const user = useUserStore();
  const { pending } = usePreferenceSaveState();
  const value = computed(
    () => props.selectedValue ?? (user.preferences as Record<string, any>)[props.prefKey] ?? props.defaultValue,
  );
  const selectOptions = computed(() => props.options.map((o) => ({ value: o.v, label: o.label })));
  async function save(next: any) {
    if (props.disabled || pending(props.prefKey) || next === value.value) return;
    try {
      await updatePreference({ [props.prefKey]: next });
      if (!isGuestUser()) void recordOperation({ module: '设置', operation: `修改偏好【${props.prefKey}=${next}】` });
    } catch {
      /* The shared state supplies the field error and retry; request layer owns toasts. */
    }
  }
</script>
