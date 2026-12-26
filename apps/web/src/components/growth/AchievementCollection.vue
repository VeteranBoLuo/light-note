<template>
  <div class="achievement-collection" :class="{ 'is-mobile': mobile }">
    <header class="ac-heading">
      <h1
        ><SvgIcon v-if="!mobile" :src="icon.growth.medal" size="24" /> {{ t('growth.achievementCollectionTitle') }}</h1
      >
      <span>{{ t('growth.achUnlocked', { n: unlockedCount, total: totalAchievements }) }}</span>
      <BProgress
        :percent="totalAchievements ? (unlockedCount * 100) / totalAchievements : 0"
        :show-info="false"
        size="small"
        :aria-label="t('growth.achievementCollectionTitle')"
      />
      <span v-if="!mobile && claimableCount" class="ac-claimable">{{
        t('growth.achClaimableN', { n: claimableCount })
      }}</span>
    </header>
    <InlineReceipt v-if="fromHighlight && result" v-model="result" />
    <div v-if="!mobile && (milestones.length || (showHighlights && achievements.length))" class="ac-spotlights">
      <AchievementHighlights
        v-if="showHighlights && achievements.length"
        :achievements="achievements"
        :animated="animated"
        :read-only="readOnly"
        :claiming-key="claimingKey"
        @select="wall?.openDetail($event)"
        @claim="
          fromHighlight = true;
          emit('claim', $event);
        "
      />
      <section v-if="milestones.length" class="ac-panel ac-milestones">
        <MilestoneLadder compact :milestones="milestones" :current-streak="currentStreak" :animated="animated" />
      </section>
    </div>
    <section class="ac-panel ac-wall">
      <AchievementWall
        ref="wall"
        :result="fromHighlight ? null : result"
        @update:result="result = $event"
        :achievements="achievements"
        :unlocked-count="unlockedCount"
        :total-achievements="totalAchievements"
        :claimable-count="claimableCount"
        :claiming-key="claimingKey"
        :read-only="readOnly"
        :animated="animated"
        :show-heading="false"
        :mobile="mobile"
        @claim="
          fromHighlight = false;
          emit('claim', $event);
        "
      >
        <template v-if="mobile" #summary="{ filter, claim }">
          <MobileAchievementSummary
            :achievements="achievements"
            :milestones="milestones"
            :current-streak="currentStreak"
            :animated="animated"
            :read-only="readOnly"
            :claiming-key="claimingKey"
            @select="wall?.openDetail($event)"
            @filter="filter"
            @claim="claim"
          />
        </template>
      </AchievementWall>
    </section>
  </div>
</template>
<script setup lang="ts">
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import MobileAchievementSummary from './MobileAchievementSummary.vue';
  import InlineReceipt, { type Receipt } from '@/components/base/InlineReceipt.vue';
  import { ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { Achievement, StreakMilestone } from '@/composables/useGrowth';
  import MilestoneLadder from './MilestoneLadder.vue';
  import AchievementHighlights from './AchievementHighlights.vue';
  import AchievementWall from './AchievementWall.vue';
  withDefaults(
    defineProps<{
      achievements: Achievement[];
      milestones: StreakMilestone[];
      currentStreak: number;
      unlockedCount: number;
      totalAchievements: number;
      claimableCount?: number;
      mobile?: boolean;
      claimingKey?: string | null;
      readOnly?: boolean;
      animated?: boolean;
      showHighlights?: boolean;
    }>(),
    { readOnly: false, animated: true, showHighlights: true },
  );
  const fromHighlight = ref(false);
  const result = defineModel<(Receipt & { key: string }) | null>('result', { default: null });
  const emit = defineEmits<{ claim: [key: string] }>();
  const { t } = useI18n();
  const wall = ref<InstanceType<typeof AchievementWall> | null>(null);
</script>
<style scoped lang="less">
  .achievement-collection {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-18, 18px);
    min-width: 0;
    flex: 0 0 auto;
  }
  .ac-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--ui-space-12, 12px);
  }
  .ac-heading h1 {
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-24, 24px);
    line-height: 1.4;
  }
  .ac-heading span {
    color: var(--workspace-purple-text, var(--primary-color));
    font-size: var(--ui-font-13, 13px);
    font-variant-numeric: tabular-nums;
  }
  .ac-heading .ac-claimable {
    margin-left: auto;
    color: var(--warning-color);
  }
  @import (reference) './mobile.less';
  .achievement-collection.is-mobile {
    gap: .ui-space(12px) [];
    .ac-heading {
      .mobile-card();
      justify-content: space-between;
      h1 {
        .mobile-heading();
      }
      span {
        color: var(--desc-color);
      }
      .b-progress {
        flex-basis: 100%;
      }
    }
    .ac-wall {
      padding: 0;
      border: 0;
      background: transparent;
    }
  }
  .ac-panel {
    min-width: 0;
    border: 1px solid var(--card-border-color);
    border-radius: 16px;
    background: var(--workbench-subcard-bg);
    padding: var(--ui-space-20, 20px);
  }

  .achievement-collection:not(.is-mobile) {
    .ac-heading {
      align-items: center;
      h1 {
        display: flex;
        align-items: center;
        gap: var(--ui-space-10, 10px);
        margin-right: auto;
      }
    }
    .ac-heading .ac-claimable {
      margin: 0;
    }
    .ac-heading :deep(.b-progress) {
      max-width: var(--ui-layout-140, 140px);
    }
    .ac-wall {
      padding: 0;
      border: 0;
      background: none;
    }
  }
  @media (max-width: 767px) {
    .ac-panel {
      padding: var(--ui-space-14, 14px);
    }
  }
  .ac-spotlights {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--ui-layout-350, 350px)), 1fr));
    gap: var(--ui-space-16, 16px);
    align-items: start;
    > :only-child {
      grid-column: 1/-1;
    }
    .ac-milestones {
      padding: var(--ui-space-14, 14px) var(--ui-space-18, 18px);
    }
  }
</style>
