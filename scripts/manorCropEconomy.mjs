// node scripts/manorCropEconomy.mjs > /tmp/manor-crops.json
// 只操作内存中的新庄园，比较两份目录在相同供水、上线时刻和收割策略下的现金流。
import assert from 'node:assert/strict';
import current, { createGardenModel } from '../packages/shared/manorModel.js';
import { manorCropCatalog as crops } from '../packages/shared/manorCropCatalog.js';

import { priorCrops } from '../packages/shared/manorV8Migration.js';

const days = 90;
const schedules = [[0], [0, 12], [0, 6, 12], [0, 8, 16], [0, 4, 8, 12, 16]];
const income = [10, 15, 20, 30, 40];

function simulate(model, plan, visits, dailyWater, replenish) {
  const { waterCap, regrowthWater, levels } = model.RULES;
  assert.equal(plan.length, model.RULES.plotCount);
  const initial = 2000;
  const s = model.create();
  Object.assign(s, { water: 0, adopted: true, guide: null, xp: levels.at(-1), wallet: initial });
  const ids = s.plots.map((_, index) => index);
  let balance = 0, spent = 0, lost = 0, plants = 0, harvests = 0, boosts = 0;

  for (let day = 0; day <= days; day++) {
    // 供水为假设预算，可在当天分次领取。跨日只保留桶内余水。
    let pending = day === days ? 0 : dailyWater;
    function claim() {
      const amount = Math.min(pending, waterCap - s.water);
      s.water += amount;
      pending -= amount;
    }
    for (const hour of day === days ? [0] : visits) {
      s.now = (day + 1) * 24 + hour;
      claim();
      const got = model.harvest(s, ids);
      if (got.length) {
        harvests += got.length;
        for (const { key } of got) balance += model.CROPS[key].sell;
        model.sellAllCrops(s);
        for (const { i } of got) {
          if (model.plotState(s, i) === 'bloom') model.remove(s, i);
        }
      }
      // 截止时刻只收不种，未收获的在田作物不折算积分。
      if (day === days) break;
      if (replenish) {
        const used = model.waterRegrowth(s, ids).length;
        boosts += used;
        spent += used * regrowthWater;
        claim();
      }
      for (const i of ids) {
        const key = plan[i];
        const crop = model.CROPS[key];
        const cost = model.firstWaterCost(key);
        if (s.plots[i].crop || s.water < cost) continue;
        assert(model.buySeed(s, key, 1) && model.plant(s, i, key));
        assert.deepEqual(model.water(s, [i]), [i]);
        balance -= crop.price;
        plants++;
        spent += cost;
        claim();
      }
    }
    lost += pending;
  }
  const net = s.wallet - initial;
  assert.equal(net, balance);
  assert.equal(spent + lost + s.water, dailyWater * days);
  return { net, spent, lost, left: s.water, plants, harvests, boosts, open: s.plots.filter(p => p.crop).length };
}

function scenarios(model, plan) {
  const multi = plan.some(key => model.CROPS[key].type === 'multi');
  return schedules.map(visits => income.map(water => {
    const base = simulate(model, plan, visits, water, false);
    return [base, multi ? simulate(model, plan, visits, water, true) : base];
  }));
}

function compare(model) {
  const results = {};
  for (const [key, crop] of Object.entries(model.CROPS)) {
    if (crop.price !== null) results[key] = scenarios(model, Array(model.RULES.plotCount).fill(key));
  }
  return results;
}

const baselineModel = createGardenModel(Object.fromEntries(Object.entries(priorCrops).map(([key, [first, every]]) =>
  [key, { ...crops[key], first, every, water: 5 }])));
// 固定搭配样例，按地块顺序用水。对比快慢作物混种，不声明为全局最优解。
const mixes = [
  ['blueberry', 4, 'pumpkin'], ['blueberry', 6, 'pineapple'], ['tea', 4, 'pineapple'],
  ['tea', 6, 'cotton'], ['blueberry', 4, 'cotton'], ['pumpkin', 4, 'pineapple'],
  ['grape', 4, 'zucchini'], ['grape', 4, 'cotton'], ['dragonfruit', 4, 'kumquat'],
].map(([first, count, second]) => {
  const rest = current.RULES.plotCount - count;
  const plan = [...Array(count).fill(first), ...Array(rest).fill(second)];
  return { plots: { [first]: count, [second]: rest }, results: scenarios(current, plan) };
});

console.log(JSON.stringify({
  days, schedules, income, crops, mixes, all: compare(current),
  baseline: compare(baselineModel), original: baselineModel.CROPS, defaultWater: 5,
}));
