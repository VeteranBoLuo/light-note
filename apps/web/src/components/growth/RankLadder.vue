<template>
  <div v-if="ranks.length" class="rank-ladder" :class="{ 'rl-mobile': !preview }">
    <div v-if="growth && current" class="rl-summary">
      <div class="rl-line">
        <strong>{{ t('growth.ranks.' + current.level) }} <small>Lv.{{ current.level }}</small></strong>
        <span v-if="!growth.isMax">{{ t('growth.overview.levelProgress', { cur: n(progress), span: n(span) }) }}</span>
        <span v-else>{{ t('growth.overview.maxReached') }}</span>
      </div>
      <BProgress :percent="growth.isMax ? 100 : Math.min(100, progress * 100 / span)" size="small"
        :show-info="false" :aria-label="t('growth.rankModalTitle')" />
      <div class="rl-line">
        <span v-if="next">{{ t('growth.overview.toNextLevel', { n: n(growth.expToNext), lv: next.level, name: t('growth.ranks.' + next.level) }) }}</span>
        <span v-if="preview || !next">{{ t('growth.colExp') }} {{ n(growth.exp) }} EXP</span>
      </div>
      <div v-if="next" class="level-next">
        <span>{{ t('growth.guide.upgrade', { lv: next.level, size: fmtMb(next.spaceMb - current.spaceMb) }) }}</span>
        <span v-if="permanentOnly && growth.aiNextLevelGift?.level === next.level && growth.aiNextLevelGift.tokens > 0">
          {{ t('growth.guide.giftUpgrade', { n: fmtToken(growth.aiNextLevelGift.tokens) }) }}
        </span>
      </div>
    </div>
    <BTabs v-if="!preview" v-model:active-tab="group" class="growth-segments" variant="segment" :options="groups" />
    <div ref="table" class="rl-table" role="table" :aria-label="t('growth.rankLadder')" tabindex="0" @scroll="updatePosition">
      <div class="rl-row rl-row--head" role="row">
        <span role="columnheader">{{ t('growth.guide.level') }}</span>
        <span class="rl-num" role="columnheader">{{ t('growth.colExp') }}</span>
        <template v-if="preview || group === 'space'">
          <span class="rl-num" role="columnheader">{{ t('growth.space') }}</span>
          <span class="rl-num" role="columnheader">{{
            t(permanentOnly ? 'growth.overview.aiGiftColumn' : 'growth.overview.aiDailyColumn')
          }}</span>
        </template>
        <template v-if="preview || group === 'extra'">
          <span class="rl-num" role="columnheader">{{ t('growth.trashRetain') }}</span>
          <span class="rl-num" role="columnheader">{{ t('growth.guide.daily') }}</span>
        </template>
      </div>
      <div class="rl-list" role="rowgroup">
        <div
          v-for="r in ranks"
          :key="r.level"
          class="rl-row"
          :class="{ cur: r.level === curLevel, done: r.level < curLevel }"
          :aria-current="r.level === curLevel ? 'step' : undefined"
          role="row"
        >
          <span class="rl-rank" role="cell">
            <span class="rl-lv" :style="{ background: TIER_GRADIENTS[tierOf(r.level)] }">{{ r.level }}</span>
            <span class="rl-name">{{ t('growth.ranks.' + r.level) }}</span>
            <BChip v-if="r.level === curLevel" tone="pin" class="rl-marker">{{ t('growth.currentRank') }}</BChip>
            <span v-else-if="r.level === maxLevel" class="rl-max">{{ t('growth.max') }}</span>
          </span>
          <span class="rl-num" role="cell">{{ r.cumExp.toLocaleString('en-US') }}</span>
          <template v-if="preview || group === 'space'">
            <span class="rl-num" role="cell">{{ fmtMb(r.spaceMb) }}</span>
            <span
              class="rl-num"
              role="cell"
              :title="
                permanentOnly && r.aiLevelGift
                  ? t('aiQuotaOneTime.cumulative', { amount: r.aiLevelGift.cumulativeTokens.toLocaleString('en-US') })
                  : undefined
              "
              >{{ permanentOnly ? `+${fmtToken(r.aiLevelGift?.tokens || 0)}` : fmtToken(r.aiTokenDaily) }}</span
            >
          </template>
          <template v-if="preview || group === 'extra'">
            <span class="rl-num" role="cell">{{
              r.trashDays >= 3650 ? t('growth.trashForever') : t('growth.daysVal', { n: r.trashDays })
            }}</span>
            <span class="rl-num" role="cell">{{ r.freeDraws ? t('growth.timesVal', { n: r.freeDraws }) : '—' }}</span>
          </template>
        </div>
      </div>
    </div>
    <footer>
      <p class="rl-hint">{{ t(group === 'extra' && !preview ? 'growth.guide.drawHint'
        : permanentOnly ? 'aiQuotaOneTime.ladderHint' : 'growth.rankLadderHint') }}</p>
      <BButton v-if="preview && scrollable && (!atEnd || !currentVisible)" type="text" size="small" @click="jump(!atEnd)">
        {{ t(atEnd ? 'growth.guide.returnLevel' : 'growth.guide.moreLevels') }}
      </BButton>
    </footer>
  </div>
  <div v-else class="rl-state" :aria-busy="loading">
    <BLoading v-if="loading" delayed inline loading />
    <template v-else>
      {{ t('growth.growthLoadFailed') }}
      <BButton size="small" @click="refresh">{{ t('common.retry') }}</BButton>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useGrowth } from '@/composables/useGrowth.ts';
  import { tierOf, TIER_GRADIENTS } from '@/config/growthTier';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import { scrollCenterIntoContainer } from '@/utils/scrolling';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';

  defineProps<{ preview?: boolean }>();
  const { t, locale, n } = useI18n();
  const group = ref('space');
  const groups = computed(() => [
    { key: 'space', label: t('growth.guide.storageAi') },
    { key: 'extra', label: t('growth.guide.trashDraws') },
  ]);
  const { growth, ranks, load, loadRanks } = useGrowth();

  const loading = ref(true);
  async function refresh() {
    loading.value = true;
    try {
      await Promise.all([load(), loadRanks('entry')]);
    } finally {
      loading.value = false;
    }
  }
  onMounted(refresh);

  const permanentOnly = computed(
    () => growth.value?.billingMode === 'permanent_only' || ranks.value[0]?.billingMode === 'permanent_only',
  );
  const curLevel = computed(() => growth.value?.level || 1);
  const current = computed(() => ranks.value.find((r) => r.level === curLevel.value));
  const next = computed(() => ranks.value.find((r) => r.level === curLevel.value + 1));
  const maxLevel = computed(() => ranks.value.length || 15);

  const progress = computed(() => growth.value ? Math.max(0, growth.value.exp - growth.value.levelStartExp) : 0);
  const span = computed(() => Math.max(1, (next.value?.cumExp || 0) - (current.value?.cumExp || 0)));
  const table = ref<HTMLElement | null>(null);
  const atEnd = ref(false);
  const currentVisible = ref(false);
  const scrollable = ref(false);
  useDensityScrollAnchor(table);
  function updatePosition() {
    const el = table.value;
    if (!el) return;
    scrollable.value = el.scrollHeight > el.clientHeight + 1;
    atEnd.value = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    const row = el.querySelector('.rl-row.cur');
    const head = el.querySelector('.rl-row--head');
    currentVisible.value = !!row && !!head && row.getBoundingClientRect().top >= head.getBoundingClientRect().bottom;
  }
  function jump(last: boolean) {
    const el = table.value;
    const row = el?.querySelector<HTMLElement>(last ? '.rl-list .rl-row:last-child' : '.rl-row.cur');
    if (el && row && el.scrollTo) scrollCenterIntoContainer(el, row);
  }
  watch([table, curLevel], ([el], _, onCleanup) => {
    if (!el) return;
    jump(false);
    updatePosition();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updatePosition);
      observer.observe(el);
      onCleanup(() => observer.disconnect());
    }
  }, { flush: 'post' });

  function fmtMb(mb: number) {
    return mb >= 1024 ? `${+(mb / 1024).toFixed(2)} GB` : `${mb} MB`;
  }
  // 「每日额度」切换为「每级一次性赠礼」前后分别展示对应口径，金额都来自服务端等级表。
  function fmtToken(value: number) {
    return new Intl.NumberFormat(locale.value, { notation: 'compact' }).format(Number(value || 0));
  }
</script>

<style scoped lang="less">
  @import './growthSegments.less';
  .rank-ladder, .rl-state { height: min(73vh, var(--ui-layout-660, 660px)); }
  .rank-ladder {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    font-size: var(--ui-font-13, 13px);
    color: var(--text-color);
    box-sizing: border-box;
  }
  .rl-state {
    display: flex;
    gap: var(--ui-space-10, 10px);
    align-items: center;
    justify-content: center;
    color: var(--desc-color);
  }
  .rl-summary {
    display: grid;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px);
    background: color-mix(in srgb, var(--primary-color) 7%, var(--surface-card-bg));
    border-radius: 12px;
  }
  .rl-line, footer, .level-next {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-6, 6px);
    flex-wrap: wrap;
  }
  .rl-line strong { font-size: var(--ui-font-20, 20px); }
  .rl-line small { font-size: var(--ui-font-14, 14px); color: var(--workspace-purple-text); }
  .level-next {
    justify-content: flex-start;
    column-gap: var(--ui-space-18, 18px);
    font-weight: 550;
    color: var(--workspace-purple-text);
  }
  footer { flex-wrap: nowrap; }
  footer .b_btn { flex: none; }
  .rl-hint {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .rl-table {
    min-height: 0;
    flex: 1;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .rl-row {
    display: grid;
    grid-template-columns:
      minmax(var(--ui-layout-140, 140px), 1.6fr) repeat(5, minmax(0, 1fr));
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-10, 10px);
    border: 1px solid transparent;
    border-radius: 8px;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
  }
  .rl-row--head {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--background-color);
    padding-bottom: var(--ui-space-8, 8px);
    border-bottom-color: var(--surface-divider-color);
    border-radius: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
  }
  .rl-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
    margin-top: var(--ui-space-4, 4px);
  }
  .rl-row.done {
    color: var(--desc-color);
  }
  .rl-row.cur {
    border-color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 10%, transparent);
  }
  .rl-rank {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }
  .rl-lv {
    display: flex;
    width: var(--ui-layout-22, 22px);
    height: var(--ui-layout-22, 22px);
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    color: #fff;
    font-size: var(--ui-font-11, 11px);
    font-weight: 700;
  }
  .rl-name {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rl-max {
    padding: 0 var(--ui-space-6, 6px);
    border: 1px solid var(--warning-color);
    border-radius: 999px;
    color: var(--warning-color);
    font-size: var(--ui-font-11, 11px);
    font-weight: 600;
    white-space: nowrap;
  }
  .rl-num {
    font-variant-numeric: tabular-nums;
    text-align: right;
    white-space: nowrap;
  }
  .rl-row--head .rl-num { white-space: normal; overflow-wrap: anywhere; }
  .rl-mobile {
    height: 100%;
    padding: var(--ui-space-14, 14px) var(--ui-space-14, 14px) max(env(safe-area-inset-bottom), var(--ui-space-12, 12px));
    .rl-summary { padding: var(--ui-space-12, 12px); gap: var(--ui-space-8, 8px); }
    .rl-row {
      grid-template-columns: 1.24fr .86fr 1fr 1.07fr;
      padding-inline: var(--ui-space-6, 6px);
      gap: var(--ui-space-4, 4px);
    }
    .rl-rank { gap: var(--ui-space-5, 5px); }
    .rl-marker, .rl-max { display: none; }
    .rl-name, .rl-num { white-space: normal; overflow-wrap: anywhere; }
    .rl-row.cur { color: var(--workspace-purple-text); font-weight: 650; }
  }
  @media (max-width: 359px) {
    .rl-mobile .rl-row {
      grid-template-columns: 1.18fr .86fr .94fr 1.22fr;
      font-size: var(--ui-font-12, 12px);
    }
  }
  @media (max-height: 520px) {
    .rank-ladder { height: auto; overflow: auto; }
    .rl-mobile { height: 100%; display: block; }
    .rl-mobile .growth-segments { margin-block: var(--ui-space-8, 8px); }
    .rl-table { overflow: visible; }
  }
</style>
