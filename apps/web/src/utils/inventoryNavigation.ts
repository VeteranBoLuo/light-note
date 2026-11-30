import type { LocationQueryRaw } from 'vue-router';

export type InventoryTab = 'overview' | 'points' | 'ai';
export type RewardSection = 'inventory' | 'shop' | 'lottery';

export function isLegacyPointsReward(reward: unknown): boolean {
  return reward === 'ledger' || reward === 'center';
}

export function inventoryTabFromQuery(query: LocationQueryRaw): InventoryTab {
  if (isLegacyPointsReward(query.reward) || query.inventoryTab === 'points') return 'points';
  return query.inventoryTab === 'ai' ? 'ai' : 'overview';
}

export function rewardSectionFromQuery(query: LocationQueryRaw, fallback: RewardSection = 'inventory'): RewardSection {
  if (isLegacyPointsReward(query.reward)) return 'inventory';
  return query.reward === 'inventory' || query.reward === 'shop' || query.reward === 'lottery'
    ? query.reward
    : fallback;
}

/** 统一背包入口；保留语言、渲染配置等无关 query。 */
export function inventoryRoute(tab: InventoryTab, query: LocationQueryRaw = {}) {
  return {
    path: '/growth',
    query: { ...query, section: 'rewards', reward: 'inventory', inventoryTab: tab === 'overview' ? undefined : tab },
  };
}
