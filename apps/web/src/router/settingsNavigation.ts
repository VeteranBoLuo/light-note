import { browserCaptureQuery } from '@lightnote/shared/feature-navigation';
import type { LocationQueryRaw, RouteLocationNormalized, RouteLocationRaw } from 'vue-router';
import { inventoryRoute, isLegacyPointsReward } from '@/utils/inventoryNavigation';

export const DAILY_BRIEF_SETTINGS_FOCUS = 'daily-brief';

export function browserCaptureSettingsRoute(query: LocationQueryRaw = {}) {
  return { name: 'settings', query: { ...query, ...browserCaptureQuery } };
}

/** 在挂载页面前解析旧入口，保留外部入口的返回位置。 */
export function resolveSettingsAndInventoryRedirect(
  to: Pick<RouteLocationNormalized, 'name' | 'hash' | 'query'>,
  mobile: boolean,
): RouteLocationRaw | undefined {
  if (to.name === 'growth' && isLegacyPointsReward(to.query.reward)) return inventoryRoute('points', to.query);
  if (to.name !== 'settings') return;

  const { section, panel, focus: _focus, ...query } = to.query;
  if (section === 'points') return inventoryRoute('points', query);
  if (section === 'ai') {
    if (panel === 'routines') {
      return { name: 'settings', query: { ...query, section: 'general', focus: DAILY_BRIEF_SETTINGS_FOCUS } };
    }
    return inventoryRoute('ai', query);
  }
  if (to.hash === '#set-quicksave' || (section === 'agent' && panel === 'browser' && mobile)) {
    return mobile ? { name: 'browserExtensionLanding', query } : browserCaptureSettingsRoute(query);
  }
}
