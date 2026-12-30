import { computed, onBeforeUnmount, ref, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { CheckinReceipt } from '@/utils/actionReceipts';
import type { GrowthClaimable } from '@/composables/useGrowth';
import {
  growthClaimBreakdownEntries,
  growthRewardItems,
  type ClaimRewardItem,
  growthClaimBreakdownTotal,
  resolveClaimableBreakdown,
  resolveClaimedBreakdown,
  type GrowthClaimBreakdown,
} from '@/utils/growthClaimFeedback';

export interface GrowthClaimReceipt {
  pendingWater?: number;
  /** 只有一个来源的一项奖励。 */
  single: boolean;
  summary: string;
  /** 完整来源说明，例如「成长任务 ×1、成就 ×1」。 */
  sources: string;
  rewards: ClaimRewardItem[];
  /** 分步领取有未确认项时，保留已到账明细和核对提示。 */
  warning?: string;
}

export type ClaimReceiptState = GrowthClaimReceipt & { id: number };

/**
 * 在触发操作的卡片内显示结果。普通成功自动收起，部分到账保留剩余数量。
 * 会员中心、成长中心和工作台成长卡共用。
 */
export function useTransientClaimReceipt(durationMs = 12000) {
  // 签到与领取共用一个反馈位置。只有新操作成功后才替换旧结果。
  const checkinResult = ref<CheckinReceipt | null>(null);
  const receipt = ref<ClaimReceiptState | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  function clear() {
    if (timer) clearTimeout(timer);
    timer = undefined;
    receipt.value = null;
    checkinResult.value = null;
  }
  function showCheckin(result: CheckinReceipt, autoDismiss = false) {
    clear();
    checkinResult.value = result;
    if (autoDismiss) timer = setTimeout(clear, durationMs);
  }
  function show(value: GrowthClaimReceipt) {
    clear();
    receipt.value = { ...value, id: Date.now() };
    if (value.pendingWater || value.warning) return;
    timer = setTimeout(() => {
      timer = undefined;
      receipt.value = null;
    }, durationMs);
  }
  onBeforeUnmount(clear);
  return { receipt, show, clear, checkinResult, showCheckin };
}

export function useGrowthClaimFeedback(claimable: Readonly<Ref<GrowthClaimable | null>>) {
  const { t } = useI18n();
  const breakdown = computed(() => resolveClaimableBreakdown(claimable.value));
  const achievementClaimableCount = computed(() => breakdown.value.achievements);

  function formatSources(value: GrowthClaimBreakdown): string {
    return growthClaimBreakdownEntries(value)
      .map(({ source, count }) => t(`growth.claimSources.${source}`, { n: count }))
      .join(t('growth.claimSourceSeparator'));
  }

  const claimSources = computed(() => formatSources(breakdown.value));
  const claimAllTooltip = computed(() => {
    const sources = claimSources.value;
    const total = Number(claimable.value?.count || growthClaimBreakdownTotal(breakdown.value));
    return sources ? t('growth.claimAllTooltip', { sources }) : t('growth.claimAllTooltipFallback', { n: total });
  });

  function snapshotClaimableBreakdown(): GrowthClaimBreakdown {
    return { ...breakdown.value };
  }

  type ClaimAllResult = { receipts?: unknown; claimed?: number; exp?: number; points?: number; water?: number; frames?: unknown[] };

  /** 一键领取的结构化回执：来源统计以服务端回执为准，奖励只列实际入账的维度。 */
  function claimReceipt(result: ClaimAllResult, fallback: GrowthClaimBreakdown): GrowthClaimReceipt {
    const receiptBreakdown = resolveClaimedBreakdown(result.receipts);
    const waterReceipt = Array.isArray(result.receipts)
      ? result.receipts.find((item) => item?.type === 'manor' && item.key === 'dailyWater')
      : undefined;
    const pendingWater = Number(waterReceipt?.pending);
    const claimedBreakdown = growthClaimBreakdownTotal(receiptBreakdown) > 0 ? receiptBreakdown : fallback;
    const entries = growthClaimBreakdownEntries(claimedBreakdown);
    const total = growthClaimBreakdownTotal(claimedBreakdown) || Number(result.claimed || 0);
    const single = entries.length === 1 && entries[0].count === 1;
    return {
      ...(Number.isSafeInteger(pendingWater) && pendingWater > 0 ? { pendingWater } : {}),
      single,
      summary: single ? t(`growth.claimSingleSources.${entries[0].source}`) : t('growth.claimAllSuccess', { n: total }),
      sources: formatSources(claimedBreakdown),
      rewards: growthRewardItems(t, result),
    };
  }

  function claimSuccessMessage(result: ClaimAllResult, fallback: GrowthClaimBreakdown): string {
    const receipt = claimReceipt(result, fallback);
    const summary =
      receipt.single || !receipt.sources
        ? receipt.summary
        : t('growth.claimAllSuccessBySource', { sources: receipt.sources });
    const rewardText = receipt.rewards.map((reward) => reward.label).join(t('growth.claimRewardSeparator'));
    if (!rewardText) return summary;
    // 批量领取把来源和奖励分行，窄屏不会把最后一个奖励数值挤成孤行。
    return receipt.single ? [summary, rewardText].join(t('growth.claimRewardSeparator')) : `${summary}\n${rewardText}`;
  }

  return {
    achievementClaimableCount,
    claimSources,
    claimAllTooltip,
    snapshotClaimableBreakdown,
    claimSuccessMessage,
    claimReceipt,
  };
}
