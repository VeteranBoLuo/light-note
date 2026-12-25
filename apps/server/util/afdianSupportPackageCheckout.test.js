import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPPORT_PACKAGE_CATALOG, SUPPORT_PACKAGE_CATALOG_VERSION } from '@lightnote/shared';
import { createHash } from 'node:crypto';
import { createAfdianPackageCheckoutIntent } from './afdianSupportService.js';
import { cancelAfdianCheckout, resumeAfdianCheckout } from './afdianSupportCheckoutRecords.js';

const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';
const CAMPAIGN_SKU_ID = '22222222-2222-4222-8222-222222222222';
const CAMPAIGN_CATALOG_VERSION = `campaign:${CAMPAIGN_ID}:v2`;
const PLAN_ID = 'a'.repeat(32);
const products = Object.fromEntries(
  SUPPORT_PACKAGE_CATALOG.map((item, index) => [
    `${SUPPORT_PACKAGE_CATALOG_VERSION}/${item.skuId}`,
    { planId: PLAN_ID, skuId: (index + 1).toString(16).padStart(32, '0') },
  ]),
);
products[`${CAMPAIGN_CATALOG_VERSION}/${CAMPAIGN_SKU_ID}`] = { planId: PLAN_ID, skuId: 'b'.repeat(32) };
const env = {
  SUPPORT_PACKAGES_CATALOG_ENABLED: 'true',
  SUPPORT_PACKAGES_CHECKOUT_ENABLED: 'true',
  SUPPORT_PACKAGES_GRANT_ENABLED: 'true',
  SUPPORT_PACKAGES_AFDIAN_PRODUCTS: JSON.stringify(products),
};

function expectFixedCheckout(value, skuId, version = SUPPORT_PACKAGE_CATALOG_VERSION) {
  const url = new URL(value);
  const expected = products[`${version}/${skuId}`];
  expect(url.searchParams.get('product_type')).toBe('1');
  expect(url.searchParams.get('plan_id')).toBe(expected.planId);
  expect(JSON.parse(url.searchParams.get('sku'))).toEqual([{ sku_id: expected.skuId, count: 1 }]);
  expect(url.searchParams.has('user_id')).toBe(false);
  expect(url.searchParams.has('custom_price')).toBe(false);
}

function connectionFor({
  campaign = false, firstPurchaseUsed = false, pending = [], matching = null, cancelRow = null, cancelUpdate = 1,
} = {}) {
  const connection = {
    beginTransaction: vi.fn(),
    commit: vi.fn(),
    rollback: vi.fn(),
    release: vi.fn(),
    query: vi.fn(async (sql) => {
      const statement = String(sql);
      if (statement.includes('FROM user WHERE')) return [[{ id: 'user-1' }], []];
      if (statement.includes('i.catalog_version = ?')) return [matching ? [matching] : [], []];
      if (statement.includes('SELECT i.id FROM support_checkout_intents')) return [pending, []];
      if (statement.includes('SELECT i.id, i.token_hash')) return [matching ? [matching] : [], []];
      if (statement.includes('AS unused')) return [cancelRow ? [cancelRow] : [], []];
      if (statement.includes("SET i.intent_status = 'cancelled'")) return [{ affectedRows: cancelUpdate }, []];
      if (statement.includes('FROM support_campaign_visibility_lock')) return [[{ id: 1 }], []];
      if (statement.includes('FROM support_first_purchase_claims')) {
        return [firstPurchaseUsed ? [{ claimed: 1 }] : [], []];
      }
      if (statement.includes('FROM support_account_links')) return [[], []];
      if (campaign && statement.includes('FROM support_campaign_skus s')) {
        return [
          [
            {
              id: CAMPAIGN_SKU_ID,
              sku_id: 'anniversary-combo',
              title: '周年组合包',
              category: 'combo',
              amount: '30.00',
              ai_tokens: 2_500_000,
              storage_mb: 640,
              per_user_limit: 1,
              margin_bps: 4800,
              campaign_id: CAMPAIGN_ID,
              campaign_key: 'anniversary',
              version: 2,
              campaign_title: '周年支持季',
              starts_at: '2026-08-01T00:00:00.000Z',
              ends_at: '2026-09-01T00:00:00.000Z',
              status: 'published',
              public_enabled: 1,
            },
          ],
          [],
        ];
      }
      if (campaign && statement.includes('SELECT completed_count')) {
        return [[{ completed_count: 0, active_intent_id: null, active_until: null }], []];
      }
      if (
        statement.includes('INSERT IGNORE INTO support_campaign_user_limits') ||
        statement.includes('INSERT INTO support_checkout_resume_tokens') ||
        statement.includes('INSERT INTO support_checkout_intents') ||
        statement.includes('UPDATE support_campaign_user_limits')
      ) {
        return [{ affectedRows: 1 }, []];
      }
      throw new Error(`UNHANDLED_SUPPORT_CHECKOUT_SQL:${statement}`);
    }),
  };
  return connection;
}

beforeEach(() => {
  vi.stubEnv('AFDIAN_CREATOR_USER_ID', 'creator-user');
  vi.stubEnv('AFDIAN_API_TOKEN', 'api-token-for-test');
});

afterEach(() => vi.unstubAllEnvs());

describe('爱发电 v5 套餐结算意图', () => {
  it('绑定会员商品后普通账号可下单，已是会员则拒绝且不生成订单', async () => {
    const memberProducts = { ...products, [`${SUPPORT_PACKAGE_CATALOG_VERSION}/lifetime-member`]: { planId: PLAN_ID, skuId: 'c'.repeat(32) } };
    const request = {
      userId: 'user-1', skuId: 'lifetime-member', catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
      env: { ...env, SUPPORT_PACKAGES_AFDIAN_PRODUCTS: JSON.stringify(memberProducts) },
    };
    const connect = (member) => {
      const connection = connectionFor();
      const query = connection.query.getMockImplementation();
      connection.query.mockImplementation(async (sql, ...rest) =>
        String(sql).includes('FROM lifetime_memberships') ? [member ? [{ user_id: 'user-1' }] : []] : query(sql, ...rest));
      return connection;
    };
    const inserted = (connection) =>
      connection.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO support_checkout_intents'));
    const buyer = connect(false);
    const order = await createAfdianPackageCheckoutIntent({ ...request, db: { getConnection: async () => buyer } });
    expect(JSON.parse(new URL(order.url).searchParams.get('sku'))).toEqual([{ sku_id: 'c'.repeat(32), count: 1 }]);
    expect(inserted(buyer)).toBe(true);
    const member = connect(true);
    await expect(createAfdianPackageCheckoutIntent({ ...request, db: { getConnection: async () => member } }))
      .rejects.toMatchObject({ code: 'MEMBERSHIP_ALREADY_ACTIVE' });
    expect(inserted(member)).toBe(false);
  });

  it('取消活动订单仅清除自己的占位，重复请求仍成功且不再写入', async () => {
    const row = { id: CAMPAIGN_ID, campaign_sku_id: CAMPAIGN_SKU_ID, intent_status: 'issued', unused: 1 };
    const connection = connectionFor({ cancelRow: row });
    const request = { userId: 'user-1', intentId: row.id, db: { getConnection: async () => connection } };
    await expect(cancelAfdianCheckout(request)).resolves.toEqual({ status: 'cancelled' });
    const [cancel, release] = connection.query.mock.calls.filter(([sql]) => sql.startsWith('UPDATE'));
    expect(cancel[0]).toContain('SET i.intent_status = \'cancelled\'');
    expect(cancel[1]).toEqual([row.id, 'user-1']);
    expect(release[0]).toContain('AND active_intent_id = ?');
    expect(release[1]).toEqual([CAMPAIGN_SKU_ID, 'user-1', row.id]);
    row.intent_status = 'cancelled';
    connection.query.mockClear();
    await expect(cancelAfdianCheckout(request)).resolves.toEqual({ status: 'cancelled' });
    expect(connection.query.mock.calls.some(([sql]) => sql.startsWith('UPDATE'))).toBe(false);
  });

  it('其他账号无法取消订单，已核对的订单不能取消', async () => {
    const otherOwner = connectionFor();
    await expect(cancelAfdianCheckout({
      userId: 'user-1', intentId: CAMPAIGN_ID, db: { getConnection: async () => otherOwner },
    })).rejects.toMatchObject({ code: 'SUPPORT_INTENT_NOT_FOUND' });
    const paid = connectionFor({ cancelRow: { id: CAMPAIGN_ID, unused: 0 }, cancelUpdate: 0 });
    await expect(cancelAfdianCheckout({
      userId: 'user-1', intentId: CAMPAIGN_ID, db: { getConnection: async () => paid },
    })).rejects.toMatchObject({ code: 'SUPPORT_CHECKOUT_NO_LONGER_PENDING' });
    expect(paid.rollback).toHaveBeenCalledOnce();
    expect(paid.commit).not.toHaveBeenCalled();
  });

  it('复用已有同款订单并保留原随机码摘要，使用冻结的爱发电商品恢复付款', async () => {
    const existing = {
      id: '33333333-3333-4333-8333-333333333333',
      token_hash: 'f'.repeat(64),
      afdian_plan_id: 'e'.repeat(32),
      afdian_sku_id: 'd'.repeat(32),
    };
    const connection = connectionFor({ matching: existing, pending: Array(5).fill({ id: existing.id }) });
    const db = { getConnection: async () => connection };
    const checkout = await createAfdianPackageCheckoutIntent({
      userId: 'user-1',
      skuId: 'ai-6',
      catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
      db,
      env,
    });
    expect(checkout).toMatchObject({ intentId: existing.id, reused: true });
    await expect(resumeAfdianCheckout({ userId: 'user-1', intentId: existing.id, db, env })).resolves.toEqual({
      url: checkout.url,
    });
    const params = new URL(checkout.url).searchParams;
    expect(params.get('plan_id')).toBe(existing.afdian_plan_id);
    expect(JSON.parse(params.get('sku'))).toEqual([{ sku_id: existing.afdian_sku_id, count: 1 }]);
    const digest = createHash('sha256').update(params.get('custom_order_id')).digest('hex');
    const writes = connection.query.mock.calls.filter(([sql]) => /^INSERT|^UPDATE/.test(sql));
    expect(writes).toHaveLength(2);
    for (const [sql, values] of writes) {
      expect(sql).toContain('INSERT INTO support_checkout_resume_tokens');
      expect(values).toEqual([digest, existing.id]);
    }
  });

  it('已有五笔有效待支付订单时拒绝创建不同套餐', async () => {
    const connection = connectionFor({ pending: Array.from({ length: 5 }, (_, index) => ({ id: String(index) })) });
    await expect(
      createAfdianPackageCheckoutIntent({
        userId: 'user-1',
        skuId: 'ai-6',
        catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
        db: { getConnection: async () => connection },
        env,
      }),
    ).rejects.toMatchObject({ code: 'SUPPORT_CHECKOUT_PENDING_LIMIT', status: 409, limit: 5 });
    expect(connection.commit).not.toHaveBeenCalled();
    expect(connection.rollback).toHaveBeenCalledOnce();
  });

  it('常驻套餐生成精确金额和一次性随机码，只在数据库保存摘要与不可变权益快照', async () => {
    const connection = connectionFor();
    const result = await createAfdianPackageCheckoutIntent({
      userId: 'user-1',
      skuId: 'combo-10',
      catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
      db: { getConnection: vi.fn().mockResolvedValue(connection) },
      env,
    });
    const url = new URL(result.url);
    const token = url.searchParams.get('custom_order_id');
    expect(url.origin + url.pathname).toBe('https://ifdian.net/order/create');
    expectFixedCheckout(result.url, 'combo-10');
    expect(token).toMatch(/^[A-Za-z0-9_-]{32,128}$/);
    expect(result).toMatchObject({ expiresIn: 30 * 24 * 60 * 60, firstPurchaseCandidate: false });
    const insert = connection.query.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO support_checkout_intents'),
    );
    expect(insert[0].match(/\?/g)).toHaveLength(insert[1].length);
    expect(insert[1][1]).toMatch(/^[a-f0-9]{64}$/);
    expect(insert[1]).not.toContain(token);
    expect(insert[1].slice(-3, -1)).toEqual([PLAN_ID, products[`${SUPPORT_PACKAGE_CATALOG_VERSION}/combo-10`].skuId]);
    expect(insert?.[1]).toEqual(
      expect.arrayContaining([
        'user-1',
        'permanent',
        'combo-10',
        SUPPORT_PACKAGE_CATALOG_VERSION,
        '10.00',
        300_000,
        256,
        300_000,
        256,
        0,
      ]),
    );
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(connection.rollback).not.toHaveBeenCalled();
  });

  it.each([
    [6, 256],
    [18, 768],
    [50, 2_048],
    [100, 4_096],
  ])('空间 ¥%i 每次固定快照 %i MB，不核验或占用首购', async (amount, storageMb) => {
    for (const firstPurchaseUsed of [false, true]) {
      const connection = connectionFor({ firstPurchaseUsed });
      const result = await createAfdianPackageCheckoutIntent({
        userId: 'user-1',
        skuId: `storage-${amount}`,
        catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
        db: { getConnection: vi.fn().mockResolvedValue(connection) },
        env,
      });
      expectFixedCheckout(result.url, `storage-${amount}`);
      expect(result.firstPurchaseCandidate).toBe(false);
      const insert = connection.query.mock.calls.find(([sql]) =>
        String(sql).includes('INSERT INTO support_checkout_intents'),
      );
      expect(insert?.[1][6]).toBe(amount.toFixed(2));
      expect(insert?.[1]?.slice(7, 12)).toEqual([0, storageMb, 0, storageMb, 0]);
      expect(connection.query.mock.calls.some(([sql]) => String(sql).includes('support_first_purchase_claims'))).toBe(
        false,
      );
    }
  });

  it('活动期内生成独立 24 小时意图，直接快照最终权益且不携带首充倍率', async () => {
    const connection = connectionFor({ campaign: true });
    const catalogVersion = `campaign:${CAMPAIGN_ID}:v2`;
    const result = await createAfdianPackageCheckoutIntent({
      userId: 'user-1',
      skuId: CAMPAIGN_SKU_ID,
      catalogVersion,
      db: { getConnection: vi.fn().mockResolvedValue(connection) },
      env: { ...env, SUPPORT_CAMPAIGNS_ENABLED: 'true' },
      now: new Date('2026-08-25T00:00:00.000Z'),
    });
    expectFixedCheckout(result.url, CAMPAIGN_SKU_ID, catalogVersion);
    expect(result).toMatchObject({ expiresIn: 24 * 60 * 60, firstPurchaseCandidate: false });
    const insert = connection.query.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO support_checkout_intents'),
    );
    expect(insert?.[1]).toEqual(
      expect.arrayContaining([
        'campaign',
        'anniversary-combo',
        catalogVersion,
        '30.00',
        2_500_000,
        640,
        CAMPAIGN_ID,
        CAMPAIGN_SKU_ID,
        2,
        1,
        24 * 60 * 60,
      ]),
    );
    expect(
      connection.query.mock.calls.some(
        ([sql, params]) => String(sql).includes('active_until = DATE_ADD') && params[1] === 24 * 60 * 60,
      ),
    ).toBe(true);
  });

  it.each([
    ['ai-6', 6, 300_000, 0],
    ['ai-18', 18, 900_000, 0],
    ['ai-50', 50, 2_500_000, 0],
    ['ai-100', 100, 5_000_000, 0],
    ['combo-10', 10, 300_000, 256],
    ['combo-30', 30, 900_000, 768],
    ['combo-88', 88, 2_500_000, 2_048],
    ['combo-168', 168, 5_000_000, 4_096],
  ])('%s 价格不变，固定 AI 与组合权益不受历史首购影响', async (skuId, amount, aiTokens, storageMb) => {
    for (const firstPurchaseUsed of [false, true]) {
      const connection = connectionFor({ firstPurchaseUsed });
      const result = await createAfdianPackageCheckoutIntent({
        userId: 'user-1',
        skuId,
        catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
        db: { getConnection: vi.fn().mockResolvedValue(connection) },
        env,
      });

      expect(result.firstPurchaseCandidate).toBe(false);
      const insert = connection.query.mock.calls.find(([sql]) =>
        String(sql).includes('INSERT INTO support_checkout_intents'),
      );
      expect(insert?.[1][6]).toBe(amount.toFixed(2));
      expectFixedCheckout(result.url, skuId);
      expect(insert?.[1]?.slice(7, 12)).toEqual([aiTokens, storageMb, aiTokens, storageMb, 0]);
      expect(connection.query.mock.calls.some(([sql]) => String(sql).includes('support_first_purchase_claims'))).toBe(
        false,
      );
    }
  });

  it('没有固定商品绑定时不生成下单意图', async () => {
    const connection = connectionFor();
    await expect(
      createAfdianPackageCheckoutIntent({
        userId: 'user-1',
        skuId: 'storage-50',
        catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
        db: { getConnection: async () => connection },
        env: { ...env, SUPPORT_PACKAGES_AFDIAN_PRODUCTS: '{}' },
      }),
    ).rejects.toMatchObject({ code: 'SUPPORT_PACKAGE_PRODUCT_UNAVAILABLE' });
    expect(connection.query.mock.calls.some(([sql]) => sql.includes('INSERT INTO support_checkout_intents'))).toBe(
      false,
    );
    expect(connection.rollback).toHaveBeenCalledOnce();
  });

  it('结算目录关闭时在取数据库连接前失败关闭', async () => {
    const db = { getConnection: vi.fn() };
    await expect(
      createAfdianPackageCheckoutIntent({
        userId: 'user-1',
        skuId: 'ai-6',
        catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
        db,
        env: { SUPPORT_PACKAGES_CHECKOUT_ENABLED: 'true' },
      }),
    ).rejects.toMatchObject({ code: 'SUPPORT_PACKAGE_CHECKOUT_DISABLED' });
    expect(db.getConnection).not.toHaveBeenCalled();
  });

  it('缺少登录用户时在取数据库连接前拒绝创建意图', async () => {
    const db = { getConnection: vi.fn() };
    await expect(
      createAfdianPackageCheckoutIntent({
        userId: '   ',
        skuId: 'ai-6',
        catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
        db,
        env,
      }),
    ).rejects.toMatchObject({ code: 'SUPPORT_PACKAGE_AUTH_REQUIRED', status: 401 });
    expect(db.getConnection).not.toHaveBeenCalled();
  });
});
