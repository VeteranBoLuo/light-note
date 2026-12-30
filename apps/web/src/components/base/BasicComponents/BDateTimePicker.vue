<template>
  <BPopover
    v-model:open="open"
    trigger="click"
    placement="bottom-left"
    :overlay-class-name="filterPanel ? 'b-datetime-popover b-popover-panel--dropdown' : 'b-datetime-popover'"
    :disabled="disabled"
  >
    <BButton class="b-datetime-trigger" :disabled="disabled">
      <SvgIcon class="b-datetime-trigger__icon" :src="icon.common.calendar" size="17" aria-hidden="true" />
      <span :class="{ 'is-placeholder': !displayValue }">{{ displayValue || placeholder }}</span>
    </BButton>
    <template #content>
      <div class="b-datetime-panel">
        <header class="b-datetime-panel__header">
          <BButton size="small" :title="t('common.previous')" :disabled="!canMoveMonth(-1)" @click="moveMonth(-1)">
            <SvgIcon :src="icon.arrow_left" size="16" aria-hidden="true" />
          </BButton>
          <strong>{{ monthLabel }}</strong>
          <BButton size="small" :title="t('common.next')" :disabled="!canMoveMonth(1)" @click="moveMonth(1)">
            <SvgIcon :src="icon.arrow_right" size="16" aria-hidden="true" />
          </BButton>
        </header>
        <div class="b-datetime-weekdays">
          <span v-for="day in weekdays" :key="day">{{ day }}</span>
        </div>
        <div class="b-datetime-days">
          <BButton
            v-for="day in calendarDays"
            :key="day.key"
            size="small"
            class="b-datetime-day"
            :disabled="!isSelectable(day.value)"
            :class="{
              'is-outside': !day.currentMonth,
              'is-selected': isSelected(day.value),
              'is-in-range': isInRange(day.value),
              'is-today': day.value === today,
            }"
            @click="selectDate(day.value)"
          >
            {{ day.label }}
          </BButton>
        </div>

        <div v-if="showTime" class="b-datetime-times" :class="{ 'is-range': mode === 'range' }">
          <section>
            <span>{{ mode === 'range' ? t('common.startTime') : t('common.time') }}</span>
            <div>
              <BSelect
                v-model:value="draftStartHour"
                :options="hourOptions"
                editable
                select-on-focus
                inputmode="numeric"
                :maxlength="2"
                @validity-change="startHourValid = $event"
              />
              <span>:</span>
              <BSelect
                v-model:value="draftStartMinute"
                :options="minuteOptions"
                editable
                select-on-focus
                inputmode="numeric"
                :maxlength="2"
                @validity-change="startMinuteValid = $event"
              />
            </div>
          </section>
          <section v-if="mode === 'range'">
            <span>{{ t('common.endTime') }}</span>
            <div>
              <BSelect
                v-model:value="draftEndHour"
                :options="hourOptions"
                editable
                select-on-focus
                inputmode="numeric"
                :maxlength="2"
                @validity-change="endHourValid = $event"
              />
              <span>:</span>
              <BSelect
                v-model:value="draftEndMinute"
                :options="minuteOptions"
                editable
                select-on-focus
                inputmode="numeric"
                :maxlength="2"
                @validity-change="endMinuteValid = $event"
              />
            </div>
          </section>
        </div>

        <p v-if="mode === 'range'" class="b-datetime-range-hint">{{ rangeHint }}</p>
        <footer class="b-datetime-panel__footer">
          <BButton v-if="clearable" size="small" @click="clearValue">{{ t('common.clear') }}</BButton>
          <span v-else></span>
          <div>
            <BButton size="small" @click="open = false">{{ t('common.cancel') }}</BButton>
            <BButton size="small" type="primary" :disabled="!canApply" @click="applyValue">
              {{ t('common.confirm') }}
            </BButton>
          </div>
        </footer>
      </div>
    </template>
  </BPopover>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = withDefaults(
    defineProps<{
      mode?: 'single' | 'range';
      placeholder?: string;
      disabled?: boolean;
      showTime?: boolean;
      filterPanel?: boolean;
      startRangeEmpty?: boolean;
      /** 可选日期范围，YYYY-MM-DD，含首尾两天。 */
      min?: string;
      max?: string;
      clearable?: boolean;
    }>(),
    {
      mode: 'single',
      placeholder: '',
      disabled: false,
      showTime: true,
      min: '',
      max: '',
      clearable: true,
    },
  );
  const value = defineModel<string>('value', { default: '' });
  const endValue = defineModel<string>('endValue', { default: '' });
  const { t, locale } = useI18n();
  const open = defineModel<boolean>('open', { default: false });
  const viewMonth = ref(startOfMonth(new Date()));
  const draftStartDate = ref('');
  const draftEndDate = ref('');
  const draftStartHour = ref('00');
  const draftStartMinute = ref('00');
  const draftEndHour = ref('00');
  const draftEndMinute = ref('00');
  const startHourValid = ref(true);
  const startMinuteValid = ref(true);
  const endHourValid = ref(true);
  const endMinuteValid = ref(true);
  const today = toDatePart(new Date());

  const mode = computed(() => props.mode);
  const showTime = computed(() => props.showTime);
  const placeholder = computed(
    () => props.placeholder || t(showTime.value ? 'common.selectDateTime' : 'common.selectDate'),
  );
  const hourOptions = Array.from({ length: 24 }, (_, index) => {
    const value = String(index).padStart(2, '0');
    return { value, label: value };
  });
  const minuteOptions = Array.from({ length: 60 }, (_, index) => {
    const value = String(index).padStart(2, '0');
    return { value, label: value };
  });
  const weekdays = computed(() => {
    const base = new Date(2026, 6, 12);
    return Array.from({ length: 7 }, (_, index) =>
      new Intl.DateTimeFormat(locale.value, { weekday: 'narrow' }).format(
        new Date(base.getFullYear(), base.getMonth(), base.getDate() + index),
      ),
    );
  });
  const monthLabel = computed(() =>
    new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: 'long' }).format(viewMonth.value),
  );
  const calendarDays = computed(() => {
    const first = startOfMonth(viewMonth.value);
    const cursor = new Date(first);
    cursor.setDate(first.getDate() - first.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(cursor);
      date.setDate(cursor.getDate() + index);
      const dateValue = toDatePart(date);
      return {
        key: dateValue,
        value: dateValue,
        label: date.getDate(),
        currentMonth: date.getMonth() === first.getMonth(),
      };
    });
  });
  const canApply = computed(() => {
    const startValid = !showTime.value || (startHourValid.value && startMinuteValid.value);
    const endValid = !showTime.value || (endHourValid.value && endMinuteValid.value);
    return (
      Boolean(draftStartDate.value) &&
      startValid &&
      (mode.value === 'single' || (Boolean(draftEndDate.value) && endValid))
    );
  });
  const displayValue = computed(() => {
    if (!value.value) return '';
    const start = formatDisplay(value.value);
    if (mode.value !== 'range') return start;
    return endValue.value ? `${start} — ${formatDisplay(endValue.value)}` : start;
  });
  const rangeHint = computed(() => {
    if (!draftStartDate.value) return t('common.selectRangeStart');
    if (!draftEndDate.value) return t('common.selectRangeEnd');
    const start = showTime.value
      ? formatDraft(draftStartDate.value, draftStartHour.value, draftStartMinute.value)
      : draftStartDate.value;
    const end = showTime.value
      ? formatDraft(draftEndDate.value, draftEndHour.value, draftEndMinute.value)
      : draftEndDate.value;
    return `${start} — ${end}`;
  });

  watch(open, (next) => {
    if (!next) return;
    readModel();
  });

  watch(mode, (next) => {
    // 区间切回单点时立即丢弃结束值，避免日历仍高亮旧终点，提交时也不携带陈旧数据。
    if (next !== 'single') return;
    draftEndDate.value = '';
    endValue.value = '';
  });

  function readModel() {
    const current = roundToNextFiveMinutes(new Date());
    const start = splitValue(value.value);
    const end = mode.value === 'range' ? splitValue(endValue.value) : splitValue('');
    const defaultDate = toDatePart(current);
    const defaultHour = String(current.getHours()).padStart(2, '0');
    const defaultMinute = String(current.getMinutes()).padStart(2, '0');
    draftStartDate.value =
      start.date ||
      ((mode.value === 'range' && props.startRangeEmpty) || !isSelectable(defaultDate) ? '' : defaultDate);
    draftStartHour.value = start.hour || defaultHour;
    draftStartMinute.value = normalizeMinute(start.minute || defaultMinute);
    draftEndDate.value = end.date;
    draftEndHour.value = end.hour || defaultHour;
    draftEndMinute.value = normalizeMinute(end.minute || defaultMinute);
    startHourValid.value = true;
    startMinuteValid.value = true;
    endHourValid.value = true;
    endMinuteValid.value = true;
    const anchor = parseLocalDate(start.date || (props.min > defaultDate ? props.min : defaultDate));
    viewMonth.value = startOfMonth(anchor);
  }

  function isSelectable(date: string) {
    return (!props.min || date >= props.min) && (!props.max || date <= props.max);
  }

  function canMoveMonth(step: number) {
    const month = toDatePart(new Date(viewMonth.value.getFullYear(), viewMonth.value.getMonth() + step, 1)).slice(0, 7);
    return (!props.min || month >= props.min.slice(0, 7)) && (!props.max || month <= props.max.slice(0, 7));
  }

  function moveMonth(step: number) {
    viewMonth.value = new Date(viewMonth.value.getFullYear(), viewMonth.value.getMonth() + step, 1);
  }

  function selectDate(date: string) {
    if (mode.value === 'single') {
      draftStartDate.value = date;
      return;
    }
    if (!draftStartDate.value || draftEndDate.value) {
      draftStartDate.value = date;
      draftEndDate.value = '';
      return;
    }
    if (date < draftStartDate.value) {
      draftEndDate.value = draftStartDate.value;
      draftStartDate.value = date;
    } else {
      draftEndDate.value = date;
    }
  }

  function isSelected(date: string) {
    return date === draftStartDate.value || (mode.value === 'range' && date === draftEndDate.value);
  }

  function isInRange(date: string) {
    return Boolean(
      mode.value === 'range' &&
      draftStartDate.value &&
      draftEndDate.value &&
      date > draftStartDate.value &&
      date < draftEndDate.value,
    );
  }

  function applyValue() {
    if (!canApply.value) return;
    value.value = showTime.value
      ? formatDraft(draftStartDate.value, draftStartHour.value, draftStartMinute.value)
      : draftStartDate.value;
    endValue.value =
      mode.value === 'range'
        ? showTime.value
          ? formatDraft(draftEndDate.value, draftEndHour.value, draftEndMinute.value)
          : draftEndDate.value
        : '';
    open.value = false;
  }

  function clearValue() {
    value.value = '';
    endValue.value = '';
    draftStartDate.value = '';
    draftEndDate.value = '';
    open.value = false;
  }

  function startOfMonth(date: Date) {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }

  function toDatePart(date: Date) {
    const pad = (part: number) => String(part).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function parseLocalDate(raw: string) {
    const [year, month, day] = raw.split('-').map(Number);
    return new Date(year, Math.max(0, month - 1), day || 1);
  }

  function splitValue(raw: string) {
    const normalized = String(raw || '').replace(' ', 'T');
    const [date = '', time = ''] = normalized.split('T');
    const [hour = '', minute = ''] = time.split(':');
    return { date, hour, minute };
  }

  function roundToNextFiveMinutes(date: Date) {
    const rounded = new Date(date);
    rounded.setSeconds(0, 0);
    const remainder = rounded.getMinutes() % 5;
    if (remainder !== 0) rounded.setMinutes(rounded.getMinutes() + (5 - remainder));
    return rounded;
  }

  function normalizeMinute(minute: string) {
    const numeric = Number(minute);
    if (!Number.isFinite(numeric)) return '00';
    return String(Math.min(59, Math.max(0, Math.trunc(numeric)))).padStart(2, '0');
  }

  function formatDraft(date: string, hour: string, minute: string) {
    return `${date}T${hour}:${minute}`;
  }

  function formatDisplay(raw: string) {
    if (!showTime.value) {
      const { date } = splitValue(raw);
      const [year, month, day] = date.split('-').map(Number);
      if (!year || !month || !day) return raw;
      return new Intl.DateTimeFormat(locale.value, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(new Date(year, month - 1, day));
    }
    const date = new Date(String(raw).replace(' ', 'T'));
    if (!Number.isFinite(date.getTime())) return raw;
    return new Intl.DateTimeFormat(locale.value, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }
</script>

<style scoped lang="less">
  :deep(.b-popover-trigger) {
    width: 100%;
  }
  .b-datetime-trigger {
    width: 100%;
    min-height: var(--ui-control-38, 38px);
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    overflow: hidden;
    text-align: left;
  }
  .b-datetime-trigger__icon {
    flex: none;
    opacity: 0.72;
  }
  .b-datetime-panel__header .b_btn {
    width: var(--ui-control-28, 28px);
    min-width: var(--ui-control-28, 28px);
    padding: 0;
  }
  .b-datetime-trigger span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .b-datetime-trigger .is-placeholder {
    color: var(--desc-color);
  }
  .b-datetime-panel {
    width: var(--ui-layout-332, 332px);
    max-width: calc(100vw - 24px);
    padding: var(--ui-space-12, 12px);
    box-sizing: border-box;
  }
  .b-datetime-panel__header,
  .b-datetime-panel__footer,
  .b-datetime-panel__footer > div,
  .b-datetime-times section > div {
    display: flex;
    align-items: center;
  }
  .b-datetime-panel__header {
    justify-content: space-between;
    margin-bottom: var(--ui-space-9, 9px);
  }
  .b-datetime-panel__header strong {
    font-size: var(--ui-font-14, 14px);
  }
  .b-datetime-weekdays,
  .b-datetime-days {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: var(--ui-space-3, 3px);
  }
  .b-datetime-weekdays {
    margin-bottom: var(--ui-space-4, 4px);
  }
  .b-datetime-weekdays span {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    text-align: center;
  }
  .b-datetime-day {
    width: 100%;
    min-width: 0;
    height: var(--ui-control-34, 34px);
    padding: 0;
    border-radius: 9px;
  }
  .b-datetime-day.is-outside {
    opacity: 0.35;
  }
  .b-datetime-day.is-today {
    color: var(--primary-color);
    font-weight: 700;
  }
  .b-datetime-day.is-in-range {
    border-radius: 5px;
    background: color-mix(in srgb, var(--primary-color) 9%, transparent);
  }
  .b-datetime-day.is-selected {
    background: var(--primary-color);
    color: #fff;
    opacity: 1;
  }
  .b-datetime-times {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--ui-space-8, 8px);
    margin-top: var(--ui-space-12, 12px);
    padding-top: var(--ui-space-11, 11px);
    border-top: 1px solid var(--card-border-color);
  }
  .b-datetime-times.is-range {
    grid-template-columns: 1fr 1fr;
  }
  .b-datetime-times section {
    min-width: 0;
  }
  .b-datetime-times section > span {
    display: block;
    margin-bottom: var(--ui-space-5, 5px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }
  .b-datetime-times section > div {
    gap: var(--ui-space-4, 4px);
  }
  .b-datetime-times :deep(.b-select) {
    flex: 1;
    min-width: 0;
  }
  .b-datetime-range-hint {
    margin: var(--ui-space-9, 9px) 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.5;
  }
  .b-datetime-panel__footer {
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    margin-top: var(--ui-space-12, 12px);
  }
  .b-datetime-panel__footer > div {
    gap: var(--ui-space-6, 6px);
  }
  @media (max-width: 420px) {
    .b-datetime-panel {
      width: calc(100vw - 24px);
    }
  }
</style>
