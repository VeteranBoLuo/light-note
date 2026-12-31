import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../db/index.js', () => ({ default: {} }));
import { createKnowledgeManorService } from './knowledgeManorService.js';
import { knowledgeManorSchemaReady, migrateKnowledgeManorSchema } from './knowledgeManorSchema.js';
import { migrateKnowledgeManorAdminSchema } from './knowledgeManorAdminSchema.js';
import { lockLeaderboardFacts } from '../leaderboardSettlementLock.js';
import { readLeaderboardScores } from './leaderboardRead.js';
import { localSqlStatements } from '../localSqlStatements.js';
import { runManorV8 } from '../../scripts/manorV8Transaction.js';
import { MANOR_VERSION, manorModel as M, MANOR_SPECIES as F } from '@lightnote/shared/manor';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = `manor_${randomUUID().replaceAll('-', '')}`;
describe.skipIf(!socketPath)('庄园真实积分与存档原子结算（隔离 MySQL）', () => {
  let admin, db, created = false, clock, failReceipt, facts, service, accountCalendar, roll, manorThreadId, memberActive;
  const input = (revision, action, args = [], requestId = randomUUID()) => ({ revision, action, args, requestId, version: MANOR_VERSION });
  const rows = async table => (await db.query(`SELECT * FROM ${table} ORDER BY user_id`))[0];
  const context = async (conn, owner, now) => {
    const [[row]] = await conn.query('SELECT points FROM user_growth WHERE user_id=?', [owner]);
    return { now, points: Number(row?.points || 0), calendar: accountCalendar, dailyDone: facts, quests: [], memberActive };
  };
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Disposable socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[runtime]] = await admin.query('SELECT @@global.skip_networking AS isolated');
    if (Number(runtime.isolated) !== 1) throw new Error('Isolated MySQL required');
    await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    db = mysql.createPool({ socketPath, user: 'root', database: schema, connectionLimit: 8 });
    await db.query('CREATE TABLE user_growth (user_id VARCHAR(64) PRIMARY KEY, points INT NOT NULL DEFAULT 0) ENGINE=InnoDB');
    await db.query(`CREATE TABLE points_log (id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id VARCHAR(64), delta INT,
      reason VARCHAR(32), ref VARCHAR(64), policy_version VARCHAR(32), meta JSON, create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
      KEY owner_reason_ref(user_id,reason,ref)) ENGINE=InnoDB`);
    await migrateKnowledgeManorSchema(db);
    await migrateKnowledgeManorSchema(db);
    await migrateKnowledgeManorAdminSchema(db);
    await migrateKnowledgeManorAdminSchema(db);
    const migration = await readFile(new URL('../../migrations/20261116_points_leaderboard_freeze_lock.sql', import.meta.url), 'utf8');
    for (const statement of localSqlStatements(migration)) await db.query(statement);
  });
  afterAll(async () => {
    await db?.end();
    try { if (created) await admin.query(`DROP DATABASE ${schema}`); }
    finally { await admin?.end(); }
  });
  beforeEach(async () => {
    for (const table of ['knowledge_manor_operations', 'knowledge_manors', 'points_log', 'user_growth']) await db.query(`DELETE FROM ${table}`);
    await db.query("INSERT INTO user_growth VALUES ('owner',60),('other',60)");
    clock = new Date('2026-10-24T02:00:00Z'); facts = [false, false, false]; failReceipt = false; roll = 0;
    memberActive = false;
    accountCalendar = { dayKey:'20261024',weekKey:'202643',utcOffsetMinutes:480 };
    const wrapped = { query: db.query.bind(db), getConnection: async () => {
      const conn = await db.getConnection();
      manorThreadId = conn.threadId;
      return {
        beginTransaction: () => conn.beginTransaction(), commit: () => conn.commit(), rollback: () => conn.rollback(), release: () => conn.release(),
        query: (sql, params) => {
          if (failReceipt && String(sql).startsWith('INSERT INTO knowledge_manor_operations')) throw new Error('fixture receipt failure');
          return conn.query(sql, params);
        },
      };
    } };
    service = createKnowledgeManorService({ db: wrapped, context, rng: () => roll, now: () => clock });
  });
  const adopt = async (owner = 'owner') => service.execute(owner, input(0, 'adopt'));

  it('显式结构安装可重入；读取未开通庄园不创建账号、存档或发放资产', async () => {
    expect(await knowledgeManorSchemaReady(db)).toBe(true);
    const before = await rows('user_growth');
    const s = await service.get('owner');
    expect(s).toMatchObject({ revision: 0, state: { wallet: 60, lifetimeIncome: 0, adopted: false, seeds: {} } });
    expect(await rows('knowledge_manors')).toEqual([]);
    expect(await rows('points_log')).toEqual([]);
    expect(await rows('user_growth')).toEqual(before);
  });
  it('购买与主站积分同余额，存档不另存可漂移的钱包', async () => {
    await adopt();
    const result = await service.execute('owner', input(1, 'buySeed', ['radish', 1]));
    expect(result.state.wallet).toBe(58);
    expect(result.state.seeds.radish).toBe(4);
    expect((await rows('user_growth')).find(r => r.user_id === 'owner').points).toBe(58);
    const stored = (await rows('knowledge_manors'))[0].state_json;
    expect((typeof stored === 'string' ? JSON.parse(stored) : stored).wallet).toBeUndefined();
    expect((await rows('points_log'))[0]).toMatchObject({ delta: -2, reason: 'manor_cost', policy_version: MANOR_VERSION });
  });
  it('结构门禁拒绝不支持回滚的存储引擎', async () => {
    try {
      await db.query('ALTER TABLE knowledge_manor_operations ENGINE=MyISAM');
      expect(await knowledgeManorSchemaReady(db)).toBe(false);
    } finally { await db.query('ALTER TABLE knowledge_manor_operations ENGINE=InnoDB'); }
    expect(await knowledgeManorSchemaReady(db)).toBe(true);
  });
  it('同一请求重试只扣一次，并返回原操作结果和最新主站余额', async () => {
    await adopt();
    const request = input(1, 'buySeed', ['radish', 2]);
    await service.execute('owner', request);
    await db.query("UPDATE user_growth SET points=points+10 WHERE user_id='owner'");
    const retry = await service.execute('owner', request);
    expect(retry).toMatchObject({ revision: 2, replayed: true, result: true, state: { wallet: 66, seeds: { radish: 5 } } });
    expect(await rows('points_log')).toHaveLength(1);
  });
  it('同账号并发购买的旧版本只有一个成功，不会透支或覆盖库存', async () => {
    await adopt();
    const results = await Promise.allSettled([service.execute('owner', input(1, 'buySeed', ['radish', 10])), service.execute('owner', input(1, 'buySeed', ['radish', 10]))]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find(r => r.status === 'rejected').reason.code).toBe('MANOR_REVISION_CONFLICT');
    expect((await service.get('owner')).state).toMatchObject({ wallet: 40, seeds: { radish: 13 } });
  });
  it.each([
    {name:'麻雀种子',action:'pickBirdSeed',args:[],prepare:s=>M.deliverBirdSeed(s),check:s=>expect(s.seeds.radish).toBe(4)},
    {name:'兔子肥料',action:'pickPoop',args:[],prepare:()=>{},check:s=>expect(s.fertilizers.rabbit).toBe(1)},
    {name:'播种',action:'plant',args:[0,'radish'],prepare:()=>{},check:s=>{expect(s.seeds.radish).toBe(2);expect(s.plots[0].crop).toBe('radish');}},
    {name:'采摘',action:'harvest',args:[[0]],prepare:s=>{M.plant(s,0,'radish');M.water(s,[0]);s.plots[0].next=s.now-1;},check:s=>expect(s.crops.radish).toBe(1)},
    {name:'施肥',action:'fertilize',args:[0,'rabbit'],prepare:s=>{s.seeds.carrot=1;expect(M.plant(s,0,'carrot')).toBe(true);M.water(s,[0]);s.fertilizers.rabbit=1;},check:s=>{expect(s.fertilizers.rabbit).toBe(0);expect(s.plots[0].accel).toBe(0.5);}},
    {name:'批量施肥',action:'fertilize',args:[0,'eco',9],prepare:s=>{s.seeds.carrot=1;expect(M.plant(s,0,'carrot')).toBe(true);M.water(s,[0]);s.fertilizers.eco=9;},check:s=>{expect(s.fertilizers.eco).toBe(3);expect(s.plots[0].accel).toBe(6);}},
    {name:'养鱼收肥',action:'collect',args:[],prepare:s=>{M.addFish(s,'clown');M.place(s,1,0,F);s.fishSlots[0].started-=M.RULES.productionHours;},check:s=>expect(s.fertilizers[F.clown.fertilizer]).toBe(1)},
  ])('多端同时$name只结算一次；旧意图拒绝、原收据重放、重新点击均不重复发放',async({action,args,prepare,check})=>{
    const initial=await adopt(),state=structuredClone(initial.state);state.guide=null;state.xp=M.RULES.levels[7];
    prepare(state);delete state.wallet;
    await db.query("UPDATE knowledge_manors SET state_json=? WHERE user_id='owner'",[JSON.stringify(state)]);
    const requests=[input(1,action,args),input(1,action,args)];
    const results=await Promise.allSettled(requests.map(r=>service.execute('owner',r)));
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect(results.find(r=>r.status==='rejected').reason).toMatchObject({code:'MANOR_REVISION_CONFLICT'});
    const winner=results.findIndex(r=>r.status==='fulfilled'),after=(await service.get('owner')).state;
    check(after);
    expect(await service.execute('owner',requests[winner])).toMatchObject({replayed:true,state:after});
    expect((await service.execute('owner',input(2,action,args))).state).toEqual(after);
    expect(await rows('points_log')).toEqual([]);
  });
  it('请求号不能换商品或伪造账号；不同账号同号不互相干扰', async () => {
    const request = input(0, 'adopt');
    await service.execute('owner', request);
    await expect(service.execute('owner', { ...request, action: 'buyBait', args: [1] })).rejects.toMatchObject({ code: 'MANOR_REQUEST_CONFLICT' });
    await expect(service.execute('owner', { ...input(1, 'buyBait', [1]), userId: 'other' })).rejects.toMatchObject({ code: 'MANOR_COMMAND_INVALID' });
    expect((await service.execute('other', request)).replayed).toBe(false);
    expect(await rows('knowledge_manors')).toHaveLength(2);
  });
  it('收据写入失败会回滚积分、库存、流水和版本；重试可成功', async () => {
    await adopt();
    const before = await service.get('owner');
    const request = input(1, 'buySeed', ['radish', 1]);
    failReceipt = true;
    await expect(service.execute('owner', request)).rejects.toThrow('fixture receipt failure');
    expect(await service.get('owner')).toEqual(before);
    expect(await rows('points_log')).toEqual([]);
    failReceipt = false;
    expect((await service.execute('owner', request)).state.wallet).toBe(58);
  });
  it('旧存档从本人全部庄园出售流水恢复累计收入，过滤其他来源和支出，读取不写存档', async () => {
    await adopt();
    await db.query("UPDATE knowledge_manors SET state_json=JSON_REMOVE(state_json,'$.lifetimeIncome') WHERE user_id='owner'");
    const before = await rows('knowledge_manors');
    const sales = Array.from({ length: 65 }, (_, i) => ['owner', 3, 'manor_sale', String(i)]);
    await db.query('INSERT INTO points_log (user_id,delta,reason,ref) VALUES ?', [[
      ...sales, ['owner', -20, 'manor_cost', 'cost'], ['owner', 4, 'checkin', 'day'],
      ['other', 99, 'manor_sale', 'other'],
    ]]);
    expect((await service.get('owner')).state.lifetimeIncome).toBe(195);
    expect(await rows('knowledge_manors')).toEqual(before);
    const purchase = await service.execute('owner', input(1, 'buySeed', ['radish', 1]));
    expect(purchase.state.lifetimeIncome).toBe(195);
    const stored = (await rows('knowledge_manors'))[0].state_json;
    expect((typeof stored === 'string' ? JSON.parse(stored) : stored).lifetimeIncome).toBe(195);
  });
  it('收获与出售沿用真实周期，重复出售不再次发放积分', async () => {
    await adopt();
    await service.execute('owner', input(1, 'plant', [0, 'radish']));
    await service.execute('owner', input(2, 'water', [[0]]));
    clock = new Date('2026-10-24T06:00:00Z');
    await service.execute('owner', input(3, 'harvest', [[0]]));
    const sale = input(4, 'sellAllCrops');
    const sold = await service.execute('owner', sale);
    expect(sold.state).toMatchObject({ wallet: 63, lifetimeIncome: 3 });
    expect((await service.execute('owner', sale)).state).toMatchObject({ wallet: 63, lifetimeIncome: 3 });
    expect((await rows('points_log')).filter(r => r.reason === 'manor_sale')).toHaveLength(1);
    expect((await service.execute('owner', input(5, 'sellAllCrops'))).state.wallet).toBe(63);
  });

  it('有效收获的操作记录和周榜冻结使用同一个事务锁', async () => {
    await adopt();
    await service.execute('owner', input(1, 'plant', [0, 'radish']));
    await service.execute('owner', input(2, 'water', [[0]]));
    clock = new Date('2026-10-24T06:00:00Z');
    const settlement = await db.getConnection();
    let collecting;
    vi.stubEnv('POINTS_LEADERBOARD_OPEN_WEEK', '2026-10-19');
    try {
      await settlement.beginTransaction();
      await lockLeaderboardFacts(settlement, { forSettlement: true });
      collecting = service.execute('owner', input(3, 'harvest', [[0]]));
      await expect.poll(async () => {
        const [[trx]] = await admin.query(
          'SELECT trx_state AS state FROM information_schema.INNODB_TRX WHERE trx_mysql_thread_id = ?',
          [manorThreadId],
        );
        return trx?.state;
      }, { timeout: 2_000, interval: 150 }).toBe('LOCK WAIT');
      expect((await rows('knowledge_manor_operations')).filter((row) => row.action === 'harvest')).toHaveLength(0);

      await settlement.commit();
      expect((await collecting).result).toHaveLength(1);
      const receipts = (await rows('knowledge_manor_operations')).filter((row) => row.action === 'harvest');
      expect(receipts).toHaveLength(1);
      expect(receipts[0].effectful).toBe(1);
    } finally {
      await settlement.rollback();
      settlement.release();
      vi.unstubAllEnvs();
      await collecting;
    }
  });

  it('免费钓获的首销随积分流水原子记录，重放和赎回后再卖只保留一次榜分', async () => {
    await adopt();
    const started = await service.execute('owner', input(1, 'beginCast', ['bait']));
    expect(started.result).toBe('free');
    await service.execute('owner', input(2, 'readAtlasEntry', ['fish', 'clown']));
    clock = new Date(started.state.castRound.opensAt + 100);
    const caught = await service.execute('owner', input(3, 'resolveCast', [started.state.castId]));
    const fishId = caught.result.fish.id;
    await service.execute('owner', input(4, 'place', [fishId, 0]));
    await service.execute('owner', input(5, 'unplace', [fishId]));

    const sale = input(6, 'sell', [fishId]);
    failReceipt = true;
    await expect(service.execute('owner', sale)).rejects.toThrow('fixture receipt failure');
    expect((await service.get('owner')).state.fish[0].id).toBe(fishId);
    expect(await rows('points_log')).toEqual([]);
    failReceipt = false;
    const [sold, replay] = await Promise.all([service.execute('owner', sale), service.execute('owner', sale)]);
    expect([sold.replayed, replay.replayed].sort()).toEqual([false, true]);
    expect(sold.state.wallet).toBe(62);
    const { id, buybackPoints } = sold.state.buybacks[0];
    await service.execute('owner', input(7, 'buyback', [id, buybackPoints]));
    // A receipt from before the action column was populated still identifies the repurchased fish.
    await db.query("UPDATE knowledge_manor_operations SET action = NULL WHERE user_id = 'owner' AND action = 'buyback'");
    expect((await service.execute('owner', input(8, 'sell', [fishId]))).state.wallet).toBe(61);

    const [sales] = await db.query("SELECT delta, meta FROM points_log WHERE reason = 'manor_sale' ORDER BY id");
    expect(sales.map(row => row.delta)).toEqual([2, 2]);
    const facts = sales.map(row => typeof row.meta === 'string' ? JSON.parse(row.meta) : row.meta);
    expect(facts.map(meta => meta.manorFreeCastFirstSale)).toEqual([true, undefined]);
  });

  it('会员五竿都能出售换积分，混合批量出售时仅前三竿计榜分', async () => {
    memberActive = true;
    let snapshot = await adopt();
    const saved = { ...snapshot.state, firstCastDone: true };
    delete saved.wallet;
    await db.query('UPDATE knowledge_manors SET state_json=? WHERE user_id=?', [JSON.stringify(saved), 'owner']);
    const prices = [];
    for (const source of ['free', 'free', 'free', 'member_free', 'member_free']) {
      snapshot = await service.execute('owner', input(snapshot.revision, 'beginCast', ['bait']));
      expect(snapshot.result).toBe(source);
      clock = new Date(snapshot.state.castRound.opensAt + 100);
      snapshot = await service.execute('owner', input(snapshot.revision, 'resolveCast', [snapshot.state.castId]));
      prices.push(M.sellPrice(snapshot.result.fish.kind, F));
    }
    const sold = await service.execute('owner', input(snapshot.revision, 'sellAllWaitingFish'));
    expect(sold.state.wallet - 60).toBe(prices.reduce((sum, price) => sum + price, 0));
    const { scores } = await readLeaderboardScores('total', null, db);
    expect(scores.find((score) => score.userId === 'owner')?.score).toBe(prices.slice(0, 3).reduce((sum, price) => sum + price, 0));
  });

  it('鱼饵钓获、鱼苗袋购入和缺少钓获收据的水族仍可原价出售', async () => {
    const initial = await adopt();
    const inventory = { ...initial.state, firstCastDone: true, freeUsed: M.RULES.dailyFree };
    const unknownFish = M.addFish(inventory, 'clown');
    delete inventory.wallet;
    await db.query("UPDATE knowledge_manors SET state_json=? WHERE user_id='owner'", [JSON.stringify(inventory)]);

    await service.execute('owner', input(1, 'buyBait', [1]));
    const started = await service.execute('owner', input(2, 'beginCast', ['bait']));
    expect(started.result).toBe('bait');
    clock = new Date(started.state.castRound.opensAt + 100);
    const caught = await service.execute('owner', input(3, 'resolveCast', [started.state.castId]));
    const fry = await service.execute('owner', input(4, 'buyFry'));
    const fish = [unknownFish, caught.result.fish, fry.result.fish];
    for (const [i, item] of fish.entries()) {
      const sold = await service.execute('owner', input(i + 5, 'sell', [item.id]));
      expect(sold.result).toBe(M.sellPrice(item.kind, F));
    }
    const [sales] = await db.query("SELECT meta FROM points_log WHERE reason = 'manor_sale' ORDER BY id");
    expect(sales).toHaveLength(fish.length);
    expect(sales.map(row => (typeof row.meta === 'string' ? JSON.parse(row.meta) : row.meta).manorFreeCastFirstSale))
      .toEqual([undefined, undefined, undefined]);
  });

  it('批量出售的整笔到账与首销榜分小计一起提交，榜分覆盖赎回柜之外的个体', async () => {
    await adopt();
    const started = await service.execute('owner', input(1, 'beginCast', ['bait']));
    expect(started.result).toBe('free');
    clock = new Date(started.state.castRound.opensAt + 100);
    const caught = await service.execute('owner', input(2, 'resolveCast', [started.state.castId]));
    const fish = caught.result.fish;
    await service.execute('owner', input(3, 'place', [fish.id, 0]));
    await service.execute('owner', input(4, 'unplace', [fish.id]));
    const fry = await service.execute('owner', input(5, 'buyFry'));
    const inventory = { ...fry.state };
    for (let n = 0; n < M.RULES.buybackLimit; n++) M.addFish(inventory, 'blue');
    delete inventory.wallet;
    await db.query("UPDATE knowledge_manors SET state_json=? WHERE user_id='owner'", [JSON.stringify(inventory)]);
    const total = inventory.fish.reduce((sum, f) => sum + M.sellPrice(f.kind, F), 0);
    const sale = input(6, 'sellAllWaitingFish');

    failReceipt = true;
    await expect(service.execute('owner', sale)).rejects.toThrow('fixture receipt failure');
    expect((await service.get('owner')).state).toMatchObject({ wallet: fry.state.wallet, fish: inventory.fish });
    expect((await rows('points_log')).map(row => row.reason)).toEqual(['manor_cost']);
    failReceipt = false;

    const [settled, retry] = await Promise.all([service.execute('owner', sale), service.execute('owner', sale)]);
    expect([settled.replayed, retry.replayed].sort()).toEqual([false, true]);
    expect(settled.result).toEqual({ sold: inventory.fish.length, points: total });
    expect(retry.result).toEqual(settled.result);
    expect(settled.state).toMatchObject({ fish: [], wallet: fry.state.wallet + total });
    expect(settled.state.buybacks).toHaveLength(M.RULES.buybackLimit);
    expect(settled.state.buybacks.map(entry => entry.fish.id)).not.toContain(fish.id);
    const [sales] = await db.query("SELECT delta, meta FROM points_log WHERE reason = 'manor_sale'");
    expect(sales).toHaveLength(1);
    expect(sales[0].delta).toBe(total);
    const meta = typeof sales[0].meta === 'string' ? JSON.parse(sales[0].meta) : sales[0].meta;
    expect(meta).toMatchObject({ manorAction: 'sellAllWaitingFish', manorFreeCastFirstSalePoints: M.sellPrice(fish.kind, F) });
  });

  it('抛竿状态刷新可恢复，结果仅由服务端随机；重试不重抽或重复消耗次数', async () => {
    await adopt();
    const cast = input(1, 'beginCast', ['bait']);
    const started = await service.execute('owner', cast);
    const refreshed = await service.get('owner');
    expect(refreshed.state.castId).toBe(started.state.castId);
    expect(refreshed.state.castDraw).toBeUndefined();
    expect(started.state.castDraw).toBeUndefined();
    expect(refreshed.state.fish).toEqual([]);
    await expect(service.execute('owner', input(2, 'resolveCast', [started.state.castId]))).rejects.toMatchObject({ code: 'MANOR_COMMAND_INVALID' });
    expect((await service.execute('owner', cast)).state.freeUsed).toBe(1);
    clock = new Date(started.state.castRound.opensAt + 100);
    const resolve = input(2, 'resolveCast', [started.state.castId]);
    const result = await service.execute('owner', resolve);
    expect(result.result.fish.kind).toBe('clown');
    const replay = await service.execute('owner', resolve);
    expect(replay.result).toEqual(result.result);
    expect(replay.state.fish).toHaveLength(1);
  });
  it('传说鱼每轮只结算一次，旧请求重放不跳轮，末轮超时不发奖', async () => {
    const { state } = await adopt();
    delete state.wallet;
    state.firstCastDone = true;
    state.emptyCastStreak = M.RULES.pityCasts - 1;
    await db.query("UPDATE knowledge_manors SET state_json=? WHERE user_id='owner'", [JSON.stringify(state)]);
    roll = .999;
    let current = await service.execute('owner', input(1, 'beginCast', ['bait']));
    expect(current.state.castRound).toMatchObject({ quality: '传说', count: 3 });
    roll = 0;
    for (const index of [1, 2]) {
      clock = new Date(current.state.castRound.opensAt);
      const command = input(current.revision, 'resolveCast', [current.state.castId]);
      const next = await service.execute('owner', command);
      expect(next.result.running).toBe(true);
      const replay = await service.execute('owner', command);
      expect(replay.replayed).toBe(true);
      expect(replay.state.castDraw).toBeUndefined();
      expect(replay.state.castRound.index).toBe(index + 1);
      expect(replay.state.castId).toBe(next.state.castId);
      expect(next.state.castId).not.toBe(current.state.castId);
      current = next;
    }
    clock = new Date(current.state.castRound.opensAt + M.RULES.reelWindowMs);
    const late = await service.execute('owner', input(current.revision,'resolveCast',[current.state.castId,'expire']));
    expect(late.result).toEqual({ escaped: true, fish: null });
    expect(late.state).toMatchObject({ casting: false, freeUsed: 1, fish: [], xp: state.xp, emptyCastStreak: 0 });
    expect(await rows('points_log')).toEqual([]);
  });
  it('六竿保底随事务持久化，并发重放、刷新与跨日不重复推进', async () => {
    const initial=await adopt();
    const state={...initial.state,firstCastDone:true,bait:2};delete state.wallet;
    await db.query("UPDATE knowledge_manors SET state_json=? WHERE user_id='owner'",[JSON.stringify(state)]);
    roll=.3;
    let current=await service.get('owner');
    for(let i=0;i<6;i++) {
      const started=await service.execute('owner',input(current.revision,'beginCast',['bait']));
      clock = new Date(started.state.castRound.opensAt + 100);
      const request=input(started.revision,'resolveCast',[started.state.castId]);
      const results=await Promise.all([service.execute('owner',request),service.execute('owner',request)]);
      expect(results.filter(r=>r.replayed)).toHaveLength(1);
      expect(results[0].result).toEqual(results[1].result);
      current=await service.get('owner');
      expect(current.state.emptyCastStreak).toBe(i===5?0:i+1);
      expect(Boolean(results[0].result.fish)).toBe(i===5);
      if(i===2) {
        clock=new Date('2026-10-25T02:00:00Z');
        accountCalendar={dayKey:'20261025',weekKey:'202643',utcOffsetMinutes:480};
        current=await service.get('owner');
        expect(current.state).toMatchObject({emptyCastStreak:3,freeUsed:0});
      }
    }
    expect(current.state.fish).toHaveLength(1);
    expect(current.revision).toBe(13);
    expect(await rows('knowledge_manor_operations')).toHaveLength(13);
    expect(await rows('points_log')).toEqual([]);
  });
  it('V8 第二份存档写入失败时整批回滚，并发重跑只补一次水且不触碰积分和最后游玩时间', async () => {
    expect((await runManorV8(db)).pending).toBe(0);
    for (const user of ['owner', 'other']) {
      const { state } = await adopt(user);
      delete state.wallet;
      state.version = 'knowledge-manor-v6';
      state.xp = M.RULES.levels[9];
      Object.assign(state.plots[0], { crop: 'strawberry', planted: state.now });
      await db.query("UPDATE knowledge_manors SET state_json=?,updated_at='2026-10-25 00:00:00' WHERE user_id=?", [JSON.stringify(state), user]);
    }
    const before = await rows('knowledge_manors');
    const receipts = await rows('knowledge_manor_operations');
    const accounts = await rows('user_growth');
    const preview = await runManorV8(db);
    expect(preview).toMatchObject({ pending: 2, water: 4, applied: 0 });
    expect(await rows('knowledge_manors')).toEqual(before);
    const apply = () => runManorV8(db, { confirm: preview.fingerprint });
    await db.query("UPDATE knowledge_manor_runtime SET mode='maintenance' WHERE id=1");
    try {
      await db.query(`CREATE TRIGGER simulate_failure BEFORE UPDATE ON knowledge_manors FOR EACH ROW
        BEGIN IF NEW.user_id='owner' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='blocked'; END IF; END`);
      await expect(apply()).rejects.toThrow('blocked');
      expect(await rows('knowledge_manors')).toEqual(before);
      await db.query('DROP TRIGGER simulate_failure');
      const attempts = await Promise.all([apply(), apply()]);
      expect(attempts.map(r => r.applied).sort()).toEqual([0, 2]);
      const after = await rows('knowledge_manors');
      after.forEach((row, i) => {
        expect(row.updated_at).toEqual(before[i].updated_at);
        expect(Number(row.revision)).toBe(2);
        expect(typeof row.state_json === 'string' ? JSON.parse(row.state_json) : row.state_json)
          .toMatchObject({ water: 32, version: MANOR_VERSION });
      });
      expect(await rows('user_growth')).toEqual(accounts);
      expect(await rows('knowledge_manor_operations')).toEqual(receipts);
      expect(await rows('points_log')).toEqual([]);
    } finally {
      await db.query('DROP TRIGGER IF EXISTS simulate_failure');
      await db.query("UPDATE knowledge_manor_runtime SET mode='open' WHERE id=1");
    }
  });
  async function migrateStored() {
    await expect(service.get('owner')).rejects.toMatchObject({code:'MANOR_VERSION_UNSUPPORTED'});
    const preview = await runManorV8(db);
    expect(preview).toMatchObject({ pending: 1, applied: 0 });
    await expect(runManorV8(db, { confirm: preview.fingerprint })).rejects.toThrow('MAINTENANCE_REQUIRED');
    await db.query("UPDATE knowledge_manor_runtime SET mode='maintenance' WHERE id=1");
    try {
      await expect(runManorV8(db, { confirm: 'stale' })).rejects.toThrow('SNAPSHOT_CHANGED');
      expect((await runManorV8(db, { confirm: preview.fingerprint })).applied).toBe(1);
      expect((await runManorV8(db, { confirm: preview.fingerprint })).applied).toBe(0);
      const [row] = await rows('knowledge_manors');
      expect(Number(row.revision)).toBe(2);
      return typeof row.state_json==='string' ? JSON.parse(row.state_json) : row.state_json;
    } finally {
      await db.query("UPDATE knowledge_manor_runtime SET mode='open' WHERE id=1");
    }
  }
  it('V7 满桶补偿在失败回滚、并发重试和重新读取后只抵扣一次，收据记录完整用水', async () => {
    const { state } = await adopt();
    delete state.wallet;
    Object.assign(state, { version: 'knowledge-manor-v7', xp: M.RULES.levels[11], water: 97 });
    Object.assign(state.plots[0], { crop: 'blueberry', planted: state.now });
    await db.query("UPDATE knowledge_manors SET state_json=? WHERE user_id='owner'", [JSON.stringify(state)]);
    expect(await runManorV8(db)).toMatchObject({ pending: 1, water: 4, waterReserve: 1, applied: 0 });
    expect(await migrateStored()).toMatchObject({ water: 100, waterReserve: 1 });
    const request = input(2, 'water', [[0]]);
    failReceipt = true;
    await expect(service.execute('owner', request)).rejects.toThrow('fixture receipt failure');
    failReceipt = false;
    expect(await service.get('owner')).toMatchObject({ revision: 2, state: { water: 100, waterReserve: 1 } });
    const replies = await Promise.all([service.execute('owner', request), service.execute('owner', request)]);
    expect(replies.filter(r => r.replayed)).toHaveLength(1);
    const current = await service.get('owner');
    expect(current).toMatchObject({ revision: 3, state: { water: 92, wallet: 60 } });
    expect(current.state).not.toHaveProperty('waterReserve');
    const [receipts] = await db.query("SELECT resource_delta_json FROM knowledge_manor_operations WHERE action='water'");
    expect(receipts).toHaveLength(1);
    const delta = receipts[0].resource_delta_json;
    expect(typeof delta === 'string' ? JSON.parse(delta) : delta).toEqual([{ key: 'water', delta: -9 }]);
    expect(await rows('points_log')).toEqual([]);
  });
  it('旧版本成功收据仍重放原结果，迁移后读取不写存档、不补种子或改库存', async () => {
    const request=input(0,'adopt'),created=await service.execute('owner',request);
    const old={...created.state,version:'knowledge-manor-v1',seeds:{radish:7}};
    delete old.emptyCastStreak;delete old.wallet;
    old.rewards['daily-pack:20261024']=old.now;
    await db.query("UPDATE knowledge_manors SET state_json=? WHERE user_id='owner'",[JSON.stringify(old)]);
    const legacy={...request,version:'knowledge-manor-v1'};
    const hash=createHash('sha256').update(JSON.stringify({version:legacy.version,action:legacy.action,args:legacy.args})).digest('hex');
    await db.query("UPDATE knowledge_manor_operations SET command_hash=?,model_version='knowledge-manor-v1' WHERE request_id=?",[hash,request.requestId]);
    const migrated = await migrateStored();
    facts=[true,true,true];
    const replay=await service.execute('owner',legacy);
    expect(replay).toMatchObject({version:MANOR_VERSION,revision:2,replayed:true,result:true,state:{version:MANOR_VERSION,emptyCastStreak:0,seeds:{radish:7}}});
    const [stored]=(await rows('knowledge_manors'));
    expect(typeof stored.state_json==='string'?JSON.parse(stored.state_json):stored.state_json).toEqual(migrated);
    await expect(service.execute('owner',{...input(2,'claimAllDailyWater'),version:'knowledge-manor-v1'})).rejects.toMatchObject({code:'MANOR_VERSION_UNSUPPORTED'});
    const claimed=await service.execute('owner',input(2,'claimAllDailyWater'));
    expect(claimed.state.seeds).toEqual({radish:7});
    expect(claimed.state.water).toBe(50);
    expect((await rows('knowledge_manor_operations'))).toHaveLength(2);
  });
  it('v2 当天已领十五滴按新规则补五滴，并发和重试不重复发放或变更主站积分', async () => {
    const adopted=await adopt(),old={...adopted.state,version:'knowledge-manor-v2',water:35,dailyWaterClaims:[5,5,5],emptyCastStreak:3};
    delete old.dailyWaterBonusClaimed;delete old.wallet;
    await db.query("UPDATE knowledge_manors SET state_json=? WHERE user_id='owner'",[JSON.stringify(old)]);
    const migrated = await migrateStored();
    facts=[true,true,true];
    expect((await service.get('owner')).state).toMatchObject({version:MANOR_VERSION,dailyWaterBonusClaimed:0,emptyCastStreak:3});
    const [row]=await rows('knowledge_manors');
    expect(typeof row.state_json==='string'?JSON.parse(row.state_json):row.state_json).toEqual(migrated);
    await expect(service.execute('owner',{...input(2,'claimAllDailyWater'),version:'knowledge-manor-v3'})).rejects.toMatchObject({code:'MANOR_VERSION_UNSUPPORTED'});
    const requests=[input(2,'claimAllDailyWater'),input(2,'claimAllDailyWater')];
    const results=await Promise.allSettled(requests.map(r=>service.execute('owner',r)));
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect(results.find(r=>r.status==='rejected').reason).toMatchObject({code:'MANOR_REVISION_CONFLICT'});
    const winner=results.findIndex(r=>r.status==='fulfilled');
    expect(results[winner].value).toMatchObject({result:{water:5,pending:0},state:{water:40,dailyWaterBonusClaimed:0,emptyCastStreak:3}});
    expect(await service.execute('owner',requests[winner])).toMatchObject({replayed:true,result:{water:5},state:{water:40}});
    expect((await service.execute('owner',input(3,'claimAllDailyWater'))).result).toBeNull();
    expect((await rows('user_growth')).find(r=>r.user_id==='owner').points).toBe(60);
    expect(await rows('points_log')).toEqual([]);
  });
  it('任务水滴与收据同事务，提交失败后重试可正常领取一次', async () => {
    await adopt();facts=[true,true,true];
    const request=input(1,'claimAllDailyWater');failReceipt=true;
    await expect(service.execute('owner',request)).rejects.toThrow('fixture receipt failure');
    expect(await service.get('owner')).toMatchObject({revision:1,state:{water:30,dailyWaterBonusClaimed:0}});
    failReceipt=false;
    expect(await service.execute('owner',request)).toMatchObject({revision:2,result:{water:20,pending:0},state:{water:50,dailyWaterClaims:[20,0,0]}});
    expect(await service.execute('owner',request)).toMatchObject({replayed:true,state:{water:50,dailyWaterClaims:[20,0,0]}});
  });
  it('空竿收据提交失败会回滚进度，同一请求重试只累计一次', async () => {
    const adopted=await adopt();
    const state={...adopted.state,firstCastDone:true};delete state.wallet;
    await db.query("UPDATE knowledge_manors SET state_json=? WHERE user_id='owner'",[JSON.stringify(state)]);
    roll=.9;
    const started=await service.execute('owner',input(1,'beginCast',['bait']));
    clock = new Date(started.state.castRound.opensAt + 100);
    const request=input(2,'resolveCast',[started.state.castId]);failReceipt=true;
    await expect(service.execute('owner',request)).rejects.toThrow('fixture receipt failure');
    expect((await service.get('owner')).state).toMatchObject({emptyCastStreak:0,castPending:true});
    failReceipt=false;
    expect((await service.execute('owner',request)).state.emptyCastStreak).toBe(1);
    expect((await service.execute('owner',request)).state.emptyCastStreak).toBe(1);
  });
  it('麻雀掉落写入存档，其他操作和刷新不会抹掉礼物，领取每天仅一次', async () => {
    await adopt();
    await service.execute('owner', input(1, 'plant', [0, 'radish']));
    await service.execute('owner', input(2, 'water', [[0]]));
    expect((await service.execute('owner', input(3, 'deliverBirdSeed'))).result).toBe(true);
    await service.execute('owner', input(4, 'buySeed', ['radish', 1]));
    expect((await service.get('owner')).state.birdSeedDay).toBe(1);
    expect((await service.execute('owner', input(5, 'pickBirdSeed'))).state.seeds.radish).toBe(4);
    const again = await service.execute('owner', input(6, 'pickBirdSeed'));
    expect(again.result).toBe(false); expect(again.state.seeds.radish).toBe(4);
    expect(again.state.wallet).toBe(58);
  });
  it('64 字符合法请求号也能完整记账，不截断积分 ref', async () => {
    await adopt();
    const r = await service.execute('owner', input(1, 'buyBait', [1], 'r'.repeat(64)));
    expect(r.state.wallet).toBe(52);
    expect((await rows('points_log'))[0].ref).toHaveLength(64);
  });
  it('已用日期的额度随存档提交，切换时区并刷新后也不会重新发放', async () => {
    await adopt();
    await service.execute('owner',input(1,'plant',[0,'radish']));
    await service.execute('owner',input(2,'water',[[0]]));
    let revision=3;
    const run=async(action,args=[])=>{
      const result=await service.execute('owner',input(revision,action,args));
      revision=result.revision; return result;
    };
    clock=new Date('2026-10-24T12:00:00Z'); facts=[true,false,false];
    for(const calendar of [
      {dayKey:'20261025',weekKey:'202643',utcOffsetMinutes:840},
      {dayKey:'20261024',weekKey:'202643',utcOffsetMinutes:-720},
    ]) {
      accountCalendar=calendar;
      await run('claimAllDailyWater'); await run('pickPoop');
      const started=await run('beginCast',['bait']);
      clock = new Date(started.state.castRound.opensAt + 100);
      const caught=await run('resolveCast',[started.state.castId]);
      if(caught.result.firstCatch) await run('place',[caught.result.fish.id,0]);
    }
    accountCalendar={dayKey:'20261025',weekKey:'202643',utcOffsetMinutes:840};
    expect((await service.get('owner')).state).toMatchObject({freeUsed:1,dailyWaterClaims:[10,0,0]});
    expect((await run('claimAllDailyWater')).result).toBeNull();
    const result=await run('pickPoop');
    expect(result.result).toBe(false);
    expect(result.state).toMatchObject({wallet:60,water:45,fertilizers:{rabbit:2}});
  });
});
