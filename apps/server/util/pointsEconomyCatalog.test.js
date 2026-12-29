import { describe, expect, it } from 'vitest';
import {
  C4_POINTS_ECONOMY_VERSION,
  C5_POINTS_ECONOMY_VERSION,
  C6_POINTS_ECONOMY_VERSION,
  C7_POINTS_ECONOMY_VERSION,
  C9_POINTS_ECONOMY_VERSION,
  freeDrawsFor,
  ECONOMY_CATALOGS,
  getActiveEconomyVersion,
  getEconomyCatalogSnapshot,
  getEconomyRuntime,
  parseRuntimeFlag,
  POINTS_ECONOMY_VERSION,
} from './pointsEconomyCatalog.js';

describe('积分经济 C9 单一目录', () => {
  const snapshot = getEconomyCatalogSnapshot(C9_POINTS_ECONOMY_VERSION);

  it('固定经济版本并完整覆盖 7 个实用商品和 13 个积分框', () => {
    expect(snapshot.version).toBe(C9_POINTS_ECONOMY_VERSION);
    expect(snapshot.utilityItems.map(({ id, cost, purchaseLimit }) => [id, cost, purchaseLimit])).toEqual([
      ['ai_pack_starter', 60, 1],
      ['ai_pack_small', 240, null],
      ['ai_pack', 420, null],
      ['storage_128', 500, 1],
      ['storage_512', 1600, 1],
      ['storage_2g', 5200, 1],
      ['makeup_card', 600, null],
    ]);
    expect(snapshot.frameItems.map(({ id, cost, minLevel }) => [id, cost, minLevel])).toEqual([
      ['frame_mint', 80, 0],
      ['frame_ink', 160, 0],
      ['frame_moonstone', 240, 0],
      ['frame_gold', 700, 0],
      ['frame_sakura', 1000, 0],
      ['frame_sunset', 1400, 0],
      ['frame_ocean', 2000, 0],
      ['frame_aurora', 2800, 0],
      ['frame_flame', 3800, 0],
      ['frame_neon', 6000, 3],
      ['frame_galaxy', 9000, 4],
      ['frame_dragon', 12000, 5],
      ['frame_celestial', 16000, 6],
    ]);
    expect(snapshot.frameItems.reduce((sum, item) => sum + item.cost, 0)).toBe(55180);
  });

  it('C9 只增加四款永久背景，保留 C8 快照且开关失败关闭', () => {
    const previous = getEconomyCatalogSnapshot('points-economy-c8');
    expect(snapshot.utilityItems).toEqual(previous.utilityItems);
    expect(snapshot.frameItems).toEqual(previous.frameItems);
    expect(snapshot.freePolicy).toEqual(previous.freePolicy);
    expect(snapshot.paidPolicy).toEqual(previous.paidPolicy);
    expect(previous.backgroundItems).toBeUndefined();
    expect(snapshot.backgroundItems).toEqual([
      { id: 'background_mountains', cost: 600 },
      { id: 'background_sky', cost: 800 },
      { id: 'background_coast', cost: 1000 },
      { id: 'background_stars', cost: 1500 },
    ]);
    expect(
      getEconomyRuntime({ POINTS_ECONOMY_C8_ENABLED: 'true', POINTS_ECONOMY_C9_ENABLED: 'true' }).economyVersion,
    ).toBe('points-economy-c9');
    for (const value of [undefined, 'false', 'invalid']) {
      expect(
        getEconomyRuntime({ POINTS_ECONOMY_C8_ENABLED: 'true', POINTS_ECONOMY_C9_ENABLED: value }).economyVersion,
      ).toBe('points-economy-c8');
    }
  });

  it('C7 增加补签卡但不改变 C6 商品、奖池与限兑快照', () => {
    const snapshot = getEconomyCatalogSnapshot(C7_POINTS_ECONOMY_VERSION);
    const previous = getEconomyCatalogSnapshot(C6_POINTS_ECONOMY_VERSION);
    expect(snapshot.utilityItems.at(-1)).toMatchObject({ id: 'makeup_card', cost: 300 });
    expect(snapshot.utilityItems.slice(0, -1)).toEqual(previous.utilityItems);
    expect(snapshot.frameItems).toEqual(previous.frameItems);
    expect(snapshot.freePolicy).toEqual(previous.freePolicy);
    expect(snapshot.paidPolicy).toEqual(previous.paidPolicy);
    expect(getEconomyRuntime({ POINTS_ECONOMY_C6_ENABLED: 'true', POINTS_ECONOMY_C7_ENABLED: 'true' })).toMatchObject({
      economyVersion: C7_POINTS_ECONOMY_VERSION,
      c5Active: true,
      requireWriteVersion: true,
    });
    expect(
      getEconomyRuntime({ POINTS_ECONOMY_C6_ENABLED: 'true', POINTS_ECONOMY_C7_ENABLED: 'invalid' }).economyVersion,
    ).toBe(C6_POINTS_ECONOMY_VERSION);
  });

  it('C8 只调高补签卡价格，开启优先、关闭或未知值回退 C7', () => {
    const previous = getEconomyCatalogSnapshot(C7_POINTS_ECONOMY_VERSION);
    expect(snapshot.utilityItems.slice(0, -1)).toEqual(previous.utilityItems.slice(0, -1));
    expect(snapshot.frameItems).toEqual(previous.frameItems);
    expect(snapshot.freePolicy).toEqual(previous.freePolicy);
    expect(snapshot.paidPolicy).toEqual(previous.paidPolicy);
    expect(getEconomyRuntime({ POINTS_ECONOMY_C7_ENABLED: 'true', POINTS_ECONOMY_C8_ENABLED: 'true' })).toMatchObject({
      economyVersion: 'points-economy-c8',
      c5Active: true,
      requireWriteVersion: true,
    });
    for (const flag of ['false', 'invalid']) {
      expect(
        getEconomyRuntime({ POINTS_ECONOMY_C7_ENABLED: 'true', POINTS_ECONOMY_C8_ENABLED: flag }).economyVersion,
      ).toBe(C7_POINTS_ECONOMY_VERSION);
    }
  });

  it('C6 保留 C5 价格快照与限购能力', () => {
    expect(getEconomyCatalogSnapshot(C5_POINTS_ECONOMY_VERSION).frameItems[0].cost).toBe(220);
    expect(getEconomyRuntime({ POINTS_ECONOMY_C6_ENABLED: 'true' })).toMatchObject({
      economyVersion: C6_POINTS_ECONOMY_VERSION,
      c5Active: true,
      requireWriteVersion: true,
    });
  });

  it('保留已发布 C4 快照，限兑规则只进入 C5', () => {
    expect(getEconomyCatalogSnapshot(C4_POINTS_ECONOMY_VERSION).utilityItems.map((item) => item.purchaseLimit)).toEqual(
      [null, null, null, null, null],
    );
  });

  it('免费池仅发积分与 AI，付费池权重严格为 1000 且保底权重为 170', () => {
    expect(snapshot.freePolicy.pool.reduce((sum, item) => sum + item.weight, 0)).toBe(1000);
    expect(new Set(snapshot.freePolicy.pool.map((item) => item.kind))).toEqual(new Set(['points', 'ai_pack']));
    expect(snapshot.freePolicy.countsPaidPity).toBe(false);
    expect(snapshot.paidPolicy.pool.reduce((sum, item) => sum + item.weight, 0)).toBe(1000);
    expect(
      snapshot.paidPolicy.pool.filter((item) => item.tier === 'rare').reduce((sum, item) => sum + item.weight, 0),
    ).toBe(170);
    expect(snapshot.paidPolicy).toMatchObject({ singleCost: 170, tenCost: 1600, cardOverflowPoints: 120 });
  });

  it('C11 免费池仅积分，期望 3.5，价格不变且 C10 目录不被修改', () => {
    const old = getEconomyCatalogSnapshot('points-economy-c10');
    const current = getEconomyCatalogSnapshot('points-economy-c11');
    expect(current.freePolicy).toMatchObject({ poolVersion: 'c11-free-v1', countsPaidPity: false });
    expect(current.freePolicy.pool.map((p) => [p.kind, p.amount, p.weight])).toEqual([
      ['points', 2, 200], ['points', 3, 600], ['points', 5, 180], ['points', 20, 20],
    ]);
    expect(current.freePolicy.pool.reduce((s, p) => s + p.weight, 0)).toBe(1000);
    expect(current.freePolicy.pool.reduce((s, p) => s + p.weight * p.amount, 0) / 1000).toBe(3.5);
    expect(current.utilityItems.map((p) => [p.id, p.cost, p.bonusTokens])).toEqual(old.utilityItems.map((p) => [p.id, p.cost, p.bonusTokens]));
    expect(ECONOMY_CATALOGS['points-economy-c11'].utilityItems.filter((p) => p.effect === 'ai_pack').every((p) => !p.desc.includes('每日等级'))).toBe(true);
    expect(ECONOMY_CATALOGS['points-economy-c10'].utilityItems.some((p) => p.desc.includes('每日等级'))).toBe(true);
    expect(getActiveEconomyVersion({ POINTS_ECONOMY_C11_ENABLED: 'true', POINTS_ECONOMY_C10_ENABLED: 'true' })).toBe('points-economy-c11');
    expect(getActiveEconomyVersion({ POINTS_ECONOMY_C11_ENABLED: 'false', POINTS_ECONOMY_C10_ENABLED: 'true' })).toBe('points-economy-c10');
  });

  it('运行时开关未知值失败关闭', () => {
    expect(parseRuntimeFlag('true', false)).toBe(true);
    expect(parseRuntimeFlag('false', true)).toBe(false);
    expect(parseRuntimeFlag('unexpected', true)).toBe(false);
  });

  it('C12 仅开放 2 GB 档二次兑换、降低常规 AI 商品到账并沿用 C11 奖池', () => {
    const previous = getEconomyCatalogSnapshot('points-economy-c11');
    const current = getEconomyCatalogSnapshot('points-economy-c12');
    expect(current.utilityItems).toEqual(previous.utilityItems.map((item) => {
      if (item.id === 'storage_2g') return { ...item, purchaseLimit: 2, purchaseCosts: [5200, 6500] };
      if (item.id === 'ai_pack_small') return { ...item, bonusTokens: 200_000 };
      if (item.id === 'ai_pack') return { ...item, bonusTokens: 400_000 };
      return item;
    }));
    expect(current.paidPolicy).toEqual(previous.paidPolicy);
    expect(current.freePolicy).toEqual(previous.freePolicy);
    expect(getActiveEconomyVersion({ POINTS_ECONOMY_C12_ENABLED: 'false', POINTS_ECONOMY_C11_ENABLED: 'true' })).toBe(previous.version);
  });

  it('已开启 C12 的环境部署后默认使用 C16，逐级关闭可退回 C12', () => {
    const env = { POINTS_ECONOMY_C12_ENABLED: 'true', POINTS_ECONOMY_C11_ENABLED: 'true' };
    expect(getActiveEconomyVersion(env)).toBe('points-economy-c16');
    expect(getEconomyRuntime(env).catalog.utilityItems.filter((item) => item.effect === 'ai_pack').map((item) => [item.id, item.cost, item.bonusTokens]))
      .toEqual([['ai_pack_starter', 60, 50_000], ['ai_pack_small', 240, 150_000], ['ai_pack', 420, 300_000]]);
    env.POINTS_ECONOMY_C16_ENABLED = 'false';
    expect(getActiveEconomyVersion(env)).toBe('points-economy-c15');
    env.POINTS_ECONOMY_C15_ENABLED = 'false';
    expect(getActiveEconomyVersion(env)).toBe('points-economy-c14');
    env.POINTS_ECONOMY_C14_ENABLED = 'false';
    expect(getActiveEconomyVersion(env)).toBe('points-economy-c13');
    env.POINTS_ECONOMY_C13_ENABLED = 'false';
    expect(getActiveEconomyVersion(env)).toBe('points-economy-c12');
  });

  it('C16 只把满级免费次数提高到 5 次，商品与奖池沿用 C15', () => {
    const draws = (version) => [1, 2, 3, 5, 6, 9, 10, 14, 15].map((level) => freeDrawsFor(level, version));
    expect(draws(POINTS_ECONOMY_VERSION)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 5]);
    for (const version of [C4_POINTS_ECONOMY_VERSION, C5_POINTS_ECONOMY_VERSION, 'points-economy-c15'])
      expect(draws(version)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 3]);
    expect({ ...getEconomyCatalogSnapshot('points-economy-c16'), version: 'points-economy-c15' })
      .toEqual(getEconomyCatalogSnapshot('points-economy-c15'));
  });

  it('写协议不能被环境变量降级', () => {
    expect(
      getEconomyRuntime({
        POINTS_ECONOMY_C4_ENABLED: 'true',
        POINTS_ECONOMY_C5_ENABLED: 'true',
        POINTS_ECONOMY_REQUIRE_WRITE_VERSION: 'false',
      }).requireWriteVersion,
    ).toBe(true);
    expect(
      getEconomyRuntime({ POINTS_ECONOMY_C4_ENABLED: 'true', POINTS_ECONOMY_C5_ENABLED: 'false' }).economyVersion,
    ).toBe(C4_POINTS_ECONOMY_VERSION);
  });
});
