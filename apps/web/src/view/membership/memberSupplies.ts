import { manorModel, type ManorState } from '@lightnote/shared/manor';

export const dailySupplies = { water: manorModel.RULES.memberWater, fertilizer: 1, seed: 1 };

// 会员入口只提示当前能领取的补给。水桶已满时，肥料和种子仍可单独领取。
export function memberSupplies(state?: Pick<ManorState, 'adopted' | 'memberSupply' | 'water'>) {
  const claimed = state?.memberSupply;
  const water = Math.max(0, dailySupplies.water - (claimed?.water ?? 0));
  const fertilizer = Math.max(0, dailySupplies.fertilizer - (claimed?.fertilizer ?? 0));
  const seed = Math.max(0, dailySupplies.seed - (claimed?.seed ?? 0));
  const full = (state?.water ?? 0) >= manorModel.RULES.waterCap;
  return {
    water,
    full,
    remaining: Boolean(water || fertilizer || seed),
    collectible: Boolean(state?.adopted && ((water && !full) || fertilizer || seed)),
  };
}
