<template>
  <div class="growth-guide">
    <section v-if="cap" class="guide-cap">
      <header>
        <h3>{{ remaining ? t('growth.guide.left', { n: remaining }) : t('growth.guide.capped') }}</h3>
        <span>{{ earned }} / {{ cap }} EXP</span>
      </header>
      <BProgress size="small" :percent="Math.min(100, (100 * earned) / cap)" :show-info="false"
        :aria-label="t('growth.taskTodayExperience')" />
      <p>{{ t('growth.guide.capRule') }}</p>
    </section>
    <header>
      <h3>{{ t('growth.guide.changes') }}</h3>
      <small>{{ t('growth.guide.example') }}</small>
    </header>
    <BTabs v-model:active-tab="active" class="growth-segments" variant="segment" :options="options" />
    <div class="guide-example" aria-live="polite">
      <div class="guide-stats">
        <section v-for="(key, i) in metrics" :key="key">
          <b>{{ t('growth.guide.' + key) }}</b>
          <strong :class="{ zero: !deltas[i] }">{{ delta(deltas[i]) }}</strong>
        </section>
      </div>
      <p>{{ explanation }}</p>
    </div>
    <header class="rate-heading">
      <h3>{{ t('growth.guide.rates') }}</h3>
      <small>{{ t('growth.guide.reset') }}</small>
    </header>
    <div class="rate-table">
      <div
        ><b>{{ t('growth.guide.count') }}</b
        ><b>1–3</b><b>4–8</b><b>9–15</b><b>16+</b></div
      >
      <div v-for="row in rates" :key="row.key"
        ><span>{{ t('growth.guide.' + row.key) }}</span
        ><span v-for="(v, i) in row.values" :key="i">+{{ v }}</span></div
      >
    </div>
    <p
      >{{ t('growth.earnCheckin') }} · {{ t('growth.earnCheckinValue') }}　{{ t('growth.earnFirst') }} ·
      {{ t('growth.earnFirstValue') }}　{{ t('growth.earnProfile') }} · {{ t('growth.earnProfileValue') }}</p
    >
    <footer
      ><BButton type="text" trailing-chevron @click="$emit('levels')">{{ t('growth.rankModalTitle') }}</BButton>
      <BButton type="text" trailing-chevron @click="$emit('ledger')">{{ t('growth.pointsLogTitle') }}</BButton></footer
    >
  </div>
</template>
<script setup lang="ts">
  import { ref, computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import type { Growth, QuestBonus } from '@/composables/useGrowth';
  const props = defineProps<{ growth: Growth; bonus: QuestBonus }>();
  defineEmits<{ levels: []; ledger: [] }>();
  const { t } = useI18n();
  const earned = computed(() => props.growth.dailyExp || 0);
  const cap = computed(() => props.growth.dailyCap || 0);
  const metrics = ['exp', 'points', 'score'];
  const remaining = computed(() => Math.max(0, cap.value - earned.value));
  const stage = computed(() => props.bonus.stages?.[0]);
  const selected = ref<string>();
  const active = computed({
    get: () => selected.value && (selected.value !== 'stage' || stage.value)
      ? selected.value : stage.value ? 'stage' : 'record',
    set: value => { selected.value = value; },
  });
  const options = computed(() => [
    ...(stage.value ? [{ key: 'stage', label: t('growth.guide.stage') }] : []),
    ...['record', 'buy', 'free'].map((key) => ({ key, label: t('growth.guide.' + key) })),
  ]);
  // Same daily creation tiers as server/util/growth.js. These examples never mutate the account.
  const rates = [
    { key: 'notes', values: [15, 8, 3, 1] },
    { key: 'bookmarks', values: [10, 5, 2, 1] },
    { key: 'files', values: [12, 6, 3, 1] },
  ];
  // 使用当前额度演示经验封顶，积分与周榜分不受此上限影响。
  const baseExp = computed(() => active.value === 'stage' ? stage.value?.exp || 0
    : active.value === 'record' ? rates[0].values[0] : 0);
  const deltas = computed(() => {
    const exp = cap.value ? Math.min(remaining.value, baseExp.value) : baseExp.value;
    if (active.value === 'stage' && stage.value) return [exp, stage.value.points, stage.value.points];
    if (active.value === 'buy') return [0, -60, 0];
    if (active.value === 'free') return [0, 3, 0];
    return [exp, 0, 0];
  });
  const explanation = computed(() => {
    const hint = t('growth.guide.' + active.value + 'Hint', {
      n: stage.value?.required, exp: baseExp.value, points: Math.abs(deltas.value[1]),
    });
    if (deltas.value[0] === baseExp.value) return hint;
    return [hint, t(remaining.value ? 'growth.guide.limited' : 'growth.guide.noExp', { n: remaining.value })].join(' ');
  });
  const delta = (v: number) => (v > 0 ? '+' + v : String(v));
</script>
<style scoped lang="less">
  @import './growthSegments.less';
  .growth-guide {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
    color: var(--text-color);
    header,
    footer,
    b {
      display: flex;
      align-items: center;
      gap: var(--ui-space-6, 6px);
      flex-wrap: wrap;
    }
    header,
    footer {
      justify-content: space-between;
    }
    h3,
    p {
      margin: 0;
    }
    h3 {
      font-size: var(--ui-font-16, 16px);
    }
    p,
    small {
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      line-height: 1.7;
    }
    .guide-cap {
      display: grid;
      gap: var(--ui-space-8, 8px);
      padding-bottom: var(--ui-space-14, 14px);
      margin-bottom: var(--ui-space-4, 4px);
      border-bottom: 1px solid var(--surface-divider-color);
      header span { color: var(--desc-color); font-size: var(--ui-font-13, 13px); }
    }
    .guide-example p { margin-top: var(--ui-space-8, 8px); }
    .rate-heading { margin-top: var(--ui-space-6, 6px); }
    footer { border-top: 1px solid var(--surface-divider-color); padding-top: var(--ui-space-10, 10px); }
    footer .b_btn { padding-inline: 0; }
  }
  .guide-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding: var(--ui-space-8, 8px) 0;
    section { text-align: center; }
    section + section { border-left: 1px solid var(--surface-divider-color); }
    b {
      justify-content: center;
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 500;
    }
    strong {
      display: block;
      margin-top: var(--ui-space-6, 6px);
      font-variant-numeric: tabular-nums;
      font-size: var(--ui-font-24, 24px);
      color: var(--workspace-purple-text);
    }
    strong.zero { color: var(--desc-color); }
  }
  .rate-table > div {
    display: grid;
    grid-template-columns: 2.4fr repeat(4, 1fr);
    align-items: center;
    > :not(:first-child) { justify-content: end; text-align: end; font-variant-numeric: tabular-nums; }
    padding: var(--ui-space-10, 10px);
    font-size: var(--ui-font-13, 13px);
    border-bottom: 1px solid var(--surface-divider-color);
    &:first-child {
      background: var(--surface-panel-bg);
      border-radius: 8px;
    }
  }
  @media (max-width: 767px) {
    .growth-guide {
      padding: var(--ui-space-16, 16px);
      padding-bottom: max(env(safe-area-inset-bottom), var(--ui-space-16, 16px));
      height: 100%;
      overflow: auto;
      box-sizing: border-box;
      h3 { font-size: var(--ui-font-15, 15px); }
      small { font-size: var(--ui-font-12, 12px); }
    }
    .guide-stats b { font-size: var(--ui-font-12, 12px); }
    .guide-stats section { display: flex; flex-direction: column; justify-content: space-between; }
    .rate-table > div { grid-template-columns: 1.85fr repeat(4, 1fr); font-size: var(--ui-font-12, 12px); }
  }
  @media (max-width: 359px) {
    .growth-guide .growth-segments.is-segment :deep(.tab) { font-size: var(--ui-font-12, 12px); }
  }
</style>
