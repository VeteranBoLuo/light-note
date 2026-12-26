// 仅离线转换与对照测试使用。旧目录固定为首轮时长、复收间隔、总轮数、每份售价。
import { MANOR_VERSION, manorModel as model } from './manor.js';

export const priorCrops = Object.freeze({
  radish: [4, 0, 1, 3],
  tomato: [10, 6, 3, 2],
  carrot: [12, 0, 1, 5],
  corn: [48, 0, 1, 6],
  strawberry: [24, 12, 4, 4],
  lavender: [36, 24, 3, 3],
  pumpkin: [48, 0, 1, 14],
  lettuce: [6, 0, 1, 4],
  eggplant: [18, 16, 3, 5],
  sunflower: [30, 18, 2, 9],
  pepper: [28, 16, 4, 6],
  blueberry: [48, 24, 5, 8],
  pea: [8, 0, 1, 6],
  potato: [20, 0, 1, 9],
  cucumber: [16, 12, 4, 4],
  rosemary: [24, 24, 3, 4],
  watermelon: [36, 0, 1, 15],
  grape: [40, 20, 4, 8],
  tea: [60, 36, 4, 10],
  rainbowcorn: [24, 0, 1, 20],
  starpumpkin: [48, 0, 1, 40],
  moonorchid: [72, 48, 3, 30],
});

const target = 'knowledge-manor-v8';
const count = n => Number.isSafeInteger(n) && n >= 0;
function requireValid(ok, field) {
  if (!ok) throw new Error('MANOR_V8_INVALID_' + field);
}

function validateStock(stock, catalog) {
  requireValid(stock && typeof stock === 'object' && !Array.isArray(stock), 'INVENTORY');
  for (const [key, quantity] of Object.entries(stock)) {
    requireValid(Object.hasOwn(catalog, key) && count(quantity), 'STOCK');
  }
}

// 只生成新对象，永不发放收获物或积分。转换前后用同一截止时刻，不能用上次存档时间。
export function migrateManorV8(saved, atMs) {
  requireValid(MANOR_VERSION === target && Number.isSafeInteger(atMs), 'TARGET');
  if (saved?.version === target) return saved;
  requireValid(/^knowledge-manor-v[1-7]$/.test(saved?.version), 'VERSION');
  const s = structuredClone(saved);
  requireValid(Number.isFinite(s.now) && Number.isFinite(s.clockOrigin) && count(s.xp), 'CLOCK');
  requireValid(count(s.water) && s.water <= model.RULES.waterCap && !Object.hasOwn(s, 'waterReserve'), 'WATER');
  requireValid(Array.isArray(s.plots) && s.plots.length === model.RULES.plotCount, 'PLOTS');
  validateStock(s.seeds, priorCrops);
  validateStock(s.crops, priorCrops);
  validateStock(s.fertilizers, model.FERT);
  const now = Math.max(s.now, (atMs - s.clockOrigin) / 3600000);
  let water = 0;
  for (const [i, p] of s.plots.entries()) {
    requireValid(p && typeof p === 'object' && count(p.done), 'PLOT');
    p.wateredRound ??= null;
    if (p.crop === null) {
      requireValid(!p.done && p.watered === null && p.next === null && !p.pollinationPending, 'EMPTY');
      continue;
    }
    requireValid(Object.hasOwn(priorCrops, p.crop) && i < model.plotsOpen(model.level(s)), 'CROP');
    const [first, every, rounds, sell] = priorCrops[p.crop];
    const crop = model.CROPS[p.crop];
    requireValid(crop?.harvests === rounds && crop.sell === sell && crop.first <= first && crop.every <= every, 'CATALOG');
    const bloom = crop.type === 'flower' && p.done === rounds;
    requireValid((p.done < rounds || bloom) && Number.isFinite(p.planted) && p.planted <= now, 'STAGE');
    requireValid(!p.pollinationPending || (p.pollinated === true && crop.type === 'multi'), 'POLLINATION');
    requireValid(p.wateredRound === null || (crop.type === 'multi' && count(p.wateredRound) &&
      p.wateredRound > 0 && p.wateredRound <= p.done), 'REGROWTH');
    if (p.watered === null) {
      requireValid(!p.done && p.next === null && !p.pollinated && !p.accel, 'DRY');
      water += Math.max(0, crop.water - 5);
      continue;
    }
    const before = p.done ? every : first;
    const after = p.done ? crop.every : crop.first;
    requireValid(Number.isFinite(p.watered) && p.watered >= p.planted && p.watered <= now &&
      Number.isFinite(p.next) && p.next >= p.watered && p.next <= now + before + 1e-8, 'DEADLINE');
    requireValid(Number.isFinite(p.accel) && p.accel >= 0 && p.accel <= before / 2 + 1e-8, 'ACCEL');
    if (bloom) requireValid(p.next <= now, 'BLOOM');
    // next 已扣除施肥和补水。只减周期差，保留已用额度，离线跨过多轮也只能收当前轮。
    if (p.next > now) p.next = Math.max(now, p.next - (before - after));
  }
  // 只为这次补偿保留超出桶容量的部分，日常领取仍受水桶上限约束。
  const refill = Math.min(water, model.RULES.waterCap - s.water);
  s.water += refill;
  if (water > refill) s.waterReserve = water - refill;
  if (s.version === 'knowledge-manor-v1') {
    s.emptyCastStreak = 0;
    delete s.castPity;
  }
  s.dailyWaterBonusClaimed ??= 0;
  s.version = target;
  return s;
}
