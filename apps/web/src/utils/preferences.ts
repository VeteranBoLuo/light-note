import { isMobileViewport } from '@/config/responsive.ts';

export type ThemePreference = 'day' | 'night' | 'system';
export type LanguagePreference = 'zh-CN' | 'en-US';
export type HomePagePreference = 'landing' | 'workbench' | 'resourceCenter' | 'bookmark' | 'noteLibrary' | 'cloudSpace';
export type ApplicationHomePreference = Exclude<HomePagePreference, 'landing'>;
// 移动端「今日」已是底部一级入口，因此 workbench 也可以作为移动默认首页；
// resourceCenter 仍不可以——它在移动端是二级页面。
export type MobileHomePreference = Extract<HomePagePreference, 'workbench' | 'bookmark' | 'noteLibrary' | 'cloudSpace'>;
// '/manage/tagMg' 不作为可选默认首页,仅作为移动端「回到最近资料页签」的合法落点。
export type AppHomePath = '/workbenches' | '/search' | '/home' | '/noteLibrary' | '/cloudSpace' | '/manage/tagMg';
export type MobileHomePath = Extract<AppHomePath, '/workbenches' | '/home' | '/noteLibrary' | '/cloudSpace'>;

export type TagSpaceViewMode = 'resources' | 'related' | 'graph' | 'todos';

// 旧版「卡片视角」和未设置的账号都从相关资源开始。
export function getTagViewPreference(value: unknown): TagSpaceViewMode {
  return value === 'todos' || value === 'related' || value === 'graph' ? value : 'resources';
}

export interface UserPreferences {
  theme?: ThemePreference | string;
  noteViewMode?: 'card' | 'list';
  noteSidebarMode?: 'directory' | 'tags';
  noteDirectEdit?: boolean;
  noteCreatePosition?: 'top' | 'bottom';
  parentNoteClickBehavior?: 'children' | 'preview';
  resourceView?: 'card' | 'list';
  todoView?: 'list' | 'agenda' | 'calendar' | 'matrix';
  tagView?: TagSpaceViewMode | 'card';
  lang?: LanguagePreference;
  homePage?: HomePagePreference;
  uiScale?: 'small' | 'medium' | 'large';
  openBookmarkIn?: 'newTab' | 'current';
  notificationsInApp?: boolean;
  notificationsEmail?: boolean;
  notificationsBrowser?: boolean;
  notificationsDnd?: boolean;
  notificationsDndStart?: string;
  notificationsDndEnd?: string;
  notificationsTimezoneOffset?: number;
}

/**
 * 笔记库默认视图。与后端建号时写入的 preferences.noteViewMode 保持一致
 * （userHandle.js 的注册与 GitHub 建号两处都是 'card'）。
 * 此前前端在 App.vue / LoginPage / RegisterPage 三处各写了一遍 'list'，
 * 与后端相反，导致「偏好里没有这个 key」的账号（老账号、游客）拿到列表视图。
 */
export const DEFAULT_NOTE_VIEW_MODE: NonNullable<UserPreferences['noteViewMode']> = 'card';

/**
 * 父页面（有子页面的笔记）的默认点击行为。
 * 使用新的账号偏好字段，旧版已保存的点击方式也统一从详情开始。
 */
export const DEFAULT_NOTE_PARENT_OPEN_MODE: NonNullable<UserPreferences['parentNoteClickBehavior']> = 'preview';

/**
 * 桌面端按账号偏好打开父页面；移动端没有独立只读预览面板，统一进入子页面目录。
 */
export function getNoteParentOpenMode(
  preferences?: UserPreferences | null,
  isMobile = false,
): NonNullable<UserPreferences['parentNoteClickBehavior']> {
  if (isMobile) return 'children';
  return preferences?.parentNoteClickBehavior === 'children' ? 'children' : DEFAULT_NOTE_PARENT_OPEN_MODE;
}

/**
 * 已有笔记的默认打开方式：移动端始终进入编辑器；PC 仅在用户明确开启时跳过库内预览。
 * 缺失值必须保持 false，兼容老账号并确保 PC 默认仍是预览。
 */
export function shouldOpenNoteDirectly(preferences?: UserPreferences | null, isMobile = false): boolean {
  return isMobile || preferences?.noteDirectEdit === true;
}

export const DEFAULT_HOME_PAGE: ApplicationHomePreference = 'workbench';
// 移动端默认进入「今日」——它是每天打开轻笺后处理事情的第一站
export const DEFAULT_MOBILE_HOME_PAGE: MobileHomePreference = 'workbench';

/**
 * `landing` 只作为历史账号可能返回的旧值保留，不再属于应用默认首页。
 * 官网入口由根路径 `/` 自己负责，任何应用入口都必须解析到应用内部页面。
 */
export function getHomePagePreference(preferences?: UserPreferences | null): ApplicationHomePreference {
  const homePage = preferences?.homePage;
  if (
    homePage === 'workbench' ||
    homePage === 'resourceCenter' ||
    homePage === 'bookmark' ||
    homePage === 'noteLibrary' ||
    homePage === 'cloudSpace'
  ) {
    return homePage;
  }
  return DEFAULT_HOME_PAGE;
}

export function getDesktopHomePath(preferences?: UserPreferences | null): AppHomePath {
  const homePage = getHomePagePreference(preferences);
  if (homePage === 'resourceCenter') {
    return '/search';
  }
  if (homePage === 'bookmark') {
    return '/home';
  }
  if (homePage === 'noteLibrary') {
    return '/noteLibrary';
  }
  if (homePage === 'cloudSpace') {
    return '/cloudSpace';
  }
  return '/workbenches';
}

/**
 * 直接读原始偏好，不经过 `getHomePagePreference` 的桌面兜底——
 * 后者允许资源中心作为桌面首页；移动端仍按一级入口范围独立解析。
 * 未设置、历史 `landing` 和移动端不支持的 `resourceCenter` 都落到今日。
 */
export function getMobileHomePreference(preferences?: UserPreferences | null): MobileHomePreference {
  const homePage = preferences?.homePage;
  if (homePage === 'workbench' || homePage === 'bookmark' || homePage === 'noteLibrary' || homePage === 'cloudSpace') {
    return homePage;
  }
  return DEFAULT_MOBILE_HOME_PAGE;
}

export function getMobileHomePath(preferences?: UserPreferences | null): MobileHomePath {
  const homePage = getMobileHomePreference(preferences);
  if (homePage === 'workbench') {
    return '/workbenches';
  }
  if (homePage === 'noteLibrary') {
    return '/noteLibrary';
  }
  if (homePage === 'cloudSpace') {
    return '/cloudSpace';
  }
  return '/home';
}

export function isMobileHomeRoute(routeName: unknown, preferences?: UserPreferences | null): boolean {
  const name = String(routeName || '');
  const homePage = getMobileHomePreference(preferences);
  if (homePage === 'workbench') {
    return name === 'workbenches';
  }
  if (homePage === 'bookmark') {
    return name === 'home' || name.startsWith('home:');
  }
  if (homePage === 'noteLibrary') {
    return name === 'noteLibrary';
  }
  return name === 'cloudSpace';
}

export function getAppHomePath(preferences?: UserPreferences | null, isMobile = false): AppHomePath {
  if (isMobile) {
    return getMobileHomePath(preferences);
  }
  return getDesktopHomePath(preferences);
}

/**
 * `/app` 是稳定应用入口：手机默认进入今日，平板无偏好时进入工作台，
 * 桌面端按账号偏好进入。缺失或历史 `landing` 值会归一为工作台，
 * 绝不能让应用入口重新返回公开官网。
 */
export function getApplicationEntryPath(
  preferences: UserPreferences | null | undefined,
  viewportWidth: number,
): AppHomePath {
  if (isMobileViewport(viewportWidth)) {
    return getMobileHomePath(preferences);
  }
  if (viewportWidth < 1024) {
    return getHomePagePreference(preferences) === 'workbench' ? '/workbenches' : '/home';
  }
  return getDesktopHomePath(preferences);
}
