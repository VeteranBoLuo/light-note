<template>
  <div class="ar-details" :class="{ 'is-sheet': sheet }">
    <template v-if="content">
      <h3 class="ard-title">{{ content.title }}</h3>
      <div v-if="content.sub" class="ard-sub">{{ content.sub }}</div>
      <div class="ard-rows">
        <div v-for="row in content.rows" :key="row.key" class="ard-row">
          <span class="ard-icon" :class="`is-${row.tone}`">
            <b v-if="row.letter">{{ row.letter }}</b>
            <SvgIcon v-else :src="row.icon" size="16" />
          </span>
          <span class="ard-text">
            <span class="ard-name" :title="row.title">{{ row.title }}</span>
            <small v-if="row.sub">{{ row.sub }}</small>
          </span>
          <span v-if="row.value" class="ard-value">{{ row.value }}</span>
        </div>
      </div>
      <section v-if="sheet && chapter === 'overview' && report.tier === 'full' && typeRows.length" class="ard-section">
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
    const recent = report.overview?.recent ?? report.light?.items;
    if (props.chapter === 'overview' && recent?.length) {
      return {
        title: t('annualReport.details.lightTitle'),
        sub: t('annualReport.album.recent', { n: recent.length }),
        rows: [...recent].reverse().map((item) => ({
          ...resourceRow(item, ''),
          value: formatAnnualDate(item.date, locale.value),
        })),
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
    // 无私人明细的章节在右侧保留年度概览。
    if (!props.sheet && report.overview) {
      return {
        title: t('annualReport.details.byType'),
        rows: typeRows.value.map((row): DetailRow => ({
          key: row.type,
          tone: row.type,
          icon: row.icon,
          title: t('annualReport.types.' + row.type),
          value: formatAnnualNumber(row.value, locale.value),
        })),
      };
    }
    return null;
  });

  const typeRows = computed(() => {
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
    margin: 0;
    font-size: var(--ui-font-17, 17px);
    font-weight: 650;
  }
  .ard-sub {
    margin-top: var(--ui-space-4, 4px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .ard-rows {
    margin-top: var(--ui-space-12, 12px);
    display: flex;
    flex-direction: column;
  }
  .ard-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    min-height: var(--ui-layout-52, 52px);
    box-sizing: border-box;
    padding: var(--ui-space-6, 6px) 0;
    border-top: 1px solid var(--workspace-divider);
  }
  .ard-icon {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    width: var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    background: color-mix(in srgb, currentColor 10%, transparent);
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
    grid-column: -2/-1;
    grid-row: -3/-2;
    min-width: 0;
    max-height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    background: var(--workspace-content);
    border: 1px solid var(--workspace-border);
    border-radius: 16px;
    padding: var(--ui-space-20, 20px) var(--ui-space-22, 22px);
    box-sizing: border-box;
  }
</style>
