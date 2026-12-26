import { describe, it, expect } from 'vitest';
import { createManor, MANOR_VERSION, manorModel as M, projectManor } from './manor.js';
import { migrateManorV8, priorCrops } from './manorV8Migration.js';

const at = Date.UTC(2026, 11, 25);
const context = { now: new Date(at), calendar: { dayKey: '20261225', weekKey: '202652', utcOffsetMinutes: 0 }, points: 100 };
function fixture() {
  const s = createManor(context);
  M.adopt(s);
  delete s.wallet;
  return Object.assign(s, { version: 'knowledge-manor-v6', xp: M.RULES.levels.at(-1), guide: null });
}

describe('一次性转换庄园存档', () => {
  it.each(Object.entries(priorCrops))('%s 逐轮保留投入与剩余收获，转换不会替用户自动收取', (key, [first, every, rounds, sell]) => {
    for (let done = 0; done < rounds; done++) {
      const s = fixture();
      const duration = done ? every : first;
      const bonus = M.CROPS[key].type === 'multi' && key !== 'tea';
      Object.assign(s.plots[0], { crop: key, planted: s.now, watered: s.now, next: s.now + duration - 1,
        done, accel: 1, pollinated: bonus, pollinationPending: bonus });
      const before = structuredClone(s);
      const migrated = migrateManorV8(s, at + 3600000);
      expect(s).toEqual(before);
      expect(migrated).toEqual({ ...s, version: MANOR_VERSION, plots: s.plots.map((p, i) =>
        i ? p : { ...p, next: s.now + (done ? M.CROPS[key].every : M.CROPS[key].first) - 1 }) });
      expect(migrateManorV8(migrated, at + 86400000)).toBe(migrated);
      for (let r = done; r < rounds; r++) {
        migrated.now = migrated.plots[0].next;
        expect(M.harvest(migrated, [0, 0])).toHaveLength(1);
        expect(M.harvest(migrated, [0])).toEqual([]);
      }
      expect(migrated.crops[key] * M.CROPS[key].sell).toBe((rounds - done + Number(bonus)) * sell);
      if (key === 'moonorchid') expect(migrated.fertilizers.legend).toBe(rounds - done);
    }
  });

  it('仅对未浇水的涨价地块补差，已浇水不追扣，已成熟和已剪完的花保持原样', () => {
    const s = fixture();
    for (const [i, crop] of ['strawberry', 'potato', 'corn', 'blueberry', 'lavender', 'tomato'].entries()) {
      Object.assign(s.plots[i], { crop, planted: s.now - 100 });
      if (i >= 3) Object.assign(s.plots[i], { watered: s.now - 90, next: s.now - 1 });
    }
    s.plots[4].done = 3;
    s.plots[5].done = 2;
    s.plots[5].wateredRound = 1;
    const v = migrateManorV8(s, at);
    expect(v).toEqual({ ...s, version: MANOR_VERSION, water: s.water + 3 });
    expect(M.plotState(v, 4)).toBe('bloom');
    expect(M.harvest(v, [4])).toEqual([]);
    expect(migrateManorV8(v, at).water).toBe(s.water + 3);
  });

  it('按真实经过时间提前成熟，离线不跳轮，不回退已用肥效', () => {
    const s = fixture();
    Object.assign(s.plots[0], { crop: 'lavender', planted: s.now, watered: s.now, next: s.now + 12, accel: 12, done: 1 });
    const v = migrateManorV8(s, at + 3600000);
    expect(v.plots[0]).toMatchObject({ next: s.now + 1, accel: 12, done: 1 });
    const result = projectManor(v, { ...context, now: new Date(at + 3600000) });
    expect(M.plotState(result, 0)).toBe('ripe');
    expect(M.harvest(result, [0])).toHaveLength(1);
    expect(result.plots[0].next).toBe(result.now + 12);
  });

  it.each([96, 97, 100])('原桶有 %i 滴时，蓝莓补差只发一次，未装下的水优先抵扣首浇', water => {
    const s = Object.assign(fixture(), { version: 'knowledge-manor-v7', water });
    Object.assign(s.plots[0], { crop: 'blueberry', planted: s.now });
    const v = migrateManorV8(s, at);
    expect(v.water).toBe(100);
    expect(v.waterReserve ?? 0).toBe(water - 96);
    expect(migrateManorV8(v, at)).toBe(v);
    expect(M.water(v, [0, 0])).toEqual([0]);
    expect(v.water).toBe(water - 5);
    expect(v.waterReserve).toBeUndefined();
    expect(M.water(v, [0])).toEqual([]);
    expect(v.water).toBe(water - 5);
  });

  it('多块地补差跨日保留，复收补水与批量首浇共用余额，铲除不会损失补偿', () => {
    const s = Object.assign(fixture(), { version: 'knowledge-manor-v7', water: 100 });
    for (const p of s.plots) Object.assign(p, { crop: 'blueberry', planted: s.now });
    Object.assign(s.plots[0], { watered: s.now, next: s.now + 24, done: 1 });
    const v = migrateManorV8(s, at);
    expect(v.waterReserve).toBe(28);
    expect(M.waterRegrowth(v, [0, 0])).toHaveLength(1);
    expect(v).toMatchObject({ water: 100, waterReserve: 25 });
    M.remove(v, 1);
    const later = projectManor(v, { ...context, now: new Date(at + 86400000),
      calendar: { ...context.calendar, dayKey: '20261226' } });
    expect(later.waterReserve).toBe(25);
    expect(M.water(later, [2, 3, 4])).toEqual([2, 3, 4]);
    expect(later.water).toBe(98);
    expect(later.waterReserve).toBeUndefined();
  });

  it('拒绝未知版本、异常库存、原桶超限及不合法地块，正式入口拒绝漏迁存档', () => {
    const s = fixture();
    expect(() => projectManor(s, context)).toThrow('MANOR_VERSION_UNSUPPORTED');
    expect(() => migrateManorV8({ ...s, version: 'unknown' }, at)).toThrow('INVALID_VERSION');
    expect(() => migrateManorV8({ ...s, crops: { carrot: -1 } }, at)).toThrow('INVALID_STOCK');
    Object.assign(s.plots[0], { crop: 'blueberry', planted: s.now });
    expect(() => migrateManorV8({ ...s, water: 101 }, at)).toThrow('INVALID_WATER');
    expect(() => migrateManorV8({ ...s, waterReserve: 1 }, at)).toThrow('INVALID_WATER');
    s.plots[0].done = 5;
    expect(() => migrateManorV8(s, at)).toThrow('INVALID_STAGE');
  });
});
