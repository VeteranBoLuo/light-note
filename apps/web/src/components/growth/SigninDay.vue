<template>
  <BButton
    v-if="day.state === 'makeup'"
    type="text"
    class="signin-day makeup-able"
    :disabled="busy"
    :title="t('growth.overview.weekMakeup')"
    :aria-label="dateLabel + ' ' + t('growth.overview.weekMakeup')"
    @click="confirmMakeup"
  >
    <span class="signin-day__mark">{{ day.date }}</span>
  </BButton>
  <span v-else class="signin-day" :class="[day.state, { today: day.isToday }]"
    :aria-current="day.isToday ? 'date' : undefined"
    :title="day.state === 'checked' ? t('growth.calCheckedLegend') : undefined">
    <span class="signin-day__mark">{{ day.date }}</span>
    <span v-if="day.state === 'checked'" class="signin-day__label">{{ t('growth.calCheckedLegend') }}</span>
  </span>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import type { SigninDay } from '@/utils/growthOverview';

  const props = defineProps<{ day: SigninDay; busy?: boolean }>();
  const emit = defineEmits<{ makeup: [date: string] }>();
  const { t, locale } = useI18n();
  const dateLabel = computed(() => {
    const { key, date } = props.day;
    return new Date(Number(key.slice(0, 4)), Number(key.slice(4, 6)) - 1, date)
      .toLocaleDateString(locale.value, { year: 'numeric', month: 'long', day: 'numeric' });
  });

  function confirmMakeup() {
    const { key } = props.day;
    Alert.alert({
      title: t('growth.protectCardConfirmTitle'),
      content: t('growth.protectCardConfirmContent', { date: dateLabel.value }),
      onOk: () => {
        if (!props.busy && props.day.state === 'makeup' && props.day.key === key) emit('makeup', key);
      },
    });
  }
</script>

<style scoped lang="less">
  .signin-day, .signin-day.b_btn {
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    width: 100%;
    min-width: 0;
    height: auto;
    padding: 0;
    border-radius: 50%;
    line-height: 1.2;
    font-size: var(--signin-day-font, var(--ui-font-13, 13px));
    font-variant-numeric: tabular-nums;
    color: var(--desc-color);
  }
  .signin-day__mark {
    display: flex;
    justify-content: center;
    align-items: center;
    box-sizing: border-box;
    width: 100%;
    max-width: var(--signin-day-size, var(--ui-layout-36, 36px));
    border-radius: 50%;
    // 窄屏按格宽缩小圆圈，触控区域仍保留整格高度，兼容不支持 aspect-ratio 的 WebView。
    &::before { content: ''; padding-top: 100%; }
  }
  .signin-day__label {
    position: absolute;
    inset: 0;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .future .signin-day__mark { opacity: .65; }
  .checked .signin-day__mark {
    background: var(--primary-color);
    color: #fff;
    font-weight: 600;
  }
  .today .signin-day__mark {
    outline: 1px solid var(--primary-color);
    font-weight: 700;
  }
  .today:not(.checked) .signin-day__mark { color: var(--workspace-purple-text); }
  .today.checked .signin-day__mark { outline-offset: 2px; }
  .makeup-able .signin-day__mark {
    border: 1.5px dashed var(--warning-color);
    color: var(--warning-color);
    font-weight: 600;
  }
  .makeup-able:not(:disabled):is(:hover, :focus-visible, :active) .signin-day__mark {
    background: var(--mobile-notice-warning-bg);
    background: color-mix(in srgb, var(--warning-color) 12%, var(--surface-card-bg));
  }
</style>
