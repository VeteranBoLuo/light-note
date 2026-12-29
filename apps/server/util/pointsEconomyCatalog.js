import { MAKEUP_WINDOW_DAYS } from '@lightnote/shared';
// 积分经济单一事实源：仅包含纯数据与纯函数，禁止依赖数据库、HTTP 或用户状态。
// 任意价格、概率或等级门槛变更都必须升级版本并同步快照测试。

export const LEGACY_POINTS_ECONOMY_VERSION = 'points-economy-c3';
export const C4_POINTS_ECONOMY_VERSION = 'points-economy-c4';
export const C5_POINTS_ECONOMY_VERSION = 'points-economy-c5';
export const C6_POINTS_ECONOMY_VERSION = 'points-economy-c6';
export const C7_POINTS_ECONOMY_VERSION = 'points-economy-c7';
export const C8_POINTS_ECONOMY_VERSION = 'points-economy-c8';
export const C9_POINTS_ECONOMY_VERSION = 'points-economy-c9';
export const C10_POINTS_ECONOMY_VERSION = 'points-economy-c10';
export const C11_POINTS_ECONOMY_VERSION = 'points-economy-c11';
export const C12_POINTS_ECONOMY_VERSION = 'points-economy-c12';
export const C13_POINTS_ECONOMY_VERSION = 'points-economy-c13';
export const C14_POINTS_ECONOMY_VERSION = 'points-economy-c14';
export const C15_POINTS_ECONOMY_VERSION = 'points-economy-c15';
export const C16_POINTS_ECONOMY_VERSION = 'points-economy-c16';
export const POINTS_ECONOMY_VERSION = C16_POINTS_ECONOMY_VERSION;

const LEGACY_UTILITY_ITEMS = [
  {
    id: 'ai_pack_small',
    type: 'consumable',
    name: 'AI 轻量加油包',
    desc: '+30 万 tokens · 永久有效，每日等级额度用完后自动使用',
    cost: 90,
    effect: 'ai_pack',
    bonusTokens: 300_000,
  },
  {
    id: 'ai_pack',
    type: 'consumable',
    name: 'AI 加油包',
    desc: '+60 万 tokens · 永久有效，每日等级额度用完后自动使用',
    cost: 150,
    effect: 'ai_pack',
    bonusTokens: 600_000,
  },
  {
    id: 'storage_128',
    type: 'consumable',
    name: '扩容包 128MB',
    desc: '云空间永久 +128MB，低门槛扩容',
    cost: 250,
    effect: 'storage',
    storageMb: 128,
  },
  {
    id: 'storage_512',
    type: 'consumable',
    name: '扩容包 512MB',
    desc: '云空间永久 +512MB，叠加在等级配额之上',
    cost: 800,
    effect: 'storage',
    storageMb: 512,
  },
  {
    id: 'storage_2g',
    type: 'consumable',
    name: '扩容包 2GB',
    desc: '云空间永久 +2GB，大文件用户长期扩容',
    cost: 2500,
    effect: 'storage',
    storageMb: 2048,
  },
];

const C4_UTILITY_ITEMS = LEGACY_UTILITY_ITEMS.map((item) => ({
  ...item,
  cost: {
    ai_pack_small: 240,
    ai_pack: 420,
    storage_128: 500,
    storage_512: 1600,
    storage_2g: 5200,
  }[item.id],
}));

// C5 保留 C4 的全部价格与到账值，只把三档永久空间改为每账号各限兑一次。
// 限购属于商品合同的一部分，因此不能原地修改已发布的 C4 快照。
const C5_UTILITY_ITEMS = C4_UTILITY_ITEMS.map((item) => ({
  ...item,
  ...(item.effect === 'storage' ? { purchaseLimit: 1 } : {}),
}));

const FRAME_BASE = [
  ['frame_mint', 'basic', '薄荷', '头像框 · 清透薄荷晶环'],
  ['frame_ink', 'basic', '墨韵', '头像框 · 墨玉双层笔锋'],
  ['frame_moonstone', 'basic', '月白', '头像框 · 月白瓷光'],
  ['frame_gold', 'rare', '鎏金', '头像框 · 金光流转'],
  ['frame_sakura', 'rare', '樱绯', '头像框 · 樱色浪漫'],
  ['frame_sunset', 'rare', '晚霞', '头像框 · 暮色渐染'],
  ['frame_ocean', 'epic', '潮汐', '头像框 · 深海流光'],
  ['frame_aurora', 'epic', '极光', '头像框 · 极光幻彩'],
  ['frame_flame', 'epic', '赤焰', '头像框 · 烈焰跃动'],
  ['frame_neon', 'legendary', '霓虹', '头像框 · 赛博霓虹'],
  ['frame_galaxy', 'legendary', '星河', '头像框 · 流光星河'],
  ['frame_dragon', 'legendary', '龙曜', '头像框 · 龙鳞金焰'],
  ['frame_celestial', 'legendary', '天穹', '头像框 · 星环日蚀'],
];

const LEGACY_FRAME_COSTS = [220, 320, 420, 500, 600, 750, 900, 1100, 1300, 1600, 1900, 2400, 3200];
const LEGACY_FRAME_LEVELS = [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
const C4_FRAME_COSTS = [220, 320, 480, 700, 1000, 1400, 2000, 2800, 3800, 6000, 9000, 12000, 16000];
const C4_FRAME_LEVELS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 4, 5, 6];

function buildFrames(costs, levels) {
  return FRAME_BASE.map(([id, rarity, name, desc], index) => ({
    id,
    type: 'cosmetic',
    effect: 'frame',
    rarity,
    name,
    desc,
    cost: costs[index],
    minLevel: levels[index],
  }));
}

const LEGACY_PAID_POOL = [
  { id: 'p10', kind: 'points', amount: 10, name: '+10 积分', weight: 380 },
  { id: 'p30', kind: 'points', amount: 30, name: '+30 积分', weight: 300 },
  { id: 'p70', kind: 'points', amount: 70, name: '+70 积分', weight: 130 },
  { id: 'card', kind: 'card', amount: 1, name: '补签卡 ×1', weight: 60, tier: 'rare' },
  { id: 'ai', kind: 'ai_pack', amount: 600_000, name: 'AI 加油包', weight: 80, tier: 'rare' },
  { id: 's128', kind: 'storage', amount: 128, name: '扩容 +128MB', weight: 45, tier: 'rare' },
  { id: 's512', kind: 'storage', amount: 512, name: '扩容 +512MB（大奖）', weight: 5, tier: 'rare' },
];

const C4_FREE_POOL = [
  { id: 'p10', kind: 'points', amount: 10, name: '+10 积分', weight: 500 },
  { id: 'p20', kind: 'points', amount: 20, name: '+20 积分', weight: 300 },
  { id: 'p40', kind: 'points', amount: 40, name: '+40 积分', weight: 100 },
  { id: 'ai100', kind: 'ai_pack', amount: 100_000, name: 'AI 加油 +10 万', weight: 80 },
  { id: 'ai200', kind: 'ai_pack', amount: 200_000, name: 'AI 加油 +20 万', weight: 20 },
];

const C10_FREE_POOL = [
  { id: 'p3', kind: 'points', amount: 3, name: '+3 积分', weight: 650 },
  { id: 'p5', kind: 'points', amount: 5, name: '+5 积分', weight: 230 },
  { id: 'p20', kind: 'points', amount: 20, name: '+20 积分', weight: 20 },
  { id: 'ai20', kind: 'ai_pack', amount: 20_000, name: 'AI 加油 +2 万', weight: 80 },
  { id: 'ai50', kind: 'ai_pack', amount: 50_000, name: 'AI 加油 +5 万', weight: 20 },
];

// 权重合计严格为 1000；保底池只取 tier=rare 的 170 权重。
const C4_PAID_POOL = [
  { id: 'p20', kind: 'points', amount: 20, name: '+20 积分', weight: 400 },
  { id: 'p50', kind: 'points', amount: 50, name: '+50 积分', weight: 300 },
  { id: 'p100', kind: 'points', amount: 100, name: '+100 积分', weight: 130 },
  { id: 'card', kind: 'card', amount: 1, name: '补签卡 ×1', weight: 40, tier: 'rare' },
  { id: 'ai', kind: 'ai_pack', amount: 600_000, name: 'AI 加油包', weight: 80, tier: 'rare' },
  { id: 's128', kind: 'storage', amount: 128, name: '扩容 +128MB', weight: 45, tier: 'rare' },
  { id: 's512', kind: 'storage', amount: 512, name: '扩容 +512MB（大奖）', weight: 5, tier: 'rare' },
];

function freezeItems(items) {
  return Object.freeze(items.map((item) => Object.freeze({ ...item })));
}

function freezePolicy(policy) {
  return Object.freeze({
    ...policy,
    pool: freezeItems(policy.pool),
  });
}

const PREVIOUS_ECONOMY_CATALOGS = Object.freeze({
  [LEGACY_POINTS_ECONOMY_VERSION]: Object.freeze({
    version: LEGACY_POINTS_ECONOMY_VERSION,
    utilityItems: freezeItems(LEGACY_UTILITY_ITEMS),
    frameItems: freezeItems(buildFrames(LEGACY_FRAME_COSTS, LEGACY_FRAME_LEVELS)),
    freePolicy: freezePolicy({ poolVersion: 'c3-shared-v1', pool: LEGACY_PAID_POOL, countsPaidPity: true }),
    paidPolicy: freezePolicy({
      poolVersion: 'c3-paid-v1',
      singleCost: 88,
      tenCost: 800,
      pityEvery: 10,
      cardOverflowPoints: 70,
      pool: LEGACY_PAID_POOL,
    }),
  }),
  [C4_POINTS_ECONOMY_VERSION]: Object.freeze({
    version: C4_POINTS_ECONOMY_VERSION,
    utilityItems: freezeItems(C4_UTILITY_ITEMS),
    frameItems: freezeItems(buildFrames(C4_FRAME_COSTS, C4_FRAME_LEVELS)),
    freePolicy: freezePolicy({ poolVersion: 'c4-free-v1', pool: C4_FREE_POOL, countsPaidPity: false }),
    paidPolicy: freezePolicy({
      poolVersion: 'c4-paid-v1',
      singleCost: 170,
      tenCost: 1600,
      pityEvery: 10,
      cardOverflowPoints: 120,
      pool: C4_PAID_POOL,
    }),
  }),
  [C5_POINTS_ECONOMY_VERSION]: Object.freeze({
    version: C5_POINTS_ECONOMY_VERSION,
    utilityItems: freezeItems(C5_UTILITY_ITEMS),
    frameItems: freezeItems(buildFrames(C4_FRAME_COSTS, C4_FRAME_LEVELS)),
    freePolicy: freezePolicy({ poolVersion: 'c4-free-v1', pool: C4_FREE_POOL, countsPaidPity: false }),
    paidPolicy: freezePolicy({
      poolVersion: 'c4-paid-v1',
      singleCost: 170,
      tenCost: 1600,
      pityEvery: 10,
      cardOverflowPoints: 120,
      pool: C4_PAID_POOL,
    }),
  }),
  [C6_POINTS_ECONOMY_VERSION]: Object.freeze({
    version: C6_POINTS_ECONOMY_VERSION,
    utilityItems: freezeItems([
      {
        id: 'ai_pack_starter',
        type: 'consumable',
        name: 'AI 入门包',
        desc: '+5 万 tokens · 永久有效，每账号限兑一次',
        cost: 60,
        effect: 'ai_pack',
        bonusTokens: 50_000,
        purchaseLimit: 1,
      },
      ...C5_UTILITY_ITEMS,
    ]),
    frameItems: freezeItems(buildFrames([80, 160, 240, ...C4_FRAME_COSTS.slice(3)], C4_FRAME_LEVELS)),
    freePolicy: freezePolicy({ poolVersion: 'c4-free-v1', pool: C4_FREE_POOL, countsPaidPity: false }),
    paidPolicy: freezePolicy({
      poolVersion: 'c4-paid-v1',
      singleCost: 170,
      tenCost: 1600,
      pityEvery: 10,
      cardOverflowPoints: 120,
      pool: C4_PAID_POOL,
    }),
  }),
});

// C7 只增加补签卡兑换，完整保留 C6 合同供回放与回退。
const C7_ECONOMY_CATALOGS = Object.freeze({
  ...PREVIOUS_ECONOMY_CATALOGS,
  [C7_POINTS_ECONOMY_VERSION]: Object.freeze({
    ...PREVIOUS_ECONOMY_CATALOGS[C6_POINTS_ECONOMY_VERSION],
    version: C7_POINTS_ECONOMY_VERSION,
    utilityItems: freezeItems([
      ...PREVIOUS_ECONOMY_CATALOGS[C6_POINTS_ECONOMY_VERSION].utilityItems,
      {
        id: 'makeup_card',
        type: 'consumable',
        name: '补签卡',
        desc: '每次兑换 1 张，最多持有 3 张；可补今天之前 3 个自然日的漏签，不补经验、积分或里程碑奖励',
        cost: 300,
        effect: 'makeup_card',
      },
    ]),
  }),
});

// C8 保留旧价格快照；补签使用范围由共享窗口统一管理，也适用于已有卡片。
const C8_ECONOMY_CATALOGS = Object.freeze({
  ...C7_ECONOMY_CATALOGS,
  [C8_POINTS_ECONOMY_VERSION]: Object.freeze({
    ...C7_ECONOMY_CATALOGS[C7_POINTS_ECONOMY_VERSION],
    version: C8_POINTS_ECONOMY_VERSION,
    utilityItems: freezeItems(
      C7_ECONOMY_CATALOGS[C7_POINTS_ECONOMY_VERSION].utilityItems.map((item) =>
        item.effect === 'makeup_card'
          ? {
              ...item,
              cost: 600,
              desc: `每次兑换 1 张，最多持有 3 张；可补今天之前最近 ${MAKEUP_WINDOW_DAYS} 个自然日的漏签，不补经验、积分或里程碑奖励`,
            }
          : item,
      ),
    ),
  }),
});

// 个人背景兑换一次永久拥有，名片和公开主页共用同一佩戴状态。
const C9_ECONOMY_CATALOGS = Object.freeze({
  ...C8_ECONOMY_CATALOGS,
  [C9_POINTS_ECONOMY_VERSION]: Object.freeze({
    ...C8_ECONOMY_CATALOGS[C8_POINTS_ECONOMY_VERSION],
    version: C9_POINTS_ECONOMY_VERSION,
    backgroundItems: freezeItems(
      [
        { id: 'background_mountains', name: '纸上青山', cost: 600 },
        { id: 'background_sky', name: '晴空来信', cost: 800 },
        { id: 'background_coast', name: '落日海岸', cost: 1000 },
        { id: 'background_stars', name: '灵感之泉', cost: 1500 },
      ].map((item) => ({
        ...item,
        type: 'cosmetic',
        effect: 'background',
        minLevel: 0,
        desc: '永久拥有，社区名片与公开主页共用。兑换后可选择使用，随时切换或恢复默认背景。',
      })),
    ),
  }),
});

// C10 仅收紧免费惊喜；已发布的 C9 奖池、商品和历史收据继续可解释。
const C10_ECONOMY_CATALOGS = Object.freeze({
  ...C9_ECONOMY_CATALOGS,
  [C10_POINTS_ECONOMY_VERSION]: Object.freeze({
    ...C9_ECONOMY_CATALOGS[C9_POINTS_ECONOMY_VERSION],
    version: C10_POINTS_ECONOMY_VERSION,
    freePolicy: freezePolicy({ poolVersion: 'c10-free-v1', pool: C10_FREE_POOL, countsPaidPity: false }),
  }),
});

// C11 只替换免费惊喜和当前商品说明；历史目录及其收据不可变。
const C11_ECONOMY_CATALOGS = Object.freeze({
  ...C10_ECONOMY_CATALOGS,
  [C11_POINTS_ECONOMY_VERSION]: Object.freeze({
    ...C10_ECONOMY_CATALOGS[C10_POINTS_ECONOMY_VERSION],
    version: C11_POINTS_ECONOMY_VERSION,
    utilityItems: freezeItems(C10_ECONOMY_CATALOGS[C10_POINTS_ECONOMY_VERSION].utilityItems.map((item) =>
      item.effect === 'ai_pack' ? { ...item, desc: item.desc.replace('，每日等级额度用完后自动使用', '') } : item)),
    freePolicy: freezePolicy({ poolVersion: 'c11-free-v1', countsPaidPity: false, pool: [
      { id: 'p2', kind: 'points', amount: 2, name: '+2 积分', weight: 200 },
      { id: 'p3', kind: 'points', amount: 3, name: '+3 积分', weight: 600 },
      { id: 'p5', kind: 'points', amount: 5, name: '+5 积分', weight: 180 },
      { id: 'p20', kind: 'points', amount: 20, name: '+20 积分', weight: 20 },
    ] }),
  }),
});

const C12_AI_AMOUNTS = { ai_pack_small: 200_000, ai_pack: 400_000 };

const C12_ECONOMY_CATALOGS = Object.freeze({
  ...C11_ECONOMY_CATALOGS,
  [C12_POINTS_ECONOMY_VERSION]: Object.freeze({
    ...C11_ECONOMY_CATALOGS[C11_POINTS_ECONOMY_VERSION],
    version: C12_POINTS_ECONOMY_VERSION,
    utilityItems: freezeItems(C11_ECONOMY_CATALOGS[C11_POINTS_ECONOMY_VERSION].utilityItems.map((item) => {
      if (item.id === 'storage_2g') {
        const purchaseCosts = Object.freeze([item.cost, 6_500]);
        return { ...item, desc: '每次为云空间永久增加 2 GB', purchaseLimit: purchaseCosts.length, purchaseCosts };
      }
      const bonusTokens = C12_AI_AMOUNTS[item.id];
      return bonusTokens ? { ...item, bonusTokens, desc: `+${bonusTokens / 10_000} 万 tokens · 永久有效` } : item;
    })),
  }),
});

const c12 = C12_ECONOMY_CATALOGS[C12_POINTS_ECONOMY_VERSION];
const c13AiAmounts = { ai_pack_small: 150_000, ai_pack: 300_000 };
const C13_ECONOMY_CATALOGS = Object.freeze({
  ...C12_ECONOMY_CATALOGS,
  [C13_POINTS_ECONOMY_VERSION]: Object.freeze({
    ...c12,
    version: C13_POINTS_ECONOMY_VERSION,
    utilityItems: freezeItems(c12.utilityItems.map(item => {
      const bonusTokens = c13AiAmounts[item.id];
      return bonusTokens ? { ...item, bonusTokens, desc: `+${bonusTokens / 10_000} 万 tokens · 永久有效` } : item;
    })),
    paidPolicy: freezePolicy({
      ...c12.paidPolicy,
      poolVersion: 'c13-paid-v1',
      pool: c12.paidPolicy.pool.map(prize => prize.id === 'ai' ? { ...prize, amount: 300_000 } : prize),
    }),
  }),
});

const c13 = C13_ECONOMY_CATALOGS[C13_POINTS_ECONOMY_VERSION];
const C14_ECONOMY_CATALOGS = Object.freeze({
  ...C13_ECONOMY_CATALOGS,
  [C14_POINTS_ECONOMY_VERSION]: Object.freeze({
    ...c13,
    version: C14_POINTS_ECONOMY_VERSION,
    freePolicy: freezePolicy({
      ...c13.freePolicy,
      poolVersion: 'c14-free-v1',
      allowsAssetRewards: true,
      pool: [
        ...c13.freePolicy.pool.map((prize) => ({
          ...prize,
          weight: prize.weight * 10 - (prize.id === 'p3' ? 55 : 0),
        })),
        { id: 'card', kind: 'card', amount: 1, name: '补签卡 ×1', weight: 40 },
        { id: 's128', kind: 'storage', amount: 128, name: '永久云空间 +128 MB', weight: 15 },
      ],
    }),
  }),
});

const c14 = C14_ECONOMY_CATALOGS[C14_POINTS_ECONOMY_VERSION];
const c15PaidWeights = { card: 35, ai: 100, s128: 33, s512: 2 };
const C15_ECONOMY_CATALOGS = Object.freeze({
  ...C14_ECONOMY_CATALOGS,
  [C15_POINTS_ECONOMY_VERSION]: Object.freeze({
    ...c14,
    version: C15_POINTS_ECONOMY_VERSION,
    paidPolicy: freezePolicy({
      ...c14.paidPolicy,
      poolVersion: 'c15-paid-v1',
      pool: c14.paidPolicy.pool.map(prize => ({ ...prize, weight: c15PaidWeights[prize.id] ?? prize.weight })),
    }),
  }),
});

// C16 只把满级的每日惊喜提高到 5 次（见 freeDrawsFor），商品与两套奖池沿用 C15。
export const ECONOMY_CATALOGS = Object.freeze({
  ...C15_ECONOMY_CATALOGS,
  [C16_POINTS_ECONOMY_VERSION]: Object.freeze({
    ...C15_ECONOMY_CATALOGS[C15_POINTS_ECONOMY_VERSION],
    version: C16_POINTS_ECONOMY_VERSION,
  }),
});

export function getShopItemPurchaseState(item, purchaseCount) {
  const purchaseLimit = item.purchaseLimit || null;
  const limitReached = purchaseLimit !== null && purchaseCount >= purchaseLimit;
  const cost = item.purchaseCosts ? item.purchaseCosts[purchaseCount] ?? null : item.cost;
  return { cost, purchaseLimit, purchaseCount, limitReached };
}

export function parseRuntimeFlag(value, defaultValue) {
  if (value === undefined || value === null || value === '') return Boolean(defaultValue);
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return false;
}

export function getActiveEconomyVersion(env = process.env) {
  // C13–C16 与 C12 结构相同，未单独配置时随 C12 生效，部署新代码即启用；逐级设为 false 可退回。
  const c12Enabled = parseRuntimeFlag(env.POINTS_ECONOMY_C12_ENABLED, false);
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C16_ENABLED, c12Enabled)) return C16_POINTS_ECONOMY_VERSION;
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C15_ENABLED, c12Enabled)) return C15_POINTS_ECONOMY_VERSION;
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C14_ENABLED, c12Enabled)) return C14_POINTS_ECONOMY_VERSION;
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C13_ENABLED, c12Enabled)) return C13_POINTS_ECONOMY_VERSION;
  if (c12Enabled) return C12_POINTS_ECONOMY_VERSION;
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C11_ENABLED, false)) return C11_POINTS_ECONOMY_VERSION;
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C10_ENABLED, false)) return C10_POINTS_ECONOMY_VERSION;
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C9_ENABLED, false)) return C9_POINTS_ECONOMY_VERSION;
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C8_ENABLED, false)) return C8_POINTS_ECONOMY_VERSION;
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C7_ENABLED, false)) return C7_POINTS_ECONOMY_VERSION;
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C6_ENABLED, false)) return C6_POINTS_ECONOMY_VERSION;
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C5_ENABLED, false)) return C5_POINTS_ECONOMY_VERSION;
  if (parseRuntimeFlag(env.POINTS_ECONOMY_C4_ENABLED, false)) return C4_POINTS_ECONOMY_VERSION;
  return LEGACY_POINTS_ECONOMY_VERSION;
}

export function getActiveEconomyCatalog(env = process.env) {
  return ECONOMY_CATALOGS[getActiveEconomyVersion(env)];
}

export function getEconomyRuntime(env = process.env) {
  const catalog = getActiveEconomyCatalog(env);
  const versionedEconomyActive = catalog.version !== LEGACY_POINTS_ECONOMY_VERSION;
  return Object.freeze({
    catalog,
    economyVersion: catalog.version,
    c4Active: versionedEconomyActive,
    c5Active: [
      C5_POINTS_ECONOMY_VERSION,
      C6_POINTS_ECONOMY_VERSION,
      C7_POINTS_ECONOMY_VERSION,
      C8_POINTS_ECONOMY_VERSION,
      C9_POINTS_ECONOMY_VERSION,
      C10_POINTS_ECONOMY_VERSION,
      C11_POINTS_ECONOMY_VERSION,
      C12_POINTS_ECONOMY_VERSION,
      C13_POINTS_ECONOMY_VERSION,
      C14_POINTS_ECONOMY_VERSION,
      C15_POINTS_ECONOMY_VERSION,
      C16_POINTS_ECONOMY_VERSION,
    ].includes(catalog.version),
    // C4 及其后续版本激活后协议不可降级；该开关只用于 C3 兼容代码提前上线时主动收紧旧写入口。
    requireWriteVersion: versionedEconomyActive || parseRuntimeFlag(env.POINTS_ECONOMY_REQUIRE_WRITE_VERSION, false),
    purchaseEnabled: parseRuntimeFlag(env.POINTS_SHOP_PURCHASE_ENABLED, true),
    freeLotteryEnabled: parseRuntimeFlag(env.POINTS_LOTTERY_FREE_ENABLED, true),
    paidLotteryEnabled: parseRuntimeFlag(env.POINTS_LOTTERY_PAID_ENABLED, true),
  });
}

export function freeDrawsFor(level, version = getActiveEconomyVersion()) {
  const lv = Math.max(1, Number(level) || 1);
  if (lv >= 15 && [LEGACY_POINTS_ECONOMY_VERSION, C16_POINTS_ECONOMY_VERSION].includes(version)) return 5;
  if (lv >= 10) return 3;
  if (lv >= 6) return 2;
  if (lv >= 3) return 1;
  return 0;
}

export function getEconomyCatalogSnapshot(version = POINTS_ECONOMY_VERSION) {
  const catalog = ECONOMY_CATALOGS[version];
  if (!catalog) return null;
  return {
    version: catalog.version,
    utilityItems: catalog.utilityItems.map(({ id, cost, bonusTokens = 0, storageMb = 0, purchaseLimit = null, purchaseCosts }) => ({
      id,
      cost,
      bonusTokens,
      storageMb,
      purchaseLimit,
      ...(purchaseCosts && { purchaseCosts: [...purchaseCosts] }),
    })),
    frameItems: catalog.frameItems.map(({ id, rarity, cost, minLevel }) => ({ id, rarity, cost, minLevel })),
    ...(catalog.backgroundItems
      ? { backgroundItems: catalog.backgroundItems.map(({ id, cost }) => ({ id, cost })) }
      : {}),
    freePolicy: {
      poolVersion: catalog.freePolicy.poolVersion,
      countsPaidPity: catalog.freePolicy.countsPaidPity,
      pool: catalog.freePolicy.pool.map(({ id, kind, amount, weight }) => ({ id, kind, amount, weight })),
    },
    paidPolicy: {
      poolVersion: catalog.paidPolicy.poolVersion,
      singleCost: catalog.paidPolicy.singleCost,
      tenCost: catalog.paidPolicy.tenCost,
      pityEvery: catalog.paidPolicy.pityEvery,
      cardOverflowPoints: catalog.paidPolicy.cardOverflowPoints,
      pool: catalog.paidPolicy.pool.map(({ id, kind, amount, weight, tier = null }) => ({
        id,
        kind,
        amount,
        weight,
        tier,
      })),
    },
  };
}
