<template>
  <section class="ach-panel" :class="{ 'ach-panel--stacked': stacked }" :aria-label="t('growth.mobileTabAchievements')">
    <header class="ach-panel__head">
      <h3>{{ t(stacked ? 'growth.mobileTabAchievements' : 'growth.achievementCollectionTitle') }}</h3>
      <span class="ach-panel__count">{{
        t('growth.overview.achUnlocked', { n: unlockedCount, total: totalCount })
      }}</span>
      <span v-if="claimableCount > visibleClaims" class="ach-panel__claimable">{{
        t('growth.overview.achClaimable', { n: claimableCount })
      }}</span>
      <BButton ref="allButton" type="text" tone="muted" size="small" class="ach-panel__all" @click="$emit('open')">
        {{ t('growth.overview.viewAll') }}<SvgIcon :src="icon.arrow_right" size="12" />
      </BButton>
    </header>

    <div v-if="ranked.recent.length" class="ach-panel__recent">
      <BButton
        v-for="item in ranked.recent"
        :key="item.key"
        class="ach-panel__badge"
        aria-haspopup="dialog"
        :aria-label="item.claimable ? achievementName(item.key) + ' · ' + t('growth.questStageReady') : achievementName(item.key)"
        @click="openDetail(item.key, $event)"
      >
        <AchievementEmblem :achievement-key="item.key" :group="item.group" :size="emblemSize" />
        <b>{{ achievementName(item.key) }}</b>
        <small v-if="item.claimable" class="ach-panel__tag">{{ t('growth.questStageReady') }}</small>
        <small v-else>{{ formatDate(item.unlockedAt) }}</small>
      </BButton>
    </div>
    <p v-else class="ach-panel__empty">{{ t('growth.overview.achEmpty') }}</p>

    <InlineReceipt v-if="result && !detailVisible" v-model="result" />
    <AchievementDetail
      v-if="detail"
      v-model:visible="detailVisible"
      v-model:result="result"
      :detail="detail"
      :sheet="stacked"
      :claiming-key="claimingKey"
      :read-only="readOnly"
      :animated="animated"
      @claim="$emit('claim', $event)"
      v-on="stacked ? { afterClose: restoreFocus } : {}"
    />

    <div v-if="nearList.length && (stacked || !ranked.recent.length)" class="ach-panel__near">
      <h4>{{ t('growth.nearestAchievementTitle') }}</h4>
      <BButton
        v-for="{ item, meter } in nearList"
        :key="item.key"
        type="text"
        class="ach-panel__near-item"
        aria-haspopup="dialog"
        @click="openDetail(item.key, $event)"
      >
        <AchievementEmblem :achievement-key="item.key" :group="item.group" :size="smallEmblemSize" locked />
        <div class="ach-panel__near-body">
          <div class="ach-panel__near-title">
            <b>{{ achievementName(item.key) }}</b>
            <span>{{ meter.label }}</span>
          </div>
          <small>{{ achievementDesc(item) }}</small>
          <BProgress
            :percent="meter.percent"
            :stroke-color="meter.pending ? 'var(--warning-color)' : undefined"
            size="small"
            :show-info="false"
            :aria-label="`${achievementName(item.key)} ${meter.label}`"
          />
        </div>
      </BButton>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import InlineReceipt, { type Receipt } from '@/components/base/InlineReceipt.vue';
  import AchievementDetail from '@/components/growth/AchievementDetail.vue';
  import AchievementEmblem from '@/components/growth/AchievementEmblem.vue';
  import icon from '@/config/icon.ts';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { achievementCondition, achievementMeter, rankAchievements } from '@/utils/growthOverview';
  import type { Achievement } from '@/composables/useGrowth.ts';

  const props = withDefaults(
    defineProps<{
      achievements: Achievement[];
      unlockedCount: number;
      totalCount: number;
      claimableCount?: number;
      stacked?: boolean;
      claimingKey?: string | null;
      readOnly?: boolean;
      animated?: boolean;
    }>(),
    { claimableCount: 0, stacked: false },
  );
  defineEmits<{ open: []; claim: [key: string] }>();
  const result = defineModel<(Receipt & { key: string }) | null>('result', { default: null });
  const { t, te, locale } = useI18n();
  const { dimension } = useUiDensity();

  // 领奖会刷新看板并替换成就对象，详情始终按 key 读取最新状态。
  const detailKey = ref<string>();
  const detailVisible = ref(false);
  const detail = computed(() => props.achievements.find(item => item.key === detailKey.value));
  const allButton = ref<InstanceType<typeof BButton>>();
  let trigger: HTMLElement | null = null;
  function openDetail(key: string, event: MouseEvent) {
    trigger = event.currentTarget as HTMLElement;
    detailKey.value = key;
    detailVisible.value = true;
  }
  watch(detail, item => {
    if (!item) detailVisible.value = false;
  });
  function restoreFocus() {
    // 领取后按解锁时间重排，原勋章可能移出预览。
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    else allButton.value?.$el?.focus({ preventScroll: true });
    trigger = null;
  }
  watch(detailVisible, visible => {
    if (visible) return;
    // 已在详情展示的回执随详情关闭，提前关闭时才在概览补上迟到的结果。
    if (result.value?.key === detailKey.value) result.value = null;
    // 手机抽屉退场后才会解除背景的 inert，由 after-close 归还焦点。
    if (!props.stacked) restoreFocus();
  }, { flush: 'post' });

  const emblemSize = computed(() => dimension(props.stacked ? 48 : 56, 'layout'));
  const smallEmblemSize = computed(() => dimension(36, 'layout'));
  const ranked = computed(() => rankAchievements(props.achievements, props.stacked ? 3 : 4, 'claimable'));
  const visibleClaims = computed(() => ranked.value.recent.filter((item) => item.claimable).length);
  // 有最近解锁时只保留最接近的一枚；新用户把两枚最容易拿到的成就作为起点。
  const nearList = computed(() => ranked.value.near.slice(0, ranked.value.recent.length ? 1 : 2)
    .map(item => ({ item, meter: achievementMeter(item, t) })));

  function achievementName(key: string) {
    const name = `growth.achName.${key}`;
    return te(name) ? t(name) : key;
  }
  function achievementDesc(item: Achievement) {
    return te(`growth.achDesc.${item.key}`) ? achievementCondition(item, t) : '';
  }
  function formatDate(value?: string | null) {
    const time = value ? Date.parse(value) : NaN;
    return Number.isFinite(time)
      ? new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric' }).format(new Date(time))
      : t('growth.achievementUnlocked');
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .ach-panel {
    display: flex;
    flex-direction: column;
    min-width: 0;
    height: 100%;
  }
  .ach-panel__head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(6px) [] .ui-space(10px) [];
    margin-bottom: .ui-space(12px) [];
  }
  .ach-panel__head h3 {
    margin: 0;
    color: var(--text-color);
    font-size: .ui-font(16px) [];
    font-weight: 700;
  }
  .ach-panel__count {
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
  }
  .ach-panel__claimable {
    padding: 0 .ui-space(7px) [];
    border: 1px solid var(--warning-color);
    border-radius: 999px;
    color: var(--warning-color);
    font-size: .ui-font(12px) [];
    font-weight: 600;
    line-height: 1.6;
    white-space: nowrap;
  }
  .ach-panel__all.b_btn {
    gap: .ui-space(2px) [];
    height: auto;
    margin-left: auto;
    padding: 0;
    font-weight: 500;
  }
  .ach-panel__recent {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: .ui-space(6px) [];
  }
  .ach-panel__badge.b_btn {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: .ui-space(6px) [];
    height: auto;
    min-width: 0;
    width: 100%;
    padding: .ui-space(10px) [] .ui-space(4px) [] .ui-space(8px) [];
    border: 0;
    border-radius: 12px;
    background: transparent;
    line-height: 1.4;
  }
  .ach-panel__badge.b_btn:hover {
    background: var(--surface-card-hover-bg);
  }
  .ach-panel__badge b {
    max-width: 100%;
    overflow: hidden;
    color: var(--text-color);
    font-size: .ui-font(13px) [];
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ach-panel__badge small {
    color: var(--desc-color);
    font-size: .ui-font(11px) [];
  }
  .ach-panel__badge .ach-panel__tag {
    color: var(--warning-color);
    font-weight: 600;
  }
  .ach-panel:not(.ach-panel--stacked) {
    .ach-panel__head { margin-bottom: .ui-space(6px)[]; }
    .ach-panel__recent { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .ach-panel__badge.b_btn { padding: 0 .ui-space(4px)[]; gap: .ui-space(3px)[]; }
    .ach-panel__badge small { font-size: .ui-font(12px)[]; }
  }
  .ach-panel__empty {
    margin: 0;
    padding: .ui-space(4px) [] 0 .ui-space(12px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.6;
  }
  .ach-panel__near {
    margin-top: auto;
    padding-top: .ui-space(14px) [];
    border-top: 1px solid var(--surface-divider-color);
  }
  .ach-panel__near h4 {
    margin: 0 0 .ui-space(10px) [];
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    font-weight: 600;
  }
  .ach-panel__near-item.b_btn {
    display: flex;
    width: 100%;
    height: auto;
    padding: 0;
    text-align: left;
    white-space: normal;
    line-height: 1.5;
    font-weight: 400;
    align-items: center;
    gap: .ui-space(12px) [];
  }
  .ach-panel__near-item + .ach-panel__near-item {
    margin-top: .ui-space(12px) [];
  }
  .ach-panel__near-body {
    flex: 1;
    min-width: 0;
  }
  .ach-panel__near-title {
    display: flex;
    justify-content: space-between;
    gap: .ui-space(8px) [];
    font-size: .ui-font(13px) [];
  }
  .ach-panel__near-title b {
    color: var(--text-color);
    font-weight: 600;
  }
  .ach-panel__near-item:is(:hover, :focus-visible) .ach-panel__near-title b {
    color: var(--workspace-purple-text);
  }
  .ach-panel__near-title span {
    color: var(--desc-color);
  }
  .ach-panel__near-body small {
    display: block;
    margin: .ui-space(2px) [] 0 .ui-space(6px) [];
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
  }
  .ach-panel--stacked .ach-panel__near {
    margin-top: .ui-space(4px) [];
  }

  html.light-note-mobile-rendering .ach-panel__all.b_btn {
    min-height: var(--ui-control-32, 32px);
    color: var(--workspace-purple-text);
  }
</style>
