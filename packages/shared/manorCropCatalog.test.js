import { describe, expect, it } from 'vitest';
import { createManor, executeManorCommand, manorModel as M } from './manor.js';

import { priorCrops } from './manorV8Migration.js';

function context(hours, points) {
  const now = new Date(Date.UTC(2026, 11, 1) + hours * 3600000);
  const dayKey = now.toISOString().slice(0, 10).replaceAll('-', '');
  return { now, points, calendar: { dayKey, weekKey: '202649', utcOffsetMinutes: 0 } };
}

function run(s, hours, action, ...args) {
  return executeManorCommand(s, { action, args }, context(hours, s.wallet));
}

function start(lv = 30) {
  const { state } = run(createManor(context(0, 500)), 0, 'adopt');
  return Object.assign(state, { guide: null, xp: M.RULES.levels[lv - 1], water: 100, seeds: {} });
}

describe('庄园 V8 正式目录', () => {
  it('已上线作物的库存单价、奖励专属资格和工坊用途不变', () => {
    expect(M.CROPS.corn.bait).toBe('bait');
    expect(M.CROPS.rainbowcorn.bait).toBe('rainbowBait');
    expect(M.CROPS.moonorchid.fertilizer).toBe('legend');
    expect(Object.keys(M.CROPS)).toHaveLength(32);
    expect(M.RARE).toEqual(['rainbowcorn', 'starpumpkin', 'moonorchid']);
    for (const [key, [, , harvests, sell]] of Object.entries(priorCrops)) {
      expect(M.CROPS[key]).toMatchObject({ harvests, sell });
    }
  });

  it.each(Object.entries(M.CROPS))('%s 从解锁、购买、首浇到逐轮收获、售罄均守恒', (key, c) => {
    for (const n of [c.unlock, c.first, c.harvests, c.water, c.sell, c.xp]) {
      expect(Number.isSafeInteger(n) && n > 0).toBe(true);
    }
    expect(c.water).toBeLessThanOrEqual(M.RULES.waterCap);
    expect(c.unlock).toBeLessThanOrEqual(M.RULES.levels.length);
    expect(Number.isSafeInteger(c.every)).toBe(true);
    if (c.harvests === 1) expect(c.every).toBe(0);
    else expect(c.every).toBeGreaterThan(0);
    if (c.unlock > 1) {
      expect(run(start(c.unlock - 1), 0, 'buySeed', key, 1).result).toBe(false);
    }
    const buy = run(start(c.unlock), 0, 'buySeed', key, 1);
    let s = buy.state;
    expect(buy.result).toBe(c.price !== null);
    expect(buy.pointsDelta).toBe(c.price === null ? 0 : -c.price);
    if (c.price === null) {
      expect(M.RARE).toContain(key);
      M.grantSeed(s, key, 1, 'test');
      M.grantSeed(s, key, 1, 'test');
    } else {
      expect(Number.isSafeInteger(c.price) && c.price > 0).toBe(true);
      expect(c.sell * c.harvests).toBeGreaterThan(c.price);
    }
    s = run(s, 0, 'plant', 0, key).state;
    expect(s.seeds[key]).toBe(0);
    s.water = c.water - 1;
    s = run(s, 0, 'water', [0]).state;
    expect(s.water).toBe(c.water - 1);
    expect(M.plotState(s, 0)).toBe('dry');
    s.water++;
    s = run(s, 0, 'water', [0]).state;
    expect(s.water).toBe(0);
    expect(M.plotState(s, 0)).toBe('growing');
    let hours = c.first;
    for (let round = 1; round <= c.harvests; round++) {
      expect(run(s, hours - 1 / 60, 'harvest', [0]).result).toEqual([]);
      const result = run(s, hours, 'harvest', [0]);
      expect(result.result).toMatchObject([{ key, quantity: 1, xp: c.xp + (round === 1 ? M.RULES.firstCropXp : 0) }]);
      s = result.state;
      expect(run(s, hours, 'harvest', [0]).result).toEqual([]);
      if (round < c.harvests) hours += c.every;
    }
    expect(M.plotState(s, 0)).toBe(c.type === 'flower' ? 'bloom' : 'empty');
    const sale = run(s, hours, 'sellAllCrops');
    expect(sale.pointsDelta).toBe(c.sell * c.harvests);
    expect(sale.state.wallet).toBe(500 - (c.price ?? 0) + c.sell * c.harvests);
    expect(run(sale.state, hours, 'sellCrop', key, 1).pointsDelta).toBe(0);
  });

  it('混合首浇只扣成功地块，跳过已浇和余水不足的地块', () => {
    let s = start();
    s.seeds = { pineapple: 1, rice: 1, cotton: 1 };
    for (const [i, key] of Object.keys(s.seeds).entries()) s = run(s, 0, 'plant', i, key).state;
    s.water = 14;
    const initial = structuredClone(s);
    expect(M.quoteWater(s, [0, 1, 2])).toEqual({ done: [0, 2], spent: 14 });
    expect(M.quoteWater(s, [1, 1, 0, 2])).toEqual({ done: [1, 2], spent: 12 });
    expect(s).toEqual(initial);
    expect(() => run(s, 0, 'water', [0, 0])).toThrow('MANOR_COMMAND_INVALID');
    const watered = run(s, 0, 'water', [0, 1, 2]);
    expect(watered.result).toEqual([0, 2]);
    expect(watered.state.water).toBe(0);
    watered.state.water = 8;
    expect(run(watered.state, 0, 'water', [0, 1, 2]).result).toEqual([1]);
  });

  it('水桶只能装下 2 滴时保留当天余额，混种首浇后按实际空间续领', () => {
    const s = start();
    s.seeds = { cotton: 1, pineapple: 1 };
    M.plant(s, 0, 'cotton');
    M.plant(s, 1, 'pineapple');
    s.water = 98;
    s.dailyDone = [true, true, true];
    const claim = state => executeManorCommand(state, { action: 'claimAllDailyWater', args: [] },
      { ...context(0, state.wallet), dailyDone: s.dailyDone });
    expect(M.availableDailyWater(s)).toBe(2);
    const first = claim(s);
    expect(first.result).toEqual({ water: 2, pending: 18 });
    expect(M.availableDailyWater(first.state)).toBe(0);
    expect(claim(first.state).result).toBeNull();
    const watered = run(first.state, 0, 'water', [0, 1]).state;
    expect(watered.water).toBe(86);
    const next = claim(watered);
    expect(next.result).toEqual({ water: 14, pending: 4 });
    expect(next.state.water).toBe(100);
    expect(next.pointsDelta).toBe(0);
  });

  it('四季豆整株仅授粉一次，复收补水和施肥各自有上限，不重复结算', () => {
    let s = start();
    s.beehive = { purchasedAt: 0, pollen: 3 };
    s.fertilizers.legend = 5;
    s = run(s, 0, 'buySeed', 'greenbean', 1).state;
    s = run(s, 0, 'plant', 0, 'greenbean').state;
    s = run(s, 0, 'water', [0]).state;
    expect(run(s, 0, 'waterRegrowth', [0]).result).toEqual([]);
    s = run(s, 0, 'pollinate', 0).state;
    s = run(s, 10, 'harvest', [0], true).state;
    expect(s.water).toBe(91);
    expect(s.crops.greenbean).toBe(2);
    expect(run(s, 10, 'pollinate', 0).result).toBe(false);
    expect(run(s, 10, 'waterRegrowth', [0]).result).toEqual([]);
    s = run(s, 10, 'fertilize', 0, 'legend', 2).state;
    expect(M.remaining(s, 0)).toBe(3.5);
    expect(M.fertilizerRoom(s, 0)).toBe(0);
    s = run(s, 13.5, 'harvest', [0], true).state;
    expect(s.water).toBe(91);
    expect(run(s, 13.5, 'sellAllCrops').state.wallet).toBe(509);
  });
});
