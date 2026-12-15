<template>
  <div class="ar-details" :class="{ 'is-sheet': sheet }">
    <template v-if="content">
      <h3 class="ard-title">
        <span class="ard-lock"><SvgIcon :src="icon.growth.lock" size="14" /></span>
        {{ content.title }}
      </h3>
      <p v-if="content.sub" class="ard-sub">{{ content.sub }}</p>
      <div class="ard-rows">
        <div v-for="row in content.rows" :key="row.key" class="ard-row">
          <span class="ard-icon" :class="`is-${row.tone}`">
            <b v-if="row.letter">{{ row.letter }}</b>
            <SvgIcon v-else :src="row.icon" size="16" />
          </span>
          <span class="ard-text">
            <span class="ard-name">{{ row.title }}</span>
            <small v-if="row.sub">{{ row.sub }}</small>
          </span>
          <span v-if="row.value" class="ard-value">{{ row.value }}</span>
        </div>
      </div>
      <section v-if="sheet && typeRows.length" class="ard-section">
        <h4>{{ t('annualReport.details.byType') }}</h4>
        <div class="ard-rows">
          <div v-for="row in typeRows" :key="row.type" class="ard-row">
            <span class="ard-icon" :class="`is-${row.type}`"><SvgIcon :src="row.icon" size="16" /></span>
            <span class="ard-text"
              ><span class="ard-name">{{ t(`annualReport.types.${row.type}`) }}</span></span
            >
            <span class="ard-value">{{ formatAnnualNumber(row.value, locale) }}</span>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { AnnualReportChapter } from '@lightnote/shared/annual-report';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import {
    ANNUAL_RECORD_TYPES,
    ANNUAL_TYPE_META,
    formatAnnualCompact,
    formatAnnualDate,
    formatAnnualNumber,
    type AnnualReport,
    type AnnualResourceItem,
  } from '@/utils/annualReport';

  const props = defineProps<{ report: AnnualReport; chapter: AnnualReportChapter; sheet?: boolean }>();
  const { t, locale } = useI18n();

  interface DetailRow {
    key: string;
    tone: string;
    icon?: string;
    letter?: string;
    title: string;
    sub?: string;
    value?: string;
  }

  function resourceRow(item: AnnualResourceItem, sub: string): DetailRow {
    return {
      key: `${item.type}:${item.id}`,
      tone: item.type,
      icon: ANNUAL_TYPE_META[item.type].icon,
      title: item.title || t('annualReport.details.untitled'),
      sub: sub ? `${t('annualReport.types.' + item.type)} · ${sub}` : '',
    };
  }

  const content = computed(() => {
    const report = props.report;
    if (props.chapter === 'overview' && report.tier !== 'full' && report.light?.items.length) {
      return {
        title: t('annualReport.details.lightTitle'),
        rows: [...report.light.items]
          .reverse()
          .map((item) => resourceRow(item, formatAnnualDate(item.date, locale.value))),
      };
    }
    if (props.chapter === 'overview' && report.overview?.first) {
      const rows = [
        resourceRow(
          report.overview.first,
          t('annualReport.details.firstOfYear', { date: formatAnnualDate(report.overview.first.date, locale.value) }),
        ),
      ];
      const last = report.overview.last;
      if (last && `${last.type}:${last.id}` !== rows[0].key) {
        rows.push(
          resourceRow(last, t('annualReport.details.latest', { date: formatAnnualDate(last.date, locale.value) })),
        );
      }
      return { title: t('annualReport.details.overviewTitle'), sub: '', rows };
    }
    if (props.chapter === 'notes' && report.notes?.highlights.length) {
      return {
        title: t('annualReport.details.notesTitle'),
        sub: t('annualReport.details.notesSub'),
        rows: report.notes.highlights.map((note) => ({
          ...resourceRow({ type: 'note', id: note.id, title: note.title, date: null }, ''),
          value: note.versions
            ? t('annualReport.notes.versions', { n: note.versions })
            : note.chars
              ? t('annualReport.notes.chars', { n: formatAnnualCompact(note.chars, locale.value) })
              : '',
        })),
      };
    }
    if (props.chapter === 'bookmarks' && report.bookmarks?.domains.length) {
      return {
        title: t('annualReport.details.bookmarksTitle'),
        rows: report.bookmarks.domains.map<DetailRow>((item) => ({
          key: item.domain,
          tone: 'bookmark',
          letter: item.domain.charAt(0).toUpperCase(),
          title: item.domain,
          value: t('annualReport.details.domainCount', { n: item.count }),
        })),
      };
    }
    if (props.chapter === 'keywords' && report.keywords?.top.length) {
      return {
        title: t('annualReport.details.keywordsTitle'),
        rows: report.keywords.top.map<DetailRow>((tag) => ({
          key: tag.id,
          tone: 'tag',
          icon: icon.resource.tag,
          title: tag.name,
          value: t('annualReport.details.tagCount', { n: tag.count }),
        })),
      };
    }
    return null;
  });

  const typeRows = computed(() => {
    if (props.chapter !== 'overview' || props.report.tier !== 'full') return [];
    const byType = props.report.overview?.byType;
    return ANNUAL_RECORD_TYPES.filter((type) => (byType?.[type] || 0) > 0).map((type) => ({
      type,
      icon: ANNUAL_TYPE_META[type].icon,
      value: byType?.[type] || 0,
    }));
  });
</script>

<style scoped lang="less">
  .ar-details {
    color: var(--text-color);
  }
  .ard-title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    margin: 0 0 var(--ui-space-4, 4px);
    font-size: var(--ui-font-15, 15px);
    font-weight: 650;
  }
  .ard-lock {
    display: inline-flex;
    color: var(--desc-color);
  }
  .ard-sub {
    margin: 0 0 var(--ui-space-12, 12px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .ard-rows {
    display: flex;
    flex-direction: column;
  }
  .ard-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    min-height: var(--ui-layout-44, 44px);
    padding: var(--ui-space-6, 6px) 0;
    border-top: 1px solid var(--workspace-divider);
  }
  .ard-row:first-child {
    border-top: 0;
  }
  .ard-icon {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    width: var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    border: 1px solid currentColor;
    border-radius: 8px;
    font-size: var(--ui-font-13, 13px);
  }
  .ard-icon.is-bookmark {
    color: var(--resource-bookmark-color);
  }
  .ard-icon.is-note {
    color: var(--resource-note-color);
  }
  .ard-icon.is-file {
    color: var(--resource-file-color);
  }
  .ard-icon.is-tag {
    color: var(--resource-tag-color);
  }
  .ard-icon.is-todo {
    color: var(--todo-module-color);
  }
  .ard-icon.is-organize {
    color: var(--workspace-purple-text);
  }
  .ard-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .ard-name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: var(--ui-font-14, 14px);
  }
  .ard-text small {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .ard-value {
    flex: 0 0 auto;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .ard-section {
    margin-top: var(--ui-space-18, 18px);
    padding-top: var(--ui-space-14, 14px);
    border-top: 1px solid var(--workspace-divider);
  }
  .ard-section h4 {
    margin: 0 0 var(--ui-space-8, 8px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }
  .ar-details:not(.is-sheet) {
    --desc-color: #b9ccde;
    --workspace-divider: #ffffff24;
    color: #fff;
    padding: var(--ui-space-24, 24px);
    border: 1px solid #ffffff24;
    background: #ffffff0b;
    border-radius: 18px;
    .ard-icon,
    .ard-lock {
      display: none;
    }
    .ard-title {
      font-size: var(--ui-font-22, 22px);
    }
    .ard-sub {
      font-size: var(--ui-font-14, 14px);
      line-height: 1.6;
    }
    .ard-name {
      font-size: var(--ui-font-15, 15px);
      font-weight: 600;
    }
    .ard-row {
      min-height: var(--ui-layout-60, 60px);
      flex-wrap: wrap;
    }
    .ard-text {
      flex-basis: 40%;
    }
    .ard-text small {
      display: block;
      margin-top: var(--ui-space-5, 5px);
    }
  }
</style>
