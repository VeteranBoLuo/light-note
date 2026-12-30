<template>
  <section v-if="pending.length" class="medals">
    <header>
      <h3>{{ t('growth.mobileGrowth.rewards') }}</h3>
      <BButton v-if="pending.length > 2" type="text" size="small" trailing-chevron @click="emit('filter', 'claimable')">
        {{ t('growth.achFilterAll') }} {{ pending.length }}
      </BButton>
      <small v-else>{{ t('growth.mobileGrowth.badgeHelp') }}</small>
    </header>
    <div class="medals__items">
      <div v-for="a in pending.slice(0, 2)" :key="a.key" class="medals__item">
        <BButton class="medals__detail" @click="emit('select', a)">
          <AchievementEmblem
            :achievement-key="a.key"
            :group="a.group"
            :size="dimension(100, 'layout')"
            :animated="animated"
          />
          <b>{{ t(`growth.achName.${a.key}`) }}</b>
          <small>{{ t(`growth.achDesc.${a.key}`) }}</small>
          <span v-if="pending.length > 1" class="medals__reward">
            {{ t('growth.mobileGrowth.points', { n: a.reward }) }}
            <template v-if="a.frameId"> + {{ t('growth.shopFramesShort') }}</template>
            <template v-if="a.bubbleId"> + {{ t('growth.achievementBubble') }}</template>
          </span>
        </BButton>
        <BButton
          class="medals__claim"
          :aria-label="pending.length > 1 ? t('growth.questClaim') + ' · ' + t(`growth.achName.${a.key}`) : undefined"
          :type="pending.length === 1 ? 'primary' : 'soft'"
          size="small"
          :disabled="readOnly || !!claimingKey"
          :loading="claimingKey === a.key"
          @click="emit('claim', a)"
        >
          <template v-if="pending.length > 1">{{ t('growth.questClaim') }}</template>
          <template v-else-if="a.frameId || a.bubbleId">{{ t(a.bubbleId ? 'growth.leaderboard.claimBubble' : 'growth.overview.claimWithFrame', { n: a.reward }) }}</template>
          <template v-else>{{ t('growth.achClaim', { n: a.reward }) }} {{ t('growth.overview.pointsLabel') }}</template>
        </BButton>
      </div>
    </div>
  </section>
  <section v-if="near && meter" class="close-to-goal">
    <header>
      <h3>{{ t('growth.achFilterNear') }}</h3>
      <BButton v-if="near.target && near.cur / near.target >= 0.6" type="text" size="small" trailing-chevron @click="emit('filter', 'near')">{{
        t('growth.achFilterAll')
      }}</BButton>
    </header>
    <BButton class="near-detail" @click="emit('select', near)">
      <AchievementEmblem
        :achievement-key="near.key"
        :group="near.group"
        :size="dimension(54, 'layout')"
        locked
        :animated="animated"
      />
      <span class="near-detail__text">
        <span
          ><b>{{ t(`growth.achName.${near.key}`) }}</b> <small :class="{ remaining: meter.pending }">{{ meter.label }}</small></span
        >
        <BProgress :percent="meter.percent" :stroke-color="meter.pending ? 'var(--warning-color)' : undefined" size="small" :show-info="false" :aria-label="t(`growth.achName.${near.key}`)" />
        <small>
          {{ achievementCondition(near, t) }}
          <template v-if="near.reward"> · +{{ t('growth.mobileGrowth.points', { n: near.reward }) }}</template>
        </small>
      </span>
    </BButton>
  </section>
  <section class="collection-links">
    <template v-if="milestones.length">
      <BButton type="text" class="collection-link" :aria-expanded="ladderOpen" @click="ladderOpen = !ladderOpen">
        <SvgIcon :src="icon.growth.streak" size="19" />
        {{ t('growth.milestoneLadderTitle') }}
        <small v-if="next">{{
          t('growth.overview.milestoneLeft', { n: Math.max(0, next.days - currentStreak) })
        }}</small>
        <SvgIcon :src="icon.arrow_right" size="14" />
      </BButton>
      <MilestoneLadder
        v-if="ladderOpen"
        :milestones="milestones"
        :current-streak="currentStreak"
        :animated="animated"
      />
    </template>
    <BButton type="text" class="collection-link" @click="emit('filter', 'categories')">
      <SvgIcon :src="icon.growth.medal" size="19" />
      {{ t('growth.mobileGrowth.categories') }}
      <small>{{ t('growth.mobileGrowth.allBadges', { n: achievements.length }) }}</small>
      <SvgIcon :src="icon.arrow_right" size="14" />
    </BButton>
    <template v-if="recent.length">
      <BButton type="text" class="collection-link" :aria-expanded="recentOpen" @click="recentOpen = !recentOpen">
        <SvgIcon :src="icon.growth.checkin" size="19" />
        {{ t('growth.recentUnlockedTitle') }}
        <SvgIcon :src="icon.arrow_right" size="14" />
      </BButton>
      <template v-if="recentOpen">
        <BButton v-for="a in recent" :key="a.key" class="collection-link" @click="emit('select', a)">
          <AchievementEmblem
            :achievement-key="a.key"
            :group="a.group"
            :size="dimension(36, 'layout')"
            :animated="animated"
          />
          {{ t(`growth.achName.${a.key}`) }}
          <small>{{
            a.unlockedAt ? new Date(a.unlockedAt).toLocaleDateString(locale) : t('growth.achievementUnlocked')
          }}</small>
        </BButton>
      </template>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { Achievement, StreakMilestone } from '@/composables/useGrowth';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { achievementCondition, achievementMeter, pickNextStreakMilestone, rankAchievements } from '@/utils/growthOverview';
  import AchievementEmblem from './AchievementEmblem.vue';
  import MilestoneLadder from './MilestoneLadder.vue';

  const props = defineProps<{
    achievements: Achievement[];
    milestones: StreakMilestone[];
    currentStreak: number;
    animated: boolean;
    readOnly: boolean;
    claimingKey?: string | null;
  }>();
  const emit = defineEmits<{
    select: [a: Achievement];
    claim: [a: Achievement];
    filter: [key: 'near' | 'claimable' | 'categories'];
  }>();
  const { t, locale } = useI18n();
  const { dimension } = useUiDensity();
  const ladderOpen = ref(false);
  const recentOpen = ref(false);
  const pending = computed(() => props.achievements.filter((a) => a.unlocked && a.claimable));
  const ranked = computed(() => rankAchievements(props.achievements));
  const near = computed(() => ranked.value.near[0]);
  const recent = computed(() => ranked.value.recent);
  const meter = computed(() => near.value && achievementMeter(near.value, t));
  const next = computed(() => pickNextStreakMilestone(props.milestones, props.currentStreak));
</script>

<style scoped lang="less">
  @import (reference) './mobile.less';
  section {
    .mobile-card();
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    margin-bottom: .ui-space(10px) [];
    h3 {
      .mobile-heading();
    }
    .b_btn {
      .mobile-link();
    }
  }
  small {
    font-size: .ui-font(12px) [];
    color: var(--desc-color);
    font-weight: 400;
  }
  .medals__items {
    display: flex;
    gap: .ui-space(12px)[];
  }
  .medals__item {
    flex: 1;
    min-width: 0;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    &:only-child {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: .ui-space(10px)[];
      .medals__detail {
        display: grid;
        grid-template-columns: 34% minmax(0, 1fr);
        text-align: left;
      }
      .medals__detail > :first-child {
        grid-row: span 2;
        max-width: 100%;
      }
      .medals__detail b { align-self: end; }
      .medals__detail small { align-self: start; }
      .medals__claim {
        min-height: .ui-control(40px)[];
        margin-top: 0;
      }
    }
  }
  .medals__reward {
    margin-top: auto;
    font-size: .ui-font(12px)[];
    font-weight: 600;
    color: var(--warning-color);
  }
  .medals__detail,
  .near-detail,
  .collection-link {
    background: none;
    height: auto;
    width: 100%;
    white-space: normal;
    text-align: start;
    padding: 0;
    color: var(--text-color);
    gap: .ui-space(6px) [];
    overflow-wrap: anywhere;
  }
  .medals__detail {
    flex: 1;
    flex-direction: column;
    justify-content: flex-start;
    line-height: 1.45;
    text-align: center;
    font-size: .ui-font(15px) [];
  }
  .medals__claim {
    padding-inline: .ui-space(12px) [];
    margin-top: .ui-space(12px) [];
    min-height: .ui-control(38px) [];
    width: 100%;
    height: auto;
    white-space: normal;
    padding-block: .ui-space(6px)[];
  }
  .remaining { color: var(--warning-color); }
  .near-detail__text {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: .ui-space(6px) [];
    > span {
      display: flex;
      justify-content: space-between;
    }
  }
  .collection-links {
    padding-block: .ui-space(4px) [];
  }
  .collection-link {
    justify-content: flex-start;
    min-height: .ui-control(52px) [];
    gap: .ui-space(10px) [];
    font-size: .ui-font(14px) [];
    border-radius: 0;
    & + & {
      border-top: 1px solid var(--surface-divider-color);
    }
    > :first-child {
      color: var(--workspace-purple-text);
    }
    small,
    > :nth-child(2):last-child {
      margin-left: auto;
    }
    &[aria-expanded='true'] > :last-child {
      transform: rotate(90deg);
    }
  }
</style>
