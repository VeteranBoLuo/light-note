<template>
  <section class="level-banner" :class="{ preview: !stats, pending: !growth }">
    <GrowthOverviewSkeleton v-if="!growth" kind="level" />
    <template v-else>
      <header>
        <h2>{{ t('growth.ranks.' + growth.level) }}</h2>
        <strong :style="!stats ? { background: tierGradient(growth.level) } : undefined">Lv.{{ growth.level }}</strong>
        <BButton v-if="stats" type="text" size="small" trailing-chevron @click="$emit('levels')">{{
          t('growth.rankModalTitle')
        }}</BButton>
      </header>
      <div class="level-caption">
        <b>{{ growth.isMax
          ? t('growth.overview.maxReached')
          : t('growth.overview.levelProgress', { cur: n(current), span: n(span) })
        }}</b>
        <i18n-t v-if="stats && !growth.isMax" keypath="growth.overview.toNextLevel" tag="span" scope="global">
          <template #n><strong>{{ n(growth.expToNext) }}</strong></template>
          <template #lv>{{ growth.level + 1 }}</template>
          <template #name>{{ t('growth.ranks.' + (growth.level + 1)) }}</template>
        </i18n-t>
      </div>
      <BProgress
        :size="stats ? 'small' : undefined"
        :trail-color="stats ? 'color-mix(in srgb, var(--primary-color) 14%, transparent)' : undefined"
        :percent="growth.isMax ? 100 : Math.min(100, (100 * current) / span)"
        :show-info="false"
        :aria-label="t('growth.rankModalTitle')"
      />
      <footer>
        <span>{{
          stats && !statsPending
            ? t('growth.overview.expSummary', { exp: n(growth.exp), week: n(stats.weekExp) })
            : n(growth.exp) + ' EXP'
        }}</span>
        <span v-if="stats?.joinDays"
          >{{ t('growth.overview.companion') }} {{ n(stats.joinDays) }} {{ t('growth.overview.dayUnit') }}</span
        >
        <BButton v-if="stats" type="text" size="small" trailing-chevron @click="$emit('rules')">{{
          t('growth.guide.short')
        }}</BButton>
      </footer>
    </template>
  </section>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import GrowthOverviewSkeleton from './GrowthOverviewSkeleton.vue';
  import { tierGradient } from '@/config/growthTier';
  import type { Growth, GrowthStats } from '@/composables/useGrowth';
  const props = defineProps<{ growth: Growth | null; stats?: GrowthStats; statsPending?: boolean }>();
  defineEmits<{ levels: []; rules: [] }>();
  const { t, n } = useI18n();
  const current = computed(() => (props.growth ? Math.max(0, props.growth.exp - props.growth.levelStartExp) : 0));
  const span = computed(() =>
    props.growth ? Math.max(1, (props.growth.nextLevelExp || props.growth.exp) - props.growth.levelStartExp) : 1,
  );
</script>
<style scoped lang="less">
  .level-banner {
    --tint: color-mix(in srgb, var(--primary-color) 10%, var(--workbench-subcard-bg));
    flex: none;
    border-radius: 16px;
    padding: var(--ui-space-24, 24px);
    color: var(--text-color);
    position: relative;
    overflow: hidden;
    background: var(--tint);
    border: 1px solid color-mix(in srgb, var(--primary-color) 22%, transparent);
    &::before {
      content: '';
      position: absolute;
      inset: 0 0 0 auto;
      width: 50%;
      pointer-events: none;
      background: url('@/assets/store/plane.webp') center 16% / cover no-repeat;
      mask-image: linear-gradient(to right, transparent, #000 34%);
    }
    @media (max-width: 1100px) {
      &::before {
        mask-image: linear-gradient(to right, transparent 15%, #000 48%);
      }
    }
    &:not(.preview) {
      padding-block: var(--ui-space-18, 18px);
      border: 0;
      header strong {
        background: var(--surface-card-bg);
        color: var(--workspace-purple-text);
        font-size: var(--ui-font-12, 12px);
      }
      footer, .text_btn:not(:hover) {
        color: var(--desc-color);
      }
    }
    &.pending {
      box-sizing: border-box;
      min-height: var(--ui-layout-176, 176px);
    }
    &.preview::before {
      background-position: center 31%;
    }
    > * {
      position: relative;
      max-width: min(60%, max(45%, var(--ui-layout-460, 460px)));
    }
    &.preview > * {
      max-width: 56%;
    }
    header,
    footer {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    }
    h2 {
      margin: 0;
      font-size: var(--ui-font-28, 28px);
    }
    header strong {
      color: white;
      padding: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
      border-radius: 8px;
      font-size: var(--ui-font-14, 14px);
    }
    .level-caption {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
      span { color: var(--desc-color); }
      strong { color: var(--workspace-purple-text); }
      margin: var(--ui-space-10, 10px) 0 var(--ui-space-8, 8px);
      font-size: var(--ui-font-13, 13px);
    }
    footer {
      font-size: var(--ui-font-13, 13px);
      margin-top: var(--ui-space-12, 12px);
    }
  }
</style>
