import { migrateManorV8 } from './manorV8Migration.js';
import { describe, expect, it } from 'vitest';
import { createManor, executeManorCommand, projectManor, manorModel as M, MANOR_SPECIES as F, MANOR_VERSION } from './manor.js';

const context = (extra = {}) => ({
  now: new Date('2026-10-24T02:00:00Z'), points: 60,
  calendar: { dayKey: '20261024', weekKey: '202643', utcOffsetMinutes: 480 },
  dailyDone: [false, false, false], random: () => 0, ...extra,
});
const upgraded = s => migrateManorV8(s, context().now.getTime());
const command = (s, action, args = [], ctx = context({ points: s.wallet })) => executeManorCommand(s, { action, args }, ctx);
function landCast(state, ctx = context({ points: state.wallet })) {
  let step;
  do {
    step = command(state, 'resolveCast', [state.castId], { ...ctx, now: new Date(state.castRound.opensAt + 50) });
    state = step.state;
  } while (step.result.running);
  return step;
}
const adopted = () => command(createManor(context()), 'adopt').state;

describe('正式庄园沿用确认玩法与轻笺积分', () => {
  it('新存档没有演示等级、鱼、作物或额外积分；见面礼只有一次', () => {
    const s = createManor(context());
    expect(s.wallet).toBe(60);
    expect(s.xp).toBe(0);
    expect(s.fish).toEqual([]);
    expect(s.seeds).toEqual({});
    const first = command(s, 'adopt');
    expect(first.pointsDelta).toBe(0);
    expect(first.state).toMatchObject({ water: 30, seeds: { radish: 3 }, guide: 'plant' });
    expect(command(first.state, 'adopt').state).toEqual(first.state);
  });
  it('买种子消费原积分，卖出收获增加同一余额；价格和生长周期保留', () => {
    let s = command(adopted(), 'buySeed', ['radish', 1]).state;
    expect(s.wallet).toBe(58);
    expect(s.seeds.radish).toBe(4);
    s = command(s, 'plant', [0, 'radish']).state;
    s = command(s, 'water', [[0]]).state;
    expect(s.plots[0].next - s.now).toBe(4);
    s = command(s, 'harvest', [[0]], context({ points: 58, now: new Date('2026-10-24T06:00:00Z') })).state;
    const sold = command(s, 'sellCrop', ['radish', 1], context({ points: 58, now: new Date('2026-10-24T06:00:00Z') }));
    expect(sold.pointsDelta).toBe(3);
    expect(sold.state.wallet).toBe(61);
    expect(sold.state.crops.radish).toBe(0);
  });
  it('合法库存出售不新增日周上限，不回收已获得的库存', () => {
    const s = adopted(); s.crops.starpumpkin = 100; s.weekEarned = 1000;
    const sold = command(s, 'sellAllCrops');
    expect(sold.result).toEqual({ sold: 100, points: 4000 });
    expect(sold.pointsDelta).toBe(4000);
  });
  it('整批出售的报价列出可售存货，确认后按同一清单结算', () => {
    const s = adopted();
    s.crops = { strawberry: 35, lavender: 2, radish: 0, retiredCrop: 3 };
    const before = structuredClone(s);
    const quote = M.quoteAllCropSales(s);
    expect(quote).toEqual({
      items: [{ key: 'strawberry', sold: 35, points: 140 }, { key: 'lavender', sold: 2, points: 6 }],
      sold: 37,
      points: 146,
    });
    expect(s).toEqual(before);
    const sale = command(s, 'sellAllCrops');
    expect(sale.result).toEqual({ sold: quote.sold, points: quote.points });
    expect(sale.pointsDelta).toBe(quote.points);
    expect(sale.state.lifetimeIncome).toBe(quote.points);
    expect(sale.state.crops).toEqual({ strawberry: 0, lavender: 0, radish: 0, retiredCrop: 3 });
    expect(sale.state.seeds).toEqual(s.seeds);
    expect(M.quoteAllCropSales(sale.state)).toEqual({ items: [], sold: 0, points: 0 });
  });
  it('累计收入跨周保留，不受明细滚出、购买或站外余额变动影响', () => {
    const s = adopted();
    s.crops.radish = 61;
    for (let i = 0; i < 61; i++) M.sellCrop(s, 'radish', 1);
    expect(s.ledger).toHaveLength(60);
    const next = command(s, 'buySeed', ['radish', 1], context({
      points: 1000, now: new Date('2026-11-01T02:00:00Z'),
      calendar: { dayKey: '20261101', weekKey: '202644', utcOffsetMinutes: 480 },
    }));
    expect(next.state).toMatchObject({ weekEarned: 0, lifetimeIncome: 183, wallet: 998 });
  });
  it('投影实时读取主站余额，并不依赖存档内的过时钱包数值', () => {
    const s = adopted(); s.wallet = 99999;
    expect(projectManor(s, context({ points: 7 })).wallet).toBe(7);
    const r = command(s, 'buyBait', [1], context({ points: 7 }));
    expect(r.result).toBe(false);
    expect(r.pointsDelta).toBe(0);
    expect(r.state.wallet).toBe(7);
  });
  it('未浇水不生长、离线成熟不枯死，施肥仍受半轮限制', () => {
    let s = command(adopted(), 'plant', [0, 'radish']).state;
    const tomorrow = context({ now: new Date('2026-10-25T02:00:00Z'), calendar: { dayKey: '20261025', weekKey: '202643', utcOffsetMinutes: 480 } });
    expect(M.plotState(projectManor(s, tomorrow), 0)).toBe('dry');
    s = command(s, 'water', [[0]]).state;
    s.fertilizers.legend = 1;
    const r = command(s, 'fertilize', [0, 'legend']);
    expect(r.result).toBe(2);
    expect(M.plotState(projectManor(r.state, tomorrow), 0)).toBe('ripe');
  });
  it.each([
    { name: '确认份数', remaining: 12, accel: 0, stock: 10, quantity: 3, used: 3, gain: 3 },
    { name: '库存', remaining: 12, accel: 0, stock: 2, quantity: 10, used: 2, gain: 2 },
    { name: '半轮上限', remaining: 7.5, accel: 4.5, stock: 10, quantity: 10, used: 2, gain: 1.5 },
    { name: '成熟时间', remaining: 2.25, accel: 0, stock: 10, quantity: 10, used: 3, gain: 2.25 },
    { name: '加速已满', remaining: 6, accel: 6, stock: 10, quantity: 10, used: 0, gain: 0 },
    { name: '已经成熟', remaining: 0, accel: 0, stock: 10, quantity: 10, used: 0, gain: 0 },
  ])('批量施肥按$name结算，库存与时间和连续单份施肥一致', ({ remaining, accel, stock, quantity, used, gain }) => {
    let s = adopted();
    s.seeds.carrot = 1;
    s = command(s, 'plant', [0, 'carrot']).state;
    s = command(s, 'water', [[0]]).state;
    Object.assign(s.plots[0], { next: s.now + remaining, accel });
    s.fertilizers.eco = stock;

    const next = command(s, 'fertilize', [0, 'eco', quantity]);
    expect(next.result).toBe(gain);
    expect(next.pointsDelta).toBe(0);
    expect(next.state.fertilizers.eco).toBe(stock - used);
    expect(next.state.plots[0]).toMatchObject({ accel: accel + gain, next: s.now + remaining - gain });
    let sequential = s;
    for (let n = 0; n < quantity; n++) sequential = command(sequential, 'fertilize', [0, 'eco']).state;
    expect(next.state).toEqual(sequential);
  });
  it('施肥份数必须是正安全整数', () => {
    const s = adopted();
    for (const quantity of [0, -1, 1.5, '2', null, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => command(s, 'fertilize', [0, 'eco', quantity])).toThrow('MANOR_COMMAND_INVALID');
    }
  });
  it('复收作物每个后续轮次可补水一次，末轮收完清空', () => {
    let s = adopted();
    s.seeds.tomato = 1;
    s = command(s, 'plant', [0, 'tomato']).state;
    s = command(s, 'water', [[0]]).state;
    const startWater = s.water;
    expect(M.waterRegrowth(s, [0])).toEqual([]);
    s.now = s.plots[0].next;
    M.harvest(s, [0]);
    expect(M.quoteRegrowthWater(s, 0)).toBeCloseTo(0.9);
    s.now = s.plots[0].next;
    expect(M.waterRegrowth(s, [0])).toEqual([]);
    M.harvest(s, [0], true);
    expect(s.water).toBe(startWater - 3);
    expect(s.plots[0].wateredRound).toBe(2);
    expect(M.waterRegrowth(s, [0])).toEqual([]);
    s.fertilizers.eco = 10;
    expect(M.fertilize(s, 0, 'eco', 10)).toBeCloseTo(3);
    s.now = s.plots[0].next;
    M.harvest(s, [0], true);
    expect(s.plots[0].crop).toBeNull();
    expect(s.water).toBe(startWater - 3);
  });

  it.each([['waterRegrowth', 'fertilize'], ['fertilize', 'waterRegrowth']])('先执行 %s 再执行 %s 时分别结算额度', (first, second) => {
    let s = adopted();
    s.fertilizers.eco = 10;
    Object.assign(s.plots[0], { crop: 'tomato', planted: s.now, watered: s.now, done: 1, next: s.now + 6 });
    const args = { waterRegrowth: [[0]], fertilize: [0, 'eco', 10] };
    for (const action of [first, second]) {
      const next = command(s, action, args[action]);
      if (action === 'waterRegrowth') expect(next.result).toEqual([{ i: 0, gain: expect.closeTo(0.9) }]);
      else expect(next.result).toBeCloseTo(3);
      s = next.state;
    }
    expect(s.water).toBe(27);
    expect(s.fertilizers.eco).toBe(7);
    expect(s.plots[0].accel).toBeCloseTo(3);
    expect(M.remaining(s, 0)).toBeCloseTo(2.1);
    expect(M.quoteRegrowthWater(s, 0)).toBe(0);
    expect(M.fertilizerRoom(s, 0)).toBe(0);
  });

  it('旧轮次保留已用额度、成熟时刻和补水记录，收获后按独立额度计算', () => {
    const s = adopted();
    s.version = 'knowledge-manor-v6';
    s.water = 27;
    Object.assign(s.plots[0], { crop: 'tomato', planted: s.now, watered: s.now, done: 1, next: s.now + 5.1, accel: 0.9, wateredRound: 1 });
    const projected = projectManor(upgraded(s), context());
    expect(projected).toMatchObject({ version: MANOR_VERSION, water: 27 });
    expect(projected.plots[0]).toEqual(s.plots[0]);
    expect(M.quoteRegrowthWater(projected, 0)).toBe(0);
    expect(M.fertilizerRoom(projected, 0)).toBeCloseTo(2.1);

    projected.now = projected.plots[0].next;
    const next = command(projected, 'harvest', [[0]]).state;
    expect(command(next, 'waterRegrowth', [[0]]).state.plots[0].accel).toBe(0);
    expect(s.version).toBe('knowledge-manor-v6');
  });

  it('复收补水叠加施肥后，成熟前一毫秒不可收，到期只收一次', () => {
    const start = context().now.getTime() + (4 * 60 + 12) * 60000;
    const at = ms => context({ now: new Date(ms) });
    const s = projectManor(adopted(), at(start));
    s.fertilizers.eco = 6;
    Object.assign(s.plots[0], { crop: 'strawberry', planted: s.now, watered: s.now, done: 1, next: s.now + 12 });
    const watered = command(s, 'waterRegrowth', [[0]], at(start)).state;
    const fed = command(watered, 'fertilize', [0, 'eco', 6], at(start)).state;
    const deadline = start + (4 * 60 + 12) * 60000;
    const early = command(fed, 'harvest', [[0]], at(deadline - 1));
    expect(early.result).toEqual([]);
    expect(M.remaining(early.state, 0)).toBeGreaterThan(0);
    const ripe = projectManor(early.state, at(deadline));
    expect(M.plotState(ripe, 0)).toBe('ripe');
    expect(M.remaining(ripe, 0)).toBe(0);
    expect(M.progress(ripe, 0)).toBe(1);
    const picked = command(ripe, 'harvest', [[0]], at(deadline));
    expect(picked.result).toHaveLength(1);
    expect(command(picked.state, 'harvest', [[0]], at(deadline)).result).toEqual([]);
  });

  it('临近成熟时只结算实际缩短的时间，成熟后再点不会扣水', () => {
    const s = adopted();
    Object.assign(s.plots[0], { crop: 'tomato', planted: s.now, watered: s.now, done: 1, next: s.now + 0.25, accel: 3 });
    const first = command(s, 'waterRegrowth', [[0]]);
    expect(first.result).toEqual([{ i: 0, gain: 0.25 }]);
    expect(M.plotState(first.state, 0)).toBe('ripe');
    const repeated = command(first.state, 'waterRegrowth', [[0]]);
    expect(repeated.result).toEqual([]);
    expect(repeated.state.water).toBe(27);
  });

  it('长周期补水最多提前三小时，水不足时保留本轮机会', () => {
    const s = adopted();
    Object.assign(s.plots[0], { crop: 'tea', planted: s.now, watered: s.now, done: 1, next: s.now + 36, accel: 0 });
    expect(M.quoteRegrowthWater(s, 0)).toBe(3);
    s.water = 2;
    expect(M.waterRegrowth(s, [0])).toEqual([]);
    s.water = 3;
    expect(M.waterRegrowth(s, [0])).toEqual([{ i: 0, gain: 3 }]);
    expect(s.water).toBe(0);
  });

  it('会员满桶余量当日可续领，种子和肥料只发一次，次日不结转', () => {
    let s = adopted();
    s.water = 97;
    const member = context({ memberActive: true });
    expect(command(s, 'claimMemberSupply', ['all']).result).toBeNull();
    const first = command(s, 'claimMemberSupply', ['all'], member);
    expect(first.result).toEqual({ water: 3, pendingWater: 7, seed: 1, fertilizer: 1 });
    expect(command(first.state, 'claimMemberSupply', ['all'], member).result).toBeNull();
    s = first.state;
    s.water = 96;
    const refill = command(s, 'claimMemberSupply', ['water'], member);
    expect(refill.result).toEqual({ water: 4, pendingWater: 3, seed: 0, fertilizer: 0 });
    refill.state.water = 0;
    const tomorrow = context({ memberActive: true, now: new Date('2026-10-25T02:00:00Z'), calendar: { ...member.calendar, dayKey:'20261025' } });
    const next = command(refill.state, 'claimMemberSupply', ['all'], tomorrow);
    expect(next.result).toEqual({ water: 10, pendingWater: 0, seed: 1, fertilizer: 1 });
    expect(command(next.state, 'claimMemberSupply', ['all'], tomorrow).result).toBeNull();
  });
  it('任务水滴只能来自既有成长完成事实，满桶剩余额度保留', () => {
    let s = adopted(); s.water = M.RULES.waterCap - 2;
    expect(command(s, 'claimAllDailyWater').result).toBeNull();
    const ctx = context({ dailyDone: [false, false, true] });
    const first = command(s, 'claimAllDailyWater', [], ctx);
    expect(first.result).toEqual({ water: 2, pending: 8 });
    s = first.state; s.water = 50;
    expect(command(s, 'claimAllDailyWater', [], ctx).result).toEqual({ water: 8, pending: 0 });
    expect(()=>command(s,'claimDailyWater',[0],ctx)).toThrow();
    expect(()=>command(s,'claimDailyWaterBonus',[],ctx)).toThrow();
  });
  it('按完成项数分档：1 项 10 滴、2 项共 15 滴、3 项共 20 滴，不分是哪一项', () => {
    let s = adopted(); s.water = 0;
    for (const [dailyDone, water] of [[[false, true, false], 10], [[false, true, true], 5], [[true, true, true], 5]]) {
      const r = command(s, 'claimAllDailyWater', [], context({ dailyDone }));
      expect(r.result).toEqual({ water, pending: 0 });
      s = r.state;
    }
    expect(s.water).toBe(20);
    expect(command(s, 'claimAllDailyWater', [], context({ dailyDone: [true, true, true] })).result).toBeNull();
    for (const dailyDone of [[true, false, false], [false, true, false], [false, false, true]]) {
      expect(M.dailyWaterEarned({ dailyDone })).toBe(10);
    }
    expect(M.dailyWaterEarned({ dailyDone: [true, false, true] })).toBe(15);
  });
  it('三项任务完成只领取水滴，不自动赠种，也不回收旧赠种或其他补给', () => {
    const ctx = context({ dailyDone: [true, true, true] });
    const s = command(adopted(), 'claimAllDailyWater', [], ctx).state;
    expect(s.water).toBe(50);
    expect(s.seeds).toEqual({radish:3});
    expect(s.rewards).not.toHaveProperty('daily-pack:20261024');
    s.seeds.radish=5;s.rewards['daily-pack:20261024']=s.now;
    const old=command(s,'claimAllDailyWater',[],ctx).state;
    expect(old.seeds.radish).toBe(5);
    expect(old.rewards['daily-pack:20261024']).toBe(s.now);
    const local=M.create();M.adopt(local);
    for(let i=0;i<3;i++)expect(M.completeDaily(local,i)).toBe(true);
    expect(M.claimAllDailyWater(local)).toEqual({water:20,pending:0});
    expect(local.seeds).toEqual({radish:3});
  });
  it('满桶时保留余额，部分装入后可继续领取', () => {
    const ctx=context({dailyDone:[true,true,true]});
    let s=adopted();s.water=M.RULES.waterCap-13;
    const bulk=command(s,'claimAllDailyWater',[],ctx);
    expect(bulk.result).toEqual({water:13,pending:7});
    expect(bulk.state).toMatchObject({water:M.RULES.waterCap,dailyWaterClaims:[13,0,0]});
    bulk.state.water=40;
    expect(command(bulk.state,'claimAllDailyWater',[],ctx).result).toEqual({water:7,pending:0});
  });
  it('旧版按项和全完成奖励都计入当天已领', () => {
    const ctx=context({dailyDone:[true,true,true]});
    const full=adopted();full.version='knowledge-manor-v3';full.water=0;full.dailyWaterClaims=[5,5,5];full.dailyWaterBonusClaimed=5;
    const before=structuredClone(full);
    expect(projectManor(upgraded(full),ctx)).toMatchObject({version:MANOR_VERSION,dailyWaterClaims:[5,5,5],dailyWaterBonusClaimed:5});
    expect(full).toEqual(before);
    expect(command(upgraded(full),'claimAllDailyWater',[],ctx).result).toBeNull();
    const partial=adopted();partial.version='knowledge-manor-v3';partial.water=0;partial.dailyWaterClaims=[5,5,5];partial.dailyWaterBonusClaimed=0;
    expect(command(upgraded(partial),'claimAllDailyWater',[],ctx).result).toEqual({water:5,pending:0});
    const two=adopted();two.version='knowledge-manor-v3';two.water=0;two.dailyWaterClaims=[5,5,0];
    expect(command(upgraded(two),'claimAllDailyWater',[],context({dailyDone:[true,true,false]})).result).toEqual({water:5,pending:0});
  });
  it('下调以后保留 v5 已领的 25 滴和库存，并按新额度结算后续日期', () => {
    const old = { ...adopted(), version: 'knowledge-manor-v5', water: 25, dailyWaterClaims: [25, 0, 0] };
    const dailyDone = [true, true, true];
    const sameDay = command(upgraded(old), 'claimAllDailyWater', [], context({ dailyDone }));
    expect(sameDay.result).toBeNull();
    expect(sameDay.state).toMatchObject({ version: MANOR_VERSION, water: 25, dailyWaterClaims: [25, 0, 0] });
    const nextDay = command(sameDay.state, 'claimAllDailyWater', [], context({
      now: new Date('2026-10-25T02:00:00Z'), calendar: { dayKey: '20261025', weekKey: '202643', utcOffsetMinutes: 480 }, dailyDone,
    }));
    expect(nextDay.result).toEqual({ water: 20, pending: 0 });
    expect(nextDay.state).toMatchObject({ water: 45, dailyWaterClaims: [20, 0, 0] });
  });
  it('v2 存档投影保留资产和空竿进度，当天旧领取照常抵扣', () => {
    const old=adopted();old.version='knowledge-manor-v2';old.water=45;
    old.dailyWaterClaims=[5,5,5];old.emptyCastStreak=3;delete old.dailyWaterBonusClaimed;
    const before=structuredClone(old),ctx=context({dailyDone:[true,true,true]});
    const projected=projectManor(upgraded(old),ctx);
    expect(old).toEqual(before);
    expect(projected).toMatchObject({version:MANOR_VERSION,water:45,dailyWaterClaims:[5,5,5],dailyWaterBonusClaimed:0,emptyCastStreak:3});
    const result=command(upgraded(old),'claimAllDailyWater',[],ctx);
    expect(result.result).toEqual({water:5,pending:0});
    expect(result.state).toMatchObject({water:50,seeds:old.seeds,emptyCastStreak:3});
    expect(command(result.state,'claimAllDailyWater',[],ctx).result).toBeNull();
    const cast={...old,casting:true,castPending:true,castPity:4,castSource:'free',castId:'v2-cast'};
    expect(projectManor(upgraded(cast),ctx)).toMatchObject({castPity:4,castId:'v2-cast',emptyCastStreak:3});
  });
  it('任务水滴随账号日期重置，切换时区回旧日期也不能重复领取', () => {
    const a=context({now:new Date('2026-10-24T12:00:00Z'),dailyDone:[true,true,true],
      calendar:{dayKey:'20261025',weekKey:'202643',utcOffsetMinutes:840}});
    const b=context({...a,calendar:{dayKey:'20261024',weekKey:'202643',utcOffsetMinutes:-720}});
    let s=adopted();s.water=0;
    for(const ctx of [a,b]) {
      const reward=command(s,'claimAllDailyWater',[],ctx);s=reward.state;
      expect(reward.result).toEqual({water:20,pending:0});
    }
    expect(s.water).toBe(40);
    expect(command(s,'claimAllDailyWater',[],a).result).toBeNull();
    const local=M.create();M.adopt(local);local.dailyDone=[true,true,true];
    expect(M.claimAllDailyWater(local).water).toBe(20);
    M.advance(local,24);
    expect(local).toMatchObject({dailyDone:[false,false,false],dailyWaterClaims:[0,0,0],dailyWaterBonusClaimed:0});
    expect(M.pendingDailyWater(local)).toBe(0);
  });
  it('账号跨日清理日额度、跨周清理统计，不改变生长时间或积分', () => {
    const s = adopted(); s.freeUsed = 3; s.dailyWaterClaims = [5, 5, 5]; s.dailyWaterBonusClaimed = 5; s.weekEarned = 200;
    const p = projectManor(s, context({ now: new Date('2026-10-26T02:00:00Z'), calendar: { dayKey: '20261026', weekKey: '202644', utcOffsetMinutes: 480 } }));
    expect(p).toMatchObject({ freeUsed: 0, dailyWaterClaims: [0, 0, 0], dailyWaterBonusClaimed: 0, weekEarned: 0, calendarDay: 3, wallet: 60 });
    expect(p.now - s.now).toBe(48);
    expect(s.freeUsed).toBe(3);
  });
  it('连签和每周种子凭服务端事实领取，周奖励跨周后可再次领取', () => {
    const s = adopted();
    expect(command(s, 'claimSupply', ['streak-7']).result).toBeNull();
    const ctx = context({ supplyEligibility: { 'streak-7': true, 'week-all': true } });
    let r = command(s, 'claimSupply', ['streak-7'], ctx);
    expect(r.result).toEqual({ seed: 'rainbowcorn', count: 1 });
    expect(command(r.state, 'claimSupply', ['streak-7'], ctx).result).toBeNull();
    r = command(r.state, 'claimSupply', ['week-all'], ctx);
    expect(command(r.state, 'claimSupply', ['week-all'], ctx).result).toBeNull();
    const nextWeek = context({ ...ctx, now: new Date('2026-10-26T02:00:00Z'),
      calendar: { dayKey: '20261026', weekKey: '202644', utcOffsetMinutes: 480 } });
    expect(command(r.state, 'claimSupply', ['week-all'], nextWeek).result).toEqual({ seed: M.RARE[0], count: 1 });
  });
  it('图鉴里程碑只认已拥有记录，不接受 eligibility 冒领', () => {
    const s = adopted(), ctx = context({ supplyEligibility: { 'dex-30': true } });
    expect(command(s, 'claimSupply', ['dex-30'], ctx).result).toBeNull();
    for (const kind of Object.keys(F).slice(0, 30)) s.discoveries[kind] = 1;
    const r = command(s, 'claimSupply', ['dex-30']);
    expect(r.result).toEqual({ seed: 'moonorchid', count: 1 });
    expect(command(r.state, 'claimSupply', ['dex-30']).result).toBeNull();
  });
  it('夏令时和账号时区以服务端日历刷新额度，作物按真实经过时间生长', () => {
    const before = context({ now: new Date('2026-11-01T05:30:00Z'),
      calendar: { dayKey: '20261101', weekKey: '202644', utcOffsetMinutes: -240 } });
    let s = command(createManor(before), 'adopt', [], before).state;
    s = command(s, 'plant', [0, 'radish'], before).state;
    s = command(s, 'water', [[0]], before).state;
    s.freeUsed = 2;
    const after = context({ now: new Date('2026-11-01T06:30:00Z'),
      calendar: { dayKey: '20261101', weekKey: '202644', utcOffsetMinutes: -300 } });
    const p = projectManor(s, after);
    expect(p.now - s.now).toBe(1);
    expect(p.plots[0].next - p.now).toBe(3);
    expect(p.freeUsed).toBe(2);
    expect(p.calendarDay).toBe(1);
  });
  it('切换时区再回到已使用的账号日期，不能重新获得免费次数、水滴和地面奖励', () => {
    const a = context({ now:new Date('2026-10-24T12:00:00Z'), dailyDone:[true,false,false],
      calendar:{dayKey:'20261025',weekKey:'202643',utcOffsetMinutes:840} });
    const b = context({ ...a, calendar:{dayKey:'20261024',weekKey:'202643',utcOffsetMinutes:-720} });
    let s = command(adopted(), 'plant', [0,'radish']).state;
    s = command(s, 'water', [[0]]).state;
    s.purifier={level:1,purchasedAt:0,claimDay:null,claimedWater:0};
    for (const ctx of [a,b]) {
      s=command(s,'claimAllDailyWater',[],ctx).state;
      s=command(s,'claimPurifier',[],ctx).state;
      s=command(s,'pickPoop',[],ctx).state;
      s=command(s,'pickBirdSeed',[],ctx).state;
      for(let i=0;i<3;i++) {
        const started=command(s,'beginCast',['bait'],ctx);
        expect(started.result).toBe('free');
        const caught=landCast(started.state,ctx);
        s=caught.state;
        if(caught.result.firstCatch) s=command(s,'place',[caught.result.fish.id,0],ctx).state;
      }
    }
    const returned=projectManor(s,a);
    expect(returned.freeUsed).toBe(3);
    expect(command(returned,'beginCast',['bait'],a).result).toBeNull();
    expect(command(returned,'claimAllDailyWater',[],a).result).toBeNull();
    expect(command(returned,'claimPurifier',[],a).result).toBeNull();
    expect(command(returned,'pickPoop',[],a).result).toBe(false);
    expect(command(returned,'pickBirdSeed',[],a).result).toBe(false);
  });
  it('鱼苗袋和蜂箱的每日使用记录也不会因切回日期而重置', () => {
    const a=context({now:new Date('2026-10-24T12:00:00Z'),calendar:{dayKey:'20261025',weekKey:'202643',utcOffsetMinutes:840}});
    const b=context({...a,calendar:{dayKey:'20261024',weekKey:'202643',utcOffsetMinutes:-720}});
    let s=adopted();s.guide=null;s.xp=M.RULES.levels[5];s.seeds.tomato=4;
    s.beehive={purchasedAt:0,pollen:6,lastPollinatedDay:null};
    for(const [i,ctx] of [a,a,b].entries()) {
      s=command(s,'plant',[i,'tomato'],ctx).state;
      s=command(s,'water',[[i]],ctx).state;
      const result=command(s,'pollinate',[i],ctx);expect(result.result).toBe(true);s=result.state;
      s.fryDay=M.day(s);s.fryUsed=2;
    }
    s=projectManor(s,a);
    expect(command(s,'buyFry',[],a).result).toBeNull();
    s=command(s,'plant',[3,'tomato'],a).state;
    s=command(s,'water',[[3]],a).state;
    expect(command(s,'pollinate',[3],a).result).toBe(false);
    expect(s.beehive.pollen).toBe(3);
    expect(M.beehiveStatus(s)).toMatchObject({pollinationsUsed:2,pollinationsRemaining:0});
    const second = command(s,'pollinate',[3],b);
    expect(second.result).toBe(true);
    expect(second.state.beehive.pollen).toBe(2);
  });
  it('旧存档当天与之前日期的授粉记录各折算为已用一次', () => {
    const today = context();
    const tomorrow = context({
      now: new Date('2026-10-25T02:00:00Z'),
      calendar: {dayKey:'20261025',weekKey:'202643',utcOffsetMinutes:480},
    });
    const old = adopted();
    old.version = 'knowledge-manor-v4';
    old.beehive = {purchasedAt:0,pollen:5,lastPollinatedDay:old.calendarDay};
    old.dailyUsage = {
      '20261025': {freeUsed:0,waterClaims:[0,0,0],pollinated:true},
    };
    expect(M.beehiveStatus(projectManor(upgraded(old),today))).toMatchObject({pollinationsUsed:1,pollinationsRemaining:1});
    expect(M.beehiveStatus(projectManor(upgraded(old),tomorrow))).toMatchObject({pollinationsUsed:1,pollinationsRemaining:1});
    expect(old.beehive).not.toHaveProperty('pollinationsUsed');
  });
  it('首钓、每日三次、25%命中及稀有度沿用原规则；强制物种入口不开放', () => {
    expect(M.RULES).toMatchObject({ dailyFree: 3, success: 0.25, firstFish: 'clown' });
    const started = command(adopted(), 'beginCast', ['bait']);
    expect(started.state.freeUsed).toBe(1);
    expect(() => command(started.state, 'resolveCast', ['fake'])).toThrow('MANOR_COMMAND_INVALID');
    expect(() => command(started.state, 'resolveCast', [started.state.castId, 'whale'])).toThrow('MANOR_COMMAND_INVALID');
    const caught = landCast(started.state);
    expect(caught.result.fish.kind).toBe('clown');
    expect(caught.state.casting).toBe(false);
    expect(caught.state.castId).toBeUndefined();
  });
  it('非法状态、时钟、奖励模拟、物种注入、越界和重复地块不能变更存档', () => {
    const s = adopted(), before = structuredClone(s);
    for (const [action, args] of [['advance', [999]], ['grantSeed', ['moonorchid', 999]], ['create', ['full']], ['completeDaily', [0]], ['plant', [0, '__proto__']], ['water', [[0, 0]]], ['place', [1, -1]], ['sellCrop', ['radish', 1.5]]]) {
      expect(() => command(s, action, args)).toThrow('MANOR_COMMAND_INVALID');
    }
    expect(s).toEqual(before);
  });
  it('111 种水族、32 种作物及设备定价保持确认版本', () => {
    expect(Object.keys(F)).toHaveLength(111);
    expect(Object.keys(M.CROPS)).toHaveLength(32);
    expect(M.FACILITIES.workshop.cost).toBe(180);
    expect(M.FACILITIES.beehive.cost).toBe(160);
    expect(M.RULES.purifierLevels.map(p => p.cost)).toEqual([240, 180, 360]);
  });
});

describe('新增作物沿用服务端购买、生长、续收和积分结算', () => {
  it.each([
    ['pea',3,8,2],['potato',5,18,3],['cucumber',7,36,6],['rosemary',9,42,4],
    ['watermelon',11,36,5],['grape',16,80,12],['tea',20,144,18],
  ])('%s 从购买到完整收获出售，刷新不换种、不跳过生长，净收益符合定位', (key, unlock, totalHours, net) => {
    let s=adopted(),hours=0;
    const start=context().now.getTime();
    const ctx=()=>{
      const now=new Date(start+hours*3_600_000);
      return context({points:s.wallet,now,calendar:{...context().calendar,
        dayKey:new Date(now.getTime()+8*3_600_000).toISOString().slice(0,10).replaceAll('-','')}});
    };
    s.xp=M.RULES.levels[unlock-2];
    expect(command(s,'buySeed',[key,1],ctx()).result).toBe(false);
    expect(s.wallet).toBe(60);
    s.xp=M.RULES.levels[unlock-1];
    s=command(s,'buySeed',[key,1],ctx()).state;
    expect(s.seeds[key]).toBe(1);
    s=command(s,'plant',[0,key],ctx()).state;
    expect(M.plotState(s,0)).toBe('dry');
    s=command(s,'water',[[0]],ctx()).state;
    expect(M.plotState(s,0)).toBe('growing');
    hours=1/60;
    s=projectManor(s,ctx());
    expect(s.plots[0].crop).toBe(key);expect(M.plotState(s,0)).toBe('growing');
    expect(command(s,'harvest',[[0]],ctx()).result).toEqual([]);
    const c=M.CROPS[key];
    for(let round=0;round<c.harvests;round++) {
      hours=c.first+round*c.every;
      const result=command(s,'harvest',[[0]],ctx());s=result.state;
      expect(result.result).toEqual([expect.objectContaining({key,quantity:1})]);
      if(round<c.harvests-1){expect(s.plots[0].crop).toBe(key);expect(M.plotState(s,0)).toBe('growing');}
    }
    expect(hours).toBe(totalHours);expect(s.crops[key]).toBe(c.harvests);
    expect(M.plotState(s,0)).toBe(c.type==='flower'?'bloom':'empty');
    expect(command(s,'harvest',[[0]],ctx()).result).toEqual([]);
    const sold=command(s,'sellCrop',[key],ctx());
    expect(sold.pointsDelta).toBe(c.sell*c.harvests);
    expect(sold.state.wallet).toBe(60+net);expect(sold.state.crops[key]).toBe(0);
  });

  it('迷迭香补四份花粉，黄瓜与葡萄沿用每株一次的授粉限制', () => {
    const s=adopted();s.guide=null;s.xp=M.RULES.levels[19];s.wallet=1000;
    expect(M.buyFacility(s,'beehive')).toBe(true);
    s.crops.rosemary=2;
    expect(M.refillPollen(s,'rosemary')).toBe(4);expect(s.crops.rosemary).toBe(1);
    for(const [i,key] of ['cucumber','grape'].entries()) {
      s.seeds[key]=1;M.plant(s,i,key);M.water(s,[i]);
      expect(M.pollinationEligible(s,i)).toBe(true);
    }
    expect(M.pollinate(s,0)).toBeTruthy();expect(M.pollinationEligible(s,0)).toBe(false);
    expect(M.pollinate(s,0)).toBe(false);
    expect(M.pollinate(s,1)).toBe(true);
    s.now = Math.max(...s.plots.slice(0,2).map(plot=>plot.next));
    expect(M.harvest(s,[0,1]).map(item=>item.quantity)).toEqual([2,2]);
    expect(M.pollinationEligible(s,0)).toBe(false);
    expect(M.pollinationEligible(s,1)).toBe(false);
    s.now = Math.max(...s.plots.slice(0,2).map(plot=>plot.next));
    expect(M.harvest(s,[0,1]).map(item=>item.quantity)).toEqual([1,1]);
  });
});

describe('庄园 v2 保底、花粉与旧存档兼容', () => {
  const cast=(s,choice='bait',ctx=context({points:s.wallet,random:()=>.999}))=>{
    const started=command(s,'beginCast',[choice],ctx);
    expect(started.result).toBeTruthy();
    return landCast(started.state,ctx);
  };
  it('免费、普通和定向共用五次空竿，第六次成功并清零；基础率与权重保留', () => {
    let s=adopted();s.firstCastDone=true;s.craftedBait={fruit:1,herb:1};s.bait=2;
    expect(M.RULES).toMatchObject({success:.25,pityCasts:6,dailyFree:3});
    expect(M.FACILITY_RULES.targetWeight).toBe(4);
    for(const [i,choice] of ['bait','bait','bait','bait','fruit','herb'].entries()) {
      const result=cast(s,choice);s=result.state;
      expect(Boolean(result.result.fish)).toBe(i===5);
      expect(s.emptyCastStreak).toBe(i===5?0:i+1);
      expect(s.castPity).toBeUndefined();
    }
    expect(s.craftedBait).toEqual({fruit:0,herb:0});
    // The pity does not force a low rarity or the first-catch species.
    expect(F[s.fish[0].kind].quality).toBe('传说');
    const ordinary=cast(s);
    expect(ordinary.result.fish).toBeNull();expect(ordinary.state.emptyCastStreak).toBe(1);
  });
  it('每日免费次数刷新、时区往返与存档重载不清零或回退空竿进度', () => {
    let s=adopted();s.firstCastDone=true;
    for(let i=0;i<3;i++)s=cast(s).state;
    const a=context({now:new Date('2026-10-25T02:00:00Z'),calendar:{dayKey:'20261025',weekKey:'202643',utcOffsetMinutes:480},random:()=>.999});
    s=projectManor(JSON.parse(JSON.stringify(s)),a);
    expect(s).toMatchObject({freeUsed:0,emptyCastStreak:3});
    s=cast(s,'bait',a).state;expect(s.emptyCastStreak).toBe(4);
    s=cast(s,'bait',a).state;expect(s.emptyCastStreak).toBe(5);
    s.bait=1;
    const previousDay=context({...a,calendar:{dayKey:'20261024',weekKey:'202643',utcOffsetMinutes:-720}});
    s=projectManor(s,previousDay);expect(s.emptyCastStreak).toBe(5);
    expect(cast(s,'bait',previousDay).state.emptyCastStreak).toBe(0);
  });
  it('自然上钩、彩虹饵和一次性新手首钓都清零，后续每日首竿没有必得特权', () => {
    let s=adopted();s.emptyCastStreak=3;
    const first=cast(s);s=first.state;
    expect(first.result.firstCatch).toBe(true);expect(s.emptyCastStreak).toBe(0);
    s=command(s,'place',[first.result.fish.id,0]).state;
    s=cast(s).state;expect(s.emptyCastStreak).toBe(1);
    const hit=cast(s,'bait',context({random:()=>.249}));s=hit.state;
    expect(hit.result.fish).toBeTruthy();expect(s.emptyCastStreak).toBe(0);
    s.rainbowBait=1;s.emptyCastStreak=2;
    const rainbow=cast(s,'rainbow');s=rainbow.state;
    expect(rainbow.result.fish).toBeTruthy();expect(s.emptyCastStreak).toBe(0);
    const tomorrow=context({now:new Date('2026-10-25T02:00:00Z'),calendar:{dayKey:'20261025',weekKey:'202643',utcOffsetMinutes:480},random:()=>.999});
    const again=cast(s,'bait',tomorrow);
    expect(again.result.fish).toBeNull();expect(again.state.emptyCastStreak).toBe(1);
  });
  it('旧存档独立升级，资产保留；旧进行中的一竿不计新保底', () => {
    const old=adopted();old.version='knowledge-manor-v1';delete old.emptyCastStreak;
    old.firstCastDone=true;old.seeds.radish=9;old.rewards['daily-pack:20261024']=old.now;
    old.beehive={purchasedAt:0,pollen:2,lastPollinatedDay:null};
    const before=structuredClone(old),projected=projectManor(upgraded(old),context());
    expect(projected).toMatchObject({version:MANOR_VERSION,emptyCastStreak:0,seeds:{radish:9},beehive:{pollen:2}});
    expect(old).toEqual(before);
    old.casting=true;old.castPending=true;old.castSource='free';old.castId='old-cast';
    const result=command(upgraded(old),'resolveCast',['old-cast'],context({random:()=>.999}));
    expect(result.result.fish).toBeNull();expect(result.state.emptyCastStreak).toBe(0);
    const modern=cast(result.state);
    expect(modern.result.fish).toBeNull();expect(modern.state.emptyCastStreak).toBe(1);
    expect(()=>projectManor({...old,version:'future'},context())).toThrow('MANOR_VERSION_UNSUPPORTED');
  });
  it('蜂箱仍160积分，三种配方按3/6/4扣库存，满仓不损耗花束', () => {
    const s=adopted();s.xp=M.RULES.levels[5];s.wallet=200;
    expect(M.buyFacility(s,'beehive')).toBe(true);expect(s.wallet).toBe(40);
    s.crops={lavender:2,sunflower:2,rosemary:2};
    expect(M.refillPollen(s,'lavender')).toBe(3);expect(s.beehive.pollen).toBe(3);
    expect(M.refillPollen(s,'rosemary')).toBe(0);expect(s.crops.rosemary).toBe(2);
    expect(M.refillPollen(s,'lavender')).toBe(3);expect(s.beehive.pollen).toBe(6);
    expect(M.refillPollen(s,'sunflower')).toBe(0);expect(s.crops.sunflower).toBe(2);
    s.beehive.pollen=0;expect(M.refillPollen(s,'rosemary')).toBe(4);
    s.beehive.pollen=0;expect(M.refillPollen(s,'sunflower')).toBe(6);
  });
});

describe('堆肥箱把完整采收残枝用于下一轮种植', () => {
  const built = () => {
    const s=adopted();s.xp=M.RULES.levels[8];s.wallet=320;
    expect(M.buyFacility(s,'composter')).toBe(true);return s;
  };
  const reap = (s,key,i=0) => {
    s.seeds[key]=(s.seeds[key]||0)+1;s.water=60;
    expect(M.plant(s,i,key)).toBe(true);M.water(s,[i]);
    s.now=s.plots[i].next;return M.harvest(s,[i]);
  };
  it('Lv.9 消费原积分建造一次，旧存档没有隐式残枝库存', () => {
    const s=adopted();s.wallet=320;s.xp=M.RULES.levels[7];
    expect(command(s,'buyFacility',['composter']).result).toBe(false);
    s.xp=M.RULES.levels[8];const result=command(s,'buyFacility',['composter']);
    expect(result.pointsDelta).toBe(-120);
    expect(result.state.composter).toEqual({purchasedAt:s.now,level:1,residue:0,stock:0,nextReady:null});
    expect(command(result.state,'buyFacility',['composter']).pointsDelta).toBe(0);
    delete s.composter;reap(s,'radish');expect(s.composter).toBeUndefined();
  });
  it('三株完整采收自动开始，投影只读，12 小时后领取不重复发放', () => {
    const s=built();for(let i=0;i<3;i++)reap(s,'radish');
    expect(M.composterStatus(s)).toMatchObject({residue:0,stock:0,phase:'working',remaining:12});
    const original=structuredClone(s.composter);s.now+=12;
    expect(M.composterStatus(s)).toMatchObject({stock:1,phase:'ready'});
    expect(s.composter).toEqual(original);
    expect(M.collectCompost(s)).toBe(1);expect(s.fertilizers.eco).toBe(1);
    expect(M.collectCompost(s)).toBe(0);expect(s.fertilizers.eco).toBe(1);
  });
  it.each(['cucumber','lavender'])('%s 只在最后一次采收留下残枝，增产和铲除不额外发放', key => {
    const s=built();s.xp=M.RULES.levels[19];reap(s,key);
    for(let n=1;n<M.CROPS[key].harvests;n++) {
      expect(M.composterStatus(s).residue).toBe(0);
      s.now=s.plots[0].next;M.harvest(s,[0]);
    }
    expect(M.composterStatus(s).residue).toBe(1);
    M.harvest(s,[0]);expect(M.composterStatus(s).residue).toBe(1);
    if(s.plots[0].crop)M.remove(s,0);
    s.seeds.radish=1;M.plant(s,0,'radish');M.remove(s,0);
    expect(M.composterStatus(s).residue).toBe(1);
  });
  it('离线期间最多暂存两份，满仓暂停；领取后从当前时间继续', () => {
    const s=built();s.composter={purchasedAt:0,residue:6,stock:0,nextReady:12};s.now=100;
    expect(M.composterStatus(s)).toMatchObject({phase:'full',stock:2,residue:3,remaining:0});
    expect(M.collectCompost(s)).toBe(2);
    expect(M.composterStatus(s)).toMatchObject({phase:'working',stock:0,residue:0,remaining:12});
    s.now=111;expect(M.collectCompost(s)).toBe(0);s.now=112;expect(M.collectCompost(s)).toBe(1);
  });
  it('新采收的残枝不能追溯补足过去的批次，未完工和非法参数不领取', () => {
    const s=built();s.composter={purchasedAt:0,residue:2,stock:0,nextReady:12};s.now=100;
    reap(s,'radish');expect(M.composterStatus(s)).toMatchObject({stock:1,residue:0,remaining:12});
    expect(()=>command(s,'collectCompost',[999])).toThrow();
    const ready=built();ready.composter.stock=1;const result=command(ready,'collectCompost');
    expect(result.result).toBe(1);expect(result.pointsDelta).toBe(0);expect(result.state.fertilizers.eco).toBe(1);
    expect(command(result.state,'collectCompost').result).toBe(0);
    const empty=built();expect(command(empty,'collectCompost').pointsDelta).toBe(0);
    expect(command(empty,'collectCompost').result).toBe(0);
  });
  it('旧箱按一级读取而不改存档；升级受等级、报价、余额和当前箱体限制', () => {
    const s=built();delete s.composter.level;const old=structuredClone(s.composter);
    expect(M.composterStatus(s)).toMatchObject({level:1,hours:12,storage:2});
    expect(s.composter).toEqual(old);
    const plan={level:2,cost:180};
    expect(command(s,'upgradeComposter',[plan]).result).toBe(false);
    s.xp=M.RULES.levels[19];s.wallet=179;
    expect(command(s,'upgradeComposter',[plan]).pointsDelta).toBe(0);
    s.wallet=1000;
    expect(command(s,'upgradeComposter',[{...plan,cost:1}]).result).toBe(false);
    expect(command(s,'upgradeComposter',[{level:3,cost:360}]).result).toBe(false);
    s.casting=true;expect(M.upgradeComposter(s,plan)).toBe(false);s.casting=false;
    const missing=structuredClone(s);missing.composter=null;
    expect(command(missing,'upgradeComposter',[plan]).result).toBe(false);
    expect(()=>command(s,'upgradeComposter',[{level:2,cost:NaN}])).toThrow();
    expect(()=>command(s,'upgradeComposter',[])).toThrow();
  });
  it('升级消费同一积分，旧报价不能连续升级；满级不重复扣费', () => {
    const s=built();s.xp=M.RULES.levels[19];s.wallet=1000;
    const second=command(s,'upgradeComposter',[{level:2,cost:180}]);
    expect(second.pointsDelta).toBe(-180);
    expect(M.composterStatus(second.state)).toMatchObject({level:2,hours:12,storage:2,fertilizer:'nourish'});
    expect(command(second.state,'upgradeComposter',[{level:2,cost:180}]).pointsDelta).toBe(0);
    const third=command(second.state,'upgradeComposter',[{level:3,cost:360}]);
    expect(third.pointsDelta).toBe(-360);
    expect(M.composterStatus(third.state)).toMatchObject({level:3,hours:12,storage:2,fertilizer:'fertile'});
    expect(command(third.state,'upgradeComposter',[{level:3,cost:360}]).pointsDelta).toBe(0);
  });
  it('升级只提高品质，库存保留原品质，在制批次保持截止时间', () => {
    const s=built();s.xp=M.RULES.levels[19];s.wallet=1000;s.now=100;
    s.composter={level:1,purchasedAt:0,residue:2,stock:1,nextReady:106};
    expect(M.upgradeComposter(s,{level:2,cost:180})).toBe(true);
    expect(s.composter).toMatchObject({level:2,residue:2,stock:1,nextReady:106,stockByFertilizer:{eco:1}});
    s.now=105.99;expect(M.composterStatus(s).stock).toBe(1);
    s.now=106;expect(M.collectCompost(s)).toBe(2);
    expect(s.fertilizers.eco).toBe(1);expect(s.fertilizers.nourish).toBe(1);
    expect(M.collectCompost(s)).toBe(0);expect(s.composter.residue).toBe(2);
  });
  it('升级不增产、不扩仓，离线已完成批次不追溯升质', () => {
    const s=built();s.xp=M.RULES.levels[19];s.wallet=1000;s.now=100;
    s.composter={purchasedAt:0,residue:30,stock:0,nextReady:12};
    expect(M.upgradeComposter(s,{level:2,cost:180})).toBe(true);
    expect(M.composterStatus(s)).toMatchObject({level:2,stock:2,phase:'full',stored:{eco:2}});
    s.now=1000;expect(M.composterStatus(s)).toMatchObject({stock:2,phase:'full'});
    expect(M.collectCompost(s)).toBe(2);expect(s.fertilizers.eco).toBe(2);
    expect(M.composterStatus(s).remaining).toBe(12);
    s.now=1012;expect(M.collectCompost(s)).toBe(1);
    expect(s.fertilizers.nourish).toBe(1);
  });
  it('三级产出丰沃肥，仍为三份残枝、12 小时一份，混合库存原子领取', () => {
    const s=built();s.xp=M.RULES.levels[19];s.wallet=1000;s.now=100;
    M.upgradeComposter(s,{level:2,cost:180});M.upgradeComposter(s,{level:3,cost:360});
    s.composter.residue=0;s.composter.nextReady=112;s.now=112;
    expect(M.composterStatus(s)).toMatchObject({fertilizer:'fertile',stored:{fertile:1}});
    expect(M.collectCompost(s)).toBe(1);expect(s.fertilizers.fertile).toBe(1);
    s.composter.stock=2;s.composter.stockByFertilizer={eco:1,nourish:1};
    s.fertilizers.nourish=Number.MAX_SAFE_INTEGER;
    const before=structuredClone(s);
    expect(M.collectCompost(s)).toBe(0);expect(s).toEqual(before);
  });

});

describe('水族赎回按出售时的明确报价结算', () => {
  const sold = () => {
    const s=adopted();M.addFish(s,'blue');s.firstCompanionPending=null;
    const price=M.sell(s,s.fish[0].id,F);return {s,price,receipt:s.buybacks[0]};
  };
  it('加收 10% 向上取整且至少 1 积分，消费真实积分并恢复原个体', () => {
    for(const [price,cost] of [[2,3],[5,6],[12,14],[30,33]])expect(M.buybackPrice(price)).toBe(cost);
    const {s,price,receipt}=sold(),cost=M.buybackPrice(price);
    expect(receipt.buybackPoints).toBe(cost);
    const result=command(s,'buyback',[receipt.id,cost]);
    expect(result.pointsDelta).toBe(-cost);expect(result.state.fish[0].id).toBe(receipt.fish.id);
    expect(command(result.state,'buyback',[receipt.id,cost]).pointsDelta).toBe(0);
  });
  it('旧客户端缺报价、错误报价、余额不足和超时均不扣分不恢复', () => {
    const {s,receipt}=sold();
    for(const args of [[receipt.id],[receipt.id,receipt.points]]) {
      const r=command(s,'buyback',args);expect(r.result).toBeNull();expect(r.pointsDelta).toBe(0);
    }
    expect(command(s,'buyback',[receipt.id,receipt.buybackPoints],context({points:receipt.buybackPoints-1})).result).toBeNull();
    s.now+=M.RULES.buybackHours;expect(M.buyback(s,receipt.id,F,receipt.buybackPoints)).toBeNull();
  });
  it('历史出售记录维持原价，旧的单参数请求仍兼容', () => {
    const {s,receipt}=sold();delete receipt.buybackPoints;
    expect(M.buybackCost(receipt)).toBe(receipt.points);
    expect(command(s,'buyback',[receipt.id]).pointsDelta).toBe(-receipt.points);
  });

  it('批量出售仅清空可售待养水族，按个体价格成交并保留最近的赎回报价', () => {
    const s = adopted();
    const farm = M.addFish(s, 'clown');
    const show = M.addFish(s, 'moonjelly');
    const first = M.addFish(s, 'clown');
    const old = M.addFish(s, 'blue');
    expect(M.place(s, farm.id, 0, F)).toBe(true);
    expect(M.placeShow(s, show.id, 0, F)).toBe(true);
    s.firstCompanionPending = first.id;
    M.sell(s, old.id, F);
    const waiting = Array.from({ length: M.RULES.buybackLimit + 2 }, (_, i) => M.addFish(s, i % 2 ? 'blue' : 'moonjelly'));
    const points = waiting.reduce((total, fish) => total + M.sellPrice(fish.kind, F), 0);
    const before = structuredClone(s);
    expect(M.quoteWaitingFishSale(s, F)).toMatchObject({ sold: waiting.length, points });
    expect(s).toEqual(before);

    const { state, result, pointsDelta } = command(s, 'sellAllWaitingFish');
    expect(result).toEqual({ sold: waiting.length, points });
    expect(pointsDelta).toBe(points);
    expect(state.lifetimeIncome).toBe(M.sellPrice(old.kind, F) + points);
    expect(state.fish).toEqual([farm, show, first]);
    expect(state.fishSlots).toEqual(before.fishSlots);
    expect(state.showSlots).toEqual(before.showSlots);
    expect(state.firstCompanionPending).toBe(first.id);
    expect(state.discoveries).toEqual(before.discoveries);
    expect(state.buybacks.map(entry => entry.fish)).toEqual(waiting.slice(-M.RULES.buybackLimit).reverse());
    for (const entry of state.buybacks) {
      expect(entry.points).toBe(M.sellPrice(entry.fish.kind, F));
      expect(entry.buybackPoints).toBe(M.buybackPrice(entry.points));
    }
    const latest = state.buybacks[0];
    const boughtBack = command(state, 'buyback', [latest.id, latest.buybackPoints]);
    expect(boughtBack.result).toEqual(latest.fish);
    expect(boughtBack.state.lifetimeIncome).toBe(state.lifetimeIncome);
    expect(command(state, 'sellAllWaitingFish')).toMatchObject({ result: null, pointsDelta: 0 });
  });
});

it('垂钓期间可领取任务水滴，保持垂钓收据、消耗和结果不变', () => {
  const started = command(adopted(), 'beginCast', ['bait']);
  const ctx = context({ dailyDone: [true, false, false] });
  const collected = command(started.state, 'claimAllDailyWater', [], ctx);
  expect(collected.result.water).toBe(M.RULES.dailyWaterTiers[0]);
  expect(collected.state).toMatchObject({ casting: true, castId: started.state.castId, freeUsed: started.state.freeUsed });
  const caught = landCast(collected.state, ctx);
  expect(caught.result.fish.kind).toBe('clown');
  expect(command(caught.state, 'claimAllDailyWater', [], ctx).result).toBeNull();
});

it('垂钓期间可领取任务水滴，保持垂钓收据、消耗和结果不变', () => {
  const started = command(adopted(), 'beginCast', ['bait']);
  const ctx = context({ dailyDone: [true, false, false] });
  const collected = command(started.state, 'claimAllDailyWater', [], ctx);
  expect(collected.result.water).toBe(M.RULES.dailyWaterTiers[0]);
  expect(collected.state).toMatchObject({ casting: true, castId: started.state.castId, freeUsed: started.state.freeUsed });
  const caught = landCast(collected.state, ctx);
  expect(caught.result.fish.kind).toBe('clown');
  expect(command(caught.state, 'claimAllDailyWater', [], ctx).result).toBeNull();
});

describe('垂钓窗口与收线凭据', () => {
  const pull = (state, ms = 0, id = state.castId) =>
    command(state, 'resolveCast', [id], context({ now: new Date(state.castRound.opensAt + ms),
      random() { throw new Error('收线时不得重新抽取'); } }));

  it.each([[.1,1],[.8,2],[.95,2],[.999,3]])('抽取 %s 时必须完成 %i 轮才可入账', (roll,count) => {
    const start = adopted();
    start.firstCastDone = true;
    const draws = [0, roll, .1];
    let s = command(start,'beginCast',['bait'],context({ random: () => draws.shift() })).state;
    expect(s.castRound.count).toBe(count);
    for (let i=1; i<=count; i++) {
      expect(s.fish).toEqual([]);
      expect(s.discoveries).toEqual({});
      expect(s.freeUsed).toBe(1);
      expect(s.castRound.index).toBe(i);
      expect(() => pull(s,-1)).toThrow('MANOR_COMMAND_INVALID');
      const before = s.castId;
      const next = pull(JSON.parse(JSON.stringify(s)), 4999);
      s = next.state;
      if (i < count) {
        expect(next.result.running).toBe(true);
        expect(() => pull(s,0,before)).toThrow('MANOR_COMMAND_INVALID');
      }
    }
    expect(s.fish).toHaveLength(1);
    expect(s.xp).toBe(start.xp + M.RULES.firstFishXp);
    expect(s.castDraw).toBeUndefined();
    expect(s.castRound).toBeUndefined();
    expect(() => command(s,'resolveCast',['old'])).toThrow('MANOR_COMMAND_INVALID');
  });
  it('超时会消耗机会，首钓引导保留，后续同一竿不能发鱼', () => {
    const start = command(adopted(),'beginCast',['bait']).state;
    const clean = ms => command(start,'resolveCast',[start.castId,'expire'],
      context({now:new Date(start.castRound.opensAt + ms)}));
    expect(() => clean(4999)).toThrow('MANOR_COMMAND_INVALID');
    const {state, result} = clean(5000);
    expect(result).toEqual({fish:null,escaped:true});
    expect(state).toMatchObject({ casting:false, freeUsed:1, firstCastDone:false, fish:[], xp:start.xp });
    expect(() => command(state,'resolveCast',[start.castId])).toThrow('MANOR_COMMAND_INVALID');
    const retry = command(state,'beginCast',['bait']).state;
    expect(pull(retry).result.fish.kind).toBe('clown');
  });
  it('保底上钩后第二轮超时，不发经验、不退饵、不重抽，也不累计新的空竿', () => {
    const start = {...adopted(),firstCastDone:true,freeUsed:3,bait:1,emptyCastStreak:5};
    const cast = command(start,'beginCast',['bait'],context({random:()=>.999})).state;
    const next = pull(cast).state;
    const late = pull(next,6000);
    expect(late.result.escaped).toBe(true);
    expect(late.state).toMatchObject({ fish:[],xp:start.xp,bait:0,emptyCastStreak:0,casting:false });
  });
  it('等待时可收菜，不改变本轮时限或奖励',()=>{
    const s=adopted();
    M.plant(s,0,'radish'); M.water(s,[0]); s.plots[0].next=s.now-1;
    const cast=command(s,'beginCast',['bait']).state;
    const harvested=command(cast,'harvest',[[0]]);
    expect(harvested.result).toHaveLength(1);
    expect(harvested.state.castRound).toEqual(cast.castRound);
    expect(pull(harvested.state).state.fish).toHaveLength(1);
  });
});
