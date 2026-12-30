<template>
  <div class="wc" :class="{ 'wc--desktop': !bookmark.isMobile }">
    <div class="wc-head">
      <div class="wc-title-row">
        <div class="wc-title"><GrowthTaskIcon v-if="bookmark.isMobile" task-key="weekly" compact />{{ t(bookmark.isMobile ? 'growth.weeklyTitle' : 'growth.taskRoute.week') }}</div>
        <strong v-if="bookmark.isMobile && weekly" class="wc-total">{{
          t('growth.weeklyPointsProgress', { current: weekly?.earnedPoints || 0, total: weekly?.totalPoints || 0 })
        }}</strong>
      </div>
      <div v-if="bookmark.isMobile" class="wc-sub">{{ t('growth.weeklySubtitle') }}</div>
      <div v-else class="wc-reset">{{ t('growth.weeklyResetTime') }}</div>
    </div>
    <div v-if="loading && !weekly" class="wc-loading"><BLoading :delayed="bookmark.isMobile" inline loading /></div>
    <div v-else-if="loadError && !weekly" class="wc-error">
      <span>{{ t('growth.weeklyLoadFailed') }}</span
      ><BButton size="small" @click="reload">{{ t('common.retry') }}</BButton>
    </div>
    <div v-else-if="challenges.length" class="wc-list">
      <div v-for="c in challenges" :key="c.key" class="wc-item" :class="{ done: c.done }">
        <GrowthTaskIcon :task-key="c.key" :completed="c.done" />
        <div class="wc-main">
          <div class="wc-name">
            {{ nameOf(c.key) }}
            <span v-if="bookmark.isMobile" class="wc-target">{{ c.cur }}/{{ c.target }}</span>
          </div>
          <div v-if="bookmark.isMobile && settledKey !== c.key" class="wc-reward">{{ t('growth.weeklyReward', { n: c.reward }) }}</div>
          <div v-if="descriptionOf(c.key)" class="wc-description">{{ descriptionOf(c.key) }}</div>
          <InlineReceipt v-if="receivedKey === c.key" v-model="rewardResult" />
          <div class="wc-bar"><div class="wc-fill" :style="{ width: pct(c) + '%' }"></div></div>
        </div>
        <template v-if="!bookmark.isMobile">
          <span class="wc-target">{{ c.cur }} / {{ c.target }}</span>
          <span v-if="settledKey !== c.key" class="wc-reward">{{ t('growth.weeklyReward', { n: c.reward }) }}</span>
        </template>
        <div v-if="settledKey !== c.key" class="wc-action">
          <BButton
            v-if="c.claimable"
            class="wc-claim"
            type="primary"
            :loading="claimingKey === c.key"
            :disabled="readOnly || claimingKey === c.key || claimingRewards"
            :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
            @click="onClaim(c)"
          >
            <template v-if="bookmark.isMobile">
              <SvgIcon :src="icon.growth.coin" size="13" /> {{ t('growth.weeklyClaim', { n: c.reward }) }}
            </template>
            <template v-else>{{ t('growth.tasksClaim') }}</template>
          </BButton>
          <span v-else-if="c.claimed" class="wc-claimed"
            ><SvgIcon :src="icon.message.success" size="13" />{{ t('growth.weeklyClaimed') }}</span
          >
          <BButton
            v-else-if="!c.done && !readOnly && !(c.metric === 'activeDays' && todayActive)"
            size="small"
            class="wc-go"
            :type="bookmark.isMobile ? 'soft' : 'text'"
            :trailing-chevron="!bookmark.isMobile"
            v-click-log="{ module: '成长', operation: `前往每周挑战-${c.key}` }"
            @click="goToChallenge(c)"
          >
            {{ t('growth.tasksGoTo') }}
          </BButton>
          <span v-else-if="!c.done && c.metric === 'activeDays' && todayActive" class="wc-today-done">
            <SvgIcon :src="icon.message.success" size="13" />{{ t('growth.weeklyActiveTodayDone') }}
          </span>
        </div>
      </div>
    </div>
    <div v-else class="wc-empty">{{ t('growth.weeklyEmpty') }}</div>
  </div>
</template>

<script setup lang="ts">
  import InlineReceipt, { type Receipt } from '@/components/base/InlineReceipt.vue';
  import { computed, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useGrowth, type WeeklyChallenge } from '@/composables/useGrowth.ts';
  import { recordOperation } from '@/api/commonApi.ts';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import GrowthTaskIcon from './GrowthTaskIcon.vue';
  import { bookmarkStore, useUserStore } from '@/store';
  import { resolveWeeklyChallengeRoute } from '@/utils/growthNavigation';
  import { useRouter } from 'vue-router';

  const { t, te } = useI18n();
  const user = useUserStore();
  const rewardResult = ref<Receipt | null>(null);
  watch([() => user.id, () => user.adminContext], () => { rewardResult.value = null; });
  const props = withDefaults(defineProps<{ readOnly?: boolean }>(), { readOnly: false });
  const emit = defineEmits<{ (event: 'loaded'): void }>();
  const { weekly, loadWeekly, claimWeekly, claimingRewards } = useGrowth();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const loading = ref(true);
  const loadError = ref(false);

  const challenges = computed(() => weekly.value?.challenges || []);
  const todayActive = computed(() => Boolean(weekly.value?.todayActive));

  function nameOf(key: string) {
    const k = 'growth.weeklyName.' + key;
    return te(k) ? t(k) : key;
  }
  function descriptionOf(key: string) {
    const k = 'growth.weeklyDescription.' + key;
    return te(k) ? t(k) : '';
  }
  function pct(c: WeeklyChallenge) {
    return c.target ? Math.min(100, Math.round((c.cur / c.target) * 100)) : 0;
  }

  const receivedKey = ref('');
  // 单行领取成功时，到账明细暂时代替这一行的奖励金额和已领取状态。
  const settledKey = computed(() =>
    rewardResult.value && (rewardResult.value.tone ?? 'success') === 'success' ? receivedKey.value : null,
  );
  const claimingKey = ref<string | null>(null);
  async function onClaim(c: WeeklyChallenge) {
    if (props.readOnly || claimingKey.value || claimingRewards.value) return;
    rewardResult.value = null;
    claimingKey.value = c.key;
    try {
      const owner = user.id;
      const res = await claimWeekly(c.key);
      if (owner !== user.id || props.readOnly) return;
      receivedKey.value = c.key;
      if (res?.status === 200 && res.data?.ok) {
        rewardResult.value = {
          text: t(Number(res.data.reward) > 0 ? 'growth.weeklyClaimOk' : 'growth.rewardClaimed', { n: res.data.reward }),
        };
        recordOperation({ module: '成长', operation: `领取每周挑战 ${c.key}（+${res.data.reward} 积分）` });
      } else if (res?.data?.msg) {
        rewardResult.value = { text: res.data.msg, tone: 'info' };
      }
    } catch (err) {
      console.error('领取每周挑战失败:', err);
    } finally {
      claimingKey.value = null;
    }
  }

  function goToChallenge(challenge: WeeklyChallenge) {
    // 签到在成长中心内切换分区即可，保留当前查询参数。
    if (challenge.metric === 'checkin') {
      void router.replace({ query: { ...router.currentRoute.value.query, section: 'overview' } });
      return;
    }
    const target = resolveWeeklyChallengeRoute(challenge.metric, bookmark.isMobile);
    if (target) void router.push(target);
  }

  async function reload() {
    loading.value = true;
    loadError.value = false;
    try {
      const value = await loadWeekly();
      loadError.value = !value;
    } finally {
      loading.value = false;
      emit('loaded');
    }
  }

  onMounted(reload);
</script>

<style scoped lang="less">
  .wc {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }
  .wc-title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-16, 16px);
    font-weight: 700;
    line-height: 1.5;
  }
  .wc-title-row {
    flex-wrap: wrap;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }
  .wc-total {
    color: var(--primary-color);
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }
  .wc-sub {
    margin-top: var(--ui-space-3, 3px);
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .wc-reset {
    margin-top: var(--ui-space-3, 3px);
    color: var(--primary-color);
    font-size: var(--ui-font-11, 11px);
  }
  .wc-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
  }
  .wc-item {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border-radius: 10px;
    background: var(--background-color);
    border: 1px solid color-mix(in srgb, var(--card-border-color) 40%, transparent);
  }
  .wc-item.done {
    border-color: color-mix(in srgb, #f59e0b 45%, transparent);
  }
  .wc-main {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-5, 5px);
  }
  .wc-name {
    flex-wrap: wrap;
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .wc-target {
    font-size: var(--ui-font-11_5, 11.5px);
    color: var(--desc-color);
    font-variant-numeric: tabular-nums;
  }
  .wc-description {
    color: var(--desc-color);
    font-size: var(--ui-font-11_5, 11.5px);
    line-height: 1.4;
  }
  .wc-bar {
    height: var(--ui-layout-5, 5px);
    border-radius: 999px;
    background: var(--surface-divider-color);
    overflow: hidden;
  }
  .wc-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--primary-color), #f59e0b);
    transition: width 0.4s ease;
  }
  .wc-action {
    flex: 0 0 auto;
  }

  .wc-today-done {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-5, 5px);
    color: var(--success-color, #12a579);
    font-size: var(--ui-font-12, 12px);
    font-weight: 700;
    white-space: nowrap;
  }
  .wc-claim {
    padding: var(--ui-space-5, 5px) var(--ui-space-12, 12px);
    border-radius: 999px;
    border: none;
    cursor: pointer;
    font-size: var(--ui-font-11_5, 11.5px);
    font-weight: 700;
    color: #fff;
    background: linear-gradient(135deg, #f59e0b, #f97316);
    box-shadow: 0 4px 10px -5px rgba(245, 158, 11, 0.8);
  }
  .wc-claimed {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    font-size: var(--ui-font-11_5, 11.5px);
    font-weight: 700;
    color: #16a34a;
  }
  .wc-reward {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
    color: #d97706;
  }
  .wc-go {
    color: var(--primary-color);
  }
  .wc-loading,
  .wc-error,
  .wc-empty {
    display: flex;
    min-height: var(--ui-layout-90, 90px);
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-10, 10px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  html.light-note-mobile-rendering .wc-item.done {
    border-color: #f59e0b;
    box-shadow: none;
  }

  html.light-note-mobile-rendering {
    .wc-go {
      padding-inline: var(--ui-space-10, 10px);
      min-height: var(--ui-control-34, 34px);
    }
    .wc-go,
    .wc-total,
    .wc-reset {
      color: var(--workspace-purple-text);
    }
  }
  .wc--desktop {
    .wc-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: var(--ui-space-8, 8px);
    }
    .wc-title {
      font-size: var(--ui-font-18, 18px);
    }
    .wc-list {
      gap: 0;
    }
    .wc-item {
      padding: var(--ui-space-16, 16px) 0;
      background: none;
      border: 0;
      border-radius: 0;
      & + .wc-item {
        border-top: 1px solid var(--surface-divider-color);
      }
    }
    .wc-main {
      gap: var(--ui-space-8, 8px);
    }
    .wc-name {
      font-size: var(--ui-font-14, 14px);
    }
    .wc-target {
      font-size: var(--ui-font-13, 13px);
      white-space: nowrap;
    }
    .wc-fill {
      background: linear-gradient(90deg, var(--primary-color), var(--workspace-purple-text));
    }
    .wc-item.done .wc-fill { background: var(--success-color); }
    .wc-reward, .wc-claimed { font-size: var(--ui-font-13, 13px); }
    .wc-reward {
      color: var(--warning-color);
      white-space: nowrap;
    }
    .wc-claimed,
    .wc-today-done {
      color: var(--success-color);
    }
    .wc-action {
      min-width: var(--ui-layout-88, 88px);
      justify-content: flex-end;
      text-align: right;
    }
    .wc-today-done {
      max-width: var(--ui-layout-100, 100px);
      white-space: normal;
    }
    .wc-reset {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
    .wc-claim {
      background: var(--primary-color);
      box-shadow: none;
      border-radius: 8px;
    }
  }
</style>
