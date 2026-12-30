<template>
  <div
    v-if="g"
    class="growth-card"
    :class="{
      'growth-card--member': memberId,
      'growth-card--desk': props.desk,
      'growth-card--expanded': props.expanded,
      'growth-card--compact-today': props.compactToday,
    }"
  >
    <div class="growth-overview">
      <div class="growth-header">
        <div class="growth-identity">
          <div class="growth-badge" :style="{ background: tierGradient(g.level) }">
            <span>Lv.{{ g.level }}</span>
          </div>
          <div class="growth-meta">
            <div class="growth-name">
              <strong :title="g.name">{{ g.name }}</strong>
              <MembershipBadge v-if="memberId" chip />
            </div>
            <span>
              {{ t('growth.totalExp', { n: g.exp.toLocaleString('en-US') }) }}
              <span v-if="g.isMax" class="max-badge">{{ t('growth.max') }}</span>
            </span>
          </div>
        </div>
        <BButton
          v-if="memberId"
          class="member-link"
          type="text"
          size="small"
          trailing-chevron
          :title="memberRewardPending ? t('membership.rewardsAvailable') : undefined"
          :aria-label="memberRewardPending ? t('membership.center') + ' · ' + t('membership.rewardsAvailable') : undefined"
          v-click-log="{ module: '工作台', operation: '查看会员中心' }"
          @click="router.push('/membership')"
        >
          {{ t('membership.center') }}
          <span v-if="memberRewardPending" class="member-reminder" aria-hidden="true"></span>
        </BButton>
      </div>

      <div class="growth-progress-copy">
        <div v-if="props.compactToday" class="progress-label">
          {{ t('growth.todayGrowthProgress') }} <strong>{{ dailyProgress.completed }}/{{ dailyProgress.total }}</strong>
        </div>
        <div v-else-if="!g.isMax" class="progress-label">
          {{ t('workbench.growth.progress') }} <strong>{{ g.progress }}%</strong>
          <span class="next-level">{{ t('growth.toNext', { n: g.expToNext.toLocaleString('en-US') }) }}</span>
        </div>
        <span v-else>{{ t('workbench.growth.maxHint') }}</span>
        <BButton
          type="text"
          size="small"
          tone="muted"
          trailing-chevron
          class="growth-link"
          v-click-log="{ module: '工作台', operation: '查看成长中心' }"
          @click="goGrowth"
        >
          {{ t('growth.pageTitle') }}
        </BButton>
      </div>
      <div v-if="props.compactToday || !g.isMax" class="growth-progress">
        <span :style="{ width: (props.compactToday ? dailyProgressPercent : g.progress) + '%' }"></span>
      </div>
    </div>

    <div v-if="props.desk" class="desk-metrics">
      <BButton type="text" @click="$emit('tasks')"><span>{{ t('workbench.desk.daily') }}</span><strong><i v-if="!claimableData && !claimableError" class="desk-bone"></i><template v-else>{{ dailyProgress.completed }} / {{ dailyProgress.total }}</template></strong></BButton>
      <div><span>{{ t('workbench.desk.ai') }}</span><strong><i v-if="quotaReading" class="desk-bone"></i><template v-else>{{ permanentOnly ? permanentBalanceDisplay : dailyQuotaDisplay }}</template></strong></div>
      <div><span>{{ t('growth.assetPointsLabel') }}</span><strong>{{ pointsDisplay }}</strong></div>
    </div>
    <template v-if="props.expanded">
      <div class="growth-insights" :aria-label="t('growth.todayTitle')">
        <div class="growth-insight growth-insight--daily">
          <span class="growth-insight__icon" aria-hidden="true">
            <SvgIcon :src="icon.growth.action" size="17" />
          </span>
          <span>{{ t('growth.todayDailyProgress') }}</span>
          <strong>{{ dailyProgress.completed }}/{{ dailyProgress.total }}</strong>
        </div>
        <div class="growth-insight growth-insight--exp">
          <span class="growth-insight__icon" aria-hidden="true">
            <SvgIcon :src="icon.growth.level" size="17" />
          </span>
          <span>{{ t('growth.todayExpCap') }}</span>
          <strong>{{ dailyExp }}/{{ dailyCap }}</strong>
        </div>
        <div class="growth-insight growth-insight--reward">
          <span class="growth-insight__icon" aria-hidden="true">
            <SvgIcon :src="icon.growth.reward" size="17" />
          </span>
          <span>{{ t('growth.todayClaimable') }}</span>
          <strong>{{ claimable }}</strong>
        </div>
      </div>

      <BButton v-if="nextAction" class="growth-next" :disabled="readOnly" @click="executeNextAction">
        <span class="growth-next__icon" aria-hidden="true">
          <SvgIcon :src="nextActionIcon" size="19" />
        </span>
        <span class="growth-next__copy">
          <small>{{ t('growth.nextActionLabel') }}</small>
          <strong>{{ nextActionTitle }}</strong>
          <span class="growth-next__meta">
            <span v-if="nextAction.progress">
              {{
                t('growth.nextActionProgress', {
                  current: nextAction.progress.current,
                  target: nextAction.progress.target,
                })
              }}
            </span>
            <span v-if="Number(nextAction.reward?.exp || 0) > 0">
              {{ t('growth.nextActionExpReward', { n: nextAction.reward?.exp || 0 }) }}
            </span>
            <span v-if="Number(nextAction.reward?.points || 0) > 0">
              {{ t('growth.nextActionPointsReward', { n: nextAction.reward?.points || 0 }) }}
            </span>
          </span>
        </span>
        <SvgIcon class="growth-next__arrow" :src="icon.ai.sourceArrow" size="15" aria-hidden="true" />
      </BButton>

      <BButton v-else class="growth-next" :disabled="claimableLoading" @click="openAllGrowthTasks">
        <span class="growth-next__icon" aria-hidden="true">
          <SvgIcon :src="icon.growth.action" size="19" />
        </span>
        <span class="growth-next__copy">
          <small>{{ t('growth.nextActionLabel') }}</small>
          <strong>{{ t(claimableError ? 'growth.todayLoadFailed' : 'growth.nextActions.task_center') }}</strong>
          <span class="growth-next__meta">{{ t(claimableError ? 'common.retry' : 'growth.nextActionExplore') }}</span>
        </span>
        <SvgIcon class="growth-next__arrow" :src="icon.ai.sourceArrow" size="15" aria-hidden="true" />
      </BButton>

      <div class="growth-assets" :aria-label="t('growth.assetSnapshot')" :aria-busy="quotaReading ? 'true' : 'false'">
        <div class="growth-asset growth-asset--daily">
          <span class="growth-asset__label">
            {{ t(permanentOnly ? 'aiQuotaOneTime.balance' : 'growth.assetTodayRemaining') }}
          </span>
          <strong
            class="growth-asset__value"
            :class="{ 'growth-asset__value--loading': quotaReading }"
            :title="dailyQuotaDisplay"
          >
            {{ dailyQuotaDisplay }}
          </strong>
          <small class="growth-asset__hint" :title="dailyQuotaHint">{{ dailyQuotaHint }}</small>
          <span
            v-if="dailyQuotaMeterAvailable"
            class="growth-asset__meter"
            role="progressbar"
            :aria-label="t('growth.assetTodayRemaining')"
            :aria-valuenow="aiQuotaRemainingPercent"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <span :style="{ width: `${aiQuotaRemainingPercent}%` }"></span>
          </span>
        </div>

        <div class="growth-asset growth-asset--permanent">
          <span class="growth-asset__label">
            {{ t(permanentOnly ? 'aiQuotaOneTime.available' : 'growth.assetPermanentBalance') }}
          </span>
          <strong
            class="growth-asset__value"
            :class="{ 'growth-asset__value--loading': quotaReading }"
            :title="permanentBalanceDisplay"
          >
            {{ permanentBalanceDisplay }}
          </strong>
          <small class="growth-asset__hint" :title="permanentBalanceHint">{{ permanentBalanceHint }}</small>
        </div>

        <div class="growth-asset growth-asset--points">
          <span class="growth-asset__label">
            {{ t('growth.assetPointsLabel') }}
          </span>
          <strong class="growth-asset__value" :title="pointsDisplay">{{ pointsDisplay }}</strong>
          <small class="growth-asset__hint" :title="t('growth.assetPointsHint')">
            {{ t('growth.assetPointsHint') }}
          </small>
        </div>
      </div>
    </template>

    <div class="growth-settlement">
      <!-- 领取回执独占底栏上方一行，与「连续签到」左对齐，不挤占签到与领取按钮。 -->
      <InlineReceipt v-model="checkinResult">
        <template #suffix>
          <GrowthRewardChips v-if="checkinResult?.rewards.length" :rewards="checkinResult.rewards" />
        </template>
      </InlineReceipt>
      <GrowthClaimReceipt v-if="receipt" class="growth-receipt" :receipt="receipt" block @dismiss="clearReceipt" />
      <div class="growth-footer">
        <div class="growth-footer__summary" :class="{ 'has-claimable': showClaimableSummary }">
          <span class="streak">
            <SvgIcon :src="icon.growth.checkin" size="16" aria-hidden="true" />
            {{ t('growth.streak') }} · {{ t('growth.daysVal', { n: g.streak }) }}
          </span>
          <span v-if="showClaimableSummary" class="claimable-summary">
            {{ t('growth.claimableSummary', { n: claimable }) }}
          </span>
        </div>
        <div class="growth-actions">
          <BButton
            size="small"
            :type="g.checkedInToday ? undefined : 'primary'"
            :loading="checking"
            :disabled="readOnly || g.checkedInToday || checking"
            :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
            class="checkin-button"
            @click="onCheckin"
          >
            {{ g.checkedInToday ? t('growth.checkedIn') : t('growth.checkin') }}
          </BButton>
          <BTooltip v-if="claimable > 0" :title="claimAllTooltip" :disabled="!bookmark.isDesktop" :delay="160">
            <BButton
              size="small"
              type="soft"
              :loading="claimingRewards"
              :disabled="readOnly || claimingRewards"
              :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
              class="claim-button"
              @click="onClaimAll"
            >
              {{ t('growth.claimAll') }} · {{ claimable }}
            </BButton>
          </BTooltip>
        </div>
      </div>
    </div>
  </div>
  <div
    v-else-if="props.desk && !growthError"
    class="growth-card growth-card--desk"
    :class="{ 'growth-card--member': props.memberHint }"
    aria-busy="true"
  >
    <div class="growth-overview" aria-hidden="true">
      <div class="growth-header">
        <div class="growth-identity">
          <i class="desk-bone growth-badge"></i>
          <div class="growth-meta growth-meta--pending">
            <div class="growth-name"><strong><i class="desk-bone"></i></strong></div>
            <span><i class="desk-bone"></i></span>
          </div>
        </div>
      </div>
      <div class="growth-progress-copy">
        <i class="desk-bone"></i>
        <BButton type="text" size="small" trailing-chevron class="desk-bone-action" disabled />
      </div>
      <div class="growth-progress"></div>
    </div>
    <div class="desk-metrics">
      <div v-for="label in ['workbench.desk.daily', 'workbench.desk.ai', 'growth.assetPointsLabel']" :key="label">
        <span>{{ t(label) }}</span><strong aria-hidden="true"><i class="desk-bone"></i></strong>
      </div>
    </div>
    <div class="growth-footer" aria-hidden="true">
      <i class="desk-bone"></i>
      <BButton type="text" size="small" class="desk-bone-action" disabled />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { checkinReceipt } from '@/utils/actionReceipts';
  import GrowthRewardChips from '@/components/growth/GrowthRewardChips.vue';
  import InlineReceipt from '@/components/base/InlineReceipt.vue';
  import { computed, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { useGrowth } from '@/composables/useGrowth.ts';
  import { tierGradient } from '@/config/growthTier.ts';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { recordOperation } from '@/api/commonApi.ts';
  import { bookmarkStore, useUserStore } from '@/store';
  import icon from '@/config/icon.ts';
  import { useGrowthClaimFeedback, useTransientClaimReceipt } from '@/composables/useGrowthClaimFeedback';
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import { useMemberRewardHint } from './useMemberRewardHint';
  import GrowthClaimReceipt from '@/components/growth/GrowthClaimReceipt.vue';
  import { formatAiQuotaTokens, useAiQuotaStatus } from '@/composables/useAiQuotaStatus';
  import { growthNextActionCommand, resolveGrowthActionRoute } from '@/utils/growthNavigation';

  defineEmits<{ tasks: [] }>();
  const props = withDefaults(
    defineProps<{
      expanded?: boolean;
      desk?: boolean;
      compactToday?: boolean;
      /** 上次打开时是会员，加载中先用会员卡底色，避免整卡变色。 */
      memberHint?: boolean;
    }>(),
    {
      expanded: false,
      compactToday: false,
    },
  );

  const { t, locale } = useI18n();
  const router = useRouter();
  const user = useUserStore();
  const bookmark = bookmarkStore();
  const readOnly = computed(() => Boolean(user.adminContext));
  const {
    growth: g,
    growthError,
    claimable: claimableData,
    claimableLoading,
    claimableError,
    claimingRewards,
    load,
    loadClaimable,
    claimAllRewards,
    doCheckin,
  } = useGrowth();
  const memberId = computed(() =>
    g.value?.memberActive && !readOnly.value && user.role !== 'visitor' && user.id !== 'visitor' ? user.id || null : null,
  );
  const memberRewardPending = useMemberRewardHint(memberId);
  const checking = ref(false);
  const {
    status: aiQuotaStatus,
    loading: aiQuotaLoading,
    unavailable: aiQuotaUnavailable,
    remainingPercent: aiQuotaRemainingPercent,
    load: loadAiQuota,
  } = useAiQuotaStatus({ autoLoad: false });
  const claimable = computed(() => Number(claimableData.value?.count || 0));
  const showClaimableSummary = computed(() => props.compactToday && claimable.value > 0);
  const { claimAllTooltip, snapshotClaimableBreakdown, claimReceipt } = useGrowthClaimFeedback(claimableData);
  // 领取结果在本卡片原位展示，不再弹出多行全局提示；与成长页「今天」卡共用同一回执。
  const { receipt, show: showReceipt, clear: clearReceipt, checkinResult, showCheckin } = useTransientClaimReceipt();
  watch([() => user.id, readOnly], clearReceipt);
  const dailyProgress = computed(() => ({
    completed: Number(claimableData.value?.today?.completed || 0),
    total: Number(claimableData.value?.today?.total ?? 3),
  }));
  const dailyProgressPercent = computed(() => {
    const total = Math.max(0, dailyProgress.value.total);
    if (!total) return 0;
    return Math.min(100, Math.round((Math.max(0, dailyProgress.value.completed) / total) * 100));
  });
  const dailyExp = computed(() => Number(g.value?.dailyExp || 0));
  const dailyCap = computed(() => Number(g.value?.dailyCap ?? 200));
  const nextAction = computed(() => claimableData.value?.nextAction || null);
  const nextActionIcon = computed(() => {
    if (nextAction.value?.type === 'weekly_challenge') return icon.growth.checkin;
    const action = nextAction.value?.action || '';
    if (action.includes('todo')) return icon.growth.action;
    if (action.includes('inbox')) return icon.contextMenu.inbox;
    if (action.includes('reuse')) return icon.noteTemplate.knowledge;
    if (action.includes('file')) return icon.resource.file;
    if (action.includes('bookmark')) return icon.resource.bookmark;
    if (action.includes('report')) return icon.noteDetail.history;
    return icon.growth.create;
  });
  const nextActionTitle = computed(() => {
    if (!nextAction.value) return '';
    const key = `growth.nextActions.${nextAction.value.key}`;
    const translated = t(key);
    return translated === key ? t(`growth.nextActionTypes.${nextAction.value.type}`) : translated;
  });

  function finiteMetric(value: unknown) {
    if (value === null || value === '' || typeof value === 'undefined' || typeof value === 'boolean') return null;
    const amount = Number(value);
    return Number.isFinite(amount) ? Math.max(0, amount) : null;
  }

  const permanentOnly = computed(() => aiQuotaStatus.value?.billingMode === 'permanent_only');
  const quotaReading = computed(() => aiQuotaLoading.value || (!aiQuotaStatus.value && !aiQuotaUnavailable.value));
  const quotaExempt = computed(() => Boolean(aiQuotaStatus.value?.exempt));
  const dailyQuotaRemaining = computed(
    () => permanentOnly.value ? finiteMetric(aiQuotaStatus.value?.bonusTokens) : finiteMetric(aiQuotaStatus.value?.dailyRemaining) ?? finiteMetric(aiQuotaStatus.value?.remaining),
  );
  const dailyQuotaTotal = computed(
    () => finiteMetric(aiQuotaStatus.value?.dailyQuota) ?? finiteMetric(aiQuotaStatus.value?.quota),
  );
  const dailyQuotaUsed = computed(
    () => finiteMetric(aiQuotaStatus.value?.dailyUsed) ?? finiteMetric(aiQuotaStatus.value?.used),
  );
  const permanentBalance = computed(() => finiteMetric(permanentOnly.value ? aiQuotaStatus.value?.availableRemaining ?? aiQuotaStatus.value?.remaining : aiQuotaStatus.value?.bonusTokens));
  const reservedQuota = computed(() => finiteMetric(aiQuotaStatus.value?.pendingReservedTokens) || 0);
  const points = computed(() => finiteMetric(g.value?.points));
  const dailyQuotaMeterAvailable = computed(
    () =>
      !permanentOnly.value &&
      !quotaReading.value &&
      !quotaExempt.value &&
      !aiQuotaUnavailable.value &&
      dailyQuotaRemaining.value !== null &&
      Number(dailyQuotaTotal.value || 0) > 0,
  );

  const dailyQuotaDisplay = computed(() => {
    if (quotaReading.value) return t('growth.assetLoading');
    if (quotaExempt.value) return t('growth.assetUnlimited');
    if (aiQuotaUnavailable.value || dailyQuotaRemaining.value === null) return t('growth.assetUnavailable');
    return formatAiQuotaTokens(dailyQuotaRemaining.value, locale.value);
  });
  const dailyQuotaHint = computed(() => {
    if (quotaReading.value) return t('growth.assetLoadingHint');
    if (quotaExempt.value) return t('growth.assetUnlimitedHint');
    if (aiQuotaUnavailable.value || dailyQuotaRemaining.value === null) return t('growth.assetUnavailableHint');
    if (permanentOnly.value) return t('aiQuotaOneTime.retained');
    if (reservedQuota.value > 0) return t('growth.assetSettling');
    if (dailyQuotaUsed.value !== null) {
      return t('growth.assetDailyUsed', { n: formatAiQuotaTokens(dailyQuotaUsed.value, locale.value) });
    }
    if (dailyQuotaTotal.value !== null) {
      return t('growth.assetDailyTotal', { n: formatAiQuotaTokens(dailyQuotaTotal.value, locale.value) });
    }
    return t('growth.assetDailyHint');
  });
  const permanentBalanceDisplay = computed(() => {
    if (quotaReading.value) return t('growth.assetLoading');
    if (quotaExempt.value) return t('growth.assetNotRequired');
    if (aiQuotaUnavailable.value || permanentBalance.value === null) return t('growth.assetUnavailable');
    return formatAiQuotaTokens(permanentBalance.value, locale.value);
  });
  const permanentBalanceHint = computed(() => {
    if (quotaReading.value) return t('growth.assetLoadingHint');
    if (quotaExempt.value) return t('growth.assetUnlimitedHint');
    if (aiQuotaUnavailable.value || permanentBalance.value === null) return t('growth.assetUnavailableHint');
    return permanentOnly.value
      ? t('aiQuotaOneTime.availableWithPending', { amount: formatAiQuotaTokens(reservedQuota.value, locale.value) })
      : t('growth.assetPermanentHint');
  });
  const pointsDisplay = computed(() => {
    if (points.value === null) return t('growth.assetUnavailable');
    return new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }).format(points.value);
  });

  async function onClaimAll() {
    if (readOnly.value || claimingRewards.value) return;
    const owner = user.id;
    const pendingBreakdown = snapshotClaimableBreakdown();
    try {
      const res = await claimAllRewards();
      if (owner !== user.id || readOnly.value) return;
      if (res?.status === 200 && res.data?.ok) {
        if (res.data.claimed > 0) {
          showReceipt(claimReceipt(res.data, pendingBreakdown));
          recordOperation({
            module: '工作台',
            operation: '一键领取成长奖励成功',
          });
        } else {
          message.info(t('growth.claimAllNone'));
        }
      } else {
        message.error(t('growth.claimAllFailed'));
      }
    } catch (error) {
      console.error('一键领取失败:', error);
      if (owner === user.id && !readOnly.value) message.error(t('growth.claimAllFailed'));
    }
  }

  function goGrowth() {
    router.push('/growth');
  }

  function openAllGrowthTasks() {
    if (claimableError.value) {
      void loadClaimable();
      return;
    }
    void router.push(resolveGrowthActionRoute('open_growth_tasks', bookmark.isMobile)!);
  }

  function executeNextAction() {
    if (readOnly.value || !nextAction.value) return;
    const action = growthNextActionCommand(nextAction.value);
    if (action === 'profile') {
      if (bookmark.isMobile) void router.push('/myInfo');
      else window.dispatchEvent(new CustomEvent('light-note:open-profile'));
      return;
    }
    void router.push(
      resolveGrowthActionRoute(action, bookmark.isMobile) || { path: '/growth', query: { section: 'tasks' } },
    );
  }

  async function onCheckin() {
    if (readOnly.value || checking.value || g.value?.checkedInToday) return;
    const owner = user.id;
    checking.value = true;
    try {
      const res = await doCheckin();
      if (owner !== user.id || readOnly.value) return;
      if (res?.status === 200 && res.data?.ok) {
        if (res.data.already) {
          message.info(t('growth.alreadyChecked'));
        } else {
          showCheckin(checkinReceipt(t, res.data, true));
          recordOperation({
            module: '工作台',
            operation: `每日签到（连续 ${res.data.streak} 天,+${res.data.expGained}）`,
          });
        }
      } else if (String(res?.status || '') !== 'preview') {
        message.error(res?.msg || t('growth.checkinFailed'));
      }
    } catch (error) {
      console.error('签到失败:', error);
      message.error(t('growth.checkinFailed'));
    } finally {
      checking.value = false;
    }
  }

  onMounted(() => {
    load();
    loadClaimable('entry');
    if (props.expanded || props.desk) void loadAiQuota();
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .growth-card {
    --accent: var(--workspace-purple-text, var(--primary-color));
    --tint: var(--primary-color);
    --inset: var(--ui-space-14, 14px);
    --surface: var(--card-background);

    container-type: inline-size;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 0 var(--inset) .ui-space(10px)[];
    gap: .ui-space(10px)[];
    box-sizing: border-box;
    color: var(--text-color);
    background: var(--surface);
    border: 1px solid var(--card-border-color);
    border-radius: 14px;
    box-shadow: 0 12px 30px -28px color-mix(in srgb, var(--text-color) 36%, transparent);
    font-variant-numeric: tabular-nums;
  }

  .growth-card--compact-today {
    border-color: var(--primary-color);
    border-radius: 17px;
  }

  .growth-card--member {
    --accent: #8a5320;
    --tint: #c18b42;
    --surface: #fffdf9;
    border-color: #e6d4be;
  }

  html[data-theme='night'] .growth-card--member {
    --accent: #f1c68f;
    --surface: #28232a;
    border-color: #685043;
  }

  .growth-overview {
    position: relative;
    margin-inline: calc(-1 * var(--inset));
    padding: var(--inset) var(--inset) .ui-space(14px)[];
    border-radius: inherit;
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
    background: linear-gradient(120deg, var(--workspace-purple-selected), var(--surface));
  }

  .growth-card--desk .growth-overview,
  .growth-card--expanded .growth-overview,
  .growth-card--compact-today .growth-overview {
    padding-bottom: .ui-space(38px)[];
    margin-bottom: calc(-1 * var(--ui-space-34, 34px));
  }

  .growth-card--member .growth-overview {
    color: #fff8ec;
    background: linear-gradient(110deg, #29182f 10%, #371b35 65%, #482735);
  }

  .growth-header,
  .growth-identity,
  .growth-name,
  .growth-progress-copy,
  .progress-label,
  .growth-footer,
  .growth-actions,
  .streak {
    display: flex;
    align-items: center;
    gap: .ui-space(6px)[];
  }

  .growth-header,
  .growth-footer,
  .growth-progress-copy {
    justify-content: space-between;
  }

  .growth-identity {
    min-width: 0;
    gap: .ui-space(10px)[];
  }

  .growth-badge {
    display: grid;
    place-items: center;
    flex: none;
    width: .ui-layout(40px)[];
    height: .ui-layout(40px)[];
    border-radius: 12px;
    color: white;
    font-size: .ui-font(12px)[];
    font-weight: 800;
    box-shadow: inset 0 0 0 1px #ffffff45, 0 4px 12px -6px #16152c4d;
  }

  .growth-meta {
    display: grid;
    min-width: 0;
    gap: .ui-space(2px)[];
    font-size: .ui-font(11px)[];
  }

  .growth-name {
    min-width: 0;
    flex-wrap: wrap;
    row-gap: .ui-space(2px)[];
  }

  .growth-name strong {
    overflow-wrap: anywhere;
    font-size: .ui-font(15px)[];
  }

  .max-badge {
    margin-left: .ui-space(3px)[];
    color: var(--accent);
    font-size: .ui-font(10px)[];
    font-weight: 600;
  }

  // 默认使用窄卡排版，不支持容器查询时也能完整展示入口和数据。
  .growth-card--member .growth-header::before {
    order: 1;
    flex: 1 1 0;
    min-width: 0;
    max-width: .ui-layout(200px)[];
    height: .ui-layout(68px)[];
    margin-block: calc(-1 * var(--ui-space-14, 14px));
    pointer-events: none;
    background:
      url('@/assets/profile-backgrounds/member-sail-boat.webp') right var(--ui-space-48, 48px) bottom 12% / auto 35% no-repeat,
      url('@/assets/profile-backgrounds/member-sail-scene-v2.webp') right center / auto 100% no-repeat;
    mask-image: linear-gradient(90deg, transparent, black 36%, black 89%, transparent),
      linear-gradient(0deg, transparent, black 25%);
    mask-composite: intersect;
  }

  .growth-card .member-link.b_btn {
    order: 2;
    position: relative;
    height: .ui-control(30px)[];
    padding-inline: .ui-space(6px)[];
    border: 1px solid #a47d5c;
    background: #ffedce12;
    color: #ffe2aa;
    font-weight: 600;
  }

  .member-reminder {
    position: absolute;
    right: 0;
    top: 0;
    transform: translate(20%, -20%);
    width: .ui-layout(7px)[];
    height: .ui-layout(7px)[];
    border: 2px solid #422338;
    border-radius: 50%;
    background: #ffca65;
  }

  .growth-progress-copy {
    margin-block: .ui-space(8px)[] .ui-space(3px)[];
    font-size: .ui-font(12px)[];
  }

  .progress-label {
    flex-wrap: wrap;
    row-gap: 0;
  }

  .progress-label strong {
    font-size: .ui-font(12px)[];
    color: var(--accent);
  }

  .growth-meta > span,
  .next-level,
  .growth-asset__hint,
  .growth-asset__label,
  .growth-footer__summary,
  .growth-next__meta {
    color: var(--desc-color);
  }

  .next-level::before {
    content: '·';
    margin-right: .ui-space(6px)[];
  }

  .growth-card .growth-link.b_btn {
    padding-inline: .ui-space(4px)[] 0;
    color: var(--accent);
  }

  .growth-card--member {
    .growth-meta > span, .next-level {
      color: #e0d1db;
    }

    .progress-label strong, .growth-link.b_btn, .max-badge {
      color: #ffe2aa;
    }
  }

  .growth-progress {
    height: .ui-layout(6px)[];
    border-radius: 999px;
    background: #7268d92b;
  }

  .growth-progress span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, var(--primary-color), color-mix(in srgb, var(--primary-color) 58%, #22d3ee));
    transition: width 0.35s ease;
  }

  .growth-card--member .growth-progress {
    background: #ffffff30;
    span {
      background: linear-gradient(90deg, #d79a62, #ffe8ad);
    }
  }

  .growth-insights,
  .growth-assets {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .growth-insights,
  .growth-card--compact-today .growth-settlement {
    position: relative;
    padding-block: .ui-space(10px)[];
    border-radius: 12px;
    background: var(--surface);
    box-shadow: 0 3px 14px #2515310d, inset 0 0 0 1px var(--surface-divider-color);
  }

  .growth-insight {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    padding-inline: .ui-space(7px)[];
    gap: .ui-space(2px)[] .ui-space(7px)[];
    font-size: .ui-font(11px)[];
    overflow-wrap: anywhere;
    color: var(--desc-color);
    line-height: 1.25;
  }

  .growth-insight + .growth-insight,
  .growth-asset + .growth-asset {
    border-left: 1px solid var(--surface-divider-color);
  }

  .growth-insight strong {
    color: var(--text-color);
    font-size: .ui-font(14px)[];
  }

  .growth-insight__icon,
  .growth-next__icon {
    display: grid;
    place-items: center;
    width: .ui-layout(28px)[];
    height: .ui-layout(28px)[];
    border-radius: 9px;
    color: var(--accent);
    background: color-mix(in srgb, var(--tint) 12%, transparent);
  }

  .growth-insight__icon {
    display: none;
    grid-row: 1 / 3;
  }

  .growth-insight--daily .growth-insight__icon {
    color: var(--resource-note-color, #00a884);
    background: color-mix(in srgb, var(--resource-note-color, #00a884) 11%, transparent);
  }

  .growth-insight--reward .growth-insight__icon {
    color: var(--resource-file-color, #ff8a00);
    background: color-mix(in srgb, var(--resource-file-color, #ff8a00) 11%, transparent);
  }

  @container (width > 410px) {
    .growth-insight {
      grid-template-columns: auto minmax(0, 1fr);
      padding-inline: .ui-space(10px)[];
    }
    .growth-insight__icon {
      display: grid;
    }
  }

  .growth-card .growth-next.b_btn {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: .ui-space(10px)[];
    width: 100%;
    height: auto;
    padding: .ui-space(8px)[] .ui-space(10px)[];
    border-radius: 10px;
    &:enabled {
      color: var(--text-color);
      background: color-mix(in srgb, var(--tint) 8%, var(--surface));
    }
    &:disabled {
      --accent: var(--button-disabled-fg);
    }
    text-align: left;
    line-height: 1.4;
    white-space: normal;
  }

  .growth-next__copy {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    gap: .ui-space(2px)[] .ui-space(8px)[];
  }

  .growth-next__copy small,
  .growth-next__arrow {
    color: var(--accent);
    font-size: .ui-font(11px)[];
  }

  .growth-next__copy strong {
    grid-column: 1;
    font-size: .ui-font(13px)[];
    overflow-wrap: anywhere;
  }

  .growth-next__meta {
    overflow-wrap: anywhere;
    display: flex;
    flex-wrap: wrap;
    gap: .ui-space(6px)[];
    font-size: .ui-font(11px)[];
  }

  .growth-asset {
    display: grid;
    gap: .ui-space(3px)[];
    min-width: 0;
    padding-inline: .ui-space(10px)[];
    line-height: 1.25;
  }

  .growth-asset__label {
    font-size: .ui-font(11px)[];
  }

  .growth-asset__value {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: .ui-font(16px)[];
  }

  .growth-asset__value--loading {
    color: var(--desc-color);
    font-size: .ui-font(12px)[];
  }

  .growth-asset__hint {
    font-size: .ui-font(10px)[];
    overflow-wrap: anywhere;
  }

  .growth-asset__meter {
    margin-top: .ui-space(2px)[];
    height: .ui-layout(3px)[];
    overflow: hidden;
    border-radius: 999px;
    background: var(--surface-divider-color);
  }

  .growth-asset__meter > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--tint);
  }

  .growth-settlement {
    margin-top: auto;
  }

  .growth-card--compact-today .growth-settlement {
    padding-inline: .ui-space(10px)[];
  }

  .growth-receipt {
    padding-bottom: .ui-space(10px)[];
  }

  .growth-footer {
    flex-wrap: wrap;
  }

  .growth-card--expanded .growth-footer,
  .growth-receipt + .growth-footer {
    border-top: 1px solid var(--surface-divider-color);
    padding-top: .ui-space(9px)[];
  }

  .growth-footer__summary {
    min-width: 0;
    display: grid;
    gap: .ui-space(3px)[];
    font-size: .ui-font(12px)[];
  }

  .streak :deep(svg) {
    color: var(--accent);
  }

  .claimable-summary {
    font-size: .ui-font(11px)[];
  }

  .growth-actions {
    flex-wrap: wrap;
    margin-left: auto;
  }

  .checkin-button,
  .claim-button {
    min-width: .ui-layout(62px)[];
  }

  @media (hover: hover) and (pointer: fine) {
    .growth-card .member-link.b_btn:not(:disabled):hover,
    .growth-card--member .growth-link.b_btn:not(:disabled):hover {
      background: #ffedce24;
      color: #fff1cc;
    }

    .growth-card .growth-next.b_btn:not(:disabled):hover {
      background: color-mix(in srgb, var(--tint) 14%, var(--surface));
    }
  }

  @container (width > 380px) {
    .growth-next__copy {
      grid-template-columns: minmax(0, 1fr) fit-content(48%);
    }
    .growth-next__meta {
      grid-area: 1 / 2 / 3 / 3;
      justify-content: flex-end;
    }
  }

  .growth-footer__summary.has-claimable {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    width: 100%;
  }

  @container (width > 314px) {
    .growth-card--member .growth-header::before {
      content: '';
    }
    .growth-card .member-link.b_btn {
      padding-inline: .ui-space(10px)[];
    }
    .growth-footer__summary.has-claimable {
      display: grid;
      align-items: normal;
      justify-content: normal;
      width: auto;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .growth-progress span {
      transition: none;
    }
  }

  .growth-card--desk {
    --inset: .ui-space(16px)[];
    --metrics-edge: var(--workspace-border);
    --metrics-shadow: #30266317;
    border-radius: var(--desk-radius);
    background: var(--workspace-canvas);
    box-shadow: var(--desk-shadow);
  }

  .growth-card--desk:not(.growth-card--member) {
    border-color: var(--workspace-border);
  }

  .growth-card--desk.growth-card--member {
    --metrics-edge: #ecd7ba;
    --metrics-shadow: #723f201f;
    background: #fbefdf;
  }

  html[data-theme='night'] .growth-card--desk {
    --metrics-shadow: #0003;
  }

  html[data-theme='night'] .growth-card--desk.growth-card--member {
    --surface: #3d303a;
    --metrics-edge: #70574d;
    background: #251e26;
  }

  .desk-metrics {
    position: relative;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding-block: .ui-space(11px)[];
    border: 1px solid var(--metrics-edge);
    border-radius: .9em;
    background: var(--surface);
    box-shadow: 0 .3em .85em -.2em var(--metrics-shadow);
  }

  .desk-metrics > *,
  .desk-metrics button.b_btn {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: var(--ui-space-5, 5px);
    color: var(--desc-color);
    font-size: .ui-font(12px)[];
    font-weight: 500;
    line-height: 1.4;
    height: auto;
    padding: 0;
    min-width: 0;
  }

  .desk-metrics > * + * {
    border-left: 1px solid var(--metrics-edge);
  }
  .desk-metrics button.b_btn {
    width: 100%;
  }

  .desk-metrics strong {
    font-size: .ui-font(15px)[];
    color: var(--text-color);
  }
  .desk-metrics .desk-bone {
    width: .ui-layout(44px)[];
  }
  .growth-meta--pending .desk-bone {
    width: .ui-layout(76px)[];
  }
  .growth-meta--pending strong .desk-bone {
    width: .ui-layout(44px)[];
  }
  // 会员卡头部是深色底，通用占位色看不清。
  .growth-card--member .growth-overview i.desk-bone {
    background: #ffffff38;
  }
  .growth-card--desk .member-link.b_btn {
    min-height: .ui-control(32px)[];
  }
  .growth-card--desk .growth-actions button {
    min-width: 0;
    min-height: .ui-control(32px)[];
    padding-inline: .ui-space(10px)[];
  }
  .growth-card--desk .growth-actions .checkin-button {
    min-width: .ui-layout(58px)[];
    flex-shrink: 0;
  }
  // 保留 BButton 禁用底纹，完成态文字在两种主题下都要清晰。
  .growth-card--desk .growth-actions .checkin-button:disabled:not(.loading) {
    --button-disabled-fg: #545661;
    color: var(--button-disabled-fg);
    -webkit-text-fill-color: currentColor;
    transition: none;
    font-weight: 600;
    opacity: 1;
  }
  html[data-theme='night'] .growth-card--desk .growth-actions .checkin-button:disabled:not(.loading) {
    --button-disabled-fg: #d9dbe3;
  }
  @media (max-width: 360px) {
    .growth-card--desk .growth-actions button {
      padding-inline: .ui-space(7px)[];
    }
    .growth-card--desk .growth-actions .checkin-button {
      min-width: .ui-layout(52px)[];
    }
  }

  .growth-card--desk .growth-receipt {
    padding: 0 0 .ui-space(6px)[];
    border-top: 0;
  }

  .growth-card--desk.growth-card--member .growth-settlement {
    --claim-chip-bg: var(--surface);
    --claim-chip-border: var(--metrics-edge);
    --claim-chip-text: var(--accent);
  }

  .growth-card--member .growth-actions {
    --button-primary-bg: #45253e;
    --button-primary-hover: #59324f;
    --button-primary-pressed: #30192d;
    --button-soft-fg: #70400f;
    --button-soft-bg: #ffe4b4;
    --button-soft-hover: #ffdaa0;
    --button-soft-pressed: #f3cb8b;

    .checkin-button.primary_btn:where(:not(:disabled), .loading) {
      color: #ffe7b8;
    }

    .claim-button {
      box-shadow: inset 0 0 0 1px #ba792859;
    }
  }

  html[data-theme='night'] .growth-card--member .growth-actions {
    --button-primary-bg: #f4d299;
    --button-primary-hover: #ffe3b3;
    --button-primary-pressed: #ddb477;
    --button-soft-fg: #ffdea9;
    --button-soft-bg: #49323c;
    --button-soft-hover: #5a3e47;
    --button-soft-pressed: #3c2931;

    .checkin-button.primary_btn:where(:not(:disabled), .loading) {
      color: #361f32;
    }

    .claim-button {
      box-shadow: inset 0 0 0 1px #87644d;
    }
  }

  .growth-card--desk .growth-footer {
    padding-top: 0;
    border: none;
  }
</style>
