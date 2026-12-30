<template>
  <component
    :is="mobile ? BDrawer : BModal"
    :title="t('growth.leaderboard.rules')"
    v-bind="overlayProps"
    @close="emit('close')"
  >
    <div class="leaderboard-rules">
      <h3>{{ t(board === 'total' ? 'growth.leaderboard.personal.total' : 'growth.leaderboard.rulesJoin') }}</h3>
      <p>{{ t(board === 'total' ? 'growth.leaderboard.rulesAllTime' : 'growth.leaderboard.rulesWeekly') }}
        {{ t('growth.leaderboard.rulesTop', { limit: rules.limit }) }}</p>
      <template v-if="board === 'total'">
        <h3>{{ t('growth.leaderboard.rulesTie') }}</h3>
        <p>{{ t('growth.leaderboard.tie') }}</p>
        <h3>{{ t('growth.leaderboard.ranking.total') }}</h3>
        <p>{{ t('growth.leaderboard.rulesTotal') }}</p>
      </template>
      <template v-else>
        <h3>{{ t('growth.leaderboard.rulesActive') }}</h3>
        <p>{{ t('growth.leaderboard.rulesDays') }}</p>
        <h3>{{ t(board === 'month' ? 'growth.leaderboard.monthRewardTiers' : 'growth.leaderboard.rewardTiers') }}</h3>
        <p>{{ t(board === 'month' ? 'growth.leaderboard.rulesMonthPrizes' : 'growth.leaderboard.rulesPrizes', {
          score: rules.minimumScore, days: rules.minimumDays, seats: rules.prizes.length,
        }) }}</p>
        <p v-if="board === 'month' && rules.storagePrizes?.length">{{ t('growth.leaderboard.rulesMonthStorage', { n: rules.storagePrizes.length }) }}</p>
        <p>{{ t('growth.leaderboard.rulesCycle') }}</p>
      </template>
      <BButton type="text" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ t('growth.leaderboard.rulesOther') }} <SvgIcon class="chevron" :src="icon.arrow_right" size="14" aria-hidden="true" />
      </BButton>
      <div v-if="expanded">
        <dl v-if="mobile">
          <div v-for="group in groups" :key="group.title">
            <dt>{{ t('growth.leaderboard.' + group.title) }}</dt>
            <dd v-for="label in group.labels" :key="label">{{ t('growth.leaderboard.' + label) }}</dd>
          </div>
        </dl>
        <table v-else>
          <thead>
            <tr>
              <th scope="col">{{ t('growth.leaderboard.source') }}</th>
              <th v-for="board in boards" :key="board" scope="col">{{ t('growth.leaderboard.' + board) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="source in sources" :key="source.label">
              <th scope="row">{{ t('growth.leaderboard.' + source.label) }}</th>
              <td v-for="board in boards" :key="board" :class="{ included: source.boards.includes(board) }">
                {{ source.boards.includes(board) ? t('growth.leaderboard.included') : '—' }}
              </td>
            </tr>
          </tbody>
        </table>
        <ul>
          <li>{{ t('growth.leaderboard.rulesManorSale') }}</li>
          <li v-if="board !== 'total'">{{ t('growth.leaderboard.tie') }}</li>
          <li v-else>{{ t('growth.leaderboard.rulesDays') }}</li>
          <li>{{ t('growth.leaderboard.rulesIdentity', { limit: rules.limit }) }}</li>
        </ul>
      </div>
    </div>
  </component>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { LeaderboardData, LeaderboardType } from '@/api/pointsLeaderboardApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';

  const props = defineProps<{ board: LeaderboardType; mobile: boolean; open: boolean; rules: LeaderboardData['rules'] }>();
  const emit = defineEmits<{ close: [] }>();
  const { t } = useI18n();
  const expanded = ref(false);
  watch(() => props.open, open => { if (open) expanded.value = false; });
  const boards: LeaderboardType[] = ['week', 'month', 'total'];
  const groups = [
    { title: 'countsAll', labels: ['sourceTasks', 'cropSale', 'sourceAquarium'], boards },
    { title: 'countsTotal', labels: ['sourceMilestones'], boards: ['total'] },
    { title: 'countsNone', labels: ['sourceExcluded'], boards: [] },
  ];
  const sources = groups.flatMap(group => group.labels.map(label => ({ label, boards: group.boards })));
  const overlayProps = computed(() => props.mobile
    ? { open: props.open, height: 'auto', showHandle: true, placement: 'bottom' as const }
    : { visible: props.open, showFooter: false });
</script>

<style scoped lang="less">
  .leaderboard-rules {
    font-size: var(--ui-font-13, 13px);
    line-height: 1.55;

    color: var(--desc-color);
    h3 { font-size: var(--ui-font-15, 15px); color: var(--text-color); margin: 0 0 var(--ui-space-6, 6px); }
    p + h3, .b_btn { margin-top: var(--ui-space-18, 18px); }
    p { margin: 0; }
    .b_btn .chevron { transform: rotate(90deg); }
    .b_btn[aria-expanded=true] .chevron { transform: rotate(-90deg); }
    dl { margin: var(--ui-space-12, 12px) 0; }
    dl > div { padding-block: var(--ui-space-10, 10px); border-top: 1px solid var(--workspace-divider); }
    dt { font-weight: 600; color: var(--text-color); }
    dd { margin: var(--ui-space-4, 4px) 0 0; }
    table {
      width: 100%;
      border-collapse: collapse;
      overflow-wrap: anywhere;
      margin: var(--ui-space-12, 12px) 0;
    }
    th, td {
      border-bottom: 1px solid var(--workspace-divider);
      padding: var(--ui-space-6, 6px);
      font-weight: 500;
      text-align: start;
    }
    thead { background: var(--workspace-canvas); }
    td, thead th:not(:first-child) {
      text-align: center;
      white-space: normal;
    }
    td.included {
      color: var(--chip-success-fg);
      font-weight: 650;
    }
    ul { margin: 0; padding-inline-start: var(--ui-space-18, 18px); }
    li + li { margin-top: var(--ui-space-5, 5px); }
  }
</style>
