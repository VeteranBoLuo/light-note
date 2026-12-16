<template>
  <div class="app-root" :class="{ 'has-mobile-bottom-nav': mobileBottomNavActive }">
    <GlobalCloudUploadQueue />
    <div v-if="!isOnline" class="app-offline-banner" role="status" aria-live="polite">
      <span class="app-offline-banner__dot" aria-hidden="true"></span>
      {{ t('http.offline') }}
    </div>
    <div
      v-if="applicationAuthGateVisible"
      class="app-loading"
      :role="applicationAuthStatus === 'error' ? 'alert' : undefined"
      :aria-live="applicationAuthStatus === 'error' ? 'assertive' : undefined"
    >
      <div v-if="applicationAuthStatus === 'error'" class="loading-container">
        <div class="loading-text">
          <h2>{{ t('app.authRestoreFailed') }}</h2>
          <p>{{ t('app.authRestoreFailedHint') }}</p>
          <BButton type="primary" class="auth-startup-retry" @click="retryApplicationAuth">
            {{ t('common.retry') }}
          </BButton>
        </div>
      </div>
      <ManorLoadingState v-else-if="manorEntry" />
    </div>
    <template v-else>
      <div class="app-workspace" :class="{ 'has-mobile-preview': mobilePreviewActive }">
        <AdminContextBanner v-if="mobilePreviewActive" mobile />
        <div class="app-workspace__content">
          <ResourceLoginPrompt
            v-if="resourceLoginVisible"
            @login="bookmark.openAuthModal('登录', 'preview_guide', router.currentRoute.value.fullPath)"
          />
          <MobileAppShell
            v-else
            :enabled="mobileShellEnabled"
            :show-top-bar="mobileTopBarActive"
            :show-top-switcher="mobileTopSwitcherActive"
            :show-bottom-nav="mobileBottomNavActive"
          >
            <router-view />
          </MobileAppShell>
        </div>
      </div>
      <Login v-if="bookmark.isShowLogin && !publicStandaloneRoute" />
      <BViewer v-if="bookmark.viewerKey && !publicStandaloneRoute" />
      <GuestNudge v-if="nudgeVisible && !publicStandaloneRoute && !resourceLoginVisible" />
      <AndroidDownloadProgress v-if="isAndroidApp && !publicStandaloneRoute" />
      <DisplayScaleSuggestion v-if="!publicStandaloneRoute" />
      <ResourceBatchTagsHost v-if="!publicStandaloneRoute" />
      <EntitlementReturnHost v-if="!publicStandaloneRoute" />
      <ResourceProjectHost v-if="!publicStandaloneRoute" />
      <SaveAsNoteHost v-if="!publicStandaloneRoute" />
      <ResourceSelectionDrawer v-if="!publicStandaloneRoute" />
      <AssistantHost
        v-if="assistantOwner"
        :key="assistantOwner"
        :obscured="Boolean(bookmark.viewerKey || inbox.quickCaptureVisible || bookmark.isShowLogin)"
        :bottom-nav="mobileBottomNavActive"
      />
      <AdminContextBanner v-if="user.adminContext && !publicStandaloneRoute && !mobilePreviewActive" />
      <QuickCaptureModal
        v-if="inbox.quickCaptureVisible && !publicStandaloneRoute"
        v-model:visible="inbox.quickCaptureVisible"
        @captured="onQuickCaptureSaved"
      />
      <PwaInstallGuideModal v-if="!isAndroidApp && pwaGuideVisible && !publicStandaloneRoute" />
    </template>
  </div>
</template>
<script setup lang="ts">
  import GlobalCloudUploadQueue from '@/components/cloudSpace/GlobalCloudUploadQueue.vue';
  import { syncBrowserPushOwner } from '@/composables/useBrowserPush';
  import { useNativeNotificationSync } from '@/composables/useNativeNotificationSync';
  import { useAndroidIncomingShare } from '@/composables/useAndroidIncomingShare';
  import { openNotificationPanel } from '@/utils/notificationEntry';
  import { useNotification } from '@/composables/useNotification';
  import EntitlementReturnHost from '@/components/support/EntitlementReturnHost.vue';
  import SaveAsNoteHost from '@/components/noteLibrary/save/SaveAsNoteHost.vue';
  import ResourceProjectHost from '@/components/resourceActions/ResourceProjectHost.vue';
  import ResourceBatchTagsHost from '@/components/resourceActions/ResourceBatchTagsHost.vue';
  import ResourceSelectionDrawer from '@/components/resourceActions/ResourceSelectionDrawer.vue';
  import { provideAssistantGuide } from '@/components/assistant/guide';
  import { currentAccount as assistantAccount } from '@/api/assistantStatus';
  import { useResourceSelectionRuntime } from '@/composables/useResourceSelection';
  import { useUserActivity } from '@/composables/useUserActivity';
  import type { ActionCaptureType } from '@/store/inbox';
  import { buildNoteDetailRequestScope } from '@/api/noteDetailPrefetch';
  import { bookmarkStore, inboxStore, useNoteLibraryCacheStore, useUserStore } from '@/store';
  import { useGrowth } from '@/composables/useGrowth';
  import { onMounted, onBeforeUnmount, watch, computed, defineAsyncComponent, nextTick, provide, ref } from 'vue';
  import { apiBaseGet, apiBasePost } from '@/http/request';
  import { getNoticeSummary, resetBookmarkIconRefreshRequests } from '@/api/commonApi.ts';
  import { useRouter, type RouteLocationNormalized } from 'vue-router';
  import { getLogFingerprint } from '@/utils/common';
  import { entrySource } from '@/utils/conversion';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { throttle } from 'lodash-es';
  import { setLocale } from './i18n';
  import { applyDisplaySettings } from '@/utils/savePreference';
  import { requiresStandardDensity } from '@/config/uiDensity';
  import { RoleEnum } from '@/config/bookmarkCfg.ts';
  import { DEFAULT_NOTE_VIEW_MODE, getHomePagePreference } from '@/utils/preferences.ts';
  import { getRuntimeApplicationHomePath, getRuntimeGuestEntryPath } from '@/utils/appEntry.ts';
  import { resolveLightNoteRuntime, shouldRedirectLandingToApplication } from '@/utils/appRuntime.ts';
  import { useI18n } from 'vue-i18n';
  import {
    clearAdminLoginPreview,
    getAdminLoginPreviewPreferences,
    isAdminLoginPreview,
    markLoggedIn,
    normalizeAdminLoginPreviewReturnUrl,
  } from '@/utils/authStorage.ts';
  import { resolvePassiveAuthUi } from '@/utils/authUiPolicy.ts';
  import { showPreviewGuide } from '@/composables/useGuestGuard';
  import DisplayScaleSuggestion from '@/components/base/DisplayScaleSuggestion.vue';
  import { resetBookmarkIconRuntime } from '@/composables/bookmarkIconRuntime.ts';
  import { handleMobilePageBack } from '@/composables/useMobileTopBar';
  import MobileAppShell from '@/components/mobile/MobileAppShell.vue';
  import { isMobileShellRoute } from '@/config/mobileNavigation';
  import {
    getLandingAuthRetryDelay,
    LANDING_AUTH_CONTEXT,
    resolveLandingAuthStatus,
    type LandingAuthStatus,
  } from '@/view/landing/landingAuth.ts';
  import { applyDocumentTheme, shouldFreezeAnimationsForThemeSync } from '@/utils/theme.ts';
  import AsyncFeatureLoadingOverlay from '@/components/base/AsyncFeatureLoadingOverlay.vue';
  import { isLightNoteAndroidApp, postAndroidAppReady, postAndroidMessage } from '@/utils/androidBridge';
  import { isDefinitiveAuthResultStatus, type ApplicationAuthStatus } from '@/utils/authBootstrap.ts';
  import { onSystemThemeChange } from '@/utils/systemTheme';
  import { MOBILE_LAYOUT_CONTEXT } from '@/composables/useMobileLayout';
  import { communityChatWorkspaceActive } from '@/composables/useCommunityChatActivation';
  import { useCommunityChatUnreadRuntime } from '@/composables/useCommunityChatUnreadRuntime';
  import { nudgeVisible } from '@/composables/guestNudge';
  import { usePwaInstall } from '@/composables/usePwaInstall';
  import { disposeStaticPrewarm, scheduleStaticPrewarm } from '@/utils/staticPrewarm';
  import { scheduleAppearancePrewarm } from '@/utils/appearancePrewarm';
  import { publicArtworkUrls } from '@/utils/publicArtwork';
  import { chatArtworkPrewarmSelections } from '@/utils/chatArtworkPrewarm';
  import { stopRouteArtworkPrewarm, trackNavigationActivity } from '@/utils/routePrefetch';
  import { scheduleAppStartupPrewarm } from '@/utils/appStartupPrewarm';
  import { scheduleManorPrewarm } from '@/utils/manorPrewarm';
  import { showManorEntry } from '@/utils/manorAccess';
  import { resolveRouteAuthDecision } from '@/utils/authNavigationIntent.ts';
  import { RESOURCE_LOGIN_REPORTER } from '@/composables/useResourceLoginPrompt';
  import ResourceLoginPrompt from '@/components/login/ResourceLoginPrompt.vue';
  import { inventoryTabFromQuery, rewardSectionFromQuery } from '@/utils/inventoryNavigation';
  import { loadUserAuthModal } from '@/utils/userAuthModalLoader.ts';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import ManorLoadingState from '@/view/manor/ManorLoadingState.vue';

  const Login = defineAsyncComponent({
    loader: loadUserAuthModal,
    loadingComponent: AsyncFeatureLoadingOverlay,
    delay: 240,
  });
  // 图片查看器包含 viewer.js，只有用户真正打开图片时才下载，避免每次启动都解析第三方预览运行时。
  const BViewer = defineAsyncComponent({
    loader: () => import('@/components/base/Viewer/BViewer.vue'),
    loadingComponent: AsyncFeatureLoadingOverlay,
    delay: 120,
  });
  const QuickCaptureModal = defineAsyncComponent(() => import('@/components/inbox/QuickCaptureModal.vue'));
  const GuestNudge = defineAsyncComponent(() => import('@/components/home/GuestNudge.vue'));
  const AndroidDownloadProgress = defineAsyncComponent(() => import('@/components/base/AndroidDownloadProgress.vue'));
  const AdminContextBanner = defineAsyncComponent(() => import('@/components/admin/AdminContextBanner.vue'));
  const PwaInstallGuideModal = defineAsyncComponent({
    loader: () => import('@/components/pwa/PwaInstallGuideModal.vue'),
    loadingComponent: AsyncFeatureLoadingOverlay,
    delay: 280,
  });

  const router = useRouter();
  // 原生返回复用页面动作，保留保存、取消批量选择及深链接回退语义。
  function onSystemBack(event: Event) {
    if (!bookmark.isMobile || event.defaultPrevented) return;
    handleMobilePageBack(router.currentRoute.value.name, event);
  }
  onMounted(() => window.addEventListener('light-note-system-back', onSystemBack));
  onBeforeUnmount(() => window.removeEventListener('light-note-system-back', onSystemBack));
  const user = useUserStore();
  useUserActivity();
  useResourceSelectionRuntime();
  const bookmark = bookmarkStore();
  const inbox = inboxStore();
  function onQuickCaptureSaved(kind: ActionCaptureType) {
    if (kind === 'note') useNoteLibraryCacheStore().markListsStale(buildNoteDetailRequestScope(user));
    if (kind === 'bookmark') bookmark.refreshData();
    inbox.notifyCaptured(kind);
  }
  const { guideVisible: pwaGuideVisible } = usePwaInstall();
  const { t, locale } = useI18n();
  provide(
    MOBILE_LAYOUT_CONTEXT,
    computed(() => bookmark.isMobile),
  );
  const isAndroidApp = isLightNoteAndroidApp();
  const publicStandaloneRoute = computed(() => router.currentRoute.value.meta.publicStandalone === true);
  const publicCollectionRoute = computed(() => router.currentRoute.value.name === 'publicCollectionForm');
  const resourceLoginVisible = ref(false);
  const guestResourceEntry = computed(
    () => (!user.id || user.role === RoleEnum.VISITOR) && !user.adminContext && !user.visitorWorkspace,
  );
  provide(RESOURCE_LOGIN_REPORTER, (routeName, path) => {
    const route = router.currentRoute.value;
    if (!guestResourceEntry.value || route.fullPath !== path || route.name !== routeName) return false;
    resourceLoginVisible.value = true;
    return true;
  });
  watch(
    [() => router.currentRoute.value.fullPath, () => user.id, guestResourceEntry],
    () => {
      resourceLoginVisible.value = false;
    },
    { flush: 'sync' },
  );
  // 已安装的 2026-08 灰度壳不会随 Web 更新自动删除旧通知。新页面启动时只做迁移清理，
  // 旧协议只做停用清理；新同步测试使用独立的 nativeNotifications 协议。
  if (isAndroidApp) {
    postAndroidMessage({ type: 'notifications.configure', enabled: false });
    postAndroidMessage({ type: 'notifications.clear' });
  }
  const isOnline = ref(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  const NOTICE_POLLING_INTERVAL = 300 * 1000;
  const NOTICE_MIN_REFRESH_GAP = 10 * 1000;

  // 监听主题变化
  watch(
    () => user.preferences?.theme,
    () => {
      applyTheme();
    },
  );

  // Density changes actual interface dimensions; public and touch layouts retain their own sizing.
  function applyDensityForRoute(route = router.currentRoute.value) {
    applyDisplaySettings({ forceStandard: requiresStandardDensity(route, bookmark.isDesktop) });
  }

  watch(
    () => [user.preferences?.uiScale, bookmark.isDesktop, user.id],
    () => applyDensityForRoute(),
    { immediate: true },
  );

  // 账号切换(登录/登出/换号)→ 刷新成长缓存,防个人中心徽章/成长页显示上一个账号的等级数据
  watch(
    () => user.id,
    () => {
      resetBookmarkIconRefreshRequests();
      resetBookmarkIconRuntime();
      if (!publicCollectionRoute.value) useGrowth().load(true);
    },
  );

  // 用户切换页面时节流刷新成长:升级为后端异步事件,让右上角头像红点在正常使用中较快出现,不必主动点头像
  const throttledGrowthRefresh = throttle(() => {
    if (!publicCollectionRoute.value) useGrowth().load(true);
  }, 30000);
  watch(
    () => router.currentRoute.value.fullPath,
    () => throttledGrowthRefresh(),
  );

  const mobileTopSwitcherActive = computed(
    () => bookmark.isMobile && router.currentRoute.value.meta.mobileTopSwitcher === true,
  );
  const mobileTopBarActive = computed(() => bookmark.isMobile && router.currentRoute.value.meta.mobileTopBar !== false);
  const mobileBottomNavActive = computed(
    () => bookmark.isMobile && !resourceLoginVisible.value && router.currentRoute.value.meta.mobileBottomNav === true,
  );
  const mobilePreviewActive = computed(
    () => bookmark.isMobile && Boolean(user.adminContext) && !publicStandaloneRoute.value,
  );
  // `mobileShell` 表示该路由需要统一移动端顶栏；资源切换器与底部导航是两个独立开关。
  // 二级页（例如模板管理）只需要「返回 + 标题 + 页面动作」，不能因为两项导航都关闭就把顶栏一并卸载。
  const mobileShellEnabled = computed(() => isMobileShellRoute(bookmark.isMobile, router.currentRoute.value.meta));
  // 聊天室页面已有负责消息列表的实时连接；其余页面由根层连接守护导航角标。
  // 放在 App 而不是底部导航中，键盘弹出导致底栏卸载时也不会断开订阅。
  useCommunityChatUnreadRuntime({
    userId: computed(() => user.id),
    userRole: computed(() => user.role),
    realtimeActive: computed(() => !publicCollectionRoute.value && !communityChatWorkspaceActive.value),
    previewContextId: computed(() => user.adminContext?.id || ''),
  });
  watch(
    mobileBottomNavActive,
    (active) => {
      if (typeof document === 'undefined') return;
      document.documentElement.classList.toggle('has-mobile-bottom-nav', active);
    },
    { immediate: true },
  );
  function getStoredPreferences() {
    if (isAdminLoginPreview()) {
      return getAdminLoginPreviewPreferences();
    }
    try {
      return JSON.parse(localStorage.getItem('preferences') || '{}');
    } catch (e) {
      return {};
    }
  }

  function setStoredPreferences(preferences) {
    if (!isAdminLoginPreview()) {
      localStorage.setItem('preferences', JSON.stringify(preferences));
    }
  }

  function withoutHomePagePreference(preferences) {
    const { homePage: _homePage, ...rest } = preferences || {};
    return rest;
  }

  // 首屏同步恢复偏好——必须在 setup 阶段执行,早于子路由组件的 setup(它们会在 setup 里读 user.preferences,
  // 如资源中心视图/排序、标签详情视图)。若放到 onMounted 的 initApp(晚于子组件 setup),子组件会先读到默认值、
  // 退回各自陈旧的独立 localStorage 缓存,表现为「设置页改了视图/排序,刷新对应页面不生效」。
  (() => {
    const stored = getStoredPreferences();
    if (stored && Object.keys(stored).length > 0) {
      user.preferences = { ...user.preferences, ...stored };
    }
  })();

  // 路由映射表
  const phoneReplaceMap = {
    '/admin/manorManagement':'/manorManagement',
    '/admin/overview': '/overview',
    '/admin/actionCenter': '/actionCenter',
    '/admin/adminAudit': '/adminAudit',
    '/admin/apiLog': '/apiLog',
    '/admin/agentLog': '/agentLog',
    '/admin/aiCapabilities': '/aiCapabilities',
    '/admin/aiUsage': '/aiUsage',
    '/admin/aiEvaluations': '/aiEvaluations',
    '/admin/assistantAdmin': '/assistantAdmin',
    '/admin/agentAccess': '/agentAccess',
    '/admin/aiFeedback': '/aiFeedback',
    '/admin/productInsights': '/productInsights',
    '/admin/conversion': '/conversion',
    '/admin/userMg': '/userMg',
    '/admin/userOpinion': '/userOpinion',
    '/admin/communityChatModeration': '/communityChatModeration',
    '/admin/operationLog': '/operationLog',
    '/admin/todoPlanDiagnostics': '/todoPlanDiagnostics',
    '/admin/imageMg': '/resourceGovernance',
    '/admin/resourceGovernance': '/resourceGovernance',
    '/admin/logCleanup': '/logCleanup',
    '/admin/logExclude': '/apiLog',
    '/admin/adminGovernance': '/adminGovernance',
    '/securityCenter/overview': '/securityCenterMobile',
    '/securityCenter/review': '/securityCenterMobile',
    '/securityCenter/detection-quality': '/securityCenterMobile',
    '/securityCenter/access-control': '/securityCenterMobile',
    '/securityCenter/events': '/securityCenterMobile',
    '/securityCenter/ips': '/securityCenterMobile',
    '/securityCenter/account-reputation': '/securityCenterMobile',
    '/securityCenter/whitelist': '/securityCenterMobile',
    '/securityCenter/rules': '/securityCenterMobile',
    '/trash': '/ptrash',
  };
  const deskReplaceMap = {
    '/manorManagement':'/admin/manorManagement',
    '/overview': '/admin/overview',
    '/actionCenter': '/admin/actionCenter',
    '/adminAudit': '/admin/adminAudit',
    '/apiLog': '/admin/apiLog',
    '/agentLog': '/admin/agentLog',
    '/aiCapabilities': '/admin/aiCapabilities',
    '/aiUsage': '/admin/aiUsage',
    '/aiEvaluations': '/admin/aiEvaluations',
    '/assistantAdmin': '/admin/assistantAdmin',
    '/agentAccess': '/admin/agentAccess',
    '/aiFeedback': '/admin/aiFeedback',
    '/productInsights': '/admin/productInsights',
    '/conversion': '/admin/conversion',
    '/userMg': '/admin/userMg',
    '/userOpinion': '/admin/userOpinion',
    '/communityChatModeration': '/admin/communityChatModeration',
    '/operationLog': '/admin/operationLog',
    '/todoPlanDiagnostics': '/admin/todoPlanDiagnostics',
    '/imageMg': '/admin/resourceGovernance',
    '/resourceGovernance': '/admin/resourceGovernance',
    '/logCleanup': '/admin/logCleanup',
    '/logExclude': '/admin/apiLog',
    '/adminGovernance': '/admin/adminGovernance',
    '/admin': '/admin/operationLog',
    '/personCenter': '/home',
    '/securityOverview': '/securityCenter/overview',
    '/securityEvents': '/securityCenter/review',
    '/securityIps': '/securityCenter/ips',
    '/securityAccountReputation': '/securityCenter/account-reputation',
    '/securityWhitelist': '/securityCenter/whitelist',
    '/securityRules': '/securityCenter/detection-quality',
    '/securityCenterMobile': '/securityCenter/overview',
    '/ptrash': '/trash',
  };

  let disposeSystemTheme: (() => void) | null = null;
  let noticeTimer: number | null = null;
  let lastNoticeRefreshAt = 0;
  let noticeRequest: Promise<void> | null = null;
  let userInfoRequest: Promise<boolean> | null = null;
  let userInfoLoaded = false;
  let disposeAppStartupPrewarm: (() => void) | null = null;
  const appStartupReady = ref(false);
  const identityOptionalRoutes = [
    'help',
    'updateLogs',
    'githubCallBack',
    'not-found',
    'not-role',
    'landing',
    'banned',
    'quickSave',
    'browserExtensionLanding',
    'extensionAuthorize',
    'noteShare',
  ];
  const applicationAuthStatus = ref<ApplicationAuthStatus>('pending');
  const AssistantHost = defineAsyncComponent(() => import('@/components/assistant/AssistantHost.vue'));
  const assistantOwner = computed(() => {
    const route = router.currentRoute.value;
    if (!appStartupReady.value || applicationAuthStatus.value !== 'ready' || resourceLoginVisible.value ||
        publicStandaloneRoute.value || isAdminLoginPreview() ||
        (route.name !== 'help' && identityOptionalRoutes.includes(String(route.name))) ||
        /^\/(admin|serverManagement|share|login|register)(\/|$)/.test(route.path) ||
        ['admin', 'serverManagement'].includes(String(route.meta.localeSection))) return '';
    return assistantAccount();
  });
  provideAssistantGuide(assistantOwner);
  if (isAndroidApp) {
    // 其他应用分享进来的内容：身份确认后预填到「快速添加」，由用户确认保存。
    useAndroidIncomingShare({
      authReady: computed(() => applicationAuthStatus.value === 'ready'),
      blocked: publicStandaloneRoute,
    });
  }
  useNativeNotificationSync(
    computed(() => {
      if (applicationAuthStatus.value === 'pending') return null;
      return applicationAuthStatus.value === 'ready' && !user.adminContext && !isAdminLoginPreview()
        && user.role !== 'visitor' ? String(user.id || '') : '';
    }),
    () => { void router.push({ name: 'notifications' }); },
  );

  watch(
    () => [applicationAuthStatus.value, user.id, user.role] as const,
    ([status, id, role]) => {
      if (status === 'ready' && !user.adminContext && !isAdminLoginPreview())
        void syncBrowserPushOwner(role === 'visitor' ? '' : String(id || ''));
    },
    { immediate: true },
  );
  function onBrowserPushMessage(event: MessageEvent) {
    if (event.data?.userId !== user.id || applicationAuthStatus.value !== 'ready') return;
    if (event.data?.type === 'push.received') void useNotification().refreshUnread();
    if (event.data?.type === 'push.open') {
      const id = String(event.data.notificationId || '');
      if (!/^[a-f0-9-]{36}$/i.test(id)) return;
      if (router.currentRoute.value.name === 'notifications') {
        void router.replace({ name: 'notifications', query: { notificationId: id, pushOwner: user.id } });
        openNotificationPanel(id);
      } else if (bookmark.isMobile) {
        void router.push({ name: 'notifications', query: { notificationId: id, pushOwner: user.id } });
      } else {
        if (!openNotificationPanel(id))
          void router.push({ name: 'notifications', query: { notificationId: id, pushOwner: user.id } });
      }
      event.ports[0]?.postMessage('handled');
    }
  }
  onMounted(() => navigator.serviceWorker?.addEventListener('message', onBrowserPushMessage));
  onBeforeUnmount(() => navigator.serviceWorker?.removeEventListener('message', onBrowserPushMessage));

  const manorEntry = computed(() => {
    const route = router.currentRoute.value;
    return route.path === '/knowledge-manor' || (!route.name && window.location.pathname === '/knowledge-manor');
  });
  const applicationAuthGateVisible = computed(() => {
    const route = router.currentRoute.value;
    const routeName = String(route.name || '');
    // Keep the manor presentation while its lazy route resolves; auth rules below stay unchanged.
    if (manorEntry.value && !routeName) return true;
    return (
      Boolean(routeName) &&
      applicationAuthStatus.value !== 'ready' &&
      route.meta.publicStandalone !== true &&
      !identityOptionalRoutes.includes(routeName)
    );
  });
  // 官网 CTA 单独等待 /me 的确定结果，避免 Pinia 初始游客值在登录态恢复前短暂露出注册入口。
  // 它不参与登录、会话或路由鉴权，只影响 Landing 的按钮展示与点击资格。
  const landingAuthStatus = ref<LandingAuthStatus>('pending');
  let landingAuthRetryTimer: number | null = null;
  let landingAuthRetryAttempt = 0;

  function clearLandingAuthRetry(resetAttempt = false) {
    if (landingAuthRetryTimer !== null) {
      window.clearTimeout(landingAuthRetryTimer);
      landingAuthRetryTimer = null;
    }
    if (resetAttempt) {
      landingAuthRetryAttempt = 0;
    }
  }

  function scheduleLandingAuthRetry() {
    if (router.currentRoute.value.name !== 'landing' || landingAuthRetryTimer !== null) return;

    const delay = getLandingAuthRetryDelay(landingAuthRetryAttempt);
    landingAuthRetryAttempt += 1;
    landingAuthRetryTimer = window.setTimeout(() => {
      landingAuthRetryTimer = null;
      if (router.currentRoute.value.name !== 'landing') return;
      if (document.visibilityState === 'hidden' || navigator.onLine === false) {
        scheduleLandingAuthRetry();
        return;
      }
      void retryLandingAuthNow();
    }, delay);
  }

  async function retryLandingAuthNow() {
    clearLandingAuthRetry();
    return getUserInfo(true);
  }

  function handleLandingAuthRecoverySignal() {
    if (
      router.currentRoute.value.name === 'landing' &&
      landingAuthStatus.value === 'error' &&
      document.visibilityState !== 'hidden'
    ) {
      void retryLandingAuthNow();
    }
  }

  provide(LANDING_AUTH_CONTEXT, {
    status: landingAuthStatus,
    retry: retryLandingAuthNow,
  });
  let isHandlingAuthExpired = false;
  let isHandlingUserBanned = false;
  let authExpireTimer: number | null = null;
  const handleResize = throttle(() => {
    bookmark.screenWidth = window.innerWidth;
    bookmark.screenHeight = window.innerHeight;
  }, 100);
  function initApp() {
    localStorage.removeItem('theme');
    // 偏好已在 setup 阶段同步恢复(见上方,早于子路由 setup),此处不再重复恢复,直接应用主题/密度。
    applyTheme();
    applyDensityForRoute(); // 启动即应用密度；公开独立页面保持标准
    // 请求拦截器会在首个 API 前同步生成；这里复用同一结果，避免子组件先发请求时出现空指纹。
    if (!publicCollectionRoute.value && !location.pathname.startsWith('/f/')) {
      window['fingerprint'] = getLogFingerprint();

      // 游客访问量埋点:fingerprint 就绪后再上报,每浏览器会话一次(后端只对游客落库,已登录不计)
      try {
        if (!sessionStorage.getItem('ln_pv_sent')) {
          sessionStorage.setItem('ln_pv_sent', '1');
          // page_view 的 source 只记规范页面名,不存完整 pathname(/share/:id 等含 ID/PII)
          const pvPage =
            location.pathname === '/' || location.pathname === '/landing'
              ? 'landing'
              : location.pathname === '/browser-extension'
                ? 'browser_extension'
                : location.pathname.startsWith('/share')
                  ? 'share'
                  : location.pathname === '/home'
                    ? 'home'
                    : 'app';
          // entry 只含来源域名与推广参数,服务端归类后另记访客来源;本站内打开的新标签页不带。
          const entry = entrySource();
          apiBasePost(
            '/api/common/recordConversion',
            { event: 'page_view', source: pvPage, ...(entry ? { entry } : {}) },
            { silent: true, feedback: false },
          ).catch(() => {});
        }
      } catch (e) {
        /* 隐私模式 sessionStorage 不可用时忽略 */
      }
    }

    // 通过 onSystemThemeChange 而不是直接监听媒体查询：App 内 prefers-color-scheme 不可信，
    // 系统深浅色由原生推送（详见 utils/systemTheme.ts），这里两个来源共用一个回调。
    disposeSystemTheme = onSystemThemeChange(() => {
      // 仅当用户选择「跟随系统」时,OS 配色变化才重新应用主题——只切 DOM,不回写 preferences.theme,
      // 保留 'system' 语义(旧实现会把 theme 覆盖成具体 night/day,破坏语义且是隐藏写入口)
      if (user.preferences.theme === 'system') {
        applyTheme();
      }
    });
    console.log('初始屏幕尺寸：', user.preferences);
  }

  // 添加应用就绪状态
  // const isAppReady = ref(false); // 已移除，不再需要loading界面
  function applyUserInfo(data) {
    user.setUserInfo(data || {});
    // /me 会把共享游客账号的 preferences 一并返回；普通游客只保留主题、语言、视图等本地偏好，
    // 不提供默认首页能力，也不能继承共享游客账号或历史 localStorage 中的 homePage。
    if (!user.id || user.role === 'visitor') {
      const storedPreferences = withoutHomePagePreference(getStoredPreferences());
      user.preferences = {
        ...withoutHomePagePreference(user.preferences),
        ...storedPreferences,
      };
    }
    user.preferences.theme = user.preferences?.theme || 'day';
    user.preferences.lang = user.preferences?.lang || 'zh-CN';
    user.preferences.noteViewMode = user.preferences?.noteViewMode || DEFAULT_NOTE_VIEW_MODE;
    if (user.id && user.role !== 'visitor') {
      user.preferences.homePage = getHomePagePreference(user.preferences);
      setStoredPreferences(user.preferences);
    } else {
      // 同步清理旧版本曾写入的游客 homePage，避免后续 /app 误读到已经废弃的游客设置。
      setStoredPreferences(withoutHomePagePreference(user.preferences));
    }
    void setLocale(user.preferences.lang || 'zh-CN');
  }

  async function redirectLandingToApplicationIfNeeded() {
    if (router.currentRoute.value.name !== 'landing') return;

    const runtime = resolveLightNoteRuntime();
    const shouldRedirect = shouldRedirectLandingToApplication({
      runtime,
      isMobileLayout: bookmark.isMobile,
    });
    if (!shouldRedirect) return;

    const target = getRuntimeApplicationHomePath(user.preferences, bookmark.isMobile, { runtime });
    if (router.currentRoute.value.path !== target) {
      await router.replace(target);
    }
  }

  async function getUserInfo(force = false): Promise<boolean> {
    if (!force && userInfoLoaded) {
      return true;
    }
    if (userInfoRequest) {
      return userInfoRequest;
    }

    const wasUserInfoLoaded = userInfoLoaded;
    if (!wasUserInfoLoaded) {
      applicationAuthStatus.value = 'pending';
    }
    landingAuthStatus.value = 'pending';
    userInfoRequest = (async () => {
      // 记录发起本次 /me 时的登录身份,用于识别并丢弃「陈旧的在途响应」
      const reqUserId = user.id || '';
      const isLandingRequest = router.currentRoute.value.name === 'landing';
      let authResolved = false;
      try {
        const res = await apiBaseGet('/api/user/me', undefined, {
          silent: isLandingRequest || !wasUserInfoLoaded,
          // /me 是身份初始化的权威请求，由本函数统一处理游客/登录结果。
          // 禁止响应拦截器先把旧会话痕迹解释成“立即打开登录框”。
          suppressAuthExpired: true,
        });
        // 陈旧响应保护:请求在途期间登录身份已变(典型:退出时发出的游客 /me,晚于「重新登录」才返回),
        // 该响应已过时。若继续 applyUserInfo 会用游客数据覆盖刚登录的账号,导致登录态被冲掉且无从恢复,
        // 故整体丢弃——不写 user、不改登录框、不刷通知。当前身份的数据以登录时写入的为准。
        if ((user.id || '') !== reqUserId) {
          userInfoLoaded = true;
          applicationAuthStatus.value = 'ready';
          return true;
        }
        const responseStatus: unknown = res.status;
        if (!isDefinitiveAuthResultStatus(responseStatus)) {
          // 非鉴权业务错误、网关异常或格式异常都不能证明用户已经退出。
          // 冷启动保持身份未知并展示重试页，已有页面则保留当前账号与凭证。
          userInfoLoaded = wasUserInfoLoaded;
          if (!wasUserInfoLoaded) {
            applicationAuthStatus.value = 'error';
          } else if (!isLandingRequest) {
            message.error(t('app.loadUserFailed'));
          }
          if (isLandingRequest) {
            landingAuthStatus.value = 'error';
            bookmark.isShowLogin = false;
            scheduleLandingAuthRetry();
          }
          return false;
        }

        applyUserInfo(res.data);
        authResolved = true;
        userInfoLoaded = true;
        applicationAuthStatus.value = 'ready';
        if (responseStatus === 'visitor' || responseStatus === 401) {
          // 服务端已经同时验证 Cookie 与备用 SID，明确为游客后才清理本地备用凭证。
          localStorage.removeItem('rememberedSid');
        }
        if (user.id && user.role !== RoleEnum.VISITOR) {
          // 兼容功能上线前已存在的有效 Cookie：本次 /me 确认后补写/续期本地记录，
          // 后续移动端访问根路径即可在官网首次绘制前直接进入资料模块。
          markLoggedIn();
        }
        // 只有服务端明确返回 visitor 才开放注册入口；接口异常、格式异常等未知状态保留重试，
        // 不能把已登录 Cookie 尚未确认的用户错误降级为游客。
        landingAuthStatus.value = resolveLandingAuthStatus(
          res.status,
          Boolean(user.id && user.role !== RoleEnum.VISITOR),
        );
        clearLandingAuthRetry(true);
        // 这里只兜底 APK 与移动 PWA。普通移动浏览器是否为首访已在 <head> 守卫中决定，
        // 不能在 /me 返回后半秒再跳，否则首次官网会产生闪屏。
        await redirectLandingToApplicationIfNeeded();
        if (res.status === 200) {
          bookmark.isShowLogin = false;
          await refreshOpinionNotice();
        } else {
          // 初始化确认当前是游客时保持资料页可浏览，不替用户打开登录/注册。
          bookmark.isShowLogin = false;
          stopOpinionNoticePolling();
        }
        return true;
      } catch (error) {
        if ((user.id || '') !== reqUserId) {
          // 请求失败期间用户已通过另一条登录/退出路径切换身份；当前显式操作比旧请求权威。
          userInfoLoaded = true;
          applicationAuthStatus.value = 'ready';
          return true;
        }
        if (authResolved) {
          // 身份已确认后的通知或路由副作用失败，不得反向把账号状态改成未知。
          userInfoLoaded = true;
          applicationAuthStatus.value = 'ready';
          return true;
        }
        userInfoLoaded = wasUserInfoLoaded;
        if (!wasUserInfoLoaded) {
          // 即使请求从官网发起，失败后也可能立即导航到应用路由；预先落为可重试态，
          // 避免共享中的官网请求返回失败后让业务路由永远停在 pending。
          applicationAuthStatus.value = 'error';
        }
        if (isLandingRequest) {
          // 官网是公开内容页：网络波动时静默保留页面与当前身份，由后台自动重试。
          // 不把“认证确认失败”转嫁为按钮、弹窗或手动刷新任务。
          landingAuthStatus.value = 'error';
          bookmark.isShowLogin = false;
          scheduleLandingAuthRetry();
          return false;
        }
        if (wasUserInfoLoaded) {
          message.error(t('app.loadUserFailed'), error);
        }
        // 网络或接口异常不删除 rememberedSid，也不把当前 Pinia 身份重置成游客。
        landingAuthStatus.value = 'error';
        return false;
      } finally {
        userInfoRequest = null;
      }
    })();

    return userInfoRequest;
  }

  // 应用主题样式
  function applyTheme() {
    const shouldFreezeAnimations = shouldFreezeAnimationsForThemeSync(router.currentRoute.value.name);
    if (shouldFreezeAnimations) {
      // 应用内主题切换期间禁用动画，避免组件逐项过渡；预渲染官网需保持持续动画相位稳定。
      document.documentElement.classList.add('disable-animations');

      // 强制重绘确保样式生效
      void document.documentElement.offsetWidth;
    }
    // 同步 CSS 变量主题与浏览器原生配色；浅色使用 only light，避免鸿蒙等浏览器再次自动暗化页面。
    applyDocumentTheme(user.currentTheme);

    if (shouldFreezeAnimations) {
      // 下一事件循环恢复动画
      setTimeout(() => {
        document.documentElement.classList.remove('disable-animations');
      }, 0);
    }
  }

  // 手机布局和桌面布局的路由不一样，切换断点后需要切换对应路由地址
  // 工作台已支持移动端访问,不再强制跳回移动首页。
  function handleRouteChange(isMobileLayout: boolean, path: string) {
    // /admin 默认重定向到桌面总览。手机上保留管理目录，只有直达总览才进入独立子页。
    if (isMobileLayout && path === '/admin/overview' && router.currentRoute.value.redirectedFrom?.path === '/admin') return;
    const target = (isMobileLayout ? phoneReplaceMap : deskReplaceMap)[path];
    if (!target) return;
    if (path === '/admin/userOpinion' || path === '/userOpinion') {
      const { query, hash } = router.currentRoute.value;
      void router.push({ path: target, query, hash });
      return;
    }
    void router.push(target);
  }
  async function redirectToGuestHome() {
    const targetPath = getRuntimeGuestEntryPath(user.preferences, {
      isMobileLayout: bookmark.isMobile,
    });
    if (router.currentRoute.value.path !== targetPath) {
      await router.replace(targetPath);
    }
  }

  function handleUserLogout(resetUser = true) {
    if (authExpireTimer !== null) {
      window.clearTimeout(authExpireTimer);
      authExpireTimer = null;
    }
    if (resetUser) {
      user.resetUserInfo();
      // 显式登出或会话失效已经完成本地退出，官网可安全恢复游客 CTA。
      landingAuthStatus.value = 'anonymous';
    }
    setStoredPreferences(withoutHomePagePreference(user.preferences));
    // 被动降级为游客时不替用户打开认证；主动登录/注册和受保护操作仍走各自入口。
    bookmark.isShowLogin = false;
    stopOpinionNoticePolling();
    localStorage.removeItem('rememberedSid');
  }

  function onAuthExpired() {
    void handleAuthExpired();
  }

  async function handleAuthExpired(options: { refreshUser?: boolean; redirect?: boolean; resetUser?: boolean } = {}) {
    const { refreshUser = true, redirect = true, resetUser = true } = options;
    if (isHandlingAuthExpired) {
      return;
    }
    isHandlingAuthExpired = true;
    const appInitialized = userInfoLoaded;
    const isManualLogout = sessionStorage.getItem('manualLogout') === '1';
    sessionStorage.removeItem('manualLogout');
    const isLandingRoute = router.currentRoute.value.name === 'landing';
    const passiveAuthUi = resolvePassiveAuthUi({
      appInitialized,
      isLandingRoute,
      isManualLogout,
    });
    if (passiveAuthUi.showSessionExpiredMessage) {
      message.warning(t('app.sessionExpired'));
    }
    userInfoLoaded = true;
    handleUserLogout(resetUser);
    bookmark.type = 'all';
    if (refreshUser) {
      await getUserInfo(true);
    }
    bookmark.refreshTag();
    if (redirect) {
      await redirectToGuestHome();
    }
    // getUserInfo 可能先写入游客结果；最终仍以统一被动认证策略收口。
    bookmark.isShowLogin = passiveAuthUi.showAuthModal;
    isHandlingAuthExpired = false;
  }

  async function handleUserBanned() {
    if (isHandlingUserBanned) {
      return;
    }
    isHandlingUserBanned = true;
    try {
      userInfoLoaded = true;
      handleUserLogout(true);
      bookmark.isShowLogin = false; // 被封禁走专属申诉页,不弹登录框
      bookmark.type = 'all';
      if (String(router.currentRoute.value.name || '') !== 'banned') {
        await router.push('/banned');
      }
    } finally {
      isHandlingUserBanned = false;
    }
  }

  function handleAuthSession(event: Event) {
    const expiresIn = Number((event as CustomEvent<{ expiresIn: number }>).detail?.expiresIn || 0);
    if (!expiresIn) {
      return;
    }
    if (authExpireTimer !== null) {
      window.clearTimeout(authExpireTimer);
    }
    authExpireTimer = window.setTimeout(
      () => {
        window.dispatchEvent(new CustomEvent('light-note:auth-expired'));
      },
      Math.max(0, expiresIn * 1000 + 300),
    );
  }

  function handlePreviewBlocked(event: Event) {
    const msg = (event as CustomEvent<{ msg?: string }>).detail?.msg;
    showPreviewGuide(msg);
  }

  function syncOnlineStatus() {
    isOnline.value = navigator.onLine !== false;
  }

  async function refreshOpinionNotice() {
    if (!user.id || user.role === RoleEnum.VISITOR) {
      stopOpinionNoticePolling();
      return;
    }

    const now = Date.now();
    if (now - lastNoticeRefreshAt < NOTICE_MIN_REFRESH_GAP) {
      return;
    }

    if (noticeRequest) {
      return noticeRequest;
    }

    noticeRequest = (async () => {
      try {
        const res = await getNoticeSummary();
        if (res.status === 200) {
          const summary = res.data || {};
          lastNoticeRefreshAt = Date.now();
          user.pendingOpinionTotal = summary.opinion?.pendingTotal || 0;
          user.unreadOpinionReplyTotal = summary.opinion?.unreadReplyTotal || 0;
          user.pendingSecurityTotal = summary.security?.unhandledHighRiskCount || 0;
          user.criticalSecurityTotal = summary.security?.unhandledCriticalCount || 0;
          // 反馈回复/安全提醒已统一进通知中心(收件箱),这里只保留计数(驱动菜单红点),不再弹右上角 toast
        }
      } catch (error) {
        console.error('获取提醒汇总失败', error);
      } finally {
        noticeRequest = null;
      }
    })();

    return noticeRequest;
  }

  function stopOpinionNoticePolling() {
    if (noticeTimer !== null) {
      window.clearInterval(noticeTimer);
      noticeTimer = null;
    }
  }

  function startOpinionNoticePolling() {
    stopOpinionNoticePolling();
    if (!user.id || user.role === RoleEnum.VISITOR) {
      return;
    }
    noticeTimer = window.setInterval(() => {
      if (!document.hidden) {
        refreshOpinionNotice();
      }
    }, NOTICE_POLLING_INTERVAL);
  }

  const startupPrewarmExcludedRoutes = new Set([
    'knowledgeManor',
    'landing',
    'help',
    'updateLogs',
    'downloadAndroid',
    'githubCallBack',
    'not-found',
    'not-role',
    'banned',
    'quickSave',
    'browserExtensionLanding',
    'extensionAuthorize',
    'noteShare',
  ]);

  function syncAppStartupPrewarm() {
    disposeAppStartupPrewarm?.();
    disposeAppStartupPrewarm = null;
    const currentRouteName = String(router.currentRoute.value.name || '');
    const applicationRoute = Boolean(currentRouteName && !startupPrewarmExcludedRoutes.has(currentRouteName));
    // 只下载构建文件；扩展资源是否允许预热由统一网络策略决定。
    if (!appStartupReady.value || !applicationRoute) return;
    disposeAppStartupPrewarm = scheduleAppStartupPrewarm();
  }

  watch(
    () => [appStartupReady.value, router.currentRoute.value.name] as const,
    () => syncAppStartupPrewarm(),
    { immediate: true },
  );

  const manorGrowth = useGrowth();
  let disposeManorPrewarm: (() => void) | null = null;
  function stopManorPrewarm() { disposeManorPrewarm?.(); disposeManorPrewarm = null; }
  function syncManorPrewarm() {
    stopManorPrewarm();
    const name = String(router.currentRoute.value.name || '');
    // Prewarm for every account that can see the entry; the scheduler applies its network policy.
    if (!appStartupReady.value || !user.id || !showManorEntry(manorGrowth.growth.value, user.adminContext, locale.value)
      || !name || startupPrewarmExcludedRoutes.has(name) || publicStandaloneRoute.value) return;
    disposeManorPrewarm = scheduleManorPrewarm(bookmark.isMobile);
  }
  // Stop at navigation intent, before an async guard or the next route starts loading.
  const removeNavigationActivity = trackNavigationActivity(router);
  const removeManorPrewarmBefore = router.beforeEach(() => {
    stopRouteArtworkPrewarm();
    stopManorPrewarm();
  });
  const removeManorPrewarmAfter = router.afterEach(syncManorPrewarm);
  watch(() => [appStartupReady.value, user.id, user.adminContext, manorGrowth.growth.value?.features?.manor, locale.value, bookmark.isMobile], syncManorPrewarm, { immediate: true });
  onBeforeUnmount(() => { stopManorPrewarm(); removeNavigationActivity(); stopRouteArtworkPrewarm(); removeManorPrewarmBefore(); removeManorPrewarmAfter(); disposeStaticPrewarm(); });

  let stopArtworkPrewarm: (() => void) | undefined;
  watch(() => [appStartupReady.value, router.currentRoute.value.name, user.id, user.adminContext,
    manorGrowth.growth.value?.equippedFrame, manorGrowth.growth.value?.equippedBackground, manorGrowth.shop.value,
    communityChatWorkspaceActive.value] as const, () => {
    stopArtworkPrewarm?.();
    const name = String(router.currentRoute.value.name || '');
    if (!appStartupReady.value || !name || publicStandaloneRoute.value || startupPrewarmExcludedRoutes.has(name)) return;
    const stops: Array<() => void> = [scheduleAppearancePrewarm({
      frame: manorGrowth.growth.value?.equippedFrame,
      background: manorGrowth.growth.value?.equippedBackground,
      profileContext: ['personCenter', 'myInfo', 'settings', 'growth', 'communityOwnProfile'].includes(name),
      ownedFrames: manorGrowth.shop.value?.frames?.filter(item => item.owned).map(item => item.id),
    })];
    if (name === 'growth') stops.push(scheduleStaticPrewarm({ priority: 1, urls: publicArtworkUrls('/achievements/', true) }));
    stops.push(...chatArtworkPrewarmSelections(communityChatWorkspaceActive.value).map(scheduleStaticPrewarm));
    stopArtworkPrewarm = () => stops.forEach(stop => stop());
  }, { immediate: true });
  onBeforeUnmount(() => stopArtworkPrewarm?.());

  const skipRouter = identityOptionalRoutes;
  const mobileAdminRoute = ['/apiLog', '/operationLog', '/userMg', '/userOpinion', '/imageMg', '/resourceGovernance'];

  function getRequiredRoles(to: RouteLocationNormalized): string[] {
    if (
      to.name === 'growth' &&
      to.query.section === 'rewards' &&
      rewardSectionFromQuery(to.query) === 'inventory' &&
      inventoryTabFromQuery(to.query) === 'ai'
    ) {
      return [RoleEnum.Root, RoleEnum.USER, RoleEnum.TEST];
    }
    const targetRecord = [...to.matched].reverse().find((record) => Array.isArray(record.meta?.roles));
    const targetRoles = (targetRecord?.meta?.roles as string[]) || [];
    if (targetRoles.length > 0) {
      return targetRoles;
    }
    if (mobileAdminRoute.includes(to.path)) {
      return [RoleEnum.Root];
    }
    return [];
  }

  async function retryApplicationAuth() {
    applicationAuthStatus.value = 'pending';
    const resolved = await getUserInfo(true);
    if (!resolved) return;

    const currentRoute = router.currentRoute.value;
    const requiredRoles = getRequiredRoles(currentRoute);
    const isPublicRoute = requiredRoles.includes(RoleEnum.VISITOR);
    if (requiredRoles.length === 0 || isPublicRoute || requiredRoles.includes(user.role)) return;

    if (!user.id || user.role === RoleEnum.VISITOR) {
      handleUserLogout();
      await redirectToGuestHome();
      return;
    }
    await router.replace('/403');
  }

  // 路由发生变化触发
  router.beforeEach(async (to, from, next) => {
    if (to.meta.publicStandalone === true) {
      bookmark.isShowLogin = false;
      next();
      return;
    }
    let authResolved = true;
    if (from.name === 'githubCallBack') {
      authResolved = await getUserInfo(true);
    }

    if (skipRouter.includes(<string>to.name)) {
      bookmark.isShowLogin = false;
      next();
      return;
    }

    // 冷启动必须先得到 /me 的确定结果再做角色判断；暂时失败时放行到身份恢复门禁，
    // 不能把 Pinia 的默认游客值当成真实游客并清掉本地会话。
    if (!userInfoLoaded && authResolved) {
      authResolved = await getUserInfo();
    }
    if (!authResolved) {
      next();
      return;
    }

    const requiredRoles = getRequiredRoles(to);
    // 白名单含 VISITOR = 该页面对所有人开放(游客都能看,已登录角色自然都能看)。
    // 这样新增的 user / test 角色无需改任何路由文件即可访问所有普通页;仅 [Root] 页面(不含 VISITOR)才继续只放行 root。
    const routeAuthDecision = resolveRouteAuthDecision({
      requiredRoles,
      userId: user.id,
      userRole: user.role,
      visitorWorkspace: user.visitorWorkspace,
      fromRouteName: from.name,
      fromMatchedCount: from.matched.length,
    });
    if (routeAuthDecision === 'prompt-auth') {
      // 用户已在应用内明确点击受保护入口：保留当前页面作为上下文，在原地登录；
      // 登录、注册或 OAuth 成功后由统一认证意图消费 to.fullPath，继续本次导航。
      bookmark.openAuthModal('登录', 'preview_guide', to.fullPath);
      next(false);
      return;
    }
    if (routeAuthDecision === 'guest-home') {
      handleUserLogout();
      next(
        getRuntimeGuestEntryPath(user.preferences, {
          isMobileLayout: bookmark.isMobile,
        }),
      );
      return;
    }
    if (routeAuthDecision === 'forbidden') {
      next('/403');
      return;
    }

    next();
  });

  // 每次路由切换后应用目标页面密度，公开独立页面保持标准。
  router.afterEach((to) => {
    applyDensityForRoute(to);
    if (to.name === 'landing' && landingAuthStatus.value === 'error') {
      scheduleLandingAuthRetry();
    } else if (to.name !== 'landing') {
      clearLandingAuthRetry(true);
    }
  });

  // 只有第一次进入页面或者刷新页面才触发（简化）
  async function init() {
    window.addEventListener('resize', handleResize);
    window.addEventListener('light-note:auth-expired', onAuthExpired);
    window.addEventListener('light-note:user-banned', handleUserBanned);
    window.addEventListener('light-note:auth-session', handleAuthSession);
    window.addEventListener('light-note:preview-blocked', handlePreviewBlocked);
    window.addEventListener('light-note:admin-context-expired', handleAdminContextExpired);
    window.addEventListener('online', handleLandingAuthRecoverySignal);
    window.addEventListener('online', syncOnlineStatus);
    window.addEventListener('offline', syncOnlineStatus);
    document.addEventListener('visibilitychange', handleLandingAuthRecoverySignal);
    await router.isReady();
    if (router.currentRoute.value.meta.publicStandalone !== true) {
      await getUserInfo();
    }
    handleRouteChange(bookmark.isMobile, router.currentRoute.value.path);
    if (skipRouter.includes(<string>router.currentRoute.value.name)) {
      bookmark.isShowLogin = false;
    }
  }

  function handleAdminContextExpired(event: Event) {
    if (!isAdminLoginPreview()) return;
    const detail = (event as CustomEvent<{ msg?: string; returnTo?: string }>).detail;
    clearAdminLoginPreview();
    message.warning(detail?.msg || t('guest.adminContextExpired'));
    window.location.replace(normalizeAdminLoginPreviewReturnUrl(detail?.returnTo));
  }

  async function notifyAndroidInitialViewReady() {
    if (!isAndroidApp) return;
    await nextTick();
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    postAndroidAppReady();
  }

  onMounted(async () => {
    initApp();
    await init();
    appStartupReady.value = true;
    try {
      // 原生封面只在身份已确定或恢复错误页已经绘制后撤掉，避免先露出 Pinia 默认游客界面。
      await notifyAndroidInitialViewReady();
    } catch (error) {
      console.warn('Android 首屏就绪通知失败:', error);
    }
    // 根路径是纯官网展示页，不应该出现任何账号相关的通知/弹窗。
    if (router.currentRoute.value.name === 'landing' || publicCollectionRoute.value) return;
    startOpinionNoticePolling();
  });

  // 解绑媒体查询监听，防止内存泄漏
  onBeforeUnmount(() => {
    appStartupReady.value = false;
    disposeAppStartupPrewarm?.();
    disposeAppStartupPrewarm = null;
    stopOpinionNoticePolling();
    document.documentElement.classList.remove('has-mobile-bottom-nav');
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('light-note:auth-expired', onAuthExpired);
    window.removeEventListener('light-note:user-banned', handleUserBanned);
    window.removeEventListener('light-note:auth-session', handleAuthSession);
    window.removeEventListener('light-note:preview-blocked', handlePreviewBlocked);
    window.removeEventListener('light-note:admin-context-expired', handleAdminContextExpired);
    window.removeEventListener('online', handleLandingAuthRecoverySignal);
    window.removeEventListener('online', syncOnlineStatus);
    window.removeEventListener('offline', syncOnlineStatus);
    document.removeEventListener('visibilitychange', handleLandingAuthRecoverySignal);
    clearLandingAuthRetry(true);
    disposeSystemTheme?.();
    disposeSystemTheme = null;
  });

  // 监听布局断点变化
  watch(
    () => bookmark.isMobile,
    (val) => {
      handleRouteChange(val, router.currentRoute.value.path);
    },
  );

  // 添加类型声明
  declare global {
    interface Window {
      InstallTrigger?: any;
    }
  }
  const isFirefox = typeof window?.InstallTrigger !== 'undefined';
  if (isFirefox) {
    const style = document.createElement('style');
    style.innerHTML = `
        * {
          scrollbar-width: thin;
        }
      `;
    document.head.appendChild(style);
  }
</script>
<style>
  :root.has-mobile-bottom-nav,
  .app-root.has-mobile-bottom-nav {
    --mobile-shell-bottom-height: calc(56px + env(safe-area-inset-bottom));
  }

  :root.light-note-keyboard-open,
  :root.light-note-keyboard-open .app-root.has-mobile-bottom-nav {
    --mobile-shell-bottom-height: 0px;
  }

  .app-offline-banner {
    position: fixed;
    z-index: 1190;
    top: var(--ui-space-3, 3px);
    left: 50%;
    transform: translateX(-50%);
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-7, 7px);
    max-width: calc(100vw - 24px);
    padding: var(--ui-space-7, 7px) var(--ui-space-13, 13px);
    box-sizing: border-box;
    border: 1px solid var(--warning-color, #a05f00);
    border-radius: 0 0 10px 10px;
    color: var(--text-color);
    background: var(--card-background);
    box-shadow: 0 6px 18px rgba(31, 35, 48, 0.14);
    font-size: var(--ui-font-12, 12px);
    line-height: var(--ui-layout-18, 18px);
    text-align: center;
  }

  .app-offline-banner__dot {
    width: 7px;
    height: 7px;
    flex: 0 0 7px;
    border-radius: 50%;
    background: var(--warning-color, #a05f00);
  }

  /* 只影响根元素下的主要内容，避免全局影响 */
  .disable-animations .app-root,
  .disable-animations .app-root * {
    animation: none !important;
    transition: none !important;
    animation-play-state: paused !important;
  }

  /* 系统级动画禁用*/
  @media (prefers-reduced-motion: reduce) {
    * {
      animation: none !important;
      transition: none !important;
    }
  }
  @media (max-width: 768px) {
    *::-webkit-scrollbar {
      display: none;
    }
  }
  /* 100dvh 跟随移动浏览器动态地址栏伸缩,避免底部内容被遮;旧浏览器回退 100vh(双声明,后者不识别时用前者) */
  #app {
    width: 100%;
    height: 100vh;
    height: 100dvh;
  }
  .app-root {
    width: 100%;
    height: 100%;
  }
  .app-workspace,
  .app-workspace__content {
    display: contents;
  }

  .app-workspace.has-mobile-preview {
    width: 100%;
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .has-mobile-preview > .app-workspace__content {
    display: block;
    width: 100%;
    min-height: 0;
    position: relative;
    flex: 1 1 0;
    height: auto;
    overflow: hidden;
  }

  .app-loading {
    /* 固定边界铺满视口。 */
    position: fixed;
    inset: 0;
    background: var(--surface-page-bg, var(--background-color));
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: auto;
  }

  .loading-container {
    text-align: center;
    z-index: 1;
    position: relative;
  }

  .loading-text h2 {
    font-size: 2rem;
    font-weight: 700;
    color: var(--text-color);
    margin: 0 0 var(--ui-space-10, 10px) 0;
    animation: fadeInUp 1s ease-out;
  }

  .loading-text p {
    font-size: 1rem;
    color: var(--desc-color);
    margin: 0;
    animation: fadeInUp 1.2s ease-out;
  }

  .auth-startup-retry {
    margin: var(--ui-space-20, 20px) auto 0;
  }

  @keyframes fadeInUp {
    from {
      opacity: 0;
      transform: translateY(20px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  /* 响应式设计 */
  @media (max-width: 768px) {
    .loading-text h2 {
      font-size: 1.5rem;
    }
    .loading-text p {
      font-size: 0.9rem;
    }
  }
</style>
