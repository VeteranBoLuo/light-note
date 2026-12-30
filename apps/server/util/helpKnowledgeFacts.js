import { MAKEUP_WINDOW_DAYS } from '@lightnote/shared';
import { getStatusForUser } from './aiQuota.js';
import { aiQuotaMode, levelGiftsEnabled, platformDailyBriefEnabled } from './aiQuotaPolicy.js';
import { AI_LEVEL_GIFT_VERSIONS, RANKS } from './growth.js';
import { getActiveEconomyCatalog } from './pointsEconomyCatalog.js';
import { MEMBER_PACKAGE } from './lifetimeMembership.js';

/** 帮助文章里的等级、额度、补签和商品数字，全部取自当前运行配置。 */
export async function readHelpKnowledgeFacts() {
  const catalog = getActiveEconomyCatalog();
  const frame = catalog.frameItems.find((item) => item.id === 'frame_galaxy');
  const gifts = AI_LEVEL_GIFT_VERSIONS.at(-1);
  return {
    ranks: RANKS.map(({ level, aiTokenDaily, spaceMb, trashDays }) => ({ level, aiTokenDaily, spaceMb, trashDays })),
    guestQuota: (await getStatusForUser(null, 'visitor')).quota,
    makeupWindowDays: MAKEUP_WINDOW_DAYS,
    membershipPrice: MEMBER_PACKAGE.amount,
    galaxyFrame: frame && { cost: frame.cost, minLevel: frame.minLevel },
    economyVersion: catalog.version,
    billingMode: aiQuotaMode(),
    levelGiftMode: levelGiftsEnabled() ? 'on' : 'off',
    platformDailyBrief: platformDailyBriefEnabled(),
    giftVersion: gifts.version,
    levelGifts: [...gifts.tokens],
  };
}
