<template>
  <section class="rank-panel" :class="{ 'rank-panel--stacked': stacked }" :aria-label="t('growth.overview.rankTitle')">
    <div v-if="stacked" class="level-mobile">
      <div class="level-mobile__row">
        <h2><SvgIcon :src="icon.growth.trophy" size="20" />Lv.{{ growth.level }} {{ rankName(growth.level) }}</h2>
        <BButton type="text" size="small" trailing-chevron @click="points ? $emit('open-shop') : $emit('open-tasks')">
          {{ t('growth.mobileGrowth.points', { n: fmt(points) }) }}
        </BButton>
      </div>
      <div class="level-mobile__row">
        <span>{{ growth.isMax ? t('growth.overview.maxReached') : t('growth.overview.toNextLevel', { n: fmt(growth.expToNext), lv: growth.level + 1, name: rankName(growth.level + 1) }) }}</span>
        <span v-if="!growth.isMax">{{ fmt(levelCurrent) }} / {{ fmt(levelSpan) }}</span>
      </div>
      <BProgress :percent="growth.isMax ? 100 : 100 * levelCurrent / levelSpan" size="small" :show-info="false" :aria-label="trackLabel" />
      <div class="level-mobile__row">
        <span>{{ t('growth.overview.expSummary', { exp: fmt(growth.exp), week: fmt(weekExp) }) }}</span>
        <BButton type="text" size="small" :aria-expanded="expanded" @click="expanded = !expanded">
          {{ t('growth.overview.rankTitle') }}<SvgIcon :src="icon.arrow_right" size="14" />
        </BButton>
      </div>
    </div>
    <header v-else class="benefit-title">
      <h3>{{ t('growth.guide.benefits') }}</h3>
      <BButton type="text" tone="muted" size="small" trailing-chevron @click="$emit('open-ranks')">{{ t('growth.viewAllRanks') }}</BButton>
    </header>
    <template v-if="!stacked || expanded">
    <div class="rank-benefits">
      <div v-if="!stacked" class="rank-benefit">
        <small class="rank-benefit__label"><SvgIcon :src="icon.growth.coin" size="14" />{{ t('growth.overview.pointsLabel') }}</small>
        <b>{{ fmt(points) }}</b>
        <BButton type="text" size="small" trailing-chevron @click="points ? $emit('open-shop') : $emit('open-tasks')">
          {{ points ? t('growth.overview.pointsSpend') : t('growth.overview.pointsEarn') }}
        </BButton>
      </div>
      <div v-for="benefit in visibleBenefits" :key="benefit.key" class="rank-benefit">
        <small class="rank-benefit__label"
          ><span class="rank-benefit__icon"><SvgIcon :src="benefit.icon" size="14" /></span>{{ benefit.label }}</small
        >
        <b>{{ benefit.value }}</b>
        <em :class="{ 'is-plain': !benefit.upgrade }">{{ benefit.note || '\u00a0' }}</em>
      </div>
    </div>

    <div v-if="stacked || accumulation.length" class="rank-panel__accum">
      <span v-if="stacked" class="rank-panel__companion"
        >{{ t('growth.overview.companion') }} <b>{{ fmt(joinDays) }}</b> {{ t('growth.overview.dayUnit') }}</span
      >
      <span v-for="item in accumulation" :key="item.key"
        >{{ item.label }} <b>{{ fmt(item.value) }}</b></span
      >
      <BButton v-if="stacked" type="text" size="small" class="rank-panel__link rank-panel__all" @click="$emit('open-ranks')">
        {{ t('growth.viewAllRanks') }}<SvgIcon :src="icon.arrow_right" size="12" />
      </BButton>
    </div>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import type { Growth, GrowthStats, Rank } from '@/composables/useGrowth.ts';

  const props = withDefaults(
    defineProps<{
      growth: Growth;
      ranks: Rank[];
      stats: GrowthStats;
      /** 永久 AI 余额（背包资产）；未加载时为 null。AI 额度不再按等级每日刷新。 */
      aiBalance?: number | null;
      stacked?: boolean;
    }>(),
    { aiBalance: null, stacked: false },
  );
  defineEmits<{ 'open-ranks': []; 'open-shop': []; 'open-tasks': [] }>();
  const { t, te, locale } = useI18n();
  const fmt = (value: number) => Number(value || 0).toLocaleString('en-US');
  function rankName(level: number) {
    const key = `growth.ranks.${level}`;
    return te(key) ? t(key) : props.ranks.find((rank) => rank.level === level)?.name || '';
  }

  const expanded = ref(false);
  const levelCurrent = computed(() => Math.max(0, props.growth.exp - props.growth.levelStartExp));
  const levelSpan = computed(() =>
    Math.max(1, Number(props.growth.nextLevelExp || props.growth.exp) - props.growth.levelStartExp),
  );
  const trackLabel = computed(() =>
    props.growth.isMax
      ? `Lv.${props.growth.level} ${t('growth.overview.maxReached')}`
      : `Lv.${props.growth.level} · ${t('growth.overview.levelProgress', { cur: fmt(levelCurrent.value), span: fmt(levelSpan.value) })}`,
  );

  const formatMb = (mb: number) => (mb >= 1024 ? `${+(mb / 1024).toFixed(2)} GB` : `${mb} MB`);
  const formatTokens = (value: number) => new Intl.NumberFormat(locale.value, { notation: 'compact' }).format(value);
  const formatTrash = (days: number) => (days >= 3650 ? t('growth.trashForever') : t('growth.daysVal', { n: days }));
  const currentRank = computed(() => props.ranks.find((rank) => rank.level === props.growth.level) || null);
  // 每格说明统一为「下一次提升出现在哪一级」：同档内多级不变时直接指向真正提升的等级，已到顶则说明最高档。
  function nextIncrease(pick: (rank: Rank) => number, current: number) {
    return props.ranks.find((rank) => rank.level > props.growth.level && pick(rank) > current) || null;
  }
  const unlockAt = (level: number, value: string) => t('growth.overview.unlockAt', { lv: level, value });
  // AI 额度按服务端计费模式展示：切换为永久余额后显示余额与下一级一次性赠礼；切换前仍是每日额度。
  const aiBenefit = computed(() => {
    const growth = props.growth;
    if (growth.billingMode === 'permanent_only') {
      const status = growth.aiLevelGiftStatus;
      const next = growth.aiNextLevelGift;
      let note = t('aiQuotaOneTime.retained');
      let upgrade = false;
      if (status === 'ineligible') note = t('aiQuotaOneTime.internalCredits');
      else if (status === 'held') note = t('aiQuotaOneTime.giftHeld');
      else if (status === 'missing') note = t('aiQuotaOneTime.giftPending');
      else if (next && next.tokens > 0) {
        note = unlockAt(next.level, t('aiQuotaOneTime.giftShort', { amount: formatTokens(next.tokens) }));
        upgrade = true;
      }
      return {
        label: t('aiQuotaOneTime.aiBalance'),
        value: props.aiBalance == null ? '—' : formatTokens(props.aiBalance),
        note,
        upgrade,
      };
    }
    const daily = Number(growth.aiTokenDaily || 0);
    const more = nextIncrease((rank) => Number(rank.aiTokenDaily || 0), daily);
    return {
      label: t('growth.overview.aiDaily'),
      value: formatTokens(daily),
      note: more
        ? unlockAt(more.level, formatTokens(more.aiTokenDaily))
        : props.ranks.length
          ? t('growth.overview.topTier')
          : '',
      upgrade: Boolean(more),
    };
  });
  const benefits = computed(() => {
    const growth = props.growth;
    const loaded = props.ranks.length > 0;
    const bonusMb = Number(growth.spaceBonusMb || 0);
    const baseSpace = Number(currentRank.value?.spaceMb ?? growth.spaceMb - bonusMb);
    const trashDays = Number(growth.trashDays || 30);
    const draws = Number(currentRank.value?.freeDraws || 0);
    const space = nextIncrease((rank) => rank.spaceMb, baseSpace);
    const trash = nextIncrease((rank) => rank.trashDays, trashDays);
    const moreDraws = nextIncrease((rank) => Number(rank.freeDraws || 0), draws);
    const topNote = loaded ? t('growth.overview.topTier') : '';
    return [
      {
        key: 'space',
        icon: icon.growth.storage,
        label: t('growth.space'),
        value: formatMb(growth.spaceMb),
        note: space
          ? unlockAt(space.level, formatMb(space.spaceMb + bonusMb))
          : bonusMb > 0
            ? t('growth.spaceBonusTag', { n: formatMb(bonusMb) })
            : topNote,
        upgrade: Boolean(space),
      },
      {
        key: 'ai',
        icon: icon.growth.ai,
        ...aiBenefit.value,
      },
      {
        key: 'trash',
        icon: icon.userCenter.menu.trash,
        label: t('growth.trashRetain'),
        value: formatTrash(trashDays),
        note: trash ? unlockAt(trash.level, formatTrash(trash.trashDays)) : topNote,
        upgrade: Boolean(trash),
      },
      {
        key: 'draws',
        icon: icon.growth.reward,
        label: t('growth.dailySurprise'),
        value: t('growth.timesVal', { n: draws }),
        note: moreDraws ? unlockAt(moreDraws.level, t('growth.timesVal', { n: moreDraws.freeDraws })) : topNote,
        upgrade: Boolean(moreDraws),
      },
    ];
  });

  const visibleBenefits = computed(() => props.stacked ? benefits.value : [benefits.value[1], benefits.value[0], benefits.value[2]]);
  const points = computed(() => Number(props.growth.points || 0));
  const weekExp = computed(() => Number(props.stats.weekExp || 0));
  const joinDays = computed(() => Number(props.stats.joinDays || 0));
  // 积累只展示非零项，避免新用户面对一排 0。
  const accumulation = computed(() =>
    [
      { key: 'bookmark', label: t('growth.statBookmarks'), value: props.stats.bookmarkCount },
      { key: 'note', label: t('growth.statNotes'), value: props.stats.noteCount },
      { key: 'file', label: t('growth.statFiles'), value: props.stats.fileCount },
      { key: 'tag', label: t('growth.statTags'), value: props.stats.tagCount },
      { key: 'todo', label: t('growth.statTodos'), value: props.stats.completedTodoCount },
      { key: 'organized', label: t('growth.statOrganized'), value: props.stats.organizedResourceCount },
    ].filter((item) => Number(item.value || 0) > 0),
  );
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .rank-panel {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .rank-panel__link.b_btn {
    gap: .ui-space(2px) [];
    height: auto;
    padding: 0;
    font-weight: 600;
  }

  .rank-benefits {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    margin-top: .ui-space(16px) [];
    border: 1px solid var(--surface-divider-color);
    border-radius: 12px;
  }
  .rank-benefit {
    display: flex;
    flex-direction: column;
    gap: .ui-space(3px) [];
    min-width: 0;
    padding: .ui-space(12px) [] .ui-space(14px) [];
    border-left: 1px solid var(--surface-divider-color);
  }
  .rank-benefit:first-child {
    border-left: 0;
  }
  .rank-benefit__label {
    display: flex;
    align-items: center;
    gap: .ui-space(6px) [];
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
  }
  .rank-benefit__icon {
    display: grid;
    width: .ui-layout(22px) [];
    height: .ui-layout(22px) [];
    flex: 0 0 auto;
    place-items: center;
    border-radius: 7px;
    background: color-mix(in srgb, var(--primary-color) 10%, transparent);
    color: var(--workspace-purple-text);
  }
  .rank-benefit b {
    color: var(--text-color);
    font-size: .ui-font(17px) [];
    font-weight: 700;
    white-space: nowrap;
  }
  .rank-benefit em {
    color: var(--workspace-purple-text);
    font-size: .ui-font(12px) [];
    font-style: normal;
    font-weight: 600;
  }
  .rank-benefit em.is-plain {
    color: var(--desc-color);
    font-weight: 500;
  }
  .rank-panel__accum {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .ui-space(6px) [] .ui-space(16px) [];
    margin-top: .ui-space(14px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
  }
  .rank-panel__accum b {
    color: var(--text-color);
    font-weight: 600;
  }
  .rank-panel__companion b {
    color: var(--workspace-purple-text);
    font-size: .ui-font(15px) [];
  }
  .rank-panel__all.b_btn {
    margin-left: auto;
  }

  @media (max-width: 1180px) {
    .rank-benefits {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .rank-benefit:nth-child(3) {
      border-left: 0;
    }
    .rank-benefit:nth-child(n + 3) {
      border-top: 1px solid var(--surface-divider-color);
    }
  }

  .rank-panel--stacked {
    .rank-benefits {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .rank-benefit {
      padding: .ui-space(10px) [] .ui-space(12px) [];
    }
    .rank-benefit:nth-child(3) {
      border-left: 0;
    }
    .rank-benefit:nth-child(n + 3) {
      border-top: 1px solid var(--surface-divider-color);
    }
    .rank-panel__all.b_btn {
      margin-left: 0;
      width: 100%;
      justify-content: flex-start;
    }
  }

  html.light-note-mobile-rendering .rank-panel__link.b_btn {
    min-height: var(--ui-control-32, 32px);
    color: var(--workspace-purple-text);
  }

  @import (reference) '../mobile.less';
  .level-mobile {
    display: grid;
    gap: .ui-space(8px)[];
    margin-block: calc(-1 * .ui-space(5px)[]);
    &__row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      column-gap: .ui-space(8px)[];
      font-size: .ui-font(13px)[];
      color: var(--desc-color);
      h2 { .mobile-heading(); display: flex; align-items: center; gap: .ui-space(6px)[]; }
      h2 :deep(svg) { color: var(--workspace-purple-text); }
      .b_btn { .mobile-link(); gap: .ui-space(3px)[]; }
      .b_btn[aria-expanded] :deep(svg) { transform: rotate(90deg); }
      .b_btn[aria-expanded="true"] :deep(svg) { transform: rotate(-90deg); }
    }
  }

  .benefit-title { display:flex; flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--ui-space-8, 8px);
    h3 {margin:0;font-size:var(--ui-font-17, 17px)} }
  .rank-panel:not(.rank-panel--stacked) {
    .rank-benefits {grid-template-columns:repeat(2,minmax(0,1fr));border:0;gap:var(--ui-space-16, 16px);margin-top:var(--ui-space-14, 14px);background:none;}
    .rank-benefit {border:none;padding:0}
    .rank-benefit__label {gap:var(--ui-space-6, 6px)}
    .rank-benefit__icon { width: auto; height: auto; color: inherit; background: none; }
    .rank-benefit b { font-size: .ui-font(20px)[]; }
    .rank-benefit em { white-space: normal; line-height: 1.5; font-weight: 400; color: var(--desc-color); }
    .rank-panel__accum { font-size: .ui-font(12px)[]; }
    .rank-benefit .b_btn {align-self:start;padding:0;}
  }

</style>
