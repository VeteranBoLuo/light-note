import type { MobileShellSection } from '@/config/mobileNavigation';
import type { RouteLocaleSection } from '@/i18n';

declare module 'vue-router' {
  interface RouteMeta {
    /** 整页滚动的公开页；其余页面固定在一屏内，由各自的内容区滚动。 */
    documentScroll?: boolean;
    localeSection?: RouteLocaleSection;
    mobileShell?: MobileShellSection;
    mobileTopBar?: boolean;
    mobileTopSwitcher?: boolean;
    mobileBottomNav?: boolean;
    mobileCompactResourceHeading?: boolean;
    revalidateNoteLibraryTree?: boolean;
  }
}

export {};
