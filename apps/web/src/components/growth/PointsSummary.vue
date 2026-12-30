<template>
  <section class="points-summary" :class="{ 'is-compact': compact }" :aria-label="t('growth.pointsUsageOverviewTitle')">
    <div v-if="!compact" class="summary-top">
      <div class="balance">
        <span>{{ t('growth.pointsCenterBalance') }}</span>
        <strong>{{ summary ? formatNumber(summary.balance) : '—' }}</strong>
      </div>
      <BButton @click="$emit('exchange')">{{ t('growth.pointsUsageExchangeAction') }}</BButton>
    </div>
    <div v-if="loading && !summary" class="summary-state"><BLoading delayed inline loading /></div>
    <div v-else-if="error" class="summary-state is-error" role="alert">
      <span>{{ t('growth.pointsCenterLoadFailed') }}</span>
      <BButton :loading="loading" @click="load">{{ t('common.retry') }}</BButton>
    </div>
    <template v-if="summary">
      <div class="summary-bottom">
        <strong v-if="compact" class="summary-period">{{ t('growth.pointsPeriod28') }}</strong>
        <div class="totals">
          <div
            ><span>{{ t(compact ? 'growth.pointsIncome' : 'growth.pointsIncome28') }}</span
            ><b class="income">+{{ formatNumber(earned) }}</b></div
          >
          <div
            ><span>{{ t(compact ? 'growth.pointsExpense' : 'growth.pointsExpense28') }}</span
            ><b class="expense">{{ spent > 0 ? '-' : '' }}{{ formatNumber(spent) }}</b></div
          >
        </div>
        <div class="summary-actions">
          <BButton
            class="summary-disclosure"
            :aria-expanded="panel === 'analysis'"
            :aria-controls="`${panelId}-analysis`"
            @click="toggle('analysis')"
          >
            <span>{{ t('growth.pointsAnalysis') }}</span>
            <SvgIcon class="summary-chevron" :src="icon.noteTree.chevron" size="16" aria-hidden="true" />
          </BButton>
          <BButton
            class="summary-disclosure"
            :aria-expanded="panel === 'rules'"
            :aria-controls="`${panelId}-rules`"
            @click="toggle('rules')"
          >
            <span>{{ t('growth.pointsRules') }}</span>
            <SvgIcon class="summary-chevron" :src="icon.noteTree.chevron" size="16" aria-hidden="true" />
          </BButton>
        </div>
      </div>
      <section v-if="panel === 'analysis'" :id="`${panelId}-analysis`" class="summary-details">
        <h3>{{ t('growth.pointsAnalysis28') }}</h3>
        <div class="source-groups">
          <div v-for="group in sourceGroups" :key="group.key">
            <h4>{{ t(group.key === 'income' ? 'growth.pointsFilterEarned' : 'growth.pointsFilterSpent') }}</h4>
            <div v-for="source in group.rows" :key="`${source.reason}:${source.key}`" class="source-row">
              <span>{{ sourceLabel(source) }}</span>
              <b :class="group.key">{{ source.amount > 0 ? '+' : '' }}{{ formatNumber(source.amount) }}</b>
            </div>
            <p v-if="!group.rows.length" class="empty">{{ t('growth.pointsNoChanges') }}</p>
          </div>
        </div>
      </section>
      <section v-if="panel === 'rules'" :id="`${panelId}-rules`" class="summary-details">
        <h3>{{ t('growth.pointsRules') }}</h3>
        <p class="rules-hint">{{ t('growth.pointsCenterRulesHint') }}</p>
        <dl class="rules">
          <div
            ><dt>{{ t('growth.pointsCenterRuleCheckin') }}</dt
            ><dd>{{ checkinRule }}</dd></div
          >
          <div
            ><dt>{{ t('growth.pointsCenterRuleDaily') }}</dt
            ><dd>
              <span v-for="rule in dailyRules" :key="rule" class="rule-stage">{{ rule }}</span>
              <template v-if="!dailyRules.length">—</template>
            </dd></div
          >
          <div
            ><dt>{{ t('growth.pointsCenterRuleWeekly') }}</dt
            ><dd>{{ weeklyRule }}</dd></div
          >
          <div
            ><dt>{{ t('growth.pointsCenterRuleRandom') }}</dt
            ><dd>{{ t('growth.pointsCenterRuleUncertain') }}</dd></div
          >
        </dl>
      </section>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';
  import { useI18n } from 'vue-i18n';
  import growthApi from '@/api/growthApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';

  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const panelId = useId();
  withDefaults(defineProps<{ compact?: boolean }>(), { compact: false });
  defineEmits<{ exchange: [] }>();
  const { t, te, locale } = useI18n();
  const summary = ref<any>(null);
  const loading = ref(false);
  const error = ref(false);
  const panel = ref<'analysis' | 'rules' | null>(null);
  const spent = computed(() => Number(summary.value?.last28Days?.spent || 0));
  // Old API versions return net source totals; adding deductions recovers gross income.
  const earned = computed(
    () =>
      summary.value?.last28Days?.earned ??
      (summary.value?.sources || []).reduce(
        (sum: number, source: any) => sum + Number(source.amount || 0),
        spent.value,
      ),
  );
  const sourceGroups = computed(() => [
    { key: 'income', rows: (summary.value?.sources || []).filter((s: any) => Number(s.amount) > 0) },
    { key: 'expense', rows: (summary.value?.sources || []).filter((s: any) => Number(s.amount) < 0) },
  ]);
  const checkinRule = computed(() => {
    const rule = summary.value?.earningRules?.checkin;
    return rule ? `${rule.base}–${rule.maximum}` : '—';
  });
  const dailyRules = computed(() =>
    (summary.value?.earningRules?.daily || []).map((item: any) =>
      t('growth.pointsCenterRuleStage', { n: item.required, p: formatNumber(item.points) }),
    ),
  );
  const weeklyRule = computed(() =>
    summary.value?.earningRules?.weekly
      ? formatNumber(
          summary.value.earningRules.weekly.reduce((sum: number, item: any) => sum + Number(item.reward || 0), 0),
        )
      : '—',
  );
  function formatNumber(value: unknown) {
    return Number(value || 0).toLocaleString(locale.value);
  }
  function toggle(value: 'analysis' | 'rules') {
    panel.value = panel.value === value ? null : value;
  }
  function sourceLabel(source: any) {
    const key = `growth.pointsCenterSource.${source.key}`;
    const reason = `growth.pointsReason.${source.reason}`;
    return te(key) ? t(key) : te(reason) ? t(reason) : source.reason;
  }
  let generation = 0;
  onBeforeUnmount(() => {
    generation++;
  });
  async function load() {
    const current = ++generation;
    loading.value = true;
    error.value = false;
    try {
      const response = await growthApi.getPointsSummary();
      if (current !== generation) return;
      if (response?.status !== 200 || !response.data || response.data.visitor) throw new Error('POINTS_SUMMARY_FAILED');
      summary.value = response.data;
    } catch {
      if (current === generation) error.value = true;
    } finally {
      if (current === generation) loading.value = false;
    }
  }
  onMounted(load);
</script>

<style scoped lang="less">
  .points-summary {
    color: var(--text-color);
  }
  .summary-top,
  .summary-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-16, 16px);
  }
  .balance {
    display: grid;
    gap: var(--ui-space-4, 4px);
    min-width: 0;
  }
  .balance span,
  .totals span {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .balance strong {
    font-size: var(--ui-font-32, 32px);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .summary-bottom {
    margin-top: var(--ui-space-18, 18px);
    flex-wrap: wrap;
  }
  .totals {
    display: flex;
    gap: var(--ui-space-32, 32px);
  }
  .totals > div {
    display: grid;
    gap: var(--ui-space-5, 5px);
  }
  .totals b {
    font-size: var(--ui-font-19, 19px);
    font-variant-numeric: tabular-nums;
  }
  .summary-actions {
    display: flex;
    gap: var(--ui-space-8, 8px);
  }
  .summary-disclosure {
    gap: var(--ui-space-6, 6px);
    padding: 0 var(--ui-space-6, 6px);
    color: var(--desc-color);
    background: transparent;
    box-shadow: none;
    border: none;
    &:hover,
    &[aria-expanded='true'] {
      color: var(--workspace-purple-text);
    }
    &:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }
  }
  .summary-chevron {
    transition: transform 160ms ease;
  }
  .summary-disclosure[aria-expanded='true'] .summary-chevron {
    transform: rotate(180deg);
  }
  @media (prefers-reduced-motion: reduce) {
    .summary-chevron {
      transition: none;
    }
  }
  .income {
    color: var(--success-color);
  }
  .expense,
  .is-error {
    color: var(--danger-color);
  }
  .summary-state {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-height: var(--ui-layout-65, 65px);
  }
  .summary-details {
    margin-top: var(--ui-space-18, 18px);
    padding-top: var(--ui-space-16, 16px);
    border-top: 1px solid var(--card-border-color);
  }
  h3,
  h4 {
    margin: 0 0 var(--ui-space-12, 12px);
    font-size: var(--ui-font-14, 14px);
  }
  h4 {
    color: var(--desc-color);
    font-weight: normal;
  }
  .source-groups {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-32, 32px);
  }
  .source-row {
    display: flex;
    justify-content: space-between;
    gap: var(--ui-space-16, 16px);
    padding: var(--ui-space-8, 8px) 0;
    font-size: var(--ui-font-13, 13px);
  }
  .source-row span {
    overflow-wrap: anywhere;
  }
  .source-row b {
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }
  .empty,
  .rules-hint {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .rules {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-16, 16px);
    margin: var(--ui-space-16, 16px) 0 0;
  }
  .rules dt {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .rules dd {
    margin: var(--ui-space-4, 4px) 0 0;
    font-size: var(--ui-font-15, 15px);
  }
  .rule-stage {
    display: block;
  }
  .is-compact {
    .summary-bottom {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--ui-space-24, 24px);
      margin-top: 0;
    }
    @media (min-width: 1024px) {
      .totals { gap: var(--ui-space-40, 40px); }
    }
    .summary-period {
      padding-right: var(--ui-space-24, 24px);
      border-right: 1px solid var(--workspace-divider);
      font-size: var(--ui-font-15, 15px);
      white-space: nowrap;
    }
    .totals > div {
      display: flex;
      align-items: center;
      gap: var(--ui-space-12, 12px);
    }
    .expense {
      color: var(--text-color);
    }
  }
  @media (max-width: 767px) {
    .totals {
      gap: 24px;
    }
    .source-groups {
      grid-template-columns: 1fr;
      gap: 20px;
    }
    .is-compact {
      .summary-bottom {
        grid-template-columns: auto minmax(0, 1fr);
        gap: var(--ui-space-12, 12px) var(--ui-space-8, 8px);
      }
      .summary-period {
        padding-right: 0;
        border: none;
        font-size: var(--ui-font-14, 14px);
      }
      .summary-actions {
        justify-content: flex-end;
        flex-wrap: wrap;
        grid-column: 2;
        grid-row: 1;
        gap: var(--ui-space-2, 2px);
        min-width: 0;
      }
      .summary-disclosure {
        font-size: var(--ui-font-12, 12px);
        gap: var(--ui-space-3, 3px);
        padding: 0 var(--ui-space-3, 3px);
      }
      .totals {
        grid-column: 1 / -1;
        grid-row: 2;
        gap: var(--ui-space-24, 24px);
      }
      .totals > div {
        gap: var(--ui-space-10, 10px);
      }
      .rules {
        grid-template-columns: 1fr;
      }
    }
  }
</style>
