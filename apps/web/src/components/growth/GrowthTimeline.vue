<template>
  <div class="tl" :class="{ 'tl--dialog': weekExp != null, 'tl--mobile': mobile }">
    <template v-if="weekExp != null">
      <header class="tl-summary">
        <span>{{ t('growth.guide.week') }} <b>+{{ n(weekExp) }}</b></span>
        <span v-if="dailyExp != null">{{ t('growth.taskTodayExperience') }} <b>+{{ n(dailyExp) }}</b></span>
      </header>
      <BTabs v-model:active-tab="active" class="growth-segments" :options="filters" variant="segment" />
      <div class="tl-count" role="status">
        <span>{{ t('growth.guide.recentCount', { n: items.length }, items.length) }}
          <template v-if="active !== 'all'"> · {{ t('growth.guide.matches', { n: filtered.length }, filtered.length) }}</template>
        </span>
        <span>{{ t('growth.guide.recentLimit') }}</span>
      </div>
    </template>
    <h3 v-else>{{ t('growth.dashTimeline') }}</h3>
    <div v-if="!filtered.length" class="tl-empty">
      <template v-if="active === 'milestone'">
        <SvgIcon :src="icon.growth.level" size="32" />
        <strong>{{ t('growth.guide.noLevel') }}</strong>
        <span v-if="growth">Lv.{{ growth.level }} {{ t('growth.ranks.' + growth.level) }} ·
          {{ growth.isMax ? t('growth.overview.maxReached') : t('growth.overview.toNextLevel',
            { n: n(growth.expToNext), lv: growth.level + 1, name: t('growth.ranks.' + (growth.level + 1)) }) }}
        </span>
        <BButton size="small" @click="$emit('levels')">{{ t('growth.viewAllRanks') }}</BButton>
      </template>
      <template v-else>{{ t(active === 'all' ? 'growth.timelineEmpty' : 'growth.guide.noMatch') }}</template>
    </div>
    <div v-else :key="active" ref="list" class="tl-list">
      <div v-for="row in rows" :key="row.index" class="tl-row">
        <span v-if="!mobile" class="tl-date">{{ row.date }}</span>
        <GrowthTaskIcon :task-key="iconKey(row.item.source)" compact />
        <div class="tl-label">
          <span class="tl-kind" :class="{ alone: !row.item.name }">{{ labelOf(row.item) }}</span>
          <BPopover v-if="row.item.name" class="tl-name" trigger="click" placement="top-left">
            <BButton type="text" size="small" :aria-label="row.item.name"><span>{{ row.item.name }}</span></BButton>
            <template #content><div class="tl-full">{{ row.item.name }}<small>{{ row.timestamp }}</small></div></template>
          </BPopover>
          <BButton v-if="row.count > 1" class="tl-toggle" type="text" size="small"
            :aria-expanded="expanded.has(row.index)" @click="toggle(row.index)">
            {{ expanded.has(row.index) ? t('common.collapse') : t('growth.guide.groupCount', { n: row.count }) }}
            <SvgIcon class="tl-chevron" :src="icon.arrow_right" size="13" />
          </BButton>
          <b v-if="row.item.amount > 0" class="tl-exp">+{{ row.item.amount }}</b>
        </div>
        <time :datetime="row.item.time" :title="row.timestamp">{{ row.time }}</time>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { Growth, TimelineItem } from '@/composables/useGrowth.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';

  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import GrowthTaskIcon from './GrowthTaskIcon.vue';
  import { aggregateTimeline } from '@/utils/growthOverview';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  const props = defineProps<{
    items: TimelineItem[];
    weekExp?: number;
    dailyExp?: number;
    growth?: Growth | null;
    mobile?: boolean;
  }>();
  defineEmits<{ levels: [] }>();
  const list = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(list);
  const { t, te, locale, n } = useI18n();
  const active = ref('all');
  const expanded = ref(new Set<number>());
  watch([active, () => props.items], () => expanded.value.clear());
  function toggle(index: number) {
    if (expanded.value.has(index)) expanded.value.delete(index);
    else expanded.value.add(index);
  }
  const filters = computed(() =>
    ['all', 'milestone', 'note', 'bookmark', 'file'].map((key, i) => ({
      key,
      label: t('growth.guide.' + [props.mobile ? 'recentShort' : 'recent', props.mobile ? 'levelsShort' : 'levels',
        'notes', 'bookmarks', 'files'][i]),
    })),
  );
  const filtered = computed(() =>
    active.value === 'all' ? props.items : props.items.filter((item) => item.source === active.value),
  );

  // 只在最近记录中折叠同日相邻的文件。筛选页始终逐条展示，匹配数按原记录计算。
  const rows = computed(() => {
    const items = filtered.value;
    const groups = active.value === 'all' && props.weekExp != null ? aggregateTimeline(items) : [];
    const batches = new Map<number, number>();
    let start = 0;
    for (const group of groups) {
      if (group.source === 'file' && group.count > 1) batches.set(start, group.count);
      start += group.count;
    }
    const clock = new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit', hour12: false });
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const result = [];
    let previous = '';
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      const count = batches.get(index) || 1;
      const date = new Date(String(item.time).replace(' ', 'T'));
      const valid = !Number.isNaN(date.getTime());
      const day = date.toDateString();
      const label = !valid ? '' : day === today.toDateString() ? t('growth.guide.today')
        : day === yesterday.toDateString() ? t('growth.guide.yesterday')
        : date.toLocaleDateString(locale.value, {
            year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric', month: 'short', day: 'numeric',
          });
      const time = valid ? clock.format(date) : item.time;
      result.push({
        item, index, count,
        date: day === previous ? '' : label,
        time: props.mobile ? label + ' ' + time : time,
        timestamp: valid ? date.toLocaleString(locale.value) : item.time,
      });
      previous = day;
      if (!expanded.value.has(index)) index += count - 1;
    }
    return result;
  });
  function iconKey(source: string) {
    return ({ bookmark: 'first_bookmark', note: 'first_note', file: 'first_file' } as Record<string, string>)[source] || 'level';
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
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  @import './growthSegments.less';

  .tl {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: .ui-space(14px)[];
    color: var(--text-color);
    font-size: .ui-font(13px)[];
    h3 { margin: 0; }
  }
  .tl--dialog { height: min(62vh, var(--ui-layout-540, 540px)); }
  .tl--dialog.tl--mobile {
    height: 100%;
    padding: .ui-space(16px)[] .ui-space(14px)[] max(env(safe-area-inset-bottom), .ui-space(12px)[]);
    box-sizing: border-box;
  }
  .tl-summary, .tl-count {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: .ui-space(4px)[] .ui-space(28px)[];
    color: var(--desc-color);
  }
  .tl-summary {
    font-size: .ui-font(14px)[];
    b { margin-left: .ui-space(4px)[]; color: var(--text-color); font-size: .ui-font(18px)[]; }
  }
  .tl-count { justify-content: space-between; gap: .ui-space(4px)[]; font-size: .ui-font(12px)[]; }
  .tl-list, .tl-empty { min-height: 0; overflow: auto; overscroll-behavior: contain; }
  .tl-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: .ui-space(12px)[];
    padding: .ui-space(42px)[] .ui-space(10px)[];
    color: var(--desc-color);
    strong { color: var(--text-color); font-size: .ui-font(16px)[]; }
  }
  .tl-row {
    display: grid;
    grid-template-columns: .ui-layout(88px)[] auto minmax(0, 1fr) auto;
    align-items: center;
    gap: .ui-space(12px)[];
    min-height: .ui-layout(54px)[];
    time { font-size: .ui-font(12px)[]; font-variant-numeric: tabular-nums; color: var(--desc-color); }
  }
  .tl-date { font-weight: 550; }
  .tl-label { display: flex; align-items: center; gap: .ui-space(10px)[]; min-width: 0; }
  .tl-kind { color: var(--desc-color); flex: none; min-width: .ui-layout(64px)[]; }
  .tl-kind.alone { flex: 1; min-width: 0; color: var(--text-color); font-weight: 600; }
  .tl-label .tl-name {
    min-width: 0;
    flex: 1;
    display: block;
    .b_btn {
      max-width: 100%;
      padding: 0;
      color: var(--text-color);
      font-weight: 600;
      font-size: .ui-font(14px)[];
      &:hover { color: var(--workspace-purple-text); }
      span { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    }
  }
  .tl-full {
    max-width: min(75vw, .ui-layout(360px)[]);
    padding: .ui-space(10px)[] .ui-space(14px)[];
    line-height: 1.6;
    overflow-wrap: anywhere;
    font-size: .ui-font(14px)[];
    small { display: block; color: var(--desc-color); }
  }
  .tl-toggle.b_btn { flex: none; padding: 0 .ui-space(4px)[]; }
  .tl-toggle .tl-chevron { transform: rotate(90deg); }
  .tl-toggle[aria-expanded=true] .tl-chevron { transform: rotate(-90deg); }
  .tl-exp { color: var(--workspace-purple-text); }
  .tl--mobile {
    .tl-summary { justify-content: space-between; gap: .ui-space(6px)[]; font-size: .ui-font(13px)[]; }
    .tl-row {
      grid-template-columns: auto minmax(0, 1fr);
      grid-template-rows: auto auto;
      gap: 0 .ui-space(10px)[];
      padding: .ui-space(10px)[] 0;
      & + .tl-row { border-top: 1px solid var(--surface-divider-color); }
      > :first-child { grid-row: 1 / 3; }
      time { grid-area: 1 / 2; justify-self: end; }
    }
    .tl-label { grid-area: 1 / 2 / 3; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 .ui-space(6px)[]; }
    .tl-kind { grid-column: 1 / -1; padding-right: 48%; font-size: .ui-font(12px)[]; }
    .tl-kind.alone { grid-row: 2; padding: 0; font-size: .ui-font(14px)[]; }
    .tl-name { grid-row: 2; }
  }
</style>
