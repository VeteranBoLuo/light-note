<template>
  <div class="tl">
    <template v-if="weekExp != null">
      <header class="tl-summary">
        <span
          >{{ t('growth.guide.week') }}<b>+{{ n(weekExp) }} EXP</b></span
        >
        <span v-if="dailyExp != null"
          >{{ t('growth.taskTodayExperience') }}<b>+{{ n(dailyExp) }} EXP</b></span
        >
      </header>
      <BTabs v-model:active-tab="active" :options="filters" variant="segment" />
    </template>
    <div v-else class="tl-head">{{ t('growth.dashTimeline') }}</div>
    <div v-if="!filtered.length" class="tl-empty">{{ t('growth.timelineEmpty') }}</div>
    <div v-else class="tl-list">
      <div v-for="(it, i) in filtered" :key="i" class="tl-row" :class="'event-' + it.source">
        <span class="tl-dot" :class="`src-${it.source}`"></span>
        <span class="tl-icon"><SvgIcon :src="iconOf(it)" size="16" /></span>
        <span class="tl-label">
          <span class="tl-kind">{{ labelOf(it) }}</span>
          <span v-if="it.name" class="tl-name">{{ it.name }}</span>
        </span>
        <span v-if="it.amount > 0" class="tl-exp">+{{ it.amount }}</span>
        <span class="tl-time" :title="String(it.time)">{{ fmtTime(it.time) }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import type { TimelineItem } from '@/composables/useGrowth.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';

  import { ref, computed } from 'vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  const props = defineProps<{ items: TimelineItem[]; weekExp?: number; dailyExp?: number }>();
  const { t, te, locale, n } = useI18n();
  const active = ref('all');
  const filters = computed(() =>
    ['all', 'milestone', 'note', 'bookmark', 'file'].map((key, i) => ({
      key,
      label: t('growth.guide.' + ['recent', 'levels', 'notes', 'bookmarks', 'files'][i]),
    })),
  );
  const filtered = computed(() =>
    active.value === 'all' ? props.items : props.items.filter((item) => item.source === active.value),
  );

  const ICONS: Record<string, string> = {
    checkin: icon.growth.checkin,
    bookmark: icon.resource.bookmark,
    note: icon.resource.note,
    file: icon.resource.file,
    first_own_resource: icon.growth.create,
    milestone: icon.growth.level,
    profile_done: icon.navigation.user,
    manual: icon.growth.reward,
  };
  function iconOf(it: TimelineItem) {
    return ICONS[it.source] || icon.growth.level;
  }
  function labelOf(it: TimelineItem): string {
    if (it.source === 'milestone') {
      const to = it.meta?.to ?? it.meta?.level;
      const rank = it.meta?.rank ?? it.meta?.name ?? '';
      return t('growth.timelineLevelUp', { level: to, name: to ? t('growth.ranks.' + to) : rank });
    }
    const key = `growth.timelineSrc.${it.source}`;
    return te(key) ? t(key) : t('growth.timelineSrc.default');
  }
  function fmtTime(ts: string): string {
    if (!ts) return '';
    const d = new Date(String(ts).replace(' ', 'T'));
    if (isNaN(d.getTime())) return String(ts);
    const diffSec = Math.round((d.getTime() - Date.now()) / 1000);
    const abs = Math.abs(diffSec);
    try {
      const rtf = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' });
      if (abs < 60) return rtf.format(Math.round(diffSec), 'second');
      if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
      if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
      if (abs < 2592000) return rtf.format(Math.round(diffSec / 86400), 'day');
    } catch {
      /* ignore */
    }
    return d.toLocaleDateString();
  }
</script>

<style scoped lang="less">
  .tl {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }
  .tl-head {
    font-size: var(--ui-font-14, 14px);
    font-weight: 700;
  }
  .tl-empty {
    font-size: var(--ui-font-12_5, 12.5px);
    color: var(--desc-color);
    text-align: center;
    padding: var(--ui-space-12, 12px) 0;
  }
  .tl-list {
    display: flex;
    flex-direction: column;
  }
  .tl-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-9, 9px) var(--ui-space-2, 2px);
    font-size: var(--ui-font-13, 13px);
  }
  .tl-row + .tl-row {
    border-top: 1px dashed color-mix(in srgb, var(--card-border-color) 30%, transparent);
  }
  .tl-dot {
    flex: 0 0 auto;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--card-border-color);
  }
  .tl-dot.src-milestone {
    background: #fb923c;
  }
  .tl-dot.src-checkin {
    background: #22c55e;
  }
  .tl-dot.src-bookmark {
    background: var(--resource-bookmark-color, #615ced);
  }
  .tl-dot.src-note {
    background: var(--resource-note-color, #00a884);
  }
  .tl-dot.src-file {
    background: var(--resource-file-color, #ff8a00);
  }
  .tl-icon {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
  }
  .tl-label {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-6, 6px);
    overflow: hidden;
    white-space: nowrap;
  }
  .tl-kind {
    flex: 0 0 auto;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .tl-name {
    flex: 1 1 auto;
    min-width: 0;
    color: var(--text-color);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .tl-exp {
    flex: 0 0 auto;
    font-size: var(--ui-font-12, 12px);
    font-weight: 700;
    color: var(--primary-color);
    font-variant-numeric: tabular-nums;
  }
  .tl-time {
    flex: 0 0 auto;
    font-size: var(--ui-font-11, 11px);
    color: var(--desc-color);
    opacity: 0.85;
    min-width: var(--ui-layout-52, 52px);
    text-align: right;
  }

  .tl-summary {
    display: flex;
    gap: var(--ui-space-48, 48px);
    padding: var(--ui-space-20, 20px);
    border-radius: 12px;
    background: linear-gradient(110deg, var(--workspace-purple-selected), var(--surface-card-bg));
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    b {
      display: block;
      color: var(--text-color);
      font-size: var(--ui-font-24, 24px);
      margin-top: var(--ui-space-6, 6px);
    }
  }
  .tl-row {
    position: relative;
    gap: var(--ui-space-14, 14px);
    padding: var(--ui-space-12, 12px);
    --accent: var(--workspace-purple-text);
    &.event-note {
      --accent: var(--resource-note-color);
    }
    &.event-file {
      --accent: var(--resource-file-color);
    }
    &.event-milestone {
      background: var(--workspace-purple-selected);
      border-radius: 10px;
      .tl-kind {
        color: var(--workspace-purple-text);
        font-weight: 600;
      }
    }
    .tl-icon {
      width: var(--ui-layout-36, 36px);
      height: var(--ui-layout-36, 36px);
      color: var(--accent);
      background: color-mix(in srgb, var(--accent) 10%, var(--surface-card-bg));
      border-radius: 10px;
    }
    .tl-label {
      flex-direction: column;
      gap: var(--ui-space-2, 2px);
    }
    .tl-kind {
      white-space: normal;
    }
    .tl-name {
      max-width: 100%;
      font-weight: 600;
      font-size: var(--ui-font-14, 14px);
    }
    .tl-time {
      order: -1;
      text-align: start;
      min-width: var(--ui-layout-80, 80px);
      font-size: var(--ui-font-13, 13px);
    }
  }
</style>
