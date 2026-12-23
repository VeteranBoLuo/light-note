import { onBeforeUnmount, onMounted } from 'vue';

/** Escape leaves a page mode, after any open menu, dialog or gesture has used the key first. */
export function useEscapeExit(active: () => boolean, exit: () => void) {
  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || !active()) return;
    if ((event.target as HTMLElement).closest?.('[aria-expanded="true"], [role="listbox"], [role="dialog"]')) return;
    // The Android back key sends Escape first and only leaves the page when nothing handled it.
    event.preventDefault();
    exit();
  }
  // Focus can fall back to the body when the focused control is replaced, so listen on the document.
  onMounted(() => document.addEventListener('keydown', onKeydown));
  onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown));
}
