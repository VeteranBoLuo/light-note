<template>
  <div class="growth-guide">
    <div class="guide-stats">
      <section v-for="(key, i) in metrics" :key="key">
        <b><SvgIcon :src="symbols[i]" size="16" /> {{ t('growth.guide.' + key) }}</b>
        <strong>{{ delta(deltas[i]) }}</strong>
      </section>
    </div>
    <header
      ><h3>{{ t('growth.guide.changes') }}</h3
      ><small>{{ t('growth.guide.example') }}</small></header
    >
    <BTabs v-model:active-tab="active" variant="segment" :options="options" />
    <p class="explanation">{{ t('growth.guide.' + active + 'Hint') }}</p>
    <header
      ><h3>{{ t('growth.guide.left', { n: Math.max(0, cap - earned) }) }}</h3
      ><span>{{ earned }} / {{ cap }} EXP</span></header
    >
    <BProgress
      size="small"
      :percent="cap ? Math.min(100, (100 * earned) / cap) : 0"
      :show-info="false"
      :aria-label="t('growth.taskTodayExperience')"
    />
    <p>{{ t('growth.questExperienceDailyCapRule', { cap }) }}</p>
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
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { Growth, QuestBonus } from '@/composables/useGrowth';
  const props = defineProps<{ growth: Growth; bonus: QuestBonus }>();
  defineEmits<{ levels: []; ledger: [] }>();
  const { t } = useI18n();
  const earned = computed(() => props.growth.dailyExp || 0);
  const cap = computed(() => props.growth.dailyCap || 0);
  const metrics = ['exp', 'points', 'score'];
  const symbols = [icon.growth.level, icon.growth.coin, icon.growth.trophy];
  const stage = computed(() => props.bonus.stages?.[0]);
  const active = ref(stage.value ? 'stage' : 'record');
  const options = computed(() => [
    ...(stage.value ? [{ key: 'stage', label: t('growth.guide.stage', { n: stage.value.required }) }] : []),
    ...['record', 'buy', 'free'].map((key) => ({ key, label: t('growth.guide.' + key) })),
  ]);
  // Same daily creation tiers as server/util/growth.js. These examples never mutate the account.
  const rates = [
    { key: 'notes', values: [15, 8, 3, 1] },
    { key: 'bookmarks', values: [10, 5, 2, 1] },
    { key: 'files', values: [12, 6, 3, 1] },
  ];
  const deltas = computed(() => {
    if (active.value === 'stage' && stage.value) return [stage.value.exp, stage.value.points, stage.value.points];
    if (active.value === 'buy') return [0, -100, 0];
    if (active.value === 'free') return [0, 10, 0];
    return [rates[0].values[0], 0, 0];
  });
  const delta = (v: number) => (v > 0 ? '+' + v : String(v));
</script>
<style scoped lang="less">
  .growth-guide {
    display: grid;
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
    .explanation {
      padding: var(--ui-space-12, 12px);
      background: var(--surface-panel-bg);
      border-radius: 10px;
    }
  }
  .guide-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
    section {
      padding: var(--ui-space-16, 16px);
      border-radius: 12px;
      color: var(--workspace-purple-text);
      background: color-mix(in srgb, currentColor 9%, var(--surface-card-bg));
    }
    section:nth-child(2) {
      color: var(--warning-color);
    }
    section:last-child {
      color: var(--resource-bookmark-color);
    }
    strong {
      display: block;
      margin-top: var(--ui-space-6, 6px);
      font-size: var(--ui-font-24, 24px);
    }
  }
  .rate-table > div {
    display: grid;
    grid-template-columns: 1.5fr repeat(4, 1fr);
    padding: var(--ui-space-10, 10px);
    font-size: var(--ui-font-13, 13px);
    border-bottom: 1px solid var(--surface-divider-color);
    &:first-child {
      background: var(--surface-panel-bg);
      border-radius: 8px;
    }
  }
</style>
