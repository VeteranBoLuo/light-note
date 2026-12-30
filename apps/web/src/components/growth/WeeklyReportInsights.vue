<template>
  <section v-if="!report.total" class="wr-empty" :class="{ 'is-current': report.kind === 'current' }">
    <div class="wr-art" aria-hidden="true"></div>
    <h3>{{ emptyTitle }}</h3>
    <template v-if="report.inProgress && !readOnly && !report.draftNotes.length">
      <p>{{ t('growth.wrItemsEmptyHint') }}</p>
      <BButton type="primary" :leading-icon="icon.resource.note" @click="emit('navigate', '/noteLibrary')">
        {{ t('growth.wrItemsEmptyAction') }}
      </BButton>
    </template>
    <div v-if="report.kind === 'current'" class="wr-empty-last">
      <template v-if="lastWeek">
        <span>{{ t('growth.wrLastWeekSummary', { summary: summaryText(lastWeek) }) }}</span>
        <BButton type="text" trailing-chevron @click="emit('show-last')">{{ t('growth.wrSeeLastWeek') }}</BButton>
      </template>
    </div>
  </section>

  <div v-else class="wr-overview" :class="{ 'is-mobile': isMobile }">
    <section class="wr-hero" :class="{ 'is-short': headline.length === 1 }">
      <div class="wr-hero-main">
        <h3 class="wr-headline">
          <i18n-t
            v-for="part in headline"
            :key="part.key"
            :keypath="part.key"
            :plural="part.n"
            tag="span"
            scope="global"
          >
            <template #n>
              <b>{{ part.n }}</b>
            </template>
          </i18n-t>
        </h3>
        <p class="wr-meta">
          <b v-if="report.prev" :class="`is-${direction}`">{{ comparison }}</b>
          <span v-for="text in metaTexts" :key="text">{{ text }}</span>
        </p>
        <ol class="wr-bars" :aria-label="t('growth.wrDailyRecords')">
          <li
            v-for="day in bars"
            :key="day.key"
            class="wr-bar"
            :class="{ 'is-today': day.isToday, 'is-future': day.future, 'is-zero': !day.total }"
          >
            <BTooltip class="wr-bar-hit" :title="day.tip" :disabled="!day.total" always>
              <span class="wr-bar-plot" role="img" :aria-label="day.tip">
                <b v-if="day.total">{{ day.total }}</b>
                <i :style="day.total ? { height: day.height } : undefined"></i>
              </span>
            </BTooltip>
            <span class="wr-bar-day" aria-hidden="true">{{ day.label }}</span>
          </li>
        </ol>
      </div>
      <div class="wr-art" aria-hidden="true"></div>
    </section>

    <div v-if="groups.length" class="wr-lists" :class="{ 'is-single': groups.length === 1 }">
      <section v-for="group in groups" :key="group.key" class="wr-list">
        <header>
          <h4>{{ group.title }}</h4>
          <small v-if="group.meta">{{ group.meta }}</small>
          <BButton
            v-if="group.items.length > PREVIEW_COUNT"
            class="wr-list-more"
            type="text"
            size="inline"
            :aria-expanded="group.expanded"
            @click="toggle(group.key)"
          >
            {{ t(group.expanded ? 'growth.wrItemsCollapse' : 'growth.wrItemsAll') }}
            <SvgIcon :src="icon.pagination.chevron" size="10" aria-hidden="true" :class="{ 'is-up': group.expanded }" />
          </BButton>
        </header>
        <WeeklyReportItemList
          :items="group.expanded ? group.items : group.items.slice(0, PREVIEW_COUNT)"
          @open="openEntry"
        />
        <p v-if="group.expanded && group.limited" class="wr-list-note">
          {{ t('growth.wrItemsLimited', { n: group.items.length }) }}
        </p>
      </section>
    </div>
    <!-- 通知快照和管理员查看时没有标题，改为展示各类数量。 -->
    <ul v-else class="wr-breakdown">
      <li v-for="type in typeCounts(report)" :key="type.key">
        <span>{{ type.label }}</span>
        <b>{{ type.n }}</b>
      </li>
    </ul>

    <div v-if="challenge" class="wr-challenge">
      <SvgIcon :src="icon.growth.reward" size="16" aria-hidden="true" />
      <p>
        <b>{{ t('growth.wrChallengeTitle') }}</b>
        <span>{{ challenge.text }}</span>
      </p>
      <BButton type="text" trailing-chevron @click="emit('navigate', challengesRoute)">
        {{ t(challenge.claimable ? 'growth.wrChallengeGoClaim' : 'growth.wrChallengeView') }}
      </BButton>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { RouteLocationRaw } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useGrowth } from '@/composables/useGrowth';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { resolveGrowthActionRoute } from '@/utils/growthNavigation';
  import { resolveResourceRoute } from '@/utils/resourceNavigation';
  import {
    WEEKLY_REPORT_TYPES,
    weeklyReportDirection,
    type NormalizedWeeklyReport,
    type WeeklyReportChartDay,
    type WeeklyReportEntry,
    type WeeklyReportTypeKey,
  } from '@/utils/weeklyReport';
  import WeeklyReportItemList from './WeeklyReportItemList.vue';

  const props = defineProps<{
    report: NormalizedWeeklyReport;
    readOnly?: boolean;
    /** 本周还没有记录时，用上周的数量提供回看入口。 */
    lastWeek?: NormalizedWeeklyReport | null;
  }>();
  const emit = defineEmits<{ navigate: [target: RouteLocationRaw]; 'show-last': [] }>();
  const { t, locale } = useI18n();
  const isMobile = useMobileLayout();

  const PREVIEW_COUNT = 4;
  /** 少量记录不拉满柱高，避免一天一条看起来像高峰。 */
  const BAR_FULL_COUNT = 4;
  const TYPE_LABELS: Record<WeeklyReportTypeKey, string> = {
    bookmarks: 'growth.wrTypeBookmark',
    notes: 'growth.wrTypeNote',
    files: 'growth.wrTypeFile',
    todos: 'growth.wrTypeTodo',
    organized: 'growth.wrTypeOrganized',
  };

  const separator = computed(() => (locale.value.startsWith('zh') ? '，' : ', '));

  function typeCounts(source: Pick<WeeklyReportChartDay, 'counts'>, keys = WEEKLY_REPORT_TYPES) {
    return keys.map((key) => ({ key, n: source.counts[key], label: t(TYPE_LABELS[key]) })).filter(({ n }) => n > 0);
  }

  /** 按「完成待办、新增资料、整理」排列有数量的部分；没有的类型不出现。 */
  function summaryParts(report: NormalizedWeeklyReport) {
    return [
      { key: 'growth.wrSummaryTodos', n: report.counts.todos },
      { key: 'growth.wrSummaryItems', n: report.created },
      { key: 'growth.wrSummaryOrganized', n: report.counts.organized },
    ].filter(({ n }) => n > 0);
  }
  function partText({ key, n }: { key: string; n: number }) {
    return t(key, { n }, n);
  }
  function summaryText(report: NormalizedWeeklyReport) {
    return summaryParts(report).map(partText).join(separator.value);
  }

  // 标题最多放两项，第三项移到说明行，保证桌面一行、手机两行。
  const headline = computed(() => summaryParts(props.report).slice(0, 2));
  const metaTexts = computed(() => [
    ...summaryParts(props.report).slice(2).map(partText),
    ...(props.report.activeDays
      ? [t('growth.wrActiveDays', { n: props.report.activeDays }, props.report.activeDays)]
      : []),
  ]);

  const emptyTitle = computed(() => {
    if (props.report.draftNotes.length) return t('growth.wrEmptyEdited');
    if (props.report.inProgress) {
      return t(props.report.elapsedDays <= 2 ? 'growth.wrEmptyFresh' : 'growth.wrEmptyCurrent');
    }
    return t('growth.wrEmptyPast');
  });

  /* ---------- 对比与每日记录 ---------- */
  const direction = computed(() => weeklyReportDirection(props.report.total - props.report.prevTotal));
  const comparison = computed(() => {
    const delta = props.report.total - props.report.prevTotal;
    const base = t(props.report.inProgress ? 'growth.wrBaseCurrent' : 'growth.wrBaseLast');
    if (direction.value === 'up') return `↑ ${t('growth.wrDeltaMore', { base, n: delta })}`;
    if (direction.value === 'down') return `↓ ${t('growth.wrDeltaLess', { base, n: -delta })}`;
    return t('growth.wrDeltaSame', { base });
  });

  function weekday(day: string, style: 'short' | 'narrow') {
    if (!day) return '';
    return new Intl.DateTimeFormat(locale.value, { weekday: style, timeZone: 'UTC' }).format(
      Date.parse(`${day}T00:00:00Z`),
    );
  }
  const bars = computed(() => {
    const full = Math.max(BAR_FULL_COUNT, ...props.report.days.map((day) => day.total));
    // 中文用单字，七天在手机上也不挤；英文单字母会重复，保留三字母缩写。
    const labelStyle = locale.value.startsWith('zh') ? 'narrow' : 'short';
    return props.report.days.map((day, index) => {
      const name = day.isToday ? t('growth.wrToday') : weekday(day.day, 'short');
      const parts = typeCounts(day).map(({ label, n }) => `${label} ${n}`);
      return {
        ...day,
        key: day.day || index,
        label: day.isToday ? name : weekday(day.day, labelStyle),
        height: `calc(var(--wr-bar-max) * ${(day.total / full).toFixed(3)})`,
        tip: day.future ? name : `${name} · ${parts.join(separator.value) || t('growth.wrNoRecords')}`,
      };
    });
  });

  /* ---------- 完成的待办与新增资料 ---------- */
  const expandedKeys = ref(new Set<string>());
  watch(
    () => [props.report.kind, props.report.start],
    () => {
      expandedKeys.value = new Set();
    },
  );
  function toggle(key: string) {
    const next = new Set(expandedKeys.value);
    if (!next.delete(key)) next.add(key);
    expandedKeys.value = next;
  }
  const groups = computed(() => {
    const { items, completedTodos, created, counts } = props.report;
    return [
      { key: 'todos', title: t('growth.wrDoneTodos'), meta: '', items: completedTodos || [], total: counts.todos },
      {
        key: 'items',
        title: t('growth.wrNewItems'),
        meta: typeCounts(props.report, ['notes', 'bookmarks', 'files'])
          .map(({ label, n }) => `${label} ${n}`)
          .join(' · '),
        items: (items || []) as WeeklyReportEntry[],
        total: created,
      },
    ]
      .filter((group) => group.items.length)
      .map((group) => ({
        ...group,
        expanded: expandedKeys.value.has(group.key),
        limited: group.items.length < group.total,
      }));
  });
  function openEntry(entry: WeeklyReportEntry) {
    const target = resolveResourceRoute(entry);
    if (target) emit('navigate', target);
  }

  /* ---------- 本周挑战：只给进度和入口，领取在任务页完成 ---------- */
  const { weekly, loadWeekly } = useGrowth();
  watch(
    () => props.report.kind === 'current' && props.report.total > 0,
    (needed) => {
      if (needed) void loadWeekly();
    },
    { immediate: true },
  );
  const challenge = computed(() => {
    const list = props.report.kind === 'current' ? weekly.value?.challenges || [] : [];
    if (!list.length) return null;
    const done = list.filter((item) => item.done).length;
    const claimable = list.filter((item) => item.claimable).length;
    const progress = isMobile.value
      ? [done, list.length].join(' / ')
      : t('growth.wrChallengeProgress', { done, total: list.length });
    const earned = weekly.value?.earnedPoints || 0;
    const status = claimable
      ? t(isMobile.value ? 'growth.wrChallengeReady' : 'growth.wrChallengeClaimable', { n: claimable }, claimable)
      : earned > 0 ? t('growth.wrChallengeEarned', { n: earned }, earned) : '';
    return {
      claimable,
      text: status ? [progress, status].join(separator.value)
        : done === list.length ? t('growth.wrChallengeAllDone') : progress,
    };
  });
  const challengesRoute = computed(() => resolveGrowthActionRoute('open_weekly_challenges', isMobile.value)!);
</script>

<style scoped lang="less">
  h3,
  h4,
  p,
  ol,
  ul {
    margin: 0;
    padding: 0;
  }
  ol,
  ul {
    list-style: none;
  }

  .wr-art {
    aspect-ratio: 5 / 2;
    background: url('@/assets/workshop/book.webp') center / contain no-repeat;
    // 浅色插画的底色接近纯白，提亮到纯白后与浅紫底色相乘，看不到图片边缘；深色版本自带透明底。
    filter: brightness(1.01);
    mix-blend-mode: multiply;
    pointer-events: none;
  }
  html[data-theme='night'] .wr-art {
    background-image: url('@/assets/workshop/book-night.webp');
    filter: none;
    mix-blend-mode: normal;
  }

  .wr-overview {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-16, 16px);
  }

  .wr-hero {
    --wr-bar-max: var(--ui-layout-68, 68px);
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, var(--ui-layout-320, 320px));
    align-items: center;
    column-gap: var(--ui-space-28, 28px);
    padding: var(--ui-space-22, 22px) var(--ui-space-24, 24px) var(--ui-space-18, 18px);
    border-radius: 16px;
    background: linear-gradient(105deg, var(--workspace-purple-selected), var(--surface-panel-bg));
  }
  .wr-hero-main {
    min-width: 0;
  }
  .wr-headline {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 var(--ui-space-14, 14px);
    color: var(--text-color);
    font-size: var(--ui-font-21, 21px);
    font-weight: 600;
    line-height: 1.3;
  }
  .wr-headline b {
    font-size: var(--ui-font-30, 30px);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .wr-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--ui-space-12, 12px);
    margin-top: var(--ui-space-2, 2px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .wr-meta b {
    font-weight: 500;
  }
  .wr-meta b.is-up {
    color: var(--success-color);
    font-weight: 600;
  }

  .wr-bars {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    align-items: end;
    margin-top: var(--ui-space-14, 14px);
    // 首列柱子居中于列内，左移后与标题左缘对齐。
    margin-left: calc(var(--ui-space-14, 14px) * -1);
  }
  .wr-bar {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    min-width: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .wr-bar-hit {
    justify-content: center;
    width: 100%;
  }
  .wr-bar-plot {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-5, 5px);
    width: 100%;
  }
  .wr-bar-plot b {
    color: var(--text-color);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }
  .wr-bar-plot i {
    box-sizing: border-box;
    width: var(--ui-layout-22, 22px);
    border-radius: 5px 5px 0 0;
    background: linear-gradient(180deg, #8b83ff, var(--primary-color));
  }
  .wr-bar.is-zero .wr-bar-plot i {
    height: var(--ui-layout-3, 3px);
    border-radius: 3px;
    background: var(--button-outline);
  }
  // 未到的日子用点线，与没有记录的实线区分。
  .wr-bar.is-future .wr-bar-plot i {
    border-bottom: 2px dotted var(--button-outline);
    border-radius: 0;
    background: none;
  }
  .wr-bar.is-today .wr-bar-day {
    color: var(--workspace-purple-text);
    font-weight: 600;
  }

  .wr-lists {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-32, 32px);
  }
  .wr-lists.is-single {
    grid-template-columns: minmax(0, 1fr);
  }
  .wr-list {
    min-width: 0;
  }
  .wr-list header {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    min-height: var(--ui-control-28, 28px);
  }
  .wr-list h4 {
    flex: none;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
  }
  .wr-list small,
  .wr-list-note {
    min-width: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .wr-list small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .wr-list-more.b_btn {
    flex: none;
    gap: var(--ui-space-5, 5px);
    margin-left: auto;
    padding-inline: var(--ui-space-4, 4px) 0;
  }
  .wr-list-more .is-up {
    transform: rotate(180deg);
  }
  .wr-list-note {
    margin-top: var(--ui-space-8, 8px);
  }

  .wr-breakdown {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(var(--ui-layout-120, 120px), 1fr));
    gap: var(--ui-space-12, 12px);
  }
  .wr-breakdown li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .wr-breakdown b {
    color: var(--text-color);
    font-size: var(--ui-font-18, 18px);
    font-variant-numeric: tabular-nums;
  }

  .wr-challenge {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding-top: var(--ui-space-8, 8px);
    border-top: 1px solid var(--surface-divider-color);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-13, 13px);
  }
  .wr-challenge .b_btn {
    padding-right: 0;
  }
  .wr-challenge p {
    flex: 1;
    min-width: 0;
    color: var(--desc-color);
    line-height: 1.5;
  }
  .wr-challenge p b {
    margin-right: var(--ui-space-8, 8px);
    color: var(--text-color);
    font-weight: 600;
  }

  .wr-empty {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding-bottom: var(--ui-space-24, 24px);
    background: radial-gradient(closest-side at 50% 40%, var(--workspace-purple-selected), transparent);
    text-align: center;
  }
  .wr-empty .wr-art {
    width: min(100%, var(--ui-layout-330, 330px));
  }
  .wr-empty h3 {
    margin-top: var(--ui-space-6, 6px);
    color: var(--text-color);
    font-size: var(--ui-font-22, 22px);
    font-weight: 600;
    line-height: 1.4;
  }
  .wr-empty p {
    margin: var(--ui-space-4, 4px) 0 var(--ui-space-20, 20px);
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.6;
  }
  // 上周摘要异步返回。先留一行按钮高度，上下平分剩余空间，摘要换行时向下展开。
  .wr-empty.is-current::before {
    content: '';
    flex: 1 0 0;
  }
  .wr-empty-last {
    display: flex;
    flex: 1 0 var(--ui-control-32, 32px);
    min-height: 0;
    flex-wrap: wrap;
    align-content: flex-start;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
    margin-top: var(--ui-space-20, 20px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }

  /* 手机：主题区纵向排列，插画移到右上角；列表各自成卡片。 */
  .wr-overview.is-mobile {
    /* ui-density-fixed: 移动端固定标准密度 */
    gap: 12px;
  }
  .is-mobile .wr-hero {
    display: block;
    /* ui-density-fixed: 移动端固定标准密度 */
    padding: 16px;
  }
  .is-mobile .wr-hero .wr-art {
    position: absolute;
    /* ui-density-fixed: 移动端固定标准密度 */
    top: 8px;
    /* ui-density-fixed: 移动端固定标准密度 */
    right: 8px;
    width: 46%;
  }
  .is-mobile .wr-headline {
    position: relative;
    z-index: 1;
    flex-direction: column;
    align-items: flex-start;
    /* ui-density-fixed: 移动端固定标准密度 */
    font-size: 18px;
    // 移动渲染基线会把 600 降为常规字重，标题用 700 保留层级。
    font-weight: 700;
  }
  .is-mobile .wr-headline b {
    /* ui-density-fixed: 移动端固定标准密度 */
    font-size: 28px;
  }
  .is-mobile .wr-meta {
    /* ui-density-fixed: 移动端固定标准密度 */
    margin-top: 6px;
  }
  // 标题只有一行时，说明行与插画等高，限宽换行以免压到插画。
  .is-mobile .is-short .wr-meta {
    max-width: 52%;
  }
  .is-mobile .wr-bars {
    margin-left: 0;
  }
  .is-mobile .wr-lists {
    display: contents;
  }
  .is-mobile .wr-list,
  .is-mobile .wr-challenge {
    border: 0;
    border-radius: var(--mobile-surface-radius);
    background: var(--card-background);
  }
  .is-mobile .wr-list {
    /* ui-density-fixed: 移动端固定标准密度 */
    padding: 12px 16px 6px;
  }
  .is-mobile .wr-list h4 {
    /* ui-density-fixed: 移动端固定标准密度 */
    font-size: 16px;
    font-weight: 700;
  }
  .is-mobile .wr-list-note {
    /* ui-density-fixed: 移动端固定标准密度 */
    margin: 4px 0 8px;
  }
  .is-mobile .wr-breakdown li {
    background: var(--card-background);
  }
  .is-mobile .wr-challenge {
    /* ui-density-fixed: 移动端列表行使用固定触控高度 */
    min-height: 52px;
    /* ui-density-fixed: 移动端固定标准密度 */
    padding: 6px 16px;
    /* ui-density-fixed: 移动端固定标准密度 */
    font-size: 14px;
  }
  .is-mobile .wr-challenge .b_btn {
    flex: none;
    padding-inline: 0;
    font-size: var(--ui-font-13, 13px);
  }
  .is-mobile .wr-challenge p b {
    display: block;
    margin: 0;
    font-weight: 700;
  }
  html.light-note-mobile-rendering .wr-empty h3 {
    font-weight: 700;
  }
</style>
