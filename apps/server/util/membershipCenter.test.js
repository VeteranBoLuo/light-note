import { describe, expect, it, vi } from 'vitest';
import { SUPPORT_PACKAGE_CATALOG_VERSION } from '@lightnote/shared';

vi.mock('./growthPreferences.js', () => ({
  getGrowthCalendarContext: vi.fn(async () => ({ dayKey: '20261224', timezone: 'Asia/Shanghai' })),
}));
vi.mock('./membershipToolUsage.js', () => ({ remainingMemberUses: vi.fn(async () => ({})) }));
const { getMembershipCenter } = await import('./membershipCenter.js');

const production = {
  LIGHTNOTE_RUNTIME_ENV: 'production',
  SUPPORT_ALIPAY_MODE: 'production',
  SUPPORT_ALIPAY_APP_ID: '2026000000000001',
  SUPPORT_ALIPAY_SELLER_ID: '2088000000000001',
  SUPPORT_ALIPAY_PRIVATE_KEY_PATH: '/test/app-private.pem',
  SUPPORT_ALIPAY_PUBLIC_KEY_PATH: '/test/alipay-public.pem',
  SUPPORT_ALIPAY_SITE_ORIGIN: 'https://boluo66.top',
  SUPPORT_ALIPAY_VERIFICATION_USER_ID: 'reviewer',
  SUPPORT_PACKAGES_CATALOG_ENABLED: 'true',
  SUPPORT_PACKAGES_CHECKOUT_ENABLED: 'true',
  SUPPORT_PACKAGES_GRANT_ENABLED: 'true',
};
const memberProduct = {
  SUPPORT_PACKAGES_AFDIAN_PRODUCTS: JSON.stringify({
    [`${SUPPORT_PACKAGE_CATALOG_VERSION}/lifetime-member`]: { planId: 'a'.repeat(32), skuId: 'b'.repeat(32) },
  }),
};
const read = (userId, env, member = false) =>
  getMembershipCenter(userId, {
    env,
    db: { query: vi.fn(async (sql) => [member && sql.includes('lifetime_memberships') ? [{ activated_at: 'x' }] : []]) },
  });

describe('会员购买渠道', () => {
  it('支付宝验收期间只有验收账号可付款，全量开放后所有账号可付款', async () => {
    expect((await read('reviewer', production)).providers).toEqual(['alipay']);
    expect((await read('anyone', production)).providers).toEqual([]);
    const open = { ...production, SUPPORT_ALIPAY_PRODUCTION_ENABLED: 'true' };
    expect((await read('anyone', open)).providers).toEqual(['alipay']);
  });

  it('手机支付宝独立受签约开关、账号和商品资格限制，关闭时保留爱发电', async () => {
    const env = { ...production, ...memberProduct, SUPPORT_ALIPAY_WAP_ENABLED: 'true' };
    expect((await read('reviewer', production)).alipayWapAvailable).toBe(false);
    expect(await read('reviewer', env)).toMatchObject({ alipayWapAvailable: true, providers: ['alipay', 'afdian'] });
    expect(await read('other', env)).toMatchObject({ alipayWapAvailable: false, providers: ['afdian'] });
    expect((await read('reviewer', env, true)).alipayWapAvailable).toBe(false);
  });

  it('绑定爱发电会员商品后所有账号可付款，已开通的会员不再返回渠道', async () => {
    const env = { ...production, ...memberProduct };
    expect((await read('anyone', env)).providers).toEqual(['afdian']);
    expect((await read('anyone', { ...env, SUPPORT_PACKAGES_GRANT_ENABLED: 'false' })).providers).toEqual([]);
    expect(await read('reviewer', env, true)).toMatchObject({ active: true, providers: [] });
  });
});
