<template>
  <article
    class="ar-story"
    :class="[`theme-${chapter}`, `is-${variant}`, { enter: animate, 'with-details': hasDetails }]"
  >
    <template v-if="chapter === 'cover'">
      <div class="cover-id rise">
        <span class="cover-avatar"><SvgIcon :src="avatarSrc" size="36" /></span>
        <strong>{{ displayName }}</strong
        ><span>Lv.{{ report.profile?.level || 1 }}</span>
      </div>
      <div v-if="variant === 'card'" class="cover-year rise" style="--i: 1">{{ report.year }}</div>
      <h2 class="cover-title rise" style="--i: 2">{{ t('annualReport.cover.title', { name: displayName }) }}</h2>
      <p class="s-lead rise" style="--i: 3">
        <i18n-t v-if="report.profile?.joinDays" keypath="annualReport.cover.days" tag="span">
          <template #days
            ><b>{{ number(report.profile.joinDays) }}</b></template
          >
        </i18n-t>
        <i18n-t keypath="annualReport.cover.total" tag="span">
          <template #total
            ><b>{{ number(overview.total) }}</b></template
          >
        </i18n-t>
      </p>
      <div class="cover-cta rise" style="--i: 4">
        <BButton class="pill" size="large" trailing-chevron @click.stop="emit('next')">{{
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
      <div v-if="variant === 'immersive'" class="s-foot rise" style="--i: 5">
        <span>{{ t('annualReport.dataEnd', { date: dataEndLabel }) }} · {{ t('annualReport.aboutMinute') }}</span>
        <span>{{ t('annualReport.privateOnly') }}</span>
      </div>
    </template>

    <template v-else-if="chapter === 'overview'">
      <Kicker :icon="icon.growth.create" :label="t('annualReport.overview.kicker')" />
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
        <div v-if="variant === 'immersive' && light && lightItems.length" class="glass rise" style="--i: 8">
          <div class="gl">{{ t('annualReport.overview.lightItems') }}</div>
          <div v-for="item in lightItems" :key="`${item.type}:${item.id}`" class="light-item">
            <SvgIcon
              :density-aware="false"
              :src="ANNUAL_TYPE_META[item.type].icon"
              size="15"
              :style="{ color: ANNUAL_TYPE_META[item.type].story }"
            />
            <span class="light-title">{{ item.title || t('annualReport.details.untitled') }}</span>
            <span class="light-date">{{ formatAnnualDate(item.date, locale) }}</span>
          </div>
        </div>
        <div v-if="variant === 'immersive' && overview.first && !light" class="glass push rise" style="--i: 9">
          <div class="gl">{{
            t('annualReport.overview.first', { date: formatAnnualDate(overview.first.date, locale) })
          }}</div>
          <div class="gv">
            <SvgIcon
              :density-aware="false"
              :src="ANNUAL_TYPE_META[overview.first.type].icon"
              size="15"
              :style="{ color: ANNUAL_TYPE_META[overview.first.type].story }"
            />
            {{ overview.first.title || t('annualReport.details.untitled') }}
          </div>
        </div>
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
      <Kicker :icon="icon.resource.note" :label="t('annualReport.notes.kicker')" />
      <div class="s-head rise" style="--i: 1">
        <div class="s-big"
          >{{ count(notes.count) }}<small>{{ t('annualReport.notes.unit') }}</small></div
        >
      </div>
      <i18n-t v-if="notes.chars >= 500" keypath="annualReport.notes.lead" tag="p" class="s-lead rise" style="--i: 2">
        <template #chars
          ><b>{{ compact(notes.chars) }}</b></template
        >
        <template #avg>{{ number(notes.avgChars) }}</template>
      </i18n-t>
      <p v-else class="s-lead rise" style="--i: 2">{{ t('annualReport.notes.leadShort') }}</p>
      <div class="s-body">
        <div v-if="!hasDetails && notes.mostRevised" class="glass rise" style="--i: 3">
          <div class="gl">{{ t('annualReport.notes.mostRevised') }}</div>
          <div class="gv">
            <span class="gv-title">{{ notes.mostRevised.title || t('annualReport.details.untitled') }}</span>
            <small>· {{ t('annualReport.notes.versions', { n: notes.mostRevised.versions }) }}</small>
          </div>
        </div>
        <div v-if="!hasDetails && notes.longest" class="glass rise" style="--i: 4">
          <div class="gl">{{ t('annualReport.notes.longest') }}</div>
          <div class="gv">
            <span class="gv-title">{{ notes.longest.title || t('annualReport.details.untitled') }}</span>
            <small>· {{ t('annualReport.notes.chars', { n: compact(notes.longest.chars) }) }}</small>
          </div>
        </div>
        <div class="push rise" style="--i: 5">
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
      <Kicker :icon="icon.resource.bookmark" :label="t('annualReport.bookmarks.kicker')" />
      <div class="s-head rise" style="--i: 1">
        <div class="s-big"
          >{{ count(bookmarks.count) }}<small>{{ t('annualReport.bookmarks.unit') }}</small></div
        >
      </div>
      <p class="s-lead rise" style="--i: 2">{{ t('annualReport.bookmarks.lead', { n: bookmarks.domains.length }) }}</p>
      <div class="s-body domains">
        <div
          v-for="(item, index) in hasDetails ? [] : bookmarks.domains"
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
        <div v-if="bookmarks.busiestDay" class="glass push rise" style="--i: 8">
          <div class="gl">{{ t('annualReport.bookmarks.busiest') }}</div>
          <div class="gv">
            {{ formatAnnualDate(bookmarks.busiestDay.date, locale) }}
            <small>· {{ t('annualReport.bookmarks.busiestValue', { n: bookmarks.busiestDay.count }) }}</small>
          </div>
        </div>
      </div>
      <StoryFoot :text="t('annualReport.bookmarks.foot')" :detail="detailLabel" @detail="emit('details')" />
    </template>

    <template v-else-if="chapter === 'keywords' && keywords && keywords.top.length">
      <Kicker :icon="icon.resource.tag" :label="t('annualReport.keywords.kicker')" />
      <div class="s-head rise" style="--i: 1">
        <span class="kw-main">
          <span class="kw-main-name">{{ keywords.top[0].name }}</span>
          <small>{{ t('annualReport.keywords.count', { n: keywords.top[0].count }) }}</small>
        </span>
      </div>
      <i18n-t keypath="annualReport.keywords.lead" tag="p" class="s-lead rise" style="--i: 2">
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
      <i18n-t keypath="annualReport.time.lead" tag="p" class="s-lead rise" style="--i: 2">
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
    <div v-if="hasDetails" class="story-details"><slot /></div>
  </article>
</template>

<script setup lang="ts">
  import { computed, defineComponent, h, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { AnnualReportChapter, AnnualReportRecordType } from '@lightnote/shared/annual-report';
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
  } from '@/utils/annualReport';

  const props = withDefaults(
    defineProps<{
      report: AnnualReport;
      chapter: AnnualReportChapter;
      variant?: 'card' | 'immersive';
      displayName: string;
      avatarSrc: string;
    }>(),
    { variant: 'card' },
  );
  const emit = defineEmits<{ next: []; poster: []; details: [] }>();
  const { t, locale } = useI18n();

  const Kicker = defineComponent({
    props: { icon: { type: String, required: true }, label: String },
    setup: (kicker) => () =>
      h('div', { class: 'kicker rise', style: '--i: 0' }, [
        h(SvgIcon, { densityAware: false, src: kicker.icon, size: '16' }),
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

  const light = computed(() => props.report.tier !== 'full');
  const overview = computed(() => props.report.overview!);
  const rhythm = computed(() => props.report.rhythm);
  const notes = computed(() => props.report.notes);
  const bookmarks = computed(() => props.report.bookmarks);
  const keywords = computed(() => props.report.keywords);
  const time = computed(() => props.report.time);
  const action = computed(() => props.report.action);
  const hasDetails = computed(() => props.variant === 'card' && annualChapterHasDetails(props.report, props.chapter));
  const dataEndLabel = computed(() => formatAnnualDate(props.report.dataEnd, locale.value));
  const detailLabel = computed(() =>
    props.variant === 'immersive' && annualChapterHasDetails(props.report, props.chapter)
      ? t('annualReport.viewDetails')
      : '',
  );

  const overviewLead = computed(() => {
    const byType = overview.value.byType;
    const separator = t('annualReport.overview.separator');
    if (light.value) {
      const parts = [
        byType.bookmark && t('annualReport.overview.lightBookmarks', { n: byType.bookmark }),
        byType.note && t('annualReport.overview.lightNotes', { n: byType.note }),
        byType.file && t('annualReport.overview.lightFiles', { n: byType.file }),
        byType.todo && t('annualReport.overview.lightTodos', { n: byType.todo }),
      ].filter(Boolean);
      return `${parts.join(separator)}${parts.length ? t('annualReport.overview.end') : ''}${t('annualReport.overview.lightOutro')}`;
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
    return ANNUAL_RECORD_TYPES.filter((type) => !light.value || byType[type] > 0).map(
      (type: AnnualReportRecordType) => ({
        type,
        value: byType[type] || 0,
        ratio: ((byType[type] || 0) / peak) * 100,
      }),
    );
  });
  const lightItems = computed(() => [...(props.report.light?.items || [])].slice(-5).reverse());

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
    overflow: hidden;
    isolation: isolate;
    color: #fff;
    background:
      radial-gradient(120% 55% at 100% 0%, var(--glow) 0%, transparent 60%),
      radial-gradient(90% 40% at 0% 100%, rgba(69, 217, 255, 0.12) 0%, transparent 70%),
      linear-gradient(180deg, #13163a 0%, #0d1022 64%);
  }
  .ar-story.is-card {
    display: grid;
    grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
    grid-template-rows: auto auto auto auto;
    align-content: center;
    column-gap: var(--ui-space-44, 44px);
    padding: clamp(var(--ui-space-24, 24px), 4vw, var(--ui-space-56, 56px));
    min-height: clamp(
      var(--ui-layout-500, 500px),
      calc(100vh - var(--ui-layout-220, 220px)),
      var(--ui-layout-620, 620px)
    );
    border-radius: 22px;
    box-shadow: 0 12px 28px #1c215311;
    > * {
      min-width: 0;
      grid-column: 1;
    }
    .s-body,
    .story-details {
      grid-column: 2;
      grid-row: 1/6;
      justify-content: center;
      align-self: center;
      width: 100%;
      margin: 0;
    }
    .push {
      margin-top: var(--ui-space-18, 18px);
    }
    :deep(.s-foot) {
      margin-top: var(--ui-space-26, 26px);
      line-height: 1.6;
    }
    :deep(.kicker) {
      color: var(--a1);
      font-size: var(--ui-font-15, 15px);
    }
    .s-big {
      font-size: clamp(var(--ui-font-44, 44px), 5.6vw, calc(2 * var(--ui-font-40, 40px)));
      overflow-wrap: anywhere;
    }
    .time-big {
      font-size: var(--ui-font-44, 44px);
      white-space: normal;
    }
    .tile {
      overflow-wrap: anywhere;
    }
    .months {
      height: var(--ui-layout-108, 108px);
    }
    &.with-details {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      .s-body {
        grid-column: 1;
        grid-row: 4;
        margin-top: var(--ui-space-18, 18px);
      }
      .story-details {
        grid-column: 2;
        grid-row: 1/6;
      }
    }
    &.theme-notes {
      background:
        radial-gradient(ellipse at 14% 0, #114450, transparent 65%), linear-gradient(122deg, #0b242e, #09162d);
    }
    &.theme-action {
      --a1: #ffdf99;
      background: radial-gradient(ellipse at top right, #6a4432, transparent 70%), #17162f;
    }
  }
  .ar-story.is-immersive {
    width: 100%;
    height: auto;
    padding: calc(env(safe-area-inset-top, 0px) + var(--ui-space-86, 86px)) var(--ui-space-24, 24px)
      calc(env(safe-area-inset-bottom, 0px) + var(--ui-space-24, 24px));
    .s-body {
      flex: 1 0 auto;
      min-height: auto;
      margin-bottom: var(--ui-space-20, 20px);
    }
    .s-body > * {
      flex-shrink: 0;
    }
    .s-big {
      overflow-wrap: anywhere;
    }
    .s-foot {
      flex-wrap: wrap;
    }
  }
  .theme-overview {
    --a1: #8b7cff;
    --a2: #45d9ff;
  }
  .theme-rhythm {
    --a1: #34d399;
    --a2: #45d9ff;
    --glow: rgba(52, 211, 153, 0.26);
  }
  .theme-notes {
    --a1: #2dd4aa;
    --a2: #a3e635;
    --glow: rgba(0, 168, 132, 0.32);
  }
  .theme-bookmarks {
    --a1: #8b7cff;
    --a2: #c4b5fd;
    --glow: rgba(97, 92, 237, 0.38);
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
  .theme-cover {
    --a1: #c4b5fd;
    --a2: #45d9ff;
    --glow: rgba(139, 124, 255, 0.4);
  }

  :deep(.kicker) {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    letter-spacing: 0.06em;
    color: rgba(255, 255, 255, 0.7);
  }
  :deep(.kicker) > :first-child {
    color: var(--a1);
    font-variant-numeric: tabular-nums;
  }
  .s-head {
    margin-top: var(--ui-space-26, 26px);
  }
  .s-big {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--ui-space-10, 10px);
    font-size: calc(2 * var(--ui-font-36, 36px));
    line-height: 1;
    font-weight: 800;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    color: #fff;
  }
  .is-immersive .s-big {
    /* ui-density-fixed: 移动沉浸页专用尺寸 */
    font-size: 64px;
  }
  .s-big small {
    font-size: var(--ui-font-20, 20px);
    font-weight: 650;
    letter-spacing: 0;
    color: rgba(255, 255, 255, 0.86);
  }
  .time-big {
    white-space: nowrap;
  }

  .is-immersive .time-big {
    /* ui-density-fixed: 移动沉浸页专用尺寸，按屏宽收缩避免折行 */
    font-size: min(56px, calc((100vw - 48px) / 5.6));
  }
  .s-lead {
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
    flex: 1;
    flex-direction: column;
    gap: var(--ui-space-14, 14px);
    min-height: 0;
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
    color: var(--a1);
    font-size: var(--ui-font-13, 13px);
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

  .cover-id,
  .cover-cta {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    flex-wrap: wrap;
  }
  .cover-id {
    font-size: var(--ui-font-16, 16px);
  }
  .cover-id strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 58%;
  }
  .cover-id > span:last-child {
    font-size: var(--ui-font-13, 13px);
    color: #d8def5;
  }
  .cover-avatar {
    border-radius: 50%;
    overflow: hidden;
    display: inline-flex;
    box-shadow: 0 0 0 2px #ffffff50;
  }
  .cover-year {
    font:
      normal calc(2.8 * var(--ui-font-40, 40px))/1.14 Georgia,
      serif;
    letter-spacing: -0.045em;
    color: #fff3d2;
    margin: var(--ui-space-20, 20px) 0 var(--ui-space-6, 6px);
  }
  .cover-title {
    margin: 0;
    font-size: var(--ui-font-36, 36px);
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .theme-cover .s-lead span {
    display: block;
    line-height: 1.95;
  }
  .theme-cover .s-lead b {
    color: #ffe5a8;
    font-size: var(--ui-font-20, 20px);
  }
  .ar-story.theme-cover.is-card {
    display: flex;
    justify-content: center;
    padding-inline: var(--ui-space-64, 64px);
    background:
      linear-gradient(90deg, #0e1944 1%, #0e194480 28%, transparent 58%),
      url('@/assets/annualReport/night.webp') right top/cover #0d1738;
    > * {
      max-width: 46%;
    }
  }
  .ar-story.theme-cover.is-immersive {
    background: #0d1738;
    &::before {
      content: '';
      display: block;
      flex: 1 0 auto;
      min-height: clamp(var(--ui-layout-180, 180px), 47vh, var(--ui-layout-500, 500px));
      margin: calc(-1 * var(--ui-space-40, 40px)) calc(-1 * var(--ui-space-24, 24px)) 0;
      background:
        linear-gradient(0deg, #0d1738, transparent 25%),
        linear-gradient(180deg, #0d1738, transparent 15%),
        url('@/assets/annualReport/night.webp') right center/cover;
    }
    .cover-title {
      font-size: var(--ui-font-29, 29px);
      color: #fff0ce;
      margin-top: var(--ui-space-20, 20px);
    }
    .s-foot {
      margin-top: var(--ui-space-36, 36px);
    }
  }
  .cover-cta {
    margin-top: var(--ui-space-30, 30px);
  }
  .pill.b_btn {
    background: #fff0cd;
    color: #261e32;
    border-radius: 24px;
    min-height: var(--ui-control-46, 46px);
    padding-inline: var(--ui-space-24, 24px);
    font-size: var(--ui-font-16, 16px);
    font-weight: 600;
  }
  .pill.b_btn:hover {
    background: #ffe2a1;
  }
  .ghost.b_btn {
    color: #fff;
    min-height: var(--ui-control-44, 44px);
  }
  .pill.b_btn:focus-visible,
  .ghost.b_btn:focus-visible,
  :deep(.s-detail:focus-visible) {
    outline: 2px solid #fff;
    outline-offset: 2px;
  }

  .bars {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }
  .bar-row {
    display: grid;
    grid-template-columns: var(--ui-space-22, 22px) var(--ui-layout-78, 78px) minmax(0, 1fr) var(--ui-space-44, 44px);
    align-items: center;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-14, 14px);
  }
  .bar-icon {
    display: inline-flex;
  }
  .bar-label {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: rgba(255, 255, 255, 0.82);
  }
  .bar-track {
    height: var(--ui-space-10, 10px);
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
  .light-item {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-7, 7px) 0;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    font-size: var(--ui-font-14, 14px);
  }
  .light-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .light-date {
    font-size: var(--ui-font-12, 12px);
    color: rgba(255, 255, 255, 0.55);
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
