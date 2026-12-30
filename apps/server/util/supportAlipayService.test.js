import { describe, expect, it, vi } from 'vitest';
import { SUPPORT_PACKAGE_CATALOG_VERSION } from '@lightnote/shared';
import { getSupportCatalog } from './afdianSupportPackageCatalog.js';
import { canOpenAlipayCheckout, getSupportAlipayConfig } from './supportAlipayConfig.js';
import {
  closeSupportAlipayTrade,
  createAlipayDonation,
  createSupportAlipayCheckout,
  receiveSupportAlipayNotification,
  resumeSupportAlipayCheckout,
} from './supportAlipayService.js';

const sandbox = {
  LIGHTNOTE_RUNTIME_ENV: 'local',
  LIGHTNOTE_LOCAL_TEST: '1',
  SUPPORT_ALIPAY_MODE: 'sandbox',
  SUPPORT_ALIPAY_APP_ID: '2026000000000001',
  SUPPORT_ALIPAY_SELLER_ID: '2088000000000001',
  SUPPORT_ALIPAY_PRIVATE_KEY_PATH: '/test/app-private.pem',
  SUPPORT_ALIPAY_PUBLIC_KEY_PATH: '/test/alipay-public.pem',
  SUPPORT_ALIPAY_SITE_ORIGIN: 'http://localhost:15173',
  SUPPORT_PACKAGES_GRANT_ENABLED: 'true',
};

describe('轻笺支付宝收款', () => {
  it('沙箱只能用于隔离本机，正式模式默认不开放收银入口', () => {
    expect(getSupportAlipayConfig({ ...sandbox, LIGHTNOTE_LOCAL_TEST: '0' })).toBeNull();
    expect(getSupportAlipayConfig(sandbox)).toMatchObject({ mode: 'sandbox', checkoutEnabled: true, notifyUrl: '' });
    const production = {
      ...sandbox,
      LIGHTNOTE_LOCAL_TEST: '0',
      LIGHTNOTE_RUNTIME_ENV: 'production',
      SUPPORT_ALIPAY_MODE: 'production',
      SUPPORT_ALIPAY_SITE_ORIGIN: 'https://boluo66.top',
    };
    expect(getSupportAlipayConfig(production)).toMatchObject({
      mode: 'production',
      checkoutEnabled: false,
      notifyUrl: 'https://boluo66.top/api/support/alipay/notify',
    });
  });

  it('正式全量关闭时只有指定账号能看见和签发收银链接', async () => {
    const env = {
      ...sandbox, LIGHTNOTE_RUNTIME_ENV: 'production', SUPPORT_ALIPAY_MODE: 'production',
      SUPPORT_ALIPAY_SITE_ORIGIN: 'https://boluo66.top', SUPPORT_ALIPAY_VERIFICATION_USER_ID: 'buyer',
    };
    const config = getSupportAlipayConfig(env);
    expect(canOpenAlipayCheckout(config, 'buyer')).toBe(true);
    const db = { query: vi.fn(), getConnection: vi.fn() };
    for (const userId of ['', 'someone-else']) {
      expect(canOpenAlipayCheckout(config, userId)).toBe(false);
      await expect(createSupportAlipayCheckout({ userId, db, env })).rejects.toMatchObject({ code: 'SUPPORT_ALIPAY_DISABLED' });
      await expect(resumeSupportAlipayCheckout({ userId, db, env })).rejects.toMatchObject({ code: 'SUPPORT_ALIPAY_DISABLED' });
    }
    expect(db.query).not.toHaveBeenCalled();
    expect(db.getConnection).not.toHaveBeenCalled();
  });

  it('关单冲突后只接受原商户订单的已关闭查单结果', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const original = 'LN_' + id.replaceAll('-', '');
    const order = { id, intent_status: 'issued', active: 1, environment: 'sandbox',
      app_id: sandbox.SUPPORT_ALIPAY_APP_ID, seller_id: sandbox.SUPPORT_ALIPAY_SELLER_ID };
    for (const outTradeNo of ['another-order', original]) {
      const db = { query: vi.fn().mockResolvedValueOnce([[order]]).mockResolvedValueOnce([{ affectedRows: 1 }]) };
      const exec = vi.fn().mockResolvedValueOnce({ code: '40004', sub_code: 'ACQ.TRADE_STATUS_ERROR' })
        .mockResolvedValueOnce({ code: '10000', trade_status: 'TRADE_CLOSED', out_trade_no: outTradeNo });
      const close = closeSupportAlipayTrade({ userId: 'owner', intentId: id, db, env: sandbox, getClient: () => ({ exec }) });
      if (outTradeNo === original) {
        await expect(close).resolves.toBeUndefined();
        expect(db.query).toHaveBeenCalledTimes(2);
      } else {
        await expect(close).rejects.toMatchObject({ code: 'SUPPORT_ALIPAY_TRADE_MISMATCH' });
        expect(db.query).toHaveBeenCalledTimes(1);
      }
      expect(exec.mock.calls.every((call) => call[2].validateSign)).toBe(true);
    }
  });

  it.each(['0.99', '50.01', '1.001', '1e1', null, {}, [1]])('拒绝无效赞助金额 %#', async (amount) => {
    const db = { getConnection: vi.fn() };
    await expect(createAlipayDonation({ userId: 'owner', amount, db, env: sandbox })).rejects.toMatchObject({
      code: 'SUPPORT_DONATION_AMOUNT_INVALID',
    });
    expect(db.getConnection).not.toHaveBeenCalled();
  });

  it('验收账号限制同样适用于赞助', async () => {
    const env = { ...sandbox, LIGHTNOTE_RUNTIME_ENV: 'production', SUPPORT_ALIPAY_MODE: 'production',
      SUPPORT_ALIPAY_SITE_ORIGIN: 'https://boluo66.top', SUPPORT_ALIPAY_VERIFICATION_USER_ID: 'reviewer' };
    const db = { getConnection: vi.fn() };
    await expect(createAlipayDonation({ userId: 'other', amount: 1, db, env })).rejects.toMatchObject({
      code: 'SUPPORT_ALIPAY_DISABLED',
    });
    expect(db.getConnection).not.toHaveBeenCalled();
  });

  it('支付宝全量开放后普通账号可为会员下单，已是会员则拒绝', async () => {
    const env = { ...sandbox, LIGHTNOTE_RUNTIME_ENV: 'production', SUPPORT_ALIPAY_MODE: 'production',
      SUPPORT_ALIPAY_SITE_ORIGIN: 'https://boluo66.top', SUPPORT_ALIPAY_PRODUCTION_ENABLED: 'true' };
    const request = { skuId: 'lifetime-member', catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION, env };
    const reachedOrder = new Error('REACHED_ORDER');
    const buyer = { query: vi.fn().mockResolvedValue([[]]), getConnection: vi.fn().mockRejectedValue(reachedOrder) };
    await expect(createSupportAlipayCheckout({ ...request, userId: 'anyone', db: buyer, getClient: () => ({}) }))
      .rejects.toBe(reachedOrder);
    const member = { query: vi.fn().mockResolvedValue([[{ user_id: 'member' }]]), getConnection: vi.fn() };
    await expect(createSupportAlipayCheckout({ ...request, userId: 'member', db: member })).rejects.toMatchObject({
      code: 'MEMBERSHIP_ALREADY_ACTIVE',
    });
    expect(member.getConnection).not.toHaveBeenCalled();
  });

  it('拒绝超出首版单笔额度的套餐，无需创建订单', async () => {
    const db = { getConnection: vi.fn() };
    await expect(
      createSupportAlipayCheckout({
        userId: 'owner',
        catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION,
        skuId: 'ai-100',
        db,
        env: sandbox,
      }),
    ).rejects.toMatchObject({ code: 'SUPPORT_ALIPAY_SKU_UNAVAILABLE' });
    expect(db.getConnection).not.toHaveBeenCalled();
  });

  it('手机端与桌面端共享常驻商品限额，未登录不开放手机支付', async () => {
    const env = { ...sandbox, SUPPORT_PACKAGES_CATALOG_ENABLED: 'true' };
    const catalog = await getSupportCatalog({ userId: 'buyer', authenticated: true, env });
    expect(catalog.alipayWapAvailable).toBe(true);
    expect(catalog.donationAlipayAvailable).toBe(true);
    expect(catalog.packages.filter(p => p.alipayPcAvailable).map(p => p.skuId).sort()).toEqual([
      'ai-18', 'ai-50', 'ai-6', 'combo-10', 'combo-30', 'storage-18', 'storage-50', 'storage-6',
    ]);
    expect((await getSupportCatalog({ env })).alipayWapAvailable).toBe(false);
    const disabled = await getSupportCatalog({ userId: 'buyer', authenticated: true,
      env: { ...env, SUPPORT_ALIPAY_WAP_ENABLED: 'false' } });
    expect(disabled.alipayWapAvailable).toBe(false);
    expect(disabled.packages).toEqual(catalog.packages);
  });

  it.each(['lifetime-member', 'ai-6', 'donation'])('移动端复用原支付意图和服务端报价 %s', async (sku) => {
    const id = '11111111-1111-4111-8111-111111111111';
    const amount = sku === 'donation' ? 2.35 : sku === 'ai-6' ? 6 : 49.9;
    const env = { ...sandbox, LIGHTNOTE_RUNTIME_ENV: 'production', SUPPORT_ALIPAY_MODE: 'production',
      SUPPORT_ALIPAY_SITE_ORIGIN: 'https://boluo66.top', SUPPORT_ALIPAY_VERIFICATION_USER_ID: 'buyer',
      SUPPORT_ALIPAY_WAP_ENABLED: 'true' };
    const order = { id, environment: 'production', app_id: env.SUPPORT_ALIPAY_APP_ID,
      seller_id: env.SUPPORT_ALIPAY_SELLER_ID, sku_id: sku === 'donation' ? null : sku,
      intent_type: sku === 'donation' ? 'donation' : 'permanent', quoted_amount: amount,
      expires_at: new Date(Date.now() + 60000), intent_status: 'issued', active: 1 };
    const connection = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM support_alipay_checkouts')) return [[order]];
        if (sql.includes('FROM user')) return [[{ id: 'buyer' }]];
        if (sql.includes('SELECT i.id FROM support_checkout_intents')) return [[{ id }]];
        throw new Error('Unexpected write');
      }),
      beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn(),
    };
    const db = { getConnection: async () => connection,
      query: vi.fn(async (sql) => [sql.includes('lifetime_memberships') ? [] : [order]]) };
    const pageExecute = vi.fn().mockReturnValue('signed');
    const options = { userId: 'buyer', env, alipayMode: 'wap', db, getClient: () => ({ pageExecute }) };
    const result = sku === 'donation' ? await createAlipayDonation({ ...options, amount })
      : await createSupportAlipayCheckout({ ...options, skuId: sku, catalogVersion: SUPPORT_PACKAGE_CATALOG_VERSION });
    expect(result).toMatchObject({ intentId: id, reused: true, paymentProvider: 'alipay' });
    await resumeSupportAlipayCheckout({ ...options, intentId: id });
    expect(pageExecute).toHaveBeenCalledTimes(2);
    const target = 'https://boluo66.top/store?paymentOrder=' + id;
    for (const [method, verb, request] of pageExecute.mock.calls) {
      expect([method, verb]).toEqual(['alipay.trade.wap.pay', 'GET']);
      expect(request).toMatchObject({
        returnUrl: target, notifyUrl: 'https://boluo66.top/api/support/alipay/notify',
        bizContent: { quit_url: target, product_code: 'QUICK_WAP_WAY',
          out_trade_no: 'LN_' + id.replaceAll('-', ''), total_amount: amount.toFixed(2) },
      });
      expect(request.bizContent).not.toHaveProperty('qr_pay_mode');
    }
    order.intent_status = 'cancelled';
    await expect(resumeSupportAlipayCheckout({ ...options, intentId: id }))
      .rejects.toMatchObject({ code: 'SUPPORT_CHECKOUT_NO_LONGER_PENDING' });
  });

  it.each(['wap', 'other', null])('未开放或非法模式不可创建或续付 %s', async (alipayMode) => {
    const db = { query: vi.fn(), getConnection: vi.fn() };
    const env = { ...sandbox, LIGHTNOTE_RUNTIME_ENV: 'production', SUPPORT_ALIPAY_MODE: 'production',
      SUPPORT_ALIPAY_SITE_ORIGIN: 'https://boluo66.top', SUPPORT_ALIPAY_PRODUCTION_ENABLED: 'true' };
    const request = { userId: 'buyer', db, env, alipayMode };
    const code = alipayMode === 'wap' ? 'SUPPORT_ALIPAY_DISABLED' : 'SUPPORT_ALIPAY_MODE_INVALID';
    for (const call of [createSupportAlipayCheckout, createAlipayDonation, resumeSupportAlipayCheckout])
      await expect(call(request)).rejects.toMatchObject({ code });
    expect(db.query).not.toHaveBeenCalled();
    expect(db.getConnection).not.toHaveBeenCalled();
  });

  it('恢复原订单时签发无浏览器回跳的前置二维码', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const env = {
      ...sandbox,
      LIGHTNOTE_RUNTIME_ENV: 'production',
      SUPPORT_ALIPAY_MODE: 'production',
      SUPPORT_ALIPAY_SITE_ORIGIN: 'https://boluo66.top',
      SUPPORT_ALIPAY_PRODUCTION_ENABLED: 'true',
    };
    const db = {
      query: vi.fn().mockResolvedValue([
        [
          {
            id,
            environment: 'production',
            app_id: env.SUPPORT_ALIPAY_APP_ID,
            seller_id: env.SUPPORT_ALIPAY_SELLER_ID,
            sku_id: 'ai-6',
            quoted_amount: '6.00',
            expires_at: new Date('2026-12-07T09:00:00Z'),
            intent_status: 'issued',
            active: 1,
          },
        ],
      ]),
    };
    const pageExecute = vi.fn().mockReturnValue('signed-qr');
    const order = await resumeSupportAlipayCheckout({
      userId: 'owner',
      intentId: id,
      db,
      env,
      getClient: () => ({ pageExecute }),
    });
    expect(db.query.mock.calls[0][1]).toEqual([id, 'owner']);
    expect(order).toEqual({ url: 'signed-qr', paymentProvider: 'alipay' });
    expect(pageExecute).toHaveBeenCalledWith('alipay.trade.page.pay', 'GET', {
      notifyUrl: 'https://boluo66.top/api/support/alipay/notify',
      bizContent: expect.objectContaining({
        out_trade_no: 'LN_11111111111141118111111111111111',
        total_amount: '6.00',
        qr_pay_mode: '4',
        qrcode_width: 200,
      }),
    });
  });

  it('拒绝验签失败和其他商户的通知，无需读取订单', async () => {
    const db = { query: vi.fn() };
    const body = {
      app_id: sandbox.SUPPORT_ALIPAY_APP_ID,
      seller_id: sandbox.SUPPORT_ALIPAY_SELLER_ID,
      sign_type: 'RSA2',
    };
    for (const [request, signatureValid] of [
      [body, false],
      [{ ...body, seller_id: '2088000000000002' }, true],
    ]) {
      await expect(
        receiveSupportAlipayNotification({
          body: request,
          db,
          env: sandbox,
          getClient: () => ({ checkNotifySignV2: () => signatureValid }),
        }),
      ).rejects.toMatchObject({ code: 'SUPPORT_ALIPAY_NOTIFY_INVALID' });
    }
    expect(db.query).not.toHaveBeenCalled();
  });
});
