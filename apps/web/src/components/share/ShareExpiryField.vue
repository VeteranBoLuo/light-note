<template>
  <div class="share-expiry">
    <div class="share-expiry__head">
      <strong>{{ title }}</strong>
      <span v-if="expiresAt" aria-live="polite">{{ t('shareLinks.expiresAt', { date: expiresAt }) }}</span>
    </div>
    <BRadio
      variant="segment"
      block
      :value="value.choice"
      :options="options"
      :disabled="disabled"
      :aria-label="title"
      @update:value="choose"
    />
    <div v-if="value.choice === 'custom'" class="share-expiry__date">
      <BDateTimePicker
        :value="value.date"
        :show-time="false"
        :clearable="false"
        :min="range.min"
        :max="range.max"
        :disabled="disabled"
        :placeholder="t('shareLinks.pickDate')"
        @update:value="value = { choice: 'custom', date: $event }"
      />
      <span>{{ t('shareLinks.maxOneYear') }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BDateTimePicker from '@/components/base/BasicComponents/BDateTimePicker.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import {
    shareExpiryDate,
    shareExpiryDateRange,
    suggestedShareExpiryDate,
    type ShareExpiryChoice,
    type ShareExpiryValue,
  } from '@/utils/shareExpiry';

  defineProps<{ title: string; disabled?: boolean }>();
  const value = defineModel<ShareExpiryValue>('value', { required: true });
  const { t, locale } = useI18n();
  const range = shareExpiryDateRange();
  const options = computed(() => [
    { value: 1, label: t('shareLinks.day1') },
    { value: 7, label: t('shareLinks.day7') },
    { value: 30, label: t('shareLinks.day30') },
    { value: 'custom', label: t('shareLinks.custom') },
  ]);
  const expiresAt = computed(() => {
    const date = shareExpiryDate(value.value);
    return date
      ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
      : '';
  });

  function choose(choice: string | number) {
    value.value = { choice: choice as ShareExpiryChoice, date: value.value.date || suggestedShareExpiryDate() };
  }
</script>

<style scoped lang="less">
  .share-expiry {
    display: grid;
    gap: var(--ui-space-8, 8px);
  }

  .share-expiry__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    font-size: var(--ui-font-13, 13px);

    strong {
      color: var(--text-color);
      font-weight: 600;
    }

    span {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
  }

  .share-expiry__date {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);

    > :first-child {
      flex: 1 1 auto;
      min-width: 0;
    }

    > span {
      flex-shrink: 0;
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
  }
</style>
