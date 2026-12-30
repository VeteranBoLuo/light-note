<template>
  <!-- 固定画布只放允许分享的汇总字段，所有导出路径复用同一个根节点。 -->
  <article ref="rootRef" class="ar-poster" :class="{ rich: showChart, single, english: locale.startsWith('en') }">
    <div class="sky"></div><div class="panorama"></div>
    <header class="topline">
      <span><img src="/favicon.svg?v=7" alt="" />{{ t('annualReport.album.brand') }}</span>
      {{ t(showName ? 'annualReport.album.review' : 'annualReport.poster.anonymous', { year: report.year }) }}
    </header>
    <div class="award">
      <div class="goldline">{{ t('annualReport.titles.label') }}</div>
      <h2 :class="{ long: titleText.length > 10 }">{{ titleText }}</h2>
      <p v-if="!single">{{ titleSub }}</p>
    </div>
    <div class="pbody">
      <div v-if="showName" class="person">
        <span class="avatar"><SvgIcon :density-aware="false" :src="avatarSrc" :size="showChart ? 28 : 33" /></span>
        <b>{{ displayName }}</b
        ><em>Lv.{{ report.profile?.level || 1 }}</em>
      </div>
      <template v-if="single">
        <div class="firstdate">{{ firstDate }}</div>
        <p>{{ t('annualReport.album.' + composition[0].type) }}</p>
        <SvgIcon :density-aware="false" :src="icon.organize.spark" size="18" />
      </template>
      <template v-else>
        <div class="counts">
          <div v-for="tile in tiles" :key="tile.label"
            ><b>{{ formatAnnualCompact(tile.value, locale) }}</b
            >{{ tile.label }}</div
          >
        </div>
        <template v-if="showChart">
          <div class="cap"
            >{{ t('annualReport.poster.monthly')
            }}<span v-if="peak">{{
              t('annualReport.poster.monthlyPeak', { month: peak.month, n: peak.count })
            }}</span></div
          >
          <div class="chart">
            <div v-for="(value, k) in report.rhythm?.months" :key="k">
              <b
                :class="{ peak: value === peak?.count }"
                :style="{ height: value ? Math.max(6, (100 * value) / (peak?.count || 1)) + '%' : '0' }"
              ></b>
              <small>{{ k + 1 }}</small>
            </div>
          </div>
        </template>
        <div class="strip">
          <i
            v-for="item in composition"
            :key="item.type"
            :style="{ flex: item.value, background: ANNUAL_TYPE_META[item.type].dot }"
          />
        </div>
        <div
          class="legend"
          :class="{ dense: composition.length > 3, stacked: composition.some((item) => item.value >= 1000) }"
        >
          <span v-for="item in composition" :key="item.type"
            ><i :style="{ background: ANNUAL_TYPE_META[item.type].dot }" /> {{ t('annualReport.types.' + item.type)
            }}<b>{{ formatAnnualCompact(item.value, locale) }}</b>
          </span>
        </div>
        <div v-if="keywordsShown" class="tags">
          <span v-for="tag in report.keywords!.top.slice(0, 3)" :key="tag.id"># {{ tag.name }}</span>
        </div>
      </template>
    </div>
    <footer class="stamp">{{
      t('annualReport.dataEnd', { date: formatAnnualFullDate(report.dataEnd, locale) })
    }}</footer>
  </article>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import {
    ANNUAL_RECORD_TYPES,
    ANNUAL_TYPE_META,
    formatAnnualDate,
    formatAnnualCompact,
    formatAnnualFullDate,
    type AnnualReport,
  } from '@/utils/annualReport';
  import { annualTitleText, annualTitleSub } from './annualTitle';

  const props = defineProps<{
    report: AnnualReport;
    displayName: string;
    avatarSrc: string;
    showName: boolean;
    showKeywords: boolean;
  }>();
  const { t, locale } = useI18n();
  const rootRef = ref<HTMLElement | null>(null);
  defineExpose({ root: rootRef });

  const composition = computed(() =>
    ANNUAL_RECORD_TYPES.map((type) => ({ type, value: props.report.overview?.byType[type] || 0 })).filter(
      (item) => item.value > 0,
    ),
  );
  const peak = computed(() => props.report.rhythm?.busiestMonth);
  const single = computed(() => props.report.overview?.total === 1 && composition.value.length === 1);
  const firstDate = computed(() => {
    const date = props.report.overview?.first?.date || props.report.rhythm?.busiestDay?.date;
    return date?.slice(5).replace('-', ' / ') || '';
  });
  const showChart = computed(() =>
    Boolean(
      peak.value && props.report.tier === 'full' && (props.report.rhythm?.months.filter(Boolean).length || 0) > 1,
    ),
  );
  const keywordsShown = computed(() => props.showKeywords && Boolean(props.report.keywords?.top.length));
  const titleText = computed(() => annualTitleText(props.report, t));
  const titleSub = computed(() => {
    const first = props.report.overview?.first;
    if (props.report.title?.key === 'starter' && first?.date) {
      const labels = { note: 'firstNote', bookmark: 'firstBookmark', file: 'firstFile' };
      return t('annualReport.album.' + labels[first.type], { date: formatAnnualDate(first.date, locale.value) });
    }
    return annualTitleSub(props.report, t, locale.value);
  });
  const tiles = computed(() => {
    const overview = props.report.overview;
    const rhythm = props.report.rhythm;
    return props.report.tier !== 'full'
      ? [
          { value: overview?.total || 0, label: t('annualReport.poster.records') },
          { value: rhythm?.activeDays || 0, label: t('annualReport.poster.activeDays') },
          // 加入日未知时不编造天数。
          ...(props.report.profile?.joinDays
            ? [{ value: props.report.profile.joinDays, label: t('annualReport.poster.joinDays') }]
            : []),
        ]
      : [
          { value: overview?.total || 0, label: t('annualReport.poster.records') },
          { value: rhythm?.activeDays || 0, label: t('annualReport.poster.activeDays') },
          { value: rhythm?.longestStreak.days || 0, label: t('annualReport.poster.streak') },
        ];
  });
</script>
<style scoped lang="less">
  .ar-poster {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    flex: none;
    box-sizing: border-box;
    /* ui-density-fixed: 海报按固定 400×640 画布预览与导出 */
    width: 400px;
    /* ui-density-fixed: 海报按固定 400×640 画布预览与导出 */
    height: 640px;
    background: #0c1432;
    color: white;
    border-radius: 1.35em;
    /* ui-density-fixed: 海报文字与构图共用固定的 em 基准，导出不跟随界面密度 */
    font:
      400 16px/1.5 -apple-system,
      BlinkMacSystemFont,
      'PingFang SC',
      sans-serif;
    text-align: center;
    &::after {
      content: '';
      position: absolute;
      inset: 0.625em;
      border: 1px solid #ffdd9954;
      border-radius: 0.875em;
      pointer-events: none;
    }
    &[data-poster-export] {
      border-radius: 0;
    }
  }
  .sky,
  .panorama {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
  }
  .sky {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    height: 14em;
    background:
      linear-gradient(transparent, #0c1432),
      url('@/assets/annualReport/night.webp') left top/280% auto no-repeat;
  }
  .panorama {
    top: 8.7em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    height: 18.125em;
    background:
      linear-gradient(#0c1432, transparent 20%, transparent 64%, #0c1432),
      url('@/assets/annualReport/night.webp') right center/auto 100% no-repeat;
  }
  .topline,
  .topline span,
  .goldline,
  .stamp,
  .person,
  .counts,
  .cap,
  .legend,
  .strip,
  .legend span,
  .chart,
  .chart > div,
  .tags {
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .topline,
  .award,
  .pbody,
  .stamp {
    position: relative;
  }
  .topline {
    justify-content: space-between;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    padding: 2em 2.15em 0;
    color: #e8eafa;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.8125em;
    font-weight: 540;
  }
  .topline span {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 1.15em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    gap: 0.4em;
    font-weight: 660;
  }
  .topline img {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    width: 1.33em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    height: 1.33em;
  }
  .award {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin-top: 1.68em;
    color: #ffe1a1;
  }
  .goldline,
  .stamp {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.75em;
    font-weight: 500;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    gap: 1em;
  }
  .goldline {
    letter-spacing: 0.25em;
  }
  .goldline::before,
  .goldline::after,
  .stamp::before,
  .stamp::after {
    content: '';
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    width: 3.6em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    height: 1px;
    background: linear-gradient(to right, transparent, #eaca8a);
  }
  .goldline::after,
  .stamp::after {
    background: linear-gradient(to left, transparent, #eaca8a);
  }
  .award h2 {
    font:
      900 2.94em/1.35 'Songti SC',
      'Noto Serif CJK SC',
      serif;
    letter-spacing: 0.1em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin: 0.06em 0 0.13em 0.1em;
    color: #ffe6b3;
  }
  .award p {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.875em;
    color: #fff8e5;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin: 0 2em;
  }
  .pbody {
    position: absolute;
    bottom: 4.625em;
    left: 2em;
    right: 2em;
  }
  .person {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    gap: 0.56em;
    font-weight: 580;
  }
  .avatar {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    width: 2.125em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    height: 2.125em;
    border-radius: 50%;
    overflow: hidden;
    background: #4c5495;
    border: 1px solid #fff6d688;
    box-sizing: border-box;
  }
  .person b,
  .tags span {
    max-width: 65%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .person em {
    font:
      550 0.75em/1.4 -apple-system,
      sans-serif;
    color: #ffe1a1;
    border-radius: 0.5em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    padding: 0.16em 0.4em;
    background: #fff3dc1c;
  }
  .counts {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin: 1.375em 0 1.31em;
  }
  .counts > div {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.8125em;
    color: #d2d9ef;
    flex: 1;
    position: relative;
  }
  .counts b {
    display: block;
    font:
      500 3em/1 Baskerville,
      Georgia,
      serif;
    color: #fff5de;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin-bottom: 0.15em;
    letter-spacing: -0.025em;
  }
  .counts > div + div:before {
    content: '';
    position: absolute;
    left: 0;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    height: 2.2em;
    top: 1.15em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    width: 1px;
    background: #fff3;
  }
  .strip {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    gap: 0.19em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    height: 0.44em;
    overflow: hidden;
  }
  .strip i {
    border-radius: 0.2em;
    height: 100%;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    min-width: 0.2em;
  }
  .legend {
    justify-content: space-around;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin-top: 0.75em;
  }
  .legend span {
    color: #dde4f8;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.8125em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    gap: 0.38em;
  }
  .legend i {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    width: 0.46em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    height: 0.46em;
    border-radius: 50%;
  }
  .legend b {
    color: white;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 1.12em;
  }
  .legend.dense {
    justify-content: space-between;
  }
  .legend.dense span {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.75em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    gap: 0.24em;
  }
  .stamp {
    position: absolute;
    bottom: 2.16em;
    width: 100%;
    color: #b9c4df;
  }
  .stamp::before,
  .stamp::after {
    opacity: 0.5;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    width: 2.8em;
  }
  .rich .award {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin-top: 0.68em;
  }
  .rich h2 {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 2.31em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin: 0.03em 0 0.08em 0.1em;
  }
  .award h2.long {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 1.8em;
    letter-spacing: normal;
  }
  .rich .panorama {
    top: 6.875em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    height: 12.75em;
    background:
      linear-gradient(#0c1432 2%, #0c1432bc 25%, transparent 40%, transparent 63%, #0c1432 99%),
      url('@/assets/annualReport/night.webp') center 43%/100% auto no-repeat;
  }
  .rich .person {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.94em;
  }
  .rich .pbody {
    bottom: 3.56em;
    left: 1.75em;
    right: 1.75em;
  }
  .rich .counts {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin: 0.75em 0 0.875em;
  }
  .rich .counts b {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 2.54em;
  }
  .rich .legend {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin-top: 0.56em;
  }
  .cap {
    justify-content: space-between;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.813em;
  }
  .cap span {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.92em;
    color: #ffe1a1;
  }
  .chart {
    align-items: flex-end;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    gap: 0.5em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    height: 3.125em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin: 0.56em 0 2.125em;
  }
  .chart > div {
    flex: 1;
    position: relative;
    height: 100%;
    align-items: flex-end;
  }
  .chart b {
    width: 100%;
    background: #838bd6aa;
    border-radius: 0.19em 0.19em 0 0;
  }
  .chart b.peak {
    background: #ffe1a1;
  }
  .chart small {
    position: absolute;
    bottom: -1.82em;
    width: 100%;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.6875em;
    color: #ccd2e4;
  }
  .tags {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.813em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin-top: 0.92em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    gap: 1em;
    color: #ffe1a1;
  }
  .tags span {
    max-width: 30%;
  }
  .single .award {
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin-top: 2.69em;
  }
  .single .panorama {
    top: 10em;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    height: 18em;
  }
  .single .pbody {
    bottom: 5.88em;
    color: #ffe6b3;
  }
  .single .firstdate {
    font:
      2.75em/1.4 Baskerville,
      Georgia,
      serif;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin-bottom: 0.2em;
  }
  .single p {
    letter-spacing: 0.06em;
    color: #fff8e5;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    margin: 0 0 1em;
  }
  .english .goldline {
    letter-spacing: 0.08em;
  }
  .legend.stacked span,
  .english .legend.dense span {
    flex-wrap: wrap;
    /* ui-density-fixed: 海报在 400×640 导出画布内等比排版 */
    font-size: 0.72em;
  }
  .legend.stacked b,
  .english .legend.dense b {
    width: 100%;
  }
</style>
