import { describe, expect, it, vi } from 'vitest';
import { SUPPORT_PACKAGE_CATALOG_VERSION } from '@lightnote/shared';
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
