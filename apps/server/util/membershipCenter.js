import { MEMBER_DAILY_AI_TOKENS } from '@lightnote/shared';
import { creditAiBonusTokens } from './aiBonusWallet.js';
import { lockGrowthAccount } from './growth.js';
import pool from '../db/index.js';
import { MEMBER_PACKAGE, isLifetimeMember } from './lifetimeMembership.js';
import { getSupportPackageFeatureState, readAfdianPackageProducts } from './afdianSupportPackageCatalog.js';
import { getSupportAlipayConfig, canOpenAlipayCheckout } from './supportAlipayConfig.js';
import { getGrowthCalendarContext } from './growthPreferences.js';
import { remainingMemberUses } from './membershipToolUsage.js';

export async function getMembershipCenter(userId, { db = pool, env = process.env } = {}) {
  const [[membership]] = await db.query('SELECT activated_at FROM lifetime_memberships WHERE user_id=?', [userId]);
  const feature = getSupportPackageFeatureState(env);
  const providers = [];
  const alipay = getSupportAlipayConfig(env);
  // 会员对全部登录账号开放，能否付款只由各支付渠道的开放范围决定。
  if (!membership) {
    if (feature.grantEnabled && canOpenAlipayCheckout(alipay, userId)) providers.push('alipay');
    if (feature.checkoutEnabled && readAfdianPackageProducts(env).has(feature.catalogVersion + '/' + MEMBER_PACKAGE.skuId)) providers.push('afdian');
  }
  const { dayKey, timezone } = await getGrowthCalendarContext(userId, { db });
  const [[claimed]] = membership ? await db.query(
    "SELECT 1 AS claimed FROM ai_bonus_ledger WHERE user_id=? AND source_type='membership_checkin' AND source_ref=? LIMIT 1",
    [userId, dayKey],
  ) : [[]];
  const [[appearance]] = await db.query('SELECT equipped_frame, equipped_background FROM user_growth WHERE user_id=?', [userId]);
  return {
    active: Boolean(membership), activatedAt: membership?.activated_at || null, dayKey, timezone,
    alipayWapAvailable: providers.includes('alipay') && alipay.wapEnabled,
    amount: MEMBER_PACKAGE.amount, skuId: MEMBER_PACKAGE.skuId, catalogVersion: feature.catalogVersion, providers,
    aiClaimed: Boolean(claimed), remaining: membership ? await remainingMemberUses(db, userId, dayKey) : null,
    frame: appearance?.equipped_frame || null, background: appearance?.equipped_background || null,
  };
}

export async function claimDailyMemberAi(userId, { db = pool, now } = {}) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await lockGrowthAccount(conn, userId);
    if (!(await isLifetimeMember(conn, userId))) {
      throw Object.assign(new Error('仅限永久会员领取'), { code: 'MEMBERSHIP_REQUIRED', status: 403 });
    }
    const { dayKey } = await getGrowthCalendarContext(userId, { db: conn, now });
    // 保留旧签到奖励的账本来源和幂等键，切换当天不能重复入账。
    const credit = await creditAiBonusTokens(conn, {
      userId,
      amountTokens: MEMBER_DAILY_AI_TOKENS,
      sourceType: 'membership_checkin',
      sourceRef: dayKey,
      idempotencyKey: `membership-checkin:${userId}:${dayKey}`,
      policyVersion: 'lifetime-membership-v1',
    });
    await conn.commit();
    return { dayKey, awarded: credit.replay ? 0 : credit.amountTokens };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
