import type { Composer } from 'vue-i18n';
import { growthRewardItems, type GrowthRewardItem } from './growthClaimFeedback';
import type { Receipt } from '@/components/base/InlineReceipt.vue';

export function bookmarkImportReceipt(
  t: Composer['t'],
  data: {
    parsedTotal?: number;
    createdBookmarks?: number;
    updatedBookmarks?: number;
    createdTags?: number;
    boundRelations?: number;
    skippedInvalidUrls?: number;
  },
  organize: () => void,
): Receipt {
  const created = Number(data.createdBookmarks || 0);
  const updated = Number(data.updatedBookmarks || 0);
  const skipped = Number(data.skippedInvalidUrls || 0);
  return {
    text: t('common.importCounts', { created, updated }),
    hint: skipped ? t('common.importSkipped', { count: skipped }) : undefined,
    details: t('common.importStats', {
      parsed: data.parsedTotal || 0,
      tags: data.createdTags || 0,
      links: data.boundRelations || 0,
    }),
    // 一条都没导进去才警告；只是跳过几个无效地址，仍算导入成功。
    tone: skipped && !created && !updated ? 'warning' : 'success',
    // 有新书签要整理，或有跳过的地址要核对时，保留到用户处理或关闭。
    persistent: Boolean(created || skipped),
    ...(created ? { action: { label: t('bookmarkMg.organize'), run: organize } } : {}),
  };
}

export interface CheckinReceipt extends Receipt {
  rewards: GrowthRewardItem[];
}

export function checkinReceipt(
  t: Composer['t'],
  data: {
    expGained: number;
    pointsEarned?: number;
    milestone?: { days: number; points: number; storageMb?: number; cards?: number } | null;
    leveledUp?: boolean;
    growth?: { level: number; name: string };
  },
  showLevel: boolean,
): CheckinReceipt {
  const extras: string[] = [];
  const milestone = data.milestone;
  if (milestone) {
    const rewards = [t('growth.claimRewards.points', { n: milestone.points })];
    if (milestone.storageMb) rewards.push('+' + milestone.storageMb + ' MB');
    if (milestone.cards) rewards.push(t('growth.milestoneCardUnit') + ' +' + milestone.cards);
    extras.push(t('common.checkinBonus', { days: milestone.days, reward: rewards.join(' · ') }));
  }
  if (showLevel && data.leveledUp && data.growth) {
    extras.push(t('growth.leveledUp', { lv: data.growth.level, name: data.growth.name }));
  }
  return {
    text: t('growth.checkinSuccess'),
    rewards: growthRewardItems(t, { exp: data.expGained, points: data.pointsEarned }),
    hint: extras.join(' · '),
  };
}

/** 提交下载不代表已保存到本机。旧版 App 未回传入队确认时也不能重发。 */
export function downloadReceipt(
  t: Composer['t'],
  submitted: number,
  failed: number,
  cancelled: boolean,
  android: boolean,
): Receipt {
  if (cancelled)
    return {
      tone: 'info',
      text: t('cloudSpace.batchDownloadCancelled'),
      hint: submitted || failed ? t('common.downloadCounts', { submitted, failed }) : undefined,
      persistent: failed > 0,
    };
  if (!submitted || failed)
    return {
      tone: 'warning',
      text: submitted ? t('common.downloadCounts', { submitted, failed }) : t('cloudSpace.batchDownloadFailed'),
    };
  return { text: t(android ? 'cloudSpace.batchDownloadHandedOff' : 'common.batchSubmitted', { count: submitted }) };
}
