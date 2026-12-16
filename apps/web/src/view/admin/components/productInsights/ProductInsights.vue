<template>
  <AdminDataPage
    eyebrow="Admin / Product"
    :title="t('adminProductInsights.title')"
    :subtitle="t('adminProductInsights.subtitle')"
    layout="scroll"
  >
    <template #actions>
      <div class="product-insights__actions">
        <BSelect
          v-model:value="periodDays"
          class="product-insights__select"
          :aria-label="t('adminProductInsights.periodLabel')"
          :options="periodOptions"
          :disabled="loading"
          @change="load()"
        />
        <BButton size="small" :loading="!!queryHint" :disabled="loading" :aria-busy="loading || undefined" @click="load">{{ t('common.refresh') }}</BButton>
      </div>
    </template>

    <template #metrics>
      <li class="admin-stat-card">
        <span class="admin-stat-label">{{ t('adminProductInsights.metrics.activeUsers') }}</span>
        <strong class="admin-stat-value">{{ n(data?.summary.activeUsers) }}</strong>
        <span class="admin-stat-hint">{{
          t('adminProductInsights.metrics.periodHint', { days: data?.periodDays ?? periodDays })
        }}</span>
      </li>
      <li class="admin-stat-card">
        <span class="admin-stat-label">{{ t('adminProductInsights.metrics.newUsers') }}</span>
        <strong class="admin-stat-value">{{ n(data?.summary.newUsers) }}</strong>
        <span class="admin-stat-hint">{{ t('adminProductInsights.metrics.excludesInternal') }}</span>
      </li>
      <li
        class="admin-stat-card"
        :class="{ 'has-warning': data?.summary.activationRate != null && data.summary.activationRate < 20 }"
      >
        <span class="admin-stat-label">{{ t('adminProductInsights.metrics.activation') }}</span>
        <strong class="admin-stat-value">{{ rate(data?.summary.activationRate) }}</strong>
        <span class="admin-stat-hint"
          >{{ t('adminProductInsights.metrics.activationHint') }} · {{ n(data?.summary.activationEligible) }}</span
        >
      </li>
      <li class="admin-stat-card">
        <span class="admin-stat-label">{{ t('adminProductInsights.metrics.aiAdoption') }}</span>
        <strong class="admin-stat-value">{{ rate(data?.summary.aiAdoptionRate) }}</strong>
        <span class="admin-stat-hint">{{ t('adminProductInsights.metrics.aiHint') }}</span>
      </li>
    </template>

    <div v-if="data?.unavailableSources.length" class="product-insights__warning" role="status">
      <strong>{{ t('adminProductInsights.partialTitle') }}</strong>
      <span>{{
        t('adminProductInsights.partialHint', {
          sources: data.unavailableSources.map(sourceLabel).join('、'),
        })
      }}</span>
    </div>

    <CoreUsageReport :days="periodDays" />

    <p v-if="loadFailed" class="product-insights__warning" role="alert">{{ t('adminProductInsights.loadFailed') }}</p>
    <BLoading delayed v-if="loading && !data" loading :title="t('adminProductInsights.loading')" />

    <template v-else-if="data">
      <section class="product-insights__section" aria-labelledby="product-feature-adoption">
        <header class="product-insights__section-header">
          <div>
            <h3 id="product-feature-adoption">{{ t('adminProductInsights.adoption.title') }}</h3>
            <p>{{ t('adminProductInsights.adoption.subtitle', { days: data?.periodDays ?? periodDays }) }}</p>
          </div>
          <BChip tone="neutral">{{ t('adminProductInsights.aggregateOnly') }}</BChip>
        </header>
        <div class="product-insights__feature-grid">
          <BCard
            v-for="feature in data.features"
            :key="feature.source"
            as="article"
            variant="panel"
            padding="14px"
            class="product-insights__feature"
            :class="{ 'is-unavailable': !feature.available }"
          >
            <header>
              <strong>{{ sourceLabel(feature.source) }}</strong>
              <BChip :tone="feature.available ? 'success' : 'pending'">
                {{
                  feature.available
                    ? t('adminProductInsights.adoption.available')
                    : t('adminProductInsights.adoption.unavailable')
                }}
              </BChip>
            </header>
            <template v-if="feature.available">
              <div class="product-insights__feature-rate">
                <strong>{{ rate(feature.rate) }}</strong>
                <span>{{ t('adminProductInsights.adoption.ofActiveUsers') }}</span>
              </div>
              <BProgress
                size="small"
                :percent="feature.rate"
                :aria-label="t('adminProductInsights.adoption.rateAria', { feature: sourceLabel(feature.source) })"
              />
              <p>
                {{
                  t('adminProductInsights.adoption.detail', {
                    users: n(feature.users),
                    events: n(feature.events),
                  })
                }}
              </p>
              <template v-if="feature.source === 'ai' && data.aiOutcomes">
                <template v-if="data.aiOutcomes.available">
                  <p>{{ t('adminProductInsights.aiOutcomes.executions', data.aiOutcomes) }}</p>
                  <p>{{ t('adminProductInsights.aiOutcomes.results', data.aiOutcomes) }}</p>
                  <p>{{ t('adminProductInsights.aiOutcomes.hint', data.aiOutcomes) }}</p>
                </template>
                <p v-else>{{ t('adminProductInsights.aiOutcomes.unavailable') }}</p>
              </template>
            </template>
            <p v-else>{{ t('adminProductInsights.adoption.migrationHint') }}</p>
          </BCard>
        </div>
      </section>

      <section class="product-insights__section" aria-labelledby="product-cohort-retention">
        <header class="product-insights__section-header">
          <div>
            <h3 id="product-cohort-retention">{{ t('adminProductInsights.retention.title') }}</h3>
            <p>{{ t('adminProductInsights.retention.subtitle') }}</p>
            <p>{{ t('adminProductInsights.retention.valueHint') }}</p>
          </div>
        </header>

        <BTable
          v-if="!bookmark.isMobile && data.cohorts.length"
          row-key="cohortStart"
          :data="data.cohorts"
          :columns="cohortColumns"
          class="product-insights__table"
        >
          <template #bodyCell="{ record, column }">
            <template v-if="column.key === 'cohortStart'">{{ formatWeekRange(asCohort(record).cohortStart) }}</template>
            <template v-else-if="column.key === 'registered'">{{ n(asCohort(record).registered) }}</template>
            <template v-else-if="column.key === 'd1'">{{ retentionLabel(asCohort(record).d1) }}</template>
            <template v-else-if="column.key === 'd7'">{{ retentionLabel(asCohort(record).d7) }}</template>
            <template v-else-if="column.key === 'd30'">{{ retentionLabel(asCohort(record).d30) }}</template>
          </template>
        </BTable>

        <div v-else-if="data.cohorts.length" class="product-insights__cohort-list">
          <BCard
            v-for="cohort in data.cohorts"
            :key="cohort.cohortStart"
            as="article"
            variant="panel"
            padding="14px"
            class="product-insights__cohort"
          >
            <header>
              <strong>{{ formatWeekRange(cohort.cohortStart) }}</strong>
              <span>{{ t('adminProductInsights.retention.registered', { count: n(cohort.registered) }) }}</span>
            </header>
            <dl>
              <div
                ><dt>{{ t('adminProductInsights.retention.day1') }}</dt
                ><dd>{{ retentionLabel(cohort.d1) }}</dd></div
              >
              <div
                ><dt>{{ t('adminProductInsights.retention.day7') }}</dt
                ><dd>{{ retentionLabel(cohort.d7) }}</dd></div
              >
              <div
                ><dt>{{ t('adminProductInsights.retention.day30') }}</dt
                ><dd>{{ retentionLabel(cohort.d30) }}</dd></div
              >
            </dl>
          </BCard>
        </div>
        <div v-else class="product-insights__empty">
          <strong>{{ t('adminProductInsights.retention.emptyTitle') }}</strong>
          <span>{{ t('adminProductInsights.retention.emptyHint') }}</span>
        </div>
      </section>

      <BCard variant="panel" padding="14px" class="product-insights__methodology">
        <strong>{{ t('adminProductInsights.methodology.title') }}</strong>
        <ul>
          <li>{{ t('adminProductInsights.methodology.activity') }}</li>
          <li>{{ t('adminProductInsights.methodology.activation') }}</li>
          <li>{{ t('adminProductInsights.methodology.retention') }}</li>
          <li>{{ t('adminProductInsights.methodology.privacy') }}</li>
        </ul>
      </BCard>
    </template>
  </AdminDataPage>
</template>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { computed, onMounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import CoreUsageReport from './CoreUsageReport.vue';
  import AdminDataPage from '@/components/admin/AdminDataPage.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BTable from '@/components/base/BasicComponents/BTable/BTable.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import type { Column } from '@/components/base/BasicComponents/BTable/config';
  import { getAdminProductInsights } from '@/api/commonApi';
  import { bookmarkStore } from '@/store';

  type PeriodDays = 7 | 30 | 90;
  interface RetentionValue {
    eligible: number;
    retained: number;
    rate: number;
  }
  interface CohortRow {
    cohortStart: string;
    registered: number;
    d1: RetentionValue;
    d7: RetentionValue;
    d30: RetentionValue;
  }
  interface ProductInsightsData {
    generatedAt: string;
    periodDays: PeriodDays;
    summary: {
      activeUsers: number;
      newUsers: number;
      activatedUsers: number;
      activationEligible?: number;
      activationRate: number | null;
      aiAdoptionRate: number;
    };
    features: Array<{ source: string; available: boolean; users: number; events: number; rate: number }>;
    aiOutcomes?: {
      available: boolean;
      started: number;
      completed: number;
      resultActions: number;
      draft: number;
      inserted: number;
      copied: number;
      saved: number;
      legacyEvents: number;
    };
    cohorts: CohortRow[];
    unavailableSources: string[];
  }

  const { t, locale } = useI18n();
  const bookmark = bookmarkStore();
  const loading = ref(false);
  const loadFailed = ref(false);
  const periodDays = ref<PeriodDays>(7);
  const data = ref<ProductInsightsData | null>(null);

  const periodOptions = computed(() => [
    { value: 7, label: t('adminProductInsights.periods.7') },
    { value: 30, label: t('adminProductInsights.periods.30') },
    { value: 90, label: t('adminProductInsights.periods.90') },
  ]);
  const cohortColumns = computed<Column[]>(() => [
    { key: 'cohortStart', title: t('adminProductInsights.retention.cohort'), width: 'minmax(var(--ui-layout-240, 240px), 1.4fr)' },
    { key: 'registered', title: t('adminProductInsights.retention.newUsers'), width: 'var(--ui-layout-110, 110px)' },
    { key: 'd1', title: t('adminProductInsights.retention.day1'), width: 'minmax(var(--ui-layout-150, 150px), 1fr)' },
    { key: 'd7', title: t('adminProductInsights.retention.day7'), width: 'minmax(var(--ui-layout-150, 150px), 1fr)' },
    { key: 'd30', title: t('adminProductInsights.retention.day30'), width: 'minmax(var(--ui-layout-150, 150px), 1fr)' },
  ]);

  function n(value: unknown) {
    return Number(value || 0).toLocaleString(locale.value);
  }
  function rate(value: unknown) {
    if (value == null) return '—';
    return `${Number(value || 0).toLocaleString(locale.value, { maximumFractionDigits: 1 })}%`;
  }
  function sourceLabel(source: string) {
    return t(`adminProductInsights.sources.${source}`);
  }
  function asCohort(value: unknown) {
    return value as CohortRow;
  }
  function retentionLabel(value: RetentionValue) {
    if (!value.eligible) return t('adminProductInsights.retention.immature');
    return t('adminProductInsights.retention.value', {
      rate: rate(value.rate),
      retained: n(value.retained),
      eligible: n(value.eligible),
    });
  }
  function formatWeekRange(value: string) {
    // The API returns a calendar Monday, not a timestamp in the viewer's timezone.
    const start = new Date(`${value}T00:00:00Z`);
    if (!Number.isFinite(start.getTime())) return value;
    const end = new Date(start.getTime() + 6 * 86400000);
    const format = (date: Date, year: boolean) =>
      date.toLocaleDateString(locale.value, {
        timeZone: 'UTC',
        month: 'short',
        day: 'numeric',
        ...(year ? { year: 'numeric' as const } : {}),
      });
    return `${format(start, true)} — ${format(end, start.getUTCFullYear() !== end.getUTCFullYear())}`;
  }

  async function load() {
    if (loading.value) return;
    loading.value = true;
    loadFailed.value = false;
    try {
      const response: any = await getAdminProductInsights({
        periodDays: periodDays.value,
      });
      if (response?.status !== 200) throw new Error(response?.msg || 'ADMIN_PRODUCT_INSIGHTS_FAILED');
      data.value = response.data;
    } catch {
      loadFailed.value = true;
      message.error(t('adminProductInsights.loadFailed'));
    } finally {
      loading.value = false;
    }
  }

  onMounted(load);
  const queryHint = useLoadingHint(() => loading.value);
</script>

<style scoped lang="less">
  .product-insights__actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .product-insights__select {
    width: var(--ui-layout-132, 132px);
  }

  .product-insights__warning {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid var(--warning-border-color, #e6a23c);
    border-radius: 10px;
    color: var(--text-color);
    background: var(--warning-background-color, rgba(230, 162, 60, 0.08));
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }

  .product-insights__section {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
  }

  .product-insights__section-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  .product-insights__section-header h3,
  .product-insights__section-header p {
    margin: 0;
  }

  .product-insights__section-header h3 {
    color: var(--text-color);
    font-size: var(--ui-font-15, 15px);
  }

  .product-insights__section-header p {
    margin-top: var(--ui-space-2, 2px);
    color: var(--sub-text-color);
    font-size: var(--ui-font-12, 12px);
  }

  .product-insights__feature-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
  }

  .product-insights__feature {
    border-color: var(--surface-border-color);
  }

  .product-insights__feature.is-unavailable {
    border-style: dashed;
  }

  .product-insights__feature header,
  .product-insights__cohort header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
  }

  .product-insights__feature-rate {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-6, 6px);
    margin: var(--ui-space-12, 12px) 0 var(--ui-space-8, 8px);
  }

  .product-insights__feature-rate strong {
    color: var(--text-color);
    font-size: var(--ui-font-22, 22px);
  }

  .product-insights__feature-rate span,
  .product-insights__feature p,
  .product-insights__cohort header span {
    color: var(--sub-text-color);
    font-size: var(--ui-font-11, 11px);
  }

  .product-insights__feature p {
    margin: var(--ui-space-8, 8px) 0 0;
    line-height: 1.5;
  }

  .product-insights__table {
    min-height: var(--ui-layout-220, 220px);
  }

  .product-insights__cohort-list {
    display: grid;
    gap: var(--ui-space-8, 8px);
  }

  .product-insights__cohort dl {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
    margin: var(--ui-space-12, 12px) 0 0;
  }

  .product-insights__cohort dl div {
    padding: var(--ui-space-8, 8px);
    border: 1px solid var(--surface-divider-color);
    border-radius: 8px;
  }

  .product-insights__cohort dt {
    color: var(--sub-text-color);
    font-size: var(--ui-font-10, 10px);
  }

  .product-insights__cohort dd {
    margin: var(--ui-space-3, 3px) 0 0;
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
  }

  .product-insights__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    padding: var(--ui-space-28, 28px) var(--ui-space-12, 12px);
    border: 1px dashed var(--surface-border-color);
    border-radius: 12px;
    color: var(--sub-text-color);
    font-size: var(--ui-font-12, 12px);
  }

  .product-insights__methodology > strong {
    font-size: var(--ui-font-13, 13px);
  }

  .product-insights__methodology ul {
    margin: var(--ui-space-8, 8px) 0 0;
    padding-left: var(--ui-space-18, 18px);
    color: var(--sub-text-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.7;
  }

  @media (max-width: 900px) {
    .product-insights__feature-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 600px) {
    .product-insights__actions {
      width: 100%;
      flex-wrap: wrap;
    }

    .product-insights__select {
      flex: 1 1 120px;
      width: auto;
    }

    .product-insights__feature-grid {
      grid-template-columns: 1fr;
    }

    .product-insights__cohort dl {
      grid-template-columns: 1fr;
    }
  }

  html.light-note-mobile-rendering .product-insights__feature,
  html.light-note-mobile-rendering .product-insights__cohort {
    box-shadow: none;
    border-color: var(--surface-border-color);
  }
</style>
