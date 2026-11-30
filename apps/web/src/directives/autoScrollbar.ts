import type { ObjectDirective } from 'vue';

const SCROLLBAR_IDLE_MS = 700;
type ScrollbarElement = HTMLElement & {
  __autoScrollbarHandler?: () => void;
  __autoScrollbarTimer?: number | null;
};

/** Keep the scrollbar gutter stable and reveal its thumb only while active. */
export const vAutoScrollbar: ObjectDirective<ScrollbarElement> = {
  mounted(el, { modifiers }) {
    if (!modifiers.unstyled) el.classList.add('auto-scrollbar');
    el.__autoScrollbarHandler = () => {
      el.classList.add('is-scrolling');
      window.clearTimeout(el.__autoScrollbarTimer ?? undefined);
      el.__autoScrollbarTimer = window.setTimeout(() => {
        el.classList.remove('is-scrolling');
        el.__autoScrollbarTimer = null;
      }, SCROLLBAR_IDLE_MS);
    };
    el.addEventListener('scroll', el.__autoScrollbarHandler, { passive: true });
  },
  unmounted(el) {
    if (el.__autoScrollbarHandler) el.removeEventListener('scroll', el.__autoScrollbarHandler);
    window.clearTimeout(el.__autoScrollbarTimer ?? undefined);
    delete el.__autoScrollbarHandler;
    delete el.__autoScrollbarTimer;
  },
};
