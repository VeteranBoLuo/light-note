// V8 正式作物目录，服务端、场景和经济试算共用。
// first / every 为小时，water 是整株唯一一次必需的首浇，sell 与 xp 均按每轮计。
// 价格为 null 的作物只由奖励提供。类型由轮次推导，剪花和工坊用途单独标记。
function crop(name, unlock, first, every, harvests, water, price, sell, xp, traits = {}) {
  const tier = price === null ? 'rare' : unlock <= 3 ? 'basic' : 'advanced';
  return Object.freeze({ name, tier, type: harvests === 1 ? 'once' : 'multi',
    unlock, first, every, harvests, water, price, sell, xp, ...traits });
}

export const manorCropCatalog = Object.freeze({
  //                      等级  首收  间隔  轮次  首浇  种价  售价  经验
  radish:      crop('小萝卜', 1,  4,  0, 1,  5,  2,  3,  8),
  tomato:      crop('小番茄', 1, 10,  6, 3,  5,  4,  2,  5),
  carrot:      crop('胡萝卜', 1, 12,  0, 1,  5,  3,  5, 12),
  corn:        crop('玉米',   2, 22,  0, 1,  4,  4,  6, 15, { bait: 'bait' }),
  lettuce:     crop('生菜',   2,  5,  0, 1,  4,  3,  4, 10),
  pea:         crop('豌豆',   3,  8,  0, 1,  5,  4,  6, 12),
  strawberry:  crop('草莓',   4, 20, 12, 4,  7, 10,  4,  9),
  potato:      crop('土豆',   5, 18,  0, 1,  6,  6,  9, 18),
  eggplant:    crop('茄子',   5, 16, 10, 3,  8,  9,  5, 10),
  lavender:    crop('薰衣草', 6, 24, 12, 3,  5,  6,  3, 10, { type: 'flower' }),
  sunflower:   crop('向日葵', 7, 30, 18, 2,  7, 12,  9, 18, { type: 'flower' }),
  cucumber:    crop('黄瓜',   7, 12,  8, 4,  8, 10,  4,  8),
  pumpkin:     crop('南瓜',   8, 48,  0, 1,  6,  8, 14, 40),
  rosemary:    crop('迷迭香', 9, 18, 12, 3,  5,  8,  4, 10, { type: 'flower' }),
  pepper:      crop('彩椒',  10, 24, 12, 4,  8, 16,  6, 16),
  watermelon:  crop('西瓜',  11, 36,  0, 1,  7, 10, 15, 36),
  rice:        crop('水稻',  11, 20,  0, 1,  8, 10, 14, 28),
  blueberry:   crop('蓝莓',  12, 36, 20, 5,  9, 24,  8, 18),
  greenbean:   crop('四季豆',13, 10, 10, 2,  6,  6,  5,  9),
  okra:        crop('秋葵',  15,  6,  0, 1,  7,  6,  9, 14),
  grape:       crop('葡萄',  16, 32, 16, 4,  9, 20,  8, 18),
  kumquat:     crop('金桔',  17, 16,  8, 5, 10, 20,  6, 12),
  redcabbage:  crop('紫甘蓝',19, 10,  0, 1,  7,  9, 13, 18),
  tea:         crop('茶树',  20, 48, 32, 4,  8, 22, 10, 22, { typeLabel: '连续采摘' }),
  peanut:      crop('花生',  21,  8,  0, 1,  5,  7, 10, 16),
  zucchini:    crop('西葫芦',23,  6,  6, 3,  7,  9,  5, 10),
  dragonfruit: crop('火龙果',25, 30, 26, 3, 11, 11,  8, 24),
  pineapple:   crop('菠萝',  27, 42,  0, 1, 10, 18, 26, 52),
  cotton:      crop('棉花',  29,  4,  0, 1,  4,  6,  9, 10),

  rainbowcorn: crop('彩虹玉米', 1, 24,  0, 1, 5, null, 20,  60, { bait: 'rainbowBait' }),
  starpumpkin: crop('星光南瓜', 1, 48,  0, 1, 5, null, 40, 120),
  moonorchid:  crop('月光兰',   1, 72, 48, 3, 5, null, 30, 150, { type: 'flower', fertilizer: 'legend' }),
});
