import { bookmarkDirectoryCounts } from '@/utils/bookmarkTagTree';
import { defineStore } from 'pinia';
import { TagInterface } from '@/config/bookmarkCfg.ts';
import type { ArchiveFilter } from '@/composables/useBookmarkArchives';
import type { GlobalImageViewerOptions } from '@/types/imageViewer';
import { trackConversion } from '@/utils/conversion';
import { apiQueryPost, type ApiResponse } from '@/http/request.ts';
import { createRecentPageRead } from '@/utils/recentPageRead';
import { resolveViewportDeviceType, VIEWPORT_BREAKPOINTS } from '@/config/responsive.ts';
import { rememberAuthNavigationIntent } from '@/utils/authNavigationIntent.ts';

const tagEntry = createRecentPageRead<ApiResponse>();

// 接口定义
interface BookmarkState {
  tagData: Partial<TagInterface>;
  tagList: TagInterface[];
  bookmarkList: any[];
  // 目录和筛选项先响应操作，内容区只使用与已返回列表配套的查询条件。
  resultScope: { key?: string; tag?: TagInterface; keyword: string; archive: ArchiveFilter } | null;
  noteList: any[];
  imgList: any[];
  refreshKey: boolean;
  refreshTagKey: boolean;
  tagRequestVersion: number;
  tagLoading: boolean;
  type: 'all' | 'normal' | 'search';
  bookmarkSearch: string;
  screenWidth: number;
  screenHeight: number;
  isFold: boolean;
  theme: 'day' | 'night' | 'system' | string;
  isShowLogin: boolean;
  authModalTab: '登录' | '注册' | '重置';
  authModalSource: string;
  viewerKey: string;
  bookmarkSearchPending: boolean;
  bookmarkLoading: boolean;
  bookmarkLoadingMore: boolean;
  bookmarkPage: number;
  bookmarkTotal: number;
  bookmarkHasMore: boolean;
  bookmarkAllLoaded: boolean;
  viewer: {
    src: string;
    options: GlobalImageViewerOptions;
  };
  browserId: string;
}

export default defineStore('bookmark', {
  state: (): BookmarkState => ({
    tagData: {
      relatedTagList: [], // 当前选中标签详情
    },
    tagList: [], // 标签列表
    bookmarkList: [], // 书签列表
    resultScope: null,
    noteList: [],
    imgList: [],
    refreshKey: false,
    refreshTagKey: false,
    tagRequestVersion: 0,
    type: 'all',
    bookmarkSearch: '',
    screenWidth: typeof window !== 'undefined' ? window.innerWidth : 1920, // SSR 安全
    screenHeight: typeof window !== 'undefined' ? window.innerHeight : 1080,
    isFold: true,
    theme: 'day',
    isShowLogin: false,
    authModalTab: '登录' as '登录' | '注册' | '重置',
    authModalSource: 'unknown',
    viewerKey: '',
    bookmarkSearchPending: false,
    bookmarkLoading: false,
    bookmarkLoadingMore: false,
    bookmarkPage: 0,
    bookmarkTotal: 0,
    bookmarkHasMore: false,
    // 只有「全部书签」所有分页都加载完才为 true。初始空数组不能代表用户真的没有书签。
    bookmarkAllLoaded: false,
    tagLoading: false,
    viewer: {
      src: '',
      options: {},
    },
    browserId: '',
  }),
  getters: {
    tagScopeCounts: state => bookmarkDirectoryCounts(state.tagList),
    tagsById: state => new Map(state.tagList.map(tag => [String(tag.id), tag])),

    /**
     * 判断当前布局类型。
     * 这里按视口宽度分层，而不是按设备 UA 判断；适配逻辑本质上应该跟可用空间走。
     */
    deviceType(): 'mobile' | 'tablet' | 'desktop' {
      return resolveViewportDeviceType(
        this.screenWidth,
        typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches),
      );
    },

    /**
     * 判断是否为手机布局
     */
    isMobile(): boolean {
      return this.deviceType === 'mobile';
    },

    /**
     * 判断是否为平板/中等宽度布局
     */
    isTablet(): boolean {
      return this.deviceType === 'tablet';
    },

    /**
     * 判断是否为桌面布局
     */
    isDesktop(): boolean {
      return this.deviceType === 'desktop';
    },

    /**
     * 1400px 以下统一采用紧凑排版，但不因此改变设备类型或桌面导航。
     */
    isCompactLayout(): boolean {
      return this.screenWidth < VIEWPORT_BREAKPOINTS.compact;
    },

    /**
     * 判断是否为窄屏布局（包含手机和平板宽度）
     */
    isMobileDevice(): boolean {
      return this.isMobile || this.isTablet;
    },

    /**
     * 判断当前主要输入方式是否偏触摸。
     * 交互能力与布局宽度分开判断，避免把 iPad、折叠屏、桌面窄窗口混为一类。
     */
    isTouchDevice(): boolean {
      return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    },

    /**
     *  判断当前语言
     */
    locale(): string {
      return localStorage.getItem('lang') || 'zh-CN';
    },
  },
  actions: {
    /**
     * 刷新数据
     */
    refreshData(): void {
      this.refreshKey = !this.refreshKey;
    },
    /**
     * 刷新标签
     */
    refreshTag(): void {
      this.refreshTagKey = !this.refreshTagKey;
    },
    /**
     * 统一加载标签，并用请求版本号阻止登录前的游客响应覆盖登录后的账号标签。
     */
    async loadTagList(userId: string, options: { showLoading?: boolean; entryKey?: string } = {}): Promise<TagInterface[] | null> {
      const normalizedUserId = String(userId || '').trim();
      const showLoading = options.showLoading !== false;
      const requestVersion = ++this.tagRequestVersion;
      if (showLoading) this.tagLoading = true;

      try {
        const response = await tagEntry.read(
          options.entryKey ?? normalizedUserId,
          () => apiQueryPost('/api/bookmark/queryTagList', { filters: { userId: normalizedUserId } }),
          !options.entryKey,
        );
        if (requestVersion !== this.tagRequestVersion) return null;
        if (response.status !== 200) return null;

        const tags = Array.isArray(response.data) ? response.data : [];
        this.tagList = tags;
        return tags;
      } catch {
        return null;
      } finally {
        if (requestVersion === this.tagRequestVersion) {
          this.tagLoading = false;
        }
      }
    },
    /**
     * 刷新查看器
     */
    refreshViewer(src: string, options?: GlobalImageViewerOptions): void {
      this.viewer.src = src;
      this.viewer.options = options || {};
      this.viewerKey = Math.random().toString(36).substr(2, 9); // 生成随机键
    },
    /**
     * 重置状态
     */
    reset(): void {
      this.tagData = {
        relatedTagList: [],
      };
      this.tagList = [];
      this.bookmarkList = [];
      this.resultScope = null;
      this.refreshKey = false;
      this.refreshTagKey = false;
      this.tagRequestVersion += 1;
      this.tagLoading = false;
      this.type = 'all';
      this.bookmarkSearch = '';
      this.bookmarkSearchPending = false;
      this.bookmarkLoading = false;
      this.bookmarkLoadingMore = false;
      this.bookmarkPage = 0;
      this.bookmarkTotal = 0;
      this.bookmarkHasMore = false;
      this.bookmarkAllLoaded = false;
      this.isShowLogin = false;
    },
    /**
     * 打开登录/注册弹窗，并指定初始展示的标签页（默认登录）
     */
    openAuthModal(tab: '登录' | '注册' | '重置' = '登录', source = 'unknown', returnTo?: string): void {
      if (returnTo && !rememberAuthNavigationIntent(returnTo)) return;
      this.authModalTab = tab;
      this.authModalSource = source;
      this.isShowLogin = true;
      // 注册弹窗真正打开才记 signup_open(带来源);登录/重置不记
      if (tab === '注册') trackConversion('signup_open', source);
    },
  },
});
