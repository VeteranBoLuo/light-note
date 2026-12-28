import type { LotteryPrize } from '@/composables/useGrowth';
import icon from '@/config/icon';
import coinArt from '@/assets/growth/coin.svg';
import storageArt from '@/assets/growth/storage.svg';
import cardArt from '@/assets/growth/checkcard.svg';
import aiArt from '@/assets/growth/power.svg';
import { formatAiTokens } from './growthAssetChange';

export interface LotteryRecord {
  id: string;
  mode: 'free' | 'paid';
  cost: number;
  createdAt: string;
  results: LotteryPrize[];
}

type Translate = (key: string, params?: Record<string, string | number>) => string;
export const prizeIcon = (prize: LotteryPrize) =>
  ({ points: icon.growth.coin, storage: icon.growth.storage, card: icon.growth.checkin, ai_pack: icon.growth.ai })[
    prize.kind
  ];

export const prizeArt = (prize: LotteryPrize) =>
  ({ points: coinArt, storage: storageArt, card: cardArt, ai_pack: aiArt })[prize.kind];

export const formatRate = (rate?: number) => `${Number(rate || 0).toFixed(2).replace(/\.00$/, '')}%`;

const PRIZE_ORDER = ['points', 'card', 'ai_pack', 'storage'];
/** 十连记录只展示一项时，取其中最难得的一项。 */
export const topPrize = (prizes: readonly LotteryPrize[]) =>
  [...prizes].sort(
    (a, b) => PRIZE_ORDER.indexOf(b.kind) - PRIZE_ORDER.indexOf(a.kind) || b.amount - a.amount,
  )[0];

export function prizeValue(prize: LotteryPrize, t: Translate, locale: string) {
  if (prize.kind === 'ai_pack') return `+${formatAiTokens(prize.amount, locale)}`;
  if (prize.kind === 'card') return t('growth.lotteryCardValue', { n: prize.amount.toLocaleString(locale) });
  if (prize.kind === 'storage')
    return `+${prize.amount >= 1024 ? `${+(prize.amount / 1024).toFixed(1)}GB` : `${prize.amount}MB`}`;
  return `+${prize.amount.toLocaleString(locale)}`;
}

export function prizeKindLabel(prize: LotteryPrize, t: Translate) {
  return t(`growth.lotteryPrizeKinds.${prize.kind}`);
}

export function prizeLabel(prize: LotteryPrize, t: Translate, locale: string) {
  if (prize.kind === 'points') return t('growth.prizePoints', { n: prize.amount });
  if (prize.kind === 'ai_pack') return t('growth.prizeAiAmount', { n: formatAiTokens(prize.amount, locale) });
  if (prize.kind === 'card') return t('growth.prizeCard', { n: prize.amount });
  return t('growth.prizeStorage', {
    n: prize.amount >= 1024 ? `${+(prize.amount / 1024).toFixed(1)}GB` : `${prize.amount}MB`,
  });
}

export function recordLabel(record: LotteryRecord, t: Translate) {
  return t(
    record.mode === 'free'
      ? 'growth.lotteryFreePoolTab'
      : record.results.length === 10
        ? 'growth.lotteryPaidTen'
        : 'growth.lotteryPaidOne',
  );
}
