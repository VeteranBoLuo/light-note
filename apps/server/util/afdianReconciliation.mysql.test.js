import { createHash, randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureAfdianSupportSchema } from './afdianSupportSchema.js';
import { ensureAfdianSupportPackageSchema } from './afdianSupportPackageSchema.js';
import { ensureAfdianSupportRewardSchema } from './afdianSupportRewardSchema.js';
import { getStoreOrderHistory } from './afdianSupportReadService.js';
import {
  hasRecentAfdianCheckout,
  ingestAfdianWebhookOrder,
  reconcileAfdianOrder,
  syncRecentAfdianOrders,
} from './afdianSupportService.js';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = 'afdian_' + randomUUID().replaceAll('-', '');
let admin, db;

describe.skipIf(!socketPath)('爱发电漏单恢复与并发核单', () => {
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[runtime]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(runtime.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    db = mysql.createPool({ socketPath, user: 'root', database: schema });
    await ensureAfdianSupportSchema({ db });
    await ensureAfdianSupportRewardSchema({ db });
    await ensureAfdianSupportPackageSchema({ db });
    await db.query('CREATE TABLE user_growth (user_id VARCHAR(64) PRIMARY KEY, storage_bonus_mb INT DEFAULT 0) ENGINE=InnoDB');
    await db.query(`CREATE TABLE points_log (id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id VARCHAR(64),
      delta INT, reason VARCHAR(32), ref VARCHAR(64), meta JSON, KEY (user_id,reason,ref)) ENGINE=InnoDB`);
  });

  afterAll(async () => {
    await db?.end();
    if (db) await admin.query(`DROP DATABASE ${schema}`);
    await admin?.end();
  });

  beforeEach(() => {
    vi.stubEnv('AFDIAN_CREATOR_USER_ID', 'fixture');
    vi.stubEnv('AFDIAN_API_TOKEN', 'fixture');
    vi.stubEnv('SUPPORT_PACKAGES_GRANT_ENABLED', 'true');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  async function checkout() {
    const userId = randomUUID();
    const intentId = randomUUID();
    const order = {
      out_trade_no: randomUUID(), user_id: 'payer', custom_order_id: randomUUID(),
      product_type: 1, plan_id: 'a'.repeat(32), sku_detail: [{ sku_id: 'b'.repeat(32), count: 1 }],
      total_amount: '100.00', status: 2, create_time: Math.floor(Date.now() / 1000),
    };
    await db.query(
      `INSERT INTO support_checkout_intents
        (id, user_id, token_hash, option_key, intent_type, sku_id, quoted_amount, base_storage_mb,
         quoted_storage_mb, afdian_plan_id, afdian_sku_id, expires_at, catalog_version)
       VALUES (?, ?, ?, 'package', 'permanent', 'storage-100', 100, 4096, 4096, ?, ?, NOW() + INTERVAL 30 DAY, 'support-packages-v5')`,
      [intentId, userId, createHash('sha256').update(order.custom_order_id).digest('hex'), order.plan_id, order.sku_detail[0].sku_id],
    );
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, json: async () => ({ ec: 200, data: { list: [order], total_page: 1 } }),
    })));
    return { userId, intentId, order };
  }

  async function verifyOnce(userId) {
    const history = await getStoreOrderHistory({ userId, db });
    expect(history.total).toBe(1);
    expect(history.pendingItems).toHaveLength(0);
    expect(history.items[0]).toMatchObject({ amount: '100.00', grantedStorageMb: 4096, rewardStatus: 'credited' });
    const [[balance]] = await db.query(
      `SELECT storage_bonus_mb, (SELECT COUNT(*) FROM points_log WHERE user_id = g.user_id) AS logs,
              (SELECT COUNT(*) FROM support_entitlement_grants WHERE user_id = g.user_id) AS grants
       FROM user_growth g WHERE user_id=?`, [userId],
    );
    expect(balance).toMatchObject({ storage_bonus_mb: 4096, logs: 1, grants: 1 });
  }

  it('只为近半小时未使用的爱发电意图加速，漏回调仍能恢复订单、容量和流水', async () => {
    const { userId, intentId } = await checkout();
    expect(await hasRecentAfdianCheckout(db)).toBe(true);
    for (const change of ["option_key='alipay'", "intent_status='cancelled'", 'create_time=NOW()-INTERVAL 30 MINUTE']) {
      await db.query(`UPDATE support_checkout_intents SET ${change} WHERE id=?`, [intentId]);
      expect(await hasRecentAfdianCheckout(db)).toBe(false);
      await db.query("UPDATE support_checkout_intents SET option_key='package',intent_status='issued',create_time=NOW() WHERE id=?", [intentId]);
    }
    await syncRecentAfdianOrders({ db });
    expect(await hasRecentAfdianCheckout(db)).toBe(false);
    await syncRecentAfdianOrders({ db });
    await verifyOnce(userId);
  });

  it('重复回调与主动查单并发时只发一次，按 API 身份归属', async () => {
    const { userId, order } = await checkout();
    const callback = { ...order, custom_order_id: randomUUID() };
    await ingestAfdianWebhookOrder(callback, { db });
    await Promise.all([syncRecentAfdianOrders({ db }), reconcileAfdianOrder(order.out_trade_no, { db })]);
    await ingestAfdianWebhookOrder(callback, { db });
    await reconcileAfdianOrder(order.out_trade_no, { db });
    await verifyOnce(userId);
  });

  it('翻过未付款页，暂停发放期间保留订单，恢复后再入账', async () => {
    const { userId, order } = await checkout();
    const pages = vi.fn(async (_url, request) => {
      const { page } = JSON.parse(JSON.parse(request.body).params);
      const list = page === 1 ? [{ ...order, out_trade_no: randomUUID(), status: 0 }] : [order];
      return { ok: true, json: async () => ({ ec: 200, data: { list, total_page: 2 } }) };
    });
    vi.stubGlobal('fetch', pages);
    vi.stubEnv('SUPPORT_PACKAGES_GRANT_ENABLED', 'false');
    await syncRecentAfdianOrders({ db });
    const history = await getStoreOrderHistory({ userId, db });
    expect(history.items[0]).toMatchObject({ rewardStatus: 'pending', grantedStorageMb: 0 });
    vi.stubEnv('SUPPORT_PACKAGES_GRANT_ENABLED', 'true');
    await syncRecentAfdianOrders({ db });
    expect(pages).toHaveBeenCalledTimes(4);
    await verifyOnce(userId);
  });
});
