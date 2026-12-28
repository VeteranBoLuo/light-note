<template>
  <section class="lp" :aria-label="title">
    <header>
      <h3>{{ title }}</h3>
      <BTabs v-if="countsPity" v-model:active-tab="odds" class="lp-odds" variant="pill" :options="oddsOptions" />
    </header>
    <ul class="lp-tiles">
      <li v-for="prize in featured" :key="prize.id" class="lp-tile" :class="`is-${prize.kind}`">
        <img :src="prizeArt(prize)" alt="" />
        <b>{{ chance(prize) }}</b>
        <div>
          <strong>{{ prizeValue(prize, t, locale) }}</strong>
          <span>{{ prizeKindLabel(prize, t) }}</span>
        </div>
      </li>
    </ul>
    <ul v-if="coins.length" class="lp-coins" :class="{ 'is-off': onPity }">
      <li v-for="prize in coins" :key="prize.id">
        <strong><img :src="prizeArt(prize)" :alt="prizeKindLabel(prize, t)" />{{ prizeValue(prize, t, locale) }}</strong>
        {{ chance(prize) }}
      </li>
    </ul>
    <div v-if="steps?.length" class="lp-steps">
      <h4>{{ t('growth.lotteryStepsTitle') }}</h4>
      <ol>
        <li
          v-for="(step, i) in steps"
          :key="step.level"
          :class="{ 'is-got': level >= step.level, 'is-now': i === currentStep }"
          :aria-current="i === currentStep || undefined"
        >
          <b>{{ step.draws }}</b>Lv.{{ step.level }}
        </li>
      </ol>
    </div>
    <p>{{ note }}</p>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { LotteryPrize } from '@/composables/useGrowth';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import { formatRate, prizeArt, prizeKindLabel, prizeValue } from '@/utils/lotteryPresentation';

  const props = withDefaults(
    defineProps<{
      title: string;
      mode: 'free' | 'paid';
      prizes: readonly LotteryPrize[];
      countsPity: boolean;
      pityEvery: number;
      /** 每日次数随等级增加的档位，只在需要展示时传入。 */
      steps?: readonly { level: number; draws: number }[];
      level?: number;
    }>(),
    { level: 0 },
  );
  const { t, locale } = useI18n();
  const odds = ref('normal');
  const oddsOptions = computed(() => [
    { key: 'normal', label: t('growth.lotteryNormalOdds') },
    { key: 'pity', label: t('growth.lotteryPityOdds', { n: props.pityEvery }) },
  ]);
  const onPity = computed(() => props.countsPity && odds.value === 'pity');
  const featured = computed(() => props.prizes.filter((prize) => prize.kind !== 'points'));
  const coins = computed(() => props.prizes.filter((prize) => prize.kind === 'points'));
  const currentStep = computed(() => (props.steps || []).filter((step) => props.level >= step.level).length - 1);
  const normalRate = (prize: LotteryPrize) => prize.normalRate ?? prize.rate ?? 0;
  const chance = (prize: LotteryPrize) =>
    !onPity.value
      ? formatRate(normalRate(prize))
      : prize.pityRate
        ? formatRate(prize.pityRate)
        : t('growth.lotteryPityNotApplicable');
  const note = computed(() => {
    if (onPity.value) return t('growth.lotteryPityExplanation', { n: props.pityEvery });
    if (props.mode === 'free')
      return t(props.countsPity ? 'growth.lotteryFreeCountsPity' : 'growth.lotteryFreeDoesNotCountPity');
    return t('growth.lotteryPaidNote', {
      n: featured.value.length,
      rate: formatRate(featured.value.reduce((sum, prize) => sum + normalRate(prize), 0)),
    });
  });
</script>

<style scoped lang="less">
  @import (reference) './lotteryTone.less';

  .lp {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: .ui-space(12px) [];
    min-width: 0;
  }
  ul,
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(8px) [];
    min-height: .ui-control(30px) [];
  }
  h3 {
    margin: 0;
    font-size: .ui-font(16px) [];
    font-weight: 700;
  }
  .lp-odds.tab-container {
    .lottery-segment();
    padding: .ui-space(2px) [];
    border-radius: 9px;
    :deep(.tab) {
      min-height: .ui-control(26px) [];
      padding: 0 .ui-space(10px) [];
      border-radius: 7px;
      font-size: .ui-font(12px) [];
      &.is-active {
        color: var(--text-color);
        font-weight: 600;
        --card-background: var(--lt-glass-strong);
        background: var(--card-background);
        box-shadow: inset 0 0 0 1px var(--lt-line);
      }
    }
  }
  .lp-tiles {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: 1fr;
    gap: .ui-space(10px) [];
  }
  .lp-tile {
    .lottery-prize-tint();
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: .ui-layout(122px) [];
    padding: .ui-space(12px) [];
    border-radius: 14px;
    background:
      radial-gradient(
        120% 90% at 18% 8%,
        rgba(var(--lt-tint), var(--lt-tint-strong)),
        rgba(var(--lt-tint), 0.07) 70%
      ),
      var(--lt-glass);
    box-shadow: inset 0 0 0 1px rgba(var(--lt-tint), 0.42);
    img {
      width: .ui-layout(50px) [];
      height: .ui-layout(50px) [];
      margin-left: calc(-1 * var(--ui-space-4, 4px));
    }
    b {
      position: absolute;
      top: .ui-space(12px) [];
      right: .ui-space(12px) [];
      font-size: .ui-font(13px) [];
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    strong {
      display: block;
      font-size: .ui-font(17px) [];
      line-height: 1.3;
    }
    span {
      color: var(--desc-color);
      font-size: .ui-font(12px) [];
    }
  }
  .lp-coins {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    padding: .ui-space(11px) [] 0;
    border-radius: 14px;
    background: var(--lt-glass);
    box-shadow: inset 0 0 0 1px var(--lt-line);
    li {
      text-align: center;
      color: var(--desc-color);
      font-size: .ui-font(12px) [];
      line-height: 1.4;
      font-variant-numeric: tabular-nums;
    }
    li + li {
      box-shadow: inset 1px 0 0 var(--lt-line);
    }
    strong {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: .ui-space(4px) [];
      margin-bottom: .ui-space(2px) [];
      color: var(--text-color);
      font-size: .ui-font(15px) [];
    }
    img {
      width: .ui-layout(17px) [];
      height: .ui-layout(17px) [];
    }
    &.is-off strong {
      opacity: 0.62;
      img {
        filter: grayscale(1);
      }
    }
  }
  .lp-steps {
    h4 {
      margin: 0 0 .ui-space(14px) [];
      font-size: .ui-font(14px) [];
      font-weight: 600;
    }
    ol {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
    }
    li {
      position: relative;
      text-align: center;
      color: var(--desc-color);
      font-size: .ui-font(12px) [];
      & + &::before {
        content: '';
        position: absolute;
        top: .ui-layout(16px) [];
        right: 50%;
        width: 100%;
        border-top: 2px solid var(--lt-line);
      }
    }
    b {
      position: relative;
      z-index: 1;
      display: grid;
      place-items: center;
      width: .ui-layout(34px) [];
      height: .ui-layout(34px) [];
      margin: 0 auto .ui-space(6px) [];
      border-radius: 50%;
      font-size: .ui-font(14px) [];
      background: var(--lt-step);
      box-shadow: inset 0 0 0 1.5px var(--lt-line);
    }
    .is-got b {
      color: #fff;
      background: #8372e8;
      box-shadow: none;
    }
    .is-now {
      color: var(--text-color);
      font-weight: 600;
      b {
        background: #5f4fe6;
        box-shadow: 0 0 0 4px rgba(120, 100, 240, 0.28);
      }
    }
  }
  p {
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    line-height: 1.6;
  }
</style>
