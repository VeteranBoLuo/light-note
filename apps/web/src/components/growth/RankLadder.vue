<template>
  <div v-if="ranks.length" class="rank-ladder">
    <template v-if="preview && growth && current">
      <GrowthLevelBanner :growth="growth"/>
      <div class="level-assets">
        <div><img src="@/assets/growth/storage.svg" alt=""/><span>{{ t('growth.space') }}<b>{{ fmtMb(current.spaceMb) }}</b></span></div>
        <div><img src="@/assets/growth/power.svg" alt=""/><span>{{ t(permanentOnly?'growth.guide.gift':'growth.overview.aiDailyColumn') }}<b>{{ permanentOnly ? '+'+fmtToken(current.aiLevelGift?.tokens||0) : fmtToken(current.aiTokenDaily) }}</b></span></div>
        <div><img src="@/assets/growth/parcel.svg" alt=""/><span>{{ t('growth.guide.daily') }}<b>{{ t('growth.timesVal',{n:current.freeDraws || 0}) }}</b></span></div>
      </div>
      <div v-if="next" class="level-next">
        {{ t('growth.guide.upgrade',{lv:next.level,size:fmtMb(next.spaceMb-current.spaceMb)}) }}
        <span v-if="permanentOnly && growth.aiNextLevelGift?.level === next.level"> · {{ t('growth.guide.giftUpgrade',{n:fmtToken(growth.aiNextLevelGift.tokens)}) }}</span>
      </div>
    </template>
    <p class="rl-hint">{{ t(permanentOnly ? 'aiQuotaOneTime.ladderHint' : 'growth.rankLadderHint') }}</p>
    <div class="rl-table" role="table" :aria-label="t('growth.rankLadder')">
      <div class="rl-row rl-row--head" role="row">
        <span role="columnheader">{{ t('growth.colRank') }}</span>
        <span class="rl-num" role="columnheader">{{ t('growth.colExp') }}</span>
        <span class="rl-num" role="columnheader">{{ t('growth.space') }}</span>
        <span class="rl-num" role="columnheader">{{
          t(permanentOnly ? 'growth.overview.aiGiftColumn' : 'growth.overview.aiDailyColumn')
        }}</span>
        <span class="rl-num" role="columnheader">{{ t('growth.trashRetain') }}</span>
        <span class="rl-num" role="columnheader">{{ t('growth.dailySurprise') }}</span>
      </div>
      <div class="rl-list" role="rowgroup">
        <div
          v-for="r in ranks"
          :key="r.level"
          class="rl-row"
          :class="{ cur: r.level === curLevel, done: r.level < curLevel }"
          role="row"
        >
          <span class="rl-rank" role="cell">
            <span class="rl-lv" :style="{ background: TIER_GRADIENTS[tierOf(r.level)] }">{{ r.level }}</span>
            <span class="rl-name">{{ t('growth.ranks.' + r.level) }}</span>
            <BChip v-if="r.level === curLevel" tone="pin">{{ t('growth.currentRank') }}</BChip>
            <span v-else-if="r.level === maxLevel" class="rl-max">{{ t('growth.max') }}</span>
          </span>
          <span class="rl-num" role="cell">{{ r.cumExp.toLocaleString('en-US') }}</span>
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
          <span class="rl-num" role="cell">{{
            r.trashDays >= 3650 ? t('growth.trashForever') : t('growth.daysVal', { n: r.trashDays })
          }}</span>
          <span class="rl-num rl-draws" :class="{ 'is-empty': !r.freeDraws }" role="cell">
            <template v-if="r.freeDraws"
              ><SvgIcon :src="icon.growth.reward" size="12" />{{ t('growth.timesVal', { n: r.freeDraws }) }}</template
            >
            <template v-else>—</template>
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, onMounted } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useGrowth } from '@/composables/useGrowth.ts';
  import { tierOf, TIER_GRADIENTS } from '@/config/growthTier';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';

  import GrowthLevelBanner from './overview/GrowthLevelBanner.vue';

  defineProps<{ preview?: boolean }>();
  const { t, locale } = useI18n();
  const { growth, ranks, load, loadRanks } = useGrowth();

  onMounted(async () => {
    await Promise.all([load(), loadRanks()]);
  });

  const permanentOnly = computed(
    () => growth.value?.billingMode === 'permanent_only' || ranks.value[0]?.billingMode === 'permanent_only',
  );
  const curLevel = computed(() => growth.value?.level || 1);
  const current=computed(()=>ranks.value.find(r=>r.level===curLevel.value));
  const next=computed(()=>ranks.value.find(r=>r.level===curLevel.value+1));
  const maxLevel = computed(() => ranks.value.length || 15);

  function fmtMb(mb: number) {
    return mb >= 1024 ? `${+(mb / 1024).toFixed(2)} GB` : `${mb} MB`;
  }
  // 「每日额度」切换为「每级一次性赠礼」前后分别展示对应口径，金额都来自服务端等级表。
  function fmtToken(value: number) {
    return new Intl.NumberFormat(locale.value, { notation: 'compact' }).format(Number(value || 0));
  }
</script>

<style scoped lang="less">
  /* 顶部留白随内容滚走，让吸顶表头紧贴弹窗标题栏。 */
  :global(.modal-content.growth-rank-content) {
    padding-top: 0;
  }
  .rank-ladder {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    padding-top: var(--ui-space-16, 16px);
  }
  @media (max-width: 767px) {
    .rank-ladder {
      padding-top: var(--ui-space-12, 12px);
    }
  }
  .rl-hint {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  /* 横向溢出和纵向滚动都交给弹窗正文，表头和等级行始终共用同一列宽。 */
  .rl-table {
    min-width: min-content;
  }
  /* 表头与每行共用同一组固定列宽，数字列右对齐并使用等宽数字，保证上下对齐。 */
  .rl-row {
    display: grid;
    grid-template-columns:
      minmax(var(--ui-layout-140, 140px), 1fr) var(--ui-layout-80, 80px) var(--ui-layout-80, 80px)
      var(--ui-layout-80, 80px) var(--ui-layout-80, 80px) var(--ui-layout-80, 80px);
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-7, 7px) var(--ui-space-10, 10px);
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
  .rl-draws {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-3, 3px);
    color: var(--warning-color);
    font-weight: 600;
  }
  .rl-draws.is-empty {
    color: var(--desc-color);
    font-weight: 400;
  }
  @media (max-width: 640px) {
    .rl-row {
      grid-template-columns:
        minmax(var(--ui-layout-120, 120px), 1fr) var(--ui-layout-64, 64px) var(--ui-layout-64, 64px)
        var(--ui-layout-64, 64px) var(--ui-layout-60, 60px) var(--ui-layout-60, 60px);
      gap: var(--ui-space-8, 8px);
      padding: var(--ui-space-7, 7px) var(--ui-space-6, 6px);
      font-size: var(--ui-font-12, 12px);
    }
    .rl-row--head {
      font-size: var(--ui-font-11, 11px);
    }
  }

  .level-assets {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--ui-space-10, 10px);
    >div {display:flex;align-items:center;gap:var(--ui-space-10, 10px);padding:var(--ui-space-12, 12px);border-radius:12px;border:1px solid var(--card-border-color);font-size:var(--ui-font-12, 12px);color:var(--desc-color)}
    img {width:var(--ui-layout-36, 36px)} b{display:block;color:var(--text-color);font-size:var(--ui-font-16, 16px)}
  }
  .level-next {border-radius:10px;padding:var(--ui-space-12, 12px);background:color-mix(in srgb,var(--primary-color) 9%,transparent);color:var(--workspace-purple-text)}

</style>
