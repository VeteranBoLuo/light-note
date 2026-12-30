import { PREWARM_PRIORITY } from '@/config/staticPrewarmGroups';
import { handoffPrewarmImages, scheduleStaticPrewarm, type PrewarmSelection } from './staticPrewarm';

const critical = (mobile: boolean) => mobile ? 'manor.mobileCritical' : 'manor.critical';

// Only expose completion signals for public, immutable images to the same-origin
// loader. No response bodies, credentials, private state or second cache.
declare global {
  interface Window {
    __LIGHTNOTE_MANOR_PENDING__?: Map<string, Promise<void>>;
  }
}
let cancelEntrance: (() => void) | undefined;
export function endManorEntrance() {
  cancelEntrance?.();
}
export function beginManorEntrance(mobile: boolean, handoff = handoffPrewarmImages) {
  endManorEntrance();
  const images = handoff(critical(mobile));
  if (!images?.pending.size) return;
  window.__LIGHTNOTE_MANOR_PENDING__ = images.pending;
  const timeout = window.setTimeout(endManorEntrance, 8000);
  cancelEntrance = () => {
    window.clearTimeout(timeout);
    delete window.__LIGHTNOTE_MANOR_PENDING__;
    cancelEntrance = undefined;
    images.cancel();
  };
  void Promise.all(images.pending.values()).then(() => {
    if (window.__LIGHTNOTE_MANOR_PENDING__ === images.pending) endManorEntrance();
  });
}

// Only the most recent local player can opt into warming the scene outside the manor.
const lastVisit = 'lightnote-manor-last-visit-v1';
export function recordManorVisit(owner: string) {
  if (!owner) return;
  try { localStorage.setItem(lastVisit, JSON.stringify({ owner, at: Date.now() })); } catch { /* storage disabled */ }
}
export function recentlyVisitedManor(owner: string) {
  try {
    const visit = JSON.parse(localStorage.getItem(lastVisit) || 'null');
    const age = Date.now() - visit?.at;
    return Boolean(owner && visit?.owner === owner && age >= 0 && age < 7 * 86400000);
  } catch { return false; }
}

export function manorPrewarmSelections(mobile: boolean, phase: 'entry' | 'scene' = 'entry'): PrewarmSelection[] {
  if (phase === 'entry') return [{ groups: [critical(mobile)], priority: PREWARM_PRIORITY.nearby, optional: true }];
  // The iframe already owns the scene and opposite mobile area. Detail art stays on demand.
  return [{ groups: ['manor.atlas', 'manor.starter'], priority: PREWARM_PRIORITY.extended, optional: true }];
}
export function scheduleManorPrewarm(mobile: boolean, phase: 'entry' | 'scene' = 'entry') {
  const stops = manorPrewarmSelections(mobile, phase).map((selection) => scheduleStaticPrewarm(selection));
  return () => stops.forEach((stop) => stop());
}

// Hovering a tab must not download an entire collection of full-sized sprites.
const panelGroups = new Set(['atlas', 'seeds', 'fertilizer']);
export function prioritizeManorPanel(panel: unknown) {
  if (typeof panel !== 'string' || !panelGroups.has(panel)) return;
  return scheduleStaticPrewarm({ groups: ['manor.' + panel], priority: PREWARM_PRIORITY.intent, optional: true });
}
