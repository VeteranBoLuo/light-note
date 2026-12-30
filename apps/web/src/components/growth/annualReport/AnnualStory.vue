<template>
  <article
    class="ar-story"
    v-auto-scrollbar
    :class="[
      `theme-${chapter}`,
      `is-${variant}`,
      {
        enter: animate,
        largeCount: overview.total >= 1000,
        monthly,
        many: chapter === 'overview' && typeBars.length > 3,
      },
    ]"
  >
    <template v-if="chapter === 'cover'">
      <div class="ribbon rise">{{ t('annualReport.album.ribbon') }}</div>
      <div class="cover-year rise" style="--i: 1">{{ report.year }}</div>
      <h2 class="cover-title rise" style="--i: 2">{{ t('annualReport.cover.title', { name: displayName }) }}</h2>
      <div class="letter" aria-hidden="true"></div>
      <p class="cover-copy rise" style="--i: 3">
        <span v-if="overview.first?.date">{{
          t('annualReport.album.beginning', {
            date: formatAnnualDate(overview.first.date, locale),
            type: t('annualReport.types.' + overview.first.type),
          })
        }}</span>
        {{
          report.profile?.joinDays
            ? t('annualReport.album.days', { days: number(report.profile.joinDays), total: number(overview.total) })
            : t('annualReport.cover.total', { total: number(overview.total) })
        }}
      </p>
      <div class="cover-cta rise" style="--i: 4">
        <BButton type="primary" class="pill" size="large" trailing-chevron @click.stop="emit('next')">{{
          t('annualReport.cover.start')
        }}</BButton>
        <BButton
          v-if="variant === 'immersive'"
          type="text"
          class="ghost"
          trailing-chevron
          @click.stop="emit('poster')"
          >{{ t('annualReport.directPoster') }}</BButton
        >
      </div>
    </template>

    <template v-else-if="chapter === 'overview'">
      <Kicker :icon="icon.organize.spark" :label="t('annualReport.overview.kicker')" />
      <div class="s-head rise" style="--i: 1">
        <div class="s-big">
          {{ count(overview.total) }}<small>{{ t('annualReport.overview.unit') }}</small>
        </div>
      </div>
      <p class="s-lead rise" style="--i: 2">{{ overviewLead }}</p>
      <div class="s-body">
        <div class="bars">
          <div v-for="(item, index) in typeBars" :key="item.type" class="bar-row rise" :style="{ '--i': index + 3 }">
            <span class="bar-icon" :style="{ color: ANNUAL_TYPE_META[item.type].story }">
              <SvgIcon :density-aware="false" :src="ANNUAL_TYPE_META[item.type].icon" size="18" />
            </span>
            <span class="bar-label">{{ t(`annualReport.types.${item.type}`) }}</span>
            <span class="bar-track">
              <i
                class="grow"
                :style="{ '--i': index, width: `${item.ratio}%`, background: ANNUAL_TYPE_META[item.type].dot }"
              />
            </span>
            <span class="bar-value">{{ count(item.value) }}</span>
          </div>
        </div>
        <AnnualMoments :rows="moments" :immersive="variant === 'immersive'" class="rise" style="--i: 5" />
      </div>
      <StoryFoot
        :text="
          overview.batchExcluded
            ? t('annualReport.overview.batch', { n: number(overview.batchExcluded) })
            : t('annualReport.overview.foot')
        "
        :detail="detailLabel"
        @detail="emit('details')"
      />
    </template>

    <template v-else-if="chapter === 'rhythm' && rhythm">
      <Kicker :icon="icon.todoWorkspace.calendar" :label="t('annualReport.rhythm.kicker')" />
      <div class="s-head rise" style="--i: 1">
        <div class="s-big"
          >{{ count(rhythm.activeDays) }}<small>{{ t('annualReport.rhythm.unit') }}</small></div
        >
      </div>
      <i18n-t
        scope="global"
        v-if="rhythm.longestStreak.days >= 2"
        keypath="annualReport.rhythm.streak"
        tag="p"
        class="s-lead rise"
        style="--i: 2"
      >
        <template #days
          ><b>{{ t('annualReport.rhythm.streakDays', { n: rhythm.longestStreak.days }) }}</b></template
        >
        <template #range>{{ streakRange }}</template>
      </i18n-t>
      <p v-else class="s-lead rise" style="--i: 2">{{ t('annualReport.rhythm.noStreak') }}</p>
      <div class="s-body">
        <div class="cal rise" style="--i: 3" aria-hidden="true">
          <template v-for="row in calendar" :key="row.month">
            <span class="cal-month">{{ row.month }}</span>
            <i v-for="cell in row.cells" :key="cell.key" :class="cell.className" />
          </template>
        </div>
        <div class="cal-legend rise" style="--i: 4">
          {{ t('annualReport.rhythm.less') }}
          <i class="l0" /><i class="l1" /><i class="l2" /><i class="l3" /><i class="l4" />
          {{ t('annualReport.rhythm.more') }}
        </div>
        <div class="tiles push rise" style="--i: 5">
          <div v-if="rhythm.busiestMonth" class="tile">
            <b>{{ t('annualReport.rhythm.month', { n: rhythm.busiestMonth.month }) }}</b>
            <span>{{ t('annualReport.rhythm.busiestMonth') }}</span>
          </div>
          <div v-if="rhythm.busiestDay" class="tile">
            <b>{{ t('annualReport.rhythm.busiestCount', { n: rhythm.busiestDay.count }) }}</b>
            <span>{{
              t('annualReport.rhythm.busiestDay', { date: formatAnnualDate(rhythm.busiestDay.date, locale) })
            }}</span>
          </div>
          <div class="tile">
            <b>{{ t('annualReport.rhythm.days', { n: rhythm.longestStreak.days }) }}</b>
            <span>{{ t('annualReport.rhythm.longest') }}</span>
          </div>
        </div>
      </div>
      <StoryFoot :text="t('annualReport.rhythm.foot')" />
    </template>

    <template v-else-if="chapter === 'notes' && notes">
      <Kicker :icon="icon.organize.spark" :label="t('annualReport.notes.kicker')" />
      <div class="s-head rise" style="--i: 1">
        <div class="s-big"
          >{{ count(notes.count) }}<small>{{ t('annualReport.notes.unit') }}</small></div
        >
      </div>
      <p v-if="notes.chars && singleDay" class="s-lead rise" style="--i: 2">
        <i18n-t scope="global" keypath="annualReport.album.written" tag="span">
          <template #date>{{ singleDay }}</template>
          <template #chars
            ><b>{{ number(notes.chars) }}</b></template
          >
        </i18n-t>
        <br />{{ t('annualReport.album.average', { avg: number(notes.avgChars) }) }}
      </p>
      <p v-else class="s-lead rise" style="--i: 2">{{
        notes.chars
          ? t('annualReport.notes.lead', { chars: compact(notes.chars), avg: number(notes.avgChars) })
          : t('annualReport.notes.leadShort')
      }}</p>
      <div class="s-body">
        <AnnualMoments :rows="moments" :immersive="variant === 'immersive'" class="rise" style="--i: 5" />
        <div v-if="monthly" class="rise" style="--i: 5">
          <div class="mini-label">{{ notesMonthlyLabel }}</div>
          <div class="months">
            <i
              v-for="(value, index) in notes.perMonth"
              :key="index"
              class="growy"
              :class="{ peak: value > 0 && value === notesPeak }"
              :style="{ '--i': index, height: `${value ? Math.max(4, (value / notesPeak) * 100) : 0}%` }"
            />
          </div>
          <div class="months-label"
            ><span v-for="index in 12" :key="index">{{ index }}</span></div
          >
        </div>
      </div>
      <StoryFoot
        :text="t('annualReport.notes.foot')"
        :detail="detailLabel && t('annualReport.notes.detail')"
        @detail="emit('details')"
      />
    </template>

    <template v-else-if="chapter === 'bookmarks' && bookmarks">
      <Kicker :icon="icon.organize.spark" :label="t('annualReport.bookmarks.kicker')" />
      <div class="s-head rise" style="--i: 1">
        <div class="s-big"
          >{{ count(bookmarks.count) }}<small>{{ t('annualReport.bookmarks.unit') }}</small></div
        >
      </div>
      <p class="s-lead rise" style="--i: 2">{{
        singleDay && bookmarks.domains.length
          ? t('annualReport.album.saved', { date: singleDay })
          : bookmarks.domains.length
            ? t('annualReport.bookmarks.lead', { n: bookmarks.domains.length })
            : t('annualReport.bookmarks.busiest')
      }}</p>
      <div class="s-body domains">
        <div
          v-for="(item, index) in bookmarks.domains"
          :key="item.domain"
          class="domain rise"
          :style="{ '--i': index + 3 }"
        >
          <span class="favicon">{{ item.domain.charAt(0).toUpperCase() }}</span>
          <span class="domain-name">
            <span>{{ item.domain }}</span>
            <span class="domain-track"
              ><i class="grow" :style="{ '--i': index, width: `${(item.count / domainPeak) * 100}%` }"
            /></span>
          </span>
          <span class="domain-value">{{ count(item.count) }}</span>
        </div>
        <div
          v-if="bookmarks.busiestDay && (!singleDay || !bookmarks.domains.length)"
          class="glass push rise"
          style="--i: 8"
        >
          <div class="gl">{{ t('annualReport.bookmarks.busiest') }}</div>
          <div class="gv">
            {{ formatAnnualDate(bookmarks.busiestDay.date, locale) }}
            <small>· {{ t('annualReport.bookmarks.busiestValue', { n: bookmarks.busiestDay.count }) }}</small>
          </div>
        </div>
      </div>
      <StoryFoot
        :text="
          bookmarks.domains.length
            ? t('annualReport.album.top', { n: bookmarks.domains.length })
            : t('annualReport.bookmarks.foot')
        "
        :detail="detailLabel"
        @detail="emit('details')"
      />
    </template>

    <template v-else-if="chapter === 'keywords' && keywords && keywords.top.length">
      <Kicker :icon="icon.resource.tag" :label="t('annualReport.keywords.kicker')" />
      <div class="s-head rise" style="--i: 1">
        <span class="kw-main">
          <span class="kw-main-name">{{ keywords.top[0].name }}</span>
          <small>{{ t('annualReport.keywords.count', { n: keywords.top[0].count }) }}</small>
        </span>
      </div>
      <i18n-t scope="global" keypath="annualReport.keywords.lead" tag="p" class="s-lead rise" style="--i: 2">
        <template #tag>{{ keywords.top[0].name }}</template>
        <template #n
          ><b>{{ t('annualReport.keywords.count', { n: keywords.top[0].count }) }}</b></template
        >
      </i18n-t>
      <div class="s-body">
        <div class="kw-list">
          <span v-for="(tag, index) in keywords.top.slice(1)" :key="tag.id" class="kw pop" :style="{ '--i': index }">
            {{ tag.name }} <small>{{ tag.count }}</small>
          </span>
        </div>
        <div v-if="keywords.newTags.length" class="glass push rise" style="--i: 5">
          <div class="gl">{{ t('annualReport.keywords.newTags') }}</div>
          <div class="gv new-tags">
            <span v-for="tag in keywords.newTags" :key="tag.id">
              {{ tag.name }}
              <small v-if="tag.month">· {{ t('annualReport.keywords.since', { month: tag.month }) }}</small>
            </span>
          </div>
        </div>
      </div>
      <StoryFoot
        :text="t('annualReport.keywords.foot')"
        :detail="detailLabel && t('annualReport.keywords.detail')"
        @detail="emit('details')"
      />
    </template>

    <template v-else-if="chapter === 'time' && time && time.peakSegment">
      <Kicker :icon="icon.todoWorkspace.clock" :label="t('annualReport.time.kicker')" />
      <div class="s-head rise" style="--i: 1">
        <div class="s-big time-big">{{ t(`annualReport.time.segments.${time.peakSegment.key}`) }}</div>
      </div>
      <i18n-t scope="global" keypath="annualReport.time.lead" tag="p" class="s-lead rise" style="--i: 2">
        <template #share
          ><b>{{ time.peakSegment.share }}%</b></template
        >
        <template #hour
          ><b>{{ t('annualReport.time.hour', { n: time.peakHour ?? 0 }) }}</b></template
        >
      </i18n-t>
      <div class="s-body">
        <div class="rise" style="--i: 3">
          <div class="hours">
            <i
              v-for="(value, hour) in time.hours"
              :key="hour"
              class="growy"
              :class="{ peak: hour >= time.peakSegment.from && hour < time.peakSegment.to }"
              :style="{ '--i': hour, height: `${Math.max(2, (value / hoursPeak) * 100)}%` }"
            />
          </div>
          <div class="hours-axis">
            <span>{{ t('annualReport.time.axisStart') }}</span
            ><span>6</span><span>12</span><span>18</span>
            <span>{{ t('annualReport.time.axisEnd') }}</span>
          </div>
        </div>
        <div class="push rise" style="--i: 5">
          <div class="split">
            <i :style="{ width: `${time.weekdayShare}%` }" class="split-a" />
            <i :style="{ width: `${100 - time.weekdayShare}%` }" class="split-b" />
          </div>
          <div class="split-label">
            <span>{{ t('annualReport.time.weekday', { n: time.weekdayShare }) }}</span>
            <span>{{ t('annualReport.time.weekend', { n: 100 - time.weekdayShare }) }}</span>
          </div>
        </div>
      </div>
      <StoryFoot :text="t('annualReport.time.foot')" />
    </template>

    <template v-else-if="chapter === 'action' && action">
      <Kicker :icon="icon.todoWorkspace.checkSquare" :label="t('annualReport.action.kicker')" />
      <div class="s-head rise" style="--i: 1">
        <div v-if="action.todos" class="s-big"
          >{{ count(action.todos) }}<small>{{ t('annualReport.action.todosUnit') }}</small></div
        >
        <div v-else class="s-big"
          >{{ count(action.checkinDays) }}<small>{{ t('annualReport.action.checkinUnit') }}</small></div
        >
      </div>
      <i18n-t
        scope="global"
        :keypath="action.level > action.startLevel ? 'annualReport.action.levelUp' : 'annualReport.action.levelKeep'"
        tag="p"
        class="s-lead rise"
        style="--i: 2"
      >
        <template #from>{{ action.startLevel }}</template>
        <template #to
          ><b>Lv.{{ action.level }}</b></template
        >
      </i18n-t>
      <div class="s-body">
        <div class="tiles two">
          <div class="tile rise" style="--i: 3">
            <SvgIcon :density-aware="false" :src="icon.growth.checkin" size="18" />
            <b>{{ t('annualReport.rhythm.days', { n: count(action.checkinDays) }) }}</b>
            <span>{{ t('annualReport.action.checkin', { n: action.longestCheckinStreak }) }}</span>
          </div>
          <div class="tile rise" style="--i: 4">
            <SvgIcon :density-aware="false" :src="icon.growth.reward" size="18" />
            <b>{{ t('annualReport.action.achievementsValue', { n: count(action.achievements) }) }}</b>
            <span>{{ t('annualReport.action.achievements') }}</span>
          </div>
          <div class="tile rise" style="--i: 5">
            <SvgIcon :density-aware="false" :src="icon.growth.level" size="18" />
            <b>
              {{
                action.level > action.startLevel
                  ? t('annualReport.action.levelDelta', { n: action.level - action.startLevel })
                  : t('annualReport.action.levelSame')
              }}
            </b>
            <span>{{ t('annualReport.action.levelRange', { from: action.startLevel, to: action.level }) }}</span>
          </div>
          <div class="tile rise" style="--i: 6">
            <SvgIcon :density-aware="false" :src="icon.growth.coin" size="18" />
            <b>{{ count(action.points) }}</b>
            <span>{{ t('annualReport.action.points') }}</span>
          </div>
        </div>
      </div>
      <StoryFoot
        :text="
          action.since > (report.start || '')
            ? t('annualReport.action.foot', { date: formatAnnualDate(action.since, locale) })
            : t('annualReport.action.footFull')
        "
      />
    </template>
  </article>
</template>

<script setup lang="ts">
  import { computed, defineComponent, h, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { AnnualReportChapter, AnnualReportRecordType } from '@lightnote/shared/annual-report';
  import AnnualMoments from './AnnualMoments.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import {
    ANNUAL_RECORD_TYPES,
    ANNUAL_TYPE_META,
    annualChapterHasDetails,
    annualDayIndex,
    annualDayLevel,
    formatAnnualCompact,
    formatAnnualDate,
    formatAnnualNumber,
    type AnnualReport,
    type AnnualResourceItem,
  } from '@/utils/annualReport';

  const props = withDefaults(
    defineProps<{
      report: AnnualReport;
      chapter: AnnualReportChapter;
      variant?: 'card' | 'immersive';
      displayName: string;
    }>(),
    { variant: 'card' },
  );
  const emit = defineEmits<{ next: []; poster: []; details: [] }>();
  const { t, locale } = useI18n();

  const Kicker = defineComponent({
    props: { icon: { type: String, required: true }, label: String },
    setup: (kicker) => () =>
      h('div', { class: 'kicker rise', style: '--i: 0' }, [
        h(SvgIcon, { src: kicker.icon, size: '17' }),
        h('span', kicker.label),
      ]),
  });
  const StoryFoot = defineComponent({
    props: { text: String, detail: { type: [String, Boolean], default: '' } },
    emits: ['detail'],
    setup:
      (foot, { emit: emitFoot }) =>
      () =>
        h('div', { class: 's-foot' }, [
          h('span', foot.text),
          foot.detail
            ? h(
                BButton,
                {
                  type: 'text',
                  class: 's-detail',
                  trailingChevron: true,
                  onClick: (event: Event) => (event.stopPropagation(), emitFoot('detail')),
                },
                () => String(foot.detail),
              )
            : null,
        ]),
  });

  /* ---------- 数字递增：章节切换时 0.6 秒内完成；减少动态效果时直接显示终值 ---------- */
  const reduceMotion =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  const animate = !reduceMotion;
  const progress = ref(animate ? 0 : 1);
  let frame = 0;
  function startCount() {
    cancelAnimationFrame(frame);
    if (!animate) return;
    progress.value = 0;
    const startedAt = performance.now();
    const step = (now: number) => {
      const elapsed = Math.min(1, (now - startedAt) / 600);
      progress.value = 1 - (1 - elapsed) ** 3;
      if (elapsed < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }
  watch(() => props.chapter, startCount, { immediate: true });
  onBeforeUnmount(() => cancelAnimationFrame(frame));

  const number = (value: number | null | undefined) => formatAnnualNumber(value, locale.value);
  const compact = (value: number | null | undefined) => formatAnnualCompact(value, locale.value);
  const count = (value: number | null | undefined) => number(Math.round(Number(value || 0) * progress.value));

  const overview = computed(() => props.report.overview!);
  const rhythm = computed(() => props.report.rhythm);
  const notes = computed(() => props.report.notes);
  const bookmarks = computed(() => props.report.bookmarks);
  const keywords = computed(() => props.report.keywords);
  const time = computed(() => props.report.time);
  const action = computed(() => props.report.action);
  const detailLabel = computed(() =>
    props.variant === 'immersive' && annualChapterHasDetails(props.report, props.chapter)
      ? t('annualReport.viewDetails')
      : '',
  );

  const overviewLead = computed(() => {
    const byType = overview.value.byType;
    const separator = t('annualReport.overview.separator');
    if (singleDay.value) {
      return t(overview.value.total === 1 ? 'annualReport.album.firstRecord' : 'annualReport.album.firstDay', {
        date: singleDay.value,
      });
    }
    const parts = [
      overview.value.resources && t('annualReport.overview.resources', { n: number(overview.value.resources) }),
      byType.todo && t('annualReport.overview.todos', { n: number(byType.todo) }),
      byType.organize && t('annualReport.overview.organized', { n: number(byType.organize) }),
    ].filter(Boolean) as string[];
    const sentence = parts.join(separator);
    return sentence ? `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}${t('annualReport.overview.end')}` : '';
  });
  const typeBars = computed(() => {
    const byType = overview.value.byType;
    const peak = Math.max(1, ...ANNUAL_RECORD_TYPES.map((type) => byType[type] || 0));
    return ANNUAL_RECORD_TYPES.filter((type) => byType[type] > 0).map((type: AnnualReportRecordType) => ({
      type,
      value: byType[type] || 0,
      ratio: ((byType[type] || 0) / peak) * 100,
    }));
  });
  const singleDay = computed(() =>
    rhythm.value?.activeDays === 1 ? formatAnnualDate(rhythm.value.busiestDay?.date, locale.value) : '',
  );
  const moments = computed(() => {
    const rows: (Omit<AnnualResourceItem, 'id'> & { label: string })[] = [];
    if (props.chapter === 'overview') {
      const { first, last } = overview.value;
      if (first) rows.push({ ...first, label: t('annualReport.album.first') });
      if (last && (last.id !== first?.id || last.type !== first?.type))
        rows.push({ ...last, label: t('annualReport.album.latest') });
    } else if (props.chapter === 'notes' && notes.value) {
      const { longest, mostRevised } = notes.value;
      const date = singleDay.value ? (rhythm.value?.busiestDay?.date ?? null) : null;
      if (longest)
        rows.push({
          type: 'note',
          date,
          title: longest.title,
          label: t('annualReport.notes.longest') + ' · ' + t('annualReport.notes.chars', { n: compact(longest.chars) }),
        });
      if (mostRevised)
        rows.push({
          type: 'note',
          // 修改次数可能来自往年的笔记，不能用今年唯一的记录日推断创建时间。
          date:
            (overview.value.recent ?? props.report.light?.items)?.find(
              (item) => item.type === 'note' && item.id === mostRevised.id,
            )?.date ?? null,
          title: mostRevised.title,
          label:
            t('annualReport.notes.mostRevised') + ' · ' + t('annualReport.notes.versions', { n: mostRevised.versions }),
        });
    }
    return rows;
  });

  const streakRange = computed(() => {
    const streak = rhythm.value?.longestStreak;
    if (!streak?.start || !streak.end) return '';
    return `${formatAnnualDate(streak.start, locale.value)} – ${formatAnnualDate(streak.end, locale.value)}`;
  });
  /** 年历：行 = 月，列 = 日；统计截止日之后的日子画虚线格，月份不存在的日子留空。 */
  const calendar = computed(() => {
    const report = props.report;
    const days = report.rhythm?.days || [];
    return Array.from({ length: 12 }, (_, month) => {
      const daysInMonth = new Date(Date.UTC(report.year, month + 1, 0)).getUTCDate();
      const cells = Array.from({ length: 31 }, (_, day) => {
        const key = `${month}-${day}`;
        if (day >= daysInMonth) return { key, className: 'none' };
        const date = `${report.year}-${String(month + 1).padStart(2, '0')}-${String(day + 1).padStart(2, '0')}`;
        if (!report.dataEnd || date > report.dataEnd) return { key, className: 'future' };
        return { key, className: `l${annualDayLevel(days[annualDayIndex(report, date)] || 0)}` };
      });
      return { month: month + 1, cells };
    });
  });

  const monthly = computed(() => props.chapter === 'notes' && (notes.value?.perMonth.filter(Boolean).length || 0) > 1);
  const notesPeak = computed(() => Math.max(1, ...(notes.value?.perMonth || [0])));
  const notesMonthlyLabel = computed(() => {
    const perMonth = notes.value?.perMonth || [];
    const month = perMonth.indexOf(notesPeak.value) + 1;
    return t('annualReport.notes.monthly', { month, n: notesPeak.value });
  });
  const domainPeak = computed(() => Math.max(1, ...(bookmarks.value?.domains.map((item) => item.count) || [0])));
  const hoursPeak = computed(() => Math.max(1, ...(time.value?.hours || [0])));
</script>

<style scoped lang="less">
  .ar-story {
    --a1: #8b7cff;
    --a2: #45d9ff;
    --glow: rgba(139, 124, 255, 0.32);
    position: relative;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    overflow-x: hidden;
    isolation: isolate;
    color: #fff;
    background:
      radial-gradient(120% 55% at 100% 0%, var(--glow) 0%, transparent 60%),
      radial-gradient(90% 40% at 0% 100%, rgba(69, 217, 255, 0.12) 0%, transparent 70%),
      linear-gradient(180deg, #13163a 0%, #0d1022 64%);
  }
  .ar-story > * {
    flex-shrink: 0;
    min-width: 0;
  }
  .ar-story.is-card {
    width: 100%;
    max-width: var(--ui-layout-400, 400px);
    height: 100%;
    border-radius: 21px;
    padding: var(--ui-space-28, 28px) var(--ui-space-27, 27px) var(--ui-space-18, 18px);
    overflow-y: auto;
    overscroll-behavior: contain;
    box-shadow: 0 16px 28px -12px #0c153b54;
  }
  .ar-story.is-immersive {
    padding: calc(env(safe-area-inset-top, 0px) + var(--ui-space-110, 110px)) var(--ui-space-24, 24px)
      var(--ui-space-16, 16px);
    width: 100%;
  }
  .theme-overview,
  .theme-notes,
  .theme-bookmarks {
    background: radial-gradient(ellipse at bottom left, #152544, transparent 55%), #0c1432;
    &::before {
      content: '';
      position: absolute;
      inset: 0 0 auto;
      z-index: -1;
      height: var(--ui-layout-248, 248px);
      background:
        linear-gradient(to top, #0c1432, transparent 34%),
        linear-gradient(90deg, #0c1432b8 2%, transparent 65%),
        url('@/assets/annualReport/night.webp') center/cover;
    }
    &.is-immersive::before {
      top: calc(env(safe-area-inset-top, 0px) + var(--ui-space-64, 64px));
      height: clamp(var(--ui-layout-230, 230px), 35vh, var(--ui-layout-310, 310px));
      mask-image: linear-gradient(transparent, black 22%, black 75%, transparent);
    }
    .s-head {
      margin: var(--ui-space-14, 14px) 0 var(--ui-space-32, 32px);
    }
    .s-lead {
      margin-top: auto;
      line-height: 1.75;
      text-shadow: 0 1px 4px #0c1432;
    }
    .s-body {
      flex: none;
      margin-block: var(--ui-space-20, 20px) var(--ui-space-16, 16px);
      gap: var(--ui-space-22, 22px);
    }
    &.is-immersive .s-body {
      margin-top: var(--ui-space-25, 25px);
      gap: var(--ui-space-28, 28px);
    }
    :deep(.s-foot) {
      padding-top: 0;
      border: 0;
    }
  }
  .is-card.theme-rhythm .s-lead {
    margin-top: var(--ui-space-4, 4px);
  }
  .is-card.many,
  .is-card.theme-rhythm,
  .is-card.theme-notes.monthly {
    .s-head {
      margin: var(--ui-space-10, 10px) 0 var(--ui-space-12, 12px);
    }
    .s-big {
      font-size: calc(2 * var(--ui-font-34, 34px));
    }
    .s-body {
      gap: var(--ui-space-12, 12px);
      margin-block: var(--ui-space-14, 14px);
    }
    .s-lead {
      font-size: var(--ui-font-15, 15px);
    }
    .bars {
      gap: var(--ui-space-8, 8px);
    }
    &::before {
      height: var(--ui-layout-200, 200px);
    }
    .cal-month {
      line-height: 1;
    }
    .cal i {
      height: var(--ui-space-10, 10px);
    }
    .cal {
      gap: var(--ui-space-2, 2px);
    }
  }
  .theme-rhythm {
    --a1: #34d399;
    --a2: #45d9ff;
    --glow: rgba(52, 211, 153, 0.26);
  }
  .theme-notes {
    background: linear-gradient(145deg, #10112a, #21183b);
    &::before {
      background:
        linear-gradient(100deg, #110f25 2%, #110f25b3 25%, transparent 70%),
        url('@/assets/profile-backgrounds/fountain.webp') 69% center/auto 100%;
      mask-image: linear-gradient(black 55%, transparent);
    }
    &.is-immersive::before {
      height: clamp(var(--ui-layout-230, 230px), 41vh, var(--ui-layout-380, 380px));
    }
    .s-lead b {
      font:
        600 var(--ui-font-28, 28px) Baskerville,
        Georgia,
        serif;
      color: #ffe1a1;
    }
  }
  .theme-bookmarks {
    --a1: #c8b0ff;
    background: linear-gradient(#181c37, #1c1b33);
    &::before {
      background:
        linear-gradient(100deg, #181c37 1%, #181c37b8 33%, transparent 80%),
        url('@/assets/profile-backgrounds/coast.webp') 73% center/auto 100%;
      mask-image: linear-gradient(black 58%, transparent);
    }
    &.is-immersive::before {
      height: clamp(var(--ui-layout-230, 230px), 38vh, var(--ui-layout-350, 350px));
    }
    .s-body.domains {
      gap: var(--ui-space-12, 12px);
    }
    &.is-immersive .s-body.domains {
      gap: var(--ui-space-21, 21px);
    }
  }
  .theme-keywords {
    --a1: #f472b6;
    --a2: #fb7185;
    --glow: rgba(236, 72, 153, 0.3);
  }
  .theme-time {
    --a1: #818cf8;
    --a2: #38bdf8;
    --glow: rgba(99, 102, 241, 0.34);
  }
  .theme-action {
    --a1: #38bdf8;
    --a2: #34d399;
    --glow: rgba(14, 165, 233, 0.3);
  }

  :deep(.kicker) {
    display: flex;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    color: #ffe1a1;
    font:
      700 var(--ui-font-19, 19px) 'Songti SC',
      'Noto Serif CJK SC',
      serif;
    letter-spacing: 0.05em;
  }
  .is-immersive :deep(.kicker) {
    font-size: var(--ui-font-23, 23px);
  }
  .s-head {
    margin-top: var(--ui-space-20, 20px);
  }
  .s-big {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-10, 10px);
    flex-wrap: wrap;
    color: #fff9eb;
    font:
      500 calc(2 * var(--ui-font-42, 42px))/1 Baskerville,
      Georgia,
      serif;
    font-variant-numeric: lining-nums;
    letter-spacing: -0.04em;
    overflow-wrap: anywhere;
  }
  .is-immersive .s-big {
    font-size: calc(2 * var(--ui-font-46, 46px));
  }
  .s-big small {
    font:
      580 var(--ui-font-17, 17px)/1.4 -apple-system,
      'PingFang SC',
      sans-serif;
    letter-spacing: normal;
  }
  .ar-story.largeCount .s-big:not(.time-big) {
    font-size: var(--ui-font-48, 48px);
  }
  .s-big.time-big {
    font-size: var(--ui-font-44, 44px);
  }
  .s-lead {
    overflow-wrap: anywhere;
    margin: var(--ui-space-14, 14px) 0 0;
    font-size: var(--ui-font-16, 16px);
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.86);
  }
  .s-lead b {
    color: #fff;
  }
  .s-body {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    gap: var(--ui-space-14, 14px);
    margin-bottom: var(--ui-space-16, 16px);
    margin-top: var(--ui-space-24, 24px);
  }
  .push {
    margin-top: auto;
  }
  :deep(.s-foot) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    padding-top: var(--ui-space-12, 12px);
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    font-size: var(--ui-font-12, 12px);
    color: rgba(255, 255, 255, 0.62);
  }
  .theme-cover .s-foot {
    margin-top: var(--ui-space-22, 22px);
  }
  :deep(.s-detail.b_btn) {
    flex: 0 0 auto;
    height: auto;
    line-height: inherit;
    padding: var(--ui-space-6, 6px) 0;
    border: 0;
    background: transparent;
    color: #c1bbff;
    font-size: var(--ui-font-14, 14px);
    cursor: pointer;
  }
  .glass {
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 16px;
    background: rgba(255, 255, 255, 0.06);
  }
  .gl,
  .mini-label {
    font-size: var(--ui-font-12, 12px);
    color: rgba(255, 255, 255, 0.62);
  }
  .mini-label {
    margin-bottom: var(--ui-space-8, 8px);
  }
  .gv {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    margin-top: var(--ui-space-4, 4px);
    font-size: var(--ui-font-15, 15px);
    font-weight: 650;
    line-height: 1.45;
  }
  .gv-title {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .gv small {
    flex: 0 0 auto;
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
    color: rgba(255, 255, 255, 0.7);
  }
  .new-tags {
    flex-wrap: wrap;
    gap: var(--ui-space-4, 4px) var(--ui-space-14, 14px);
  }

  .ar-story.theme-cover {
    background: linear-gradient(158deg, #f3f6fd, #f6f4ee 32%, #fffbf2 72%, #fff7e6);
    color: #25344d;
    text-align: center;
    align-items: center;
    &.is-immersive {
      padding-top: calc(
        env(safe-area-inset-top, 0px) + clamp(var(--ui-space-84, 84px), 15.5vh, var(--ui-layout-140, 140px))
      );
      padding-bottom: calc(env(safe-area-inset-bottom, 0px) + var(--ui-space-36, 36px));
    }
  }
  .ribbon {
    color: #735630;
    letter-spacing: 0.25em;
    font-size: var(--ui-font-13, 13px);
  }
  .cover-year {
    font:
      500 calc(2 * var(--ui-font-38, 38px))/1 Baskerville,
      Georgia,
      serif;
    letter-spacing: -0.05em;
    margin: var(--ui-space-6, 6px) 0;
  }
  .is-immersive .cover-year {
    font-size: calc(2 * var(--ui-font-48, 48px));
  }
  .cover-title {
    font:
      700 var(--ui-font-26, 26px)/1.4 'Songti SC',
      serif;
    letter-spacing: 0.05em;
    margin: 0;
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .letter {
    width: 100%;
    box-sizing: border-box;
    min-height: var(--ui-layout-140, 140px);
    flex: 1 0 auto;
    mask-image: linear-gradient(transparent, black 23%, black 74%, transparent);
    background: url('@/assets/profile-backgrounds/sky.webp') 89% center/cover;
  }
  .ar-story.theme-cover {
    padding-inline: 0;
    > :not(.letter) {
      max-width: calc(100% - var(--ui-space-48, 48px));
    }
  }
  .cover-copy {
    line-height: 1.9;
    margin: var(--ui-space-12, 12px) 0 var(--ui-space-22, 22px);
    font-size: var(--ui-font-15, 15px);
  }
  .cover-copy span {
    display: block;
  }
  .cover-cta {
    display: grid;
    justify-items: center;
    gap: var(--ui-space-9, 9px);
  }
  .pill.b_btn {
    width: var(--ui-layout-205, 205px);
    height: var(--ui-control-48, 48px);
    border-radius: 14px;
  }
  .ghost.b_btn {
    color: #25344d;
    min-height: var(--ui-control-44, 44px);
  }
  .is-immersive .bars {
    gap: var(--ui-space-17, 17px);
  }
  .bars {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }
  .bar-row {
    display: grid;
    grid-template-columns: var(--ui-space-18, 18px) auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-14, 14px);
  }
  .bar-icon {
    display: inline-flex;
  }
  .bar-value {
    min-width: 2.5ch;
  }
  .bar-label {
    width: var(--ui-space-42, 42px);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: rgba(255, 255, 255, 0.82);
  }
  :lang(en) .bar-label {
    width: var(--ui-space-82, 82px);
  }
  .bar-track {
    height: var(--ui-space-7, 7px);
    overflow: hidden;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.08);
  }
  .bar-track i,
  .domain-track i {
    display: block;
    height: 100%;
    border-radius: 5px;
    transform-origin: left;
  }
  .bar-value,
  .domain-value {
    font-weight: 700;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .cal {
    display: grid;
    grid-template-columns: var(--ui-space-22, 22px) repeat(31, minmax(0, 1fr));
    align-items: center;
    gap: var(--ui-space-3, 3px);
  }
  .cal-month {
    font-size: var(--ui-font-11, 11px);
    color: rgba(255, 255, 255, 0.6);
  }
  .cal i,
  .cal-legend i {
    display: block;
    height: var(--ui-space-15, 15px);
    border-radius: 2px;
  }
  .cal-legend i {
    display: inline-block;
    width: var(--ui-space-9, 9px);
    height: var(--ui-space-9, 9px);
  }
  .cal .none {
    background: transparent;
  }
  .cal .future {
    outline: 1px dashed rgba(255, 255, 255, 0.14);
    outline-offset: -1px;
  }
  .l0 {
    background: rgba(255, 255, 255, 0.07);
  }
  .l1 {
    background: rgba(52, 211, 153, 0.35);
  }
  .l2 {
    background: rgba(52, 211, 153, 0.6);
  }
  .l3 {
    background: rgba(52, 211, 153, 0.85);
  }
  .l4 {
    background: #eafff6;
    box-shadow: 0 0 0 1.5px #34d399;
  }
  .cal-legend {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-11, 11px);
    color: rgba(255, 255, 255, 0.55);
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }
  .tile {
    padding: var(--ui-space-10, 10px) var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.06);
  }
  .tile b {
    display: block;
    font-size: var(--ui-font-22, 22px);
    font-variant-numeric: tabular-nums;
  }
  .tile > span {
    display: block;
    margin-top: var(--ui-space-2, 2px);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.4;
    color: rgba(255, 255, 255, 0.66);
  }
  .tiles.two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
  }
  .tiles.two .tile {
    padding: var(--ui-space-14, 14px);
    color: var(--a1);
  }
  .tiles.two .tile b {
    margin-top: var(--ui-space-8, 8px);
    font-size: var(--ui-font-28, 28px);
    color: #fff;
  }

  .months {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    align-items: end;
    gap: var(--ui-space-6, 6px);
    height: var(--ui-space-72, 72px);
  }
  .months i {
    display: block;
    border-radius: 4px 4px 2px 2px;
    background: rgba(255, 255, 255, 0.18);
    transform-origin: bottom;
  }
  .months i.peak {
    background: linear-gradient(180deg, #a3e635, #2dd4aa);
  }
  .months-label {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: var(--ui-space-6, 6px);
    margin-top: var(--ui-space-4, 4px);
    font-size: var(--ui-font-11, 11px);
    text-align: center;
    color: rgba(255, 255, 255, 0.55);
  }

  .domains {
    gap: var(--ui-space-16, 16px);
  }
  .domain {
    display: grid;
    grid-template-columns: var(--ui-space-26, 26px) minmax(0, 1fr) var(--ui-space-40, 40px);
    align-items: center;
    gap: var(--ui-space-10, 10px);
    font-size: var(--ui-font-14, 14px);
  }
  .favicon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--ui-space-26, 26px);
    height: var(--ui-space-26, 26px);
    border-radius: 7px;
    font-size: var(--ui-font-12, 12px);
    font-weight: 700;
    background: rgba(255, 255, 255, 0.1);
  }
  .domain-name {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .domain-name > span:first-child {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .domain-track {
    height: var(--ui-space-6, 6px);
    margin-top: var(--ui-space-5, 5px);
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.08);
  }
  .domain-track i {
    background: var(--a1);
  }

  .kw-main {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    max-width: 100%;
    padding: var(--ui-space-12, 12px) var(--ui-space-20, 20px);
    border: 2px solid #ff8ec3;
    border-radius: 999px;
    background: rgba(236, 72, 153, 0.18);
    font-size: var(--ui-font-34, 34px);
    font-weight: 800;
  }
  .kw-main-name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .kw-main small {
    flex: 0 0 auto;
    font-size: var(--ui-font-15, 15px);
    font-weight: 650;
    color: #ffc4de;
  }
  .kw-list {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px);
  }
  .kw {
    overflow-wrap: anywhere;
    max-width: 100%;
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    padding: var(--ui-space-7, 7px) var(--ui-space-14, 14px);
    border: 1px solid rgba(255, 142, 195, 0.55);
    border-radius: 999px;
    background: rgba(236, 72, 153, 0.08);
    color: #ffd6ea;
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
  }
  .kw small {
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    color: rgba(255, 255, 255, 0.62);
  }

  .hours {
    display: flex;
    align-items: flex-end;
    gap: var(--ui-space-3, 3px);
    height: var(--ui-layout-150, 150px);
  }
  .hours i {
    flex: 1;
    border-radius: 3px 3px 1px 1px;
    background: rgba(255, 255, 255, 0.16);
    transform-origin: bottom;
  }
  .hours i.peak {
    background: linear-gradient(180deg, var(--a2), var(--a1));
  }
  .hours-axis,
  .split-label {
    display: flex;
    justify-content: space-between;
    margin-top: var(--ui-space-6, 6px);
    font-size: var(--ui-font-11, 11px);
    color: rgba(255, 255, 255, 0.55);
  }
  .split-label {
    font-size: var(--ui-font-13, 13px);
    color: rgba(255, 255, 255, 0.75);
  }
  .split {
    display: flex;
    gap: var(--ui-space-2, 2px);
    height: var(--ui-space-12, 12px);
    overflow: hidden;
    border-radius: 6px;
  }
  .split i {
    display: block;
  }
  .split-a {
    background: var(--a1);
  }
  .split-b {
    background: var(--a2);
  }

  /* 入场动效只做状态衔接，0.7 秒内结束；减少动态效果时整体关闭。 */
  .enter :deep(.rise) {
    animation: annual-rise 0.5s cubic-bezier(0.2, 0.7, 0.2, 1) both;
    animation-delay: calc(var(--i, 0) * 70ms);
  }
  .enter .grow {
    animation: annual-grow 0.7s cubic-bezier(0.2, 0.7, 0.2, 1) both;
    animation-delay: calc(240ms + var(--i, 0) * 40ms);
  }
  .enter .growy {
    animation: annual-growy 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) both;
    animation-delay: calc(200ms + var(--i, 0) * 18ms);
  }
  .enter .pop {
    animation: annual-pop 0.35s ease-out both;
    animation-delay: calc(200ms + var(--i, 0) * 28ms);
  }
  @keyframes annual-rise {
    from {
      opacity: 0;
      transform: translateY(14px);
    }
  }
  @keyframes annual-grow {
    from {
      transform: scaleX(0);
    }
  }
  @keyframes annual-growy {
    from {
      transform: scaleY(0);
    }
  }
  @keyframes annual-pop {
    from {
      opacity: 0;
      transform: scale(0.4);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .enter :deep(.rise),
    .enter .grow,
    .enter .growy,
    .enter .pop {
      animation: none;
    }
  }
</style>
