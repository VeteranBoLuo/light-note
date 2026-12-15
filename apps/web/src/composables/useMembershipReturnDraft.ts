import { onBeforeRouteLeave, useRoute } from 'vue-router';

// The snapshot belongs to this browser history entry, even when another form has the same URL.
export function useMembershipReturnDraft<T>(owner: () => string, capture: () => T, busy: () => boolean) {
  const route = useRoute();
  const source = route.fullPath;
  const key = '__lnMembershipReturnDraft';
  onBeforeRouteLeave((to) => {
    if (to.name !== 'membership') return;
    if (busy()) return false;
    if (history.state?.current === source && owner()) {
      history.replaceState({ ...history.state, [key]: {
        owner: owner(), source, draft: JSON.parse(JSON.stringify(capture())),
      } }, '');
    }
  });

  return function takeDraft(): T | undefined {
    const state = history.state;
    const snapshot = state?.[key];
    if (!snapshot || state.current !== source || snapshot.source !== source) return;
    const next = { ...state };
    delete next[key];
    history.replaceState(next, '');
    if (snapshot.owner === owner()) return snapshot.draft;
  };
}
