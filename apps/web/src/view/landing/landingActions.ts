import { computed, inject, onBeforeUnmount, onMounted, provide, ref, type InjectionKey } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { bookmarkStore, useUserStore } from '@/store';
import { recordOperation } from '@/api/commonApi.ts';
import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
import { takeLandingEarlyIntent } from '@/config/landingEarlyIntent.ts';
import { getRuntimeApplicationEntryPath } from '@/utils/appEntry.ts';
import { trackConversion } from '@/utils/conversion';
import { prefetchResolvedRoute } from '@/utils/routePrefetch.ts';
import { loadUserAuthModal } from '@/utils/userAuthModalLoader.ts';
import { LANDING_AUTH_CONTEXT } from './landingAuth.ts';
import { scheduleLandingStartupPreload } from './landingPreload.ts';

type LandingAction = 'primary' | 'account' | 'store' | 'document';
type LandingFeedbackKind = 'app' | 'registration' | 'page';

const OPERATION_MODULE = '官网首页';

/** 官网所有离开当前页的动作：身份确认、进入应用、打开账号弹窗、站内跳转，以及等待反馈。 */
function createLandingActions() {
  const { t } = useI18n();
  const router = useRouter();
  const user = useUserStore();
  const bookmark = bookmarkStore();
  const landingAuth = inject(LANDING_AUTH_CONTEXT, null);
  const isLoggedIn = computed(() => !!user.id && user.role !== 'visitor');

  const activeAction = ref<LandingAction | null>(null);
  const feedbackKind = ref<LandingFeedbackKind>('app');
  const feedbackVisible = ref(false);
  const feedbackDetailed = ref(false);
  const feedbackSlow = ref(false);
  const pending = computed(() => activeAction.value !== null);
  const feedbackTitle = computed(() => {
    if (feedbackSlow.value) return t('landing.navigation.stillLoading');
    if (feedbackKind.value === 'registration') return t('landing.navigation.preparingAccount');
    if (feedbackKind.value === 'page') return t('landing.navigation.openingPage');
    return t('landing.navigation.openingApp');
  });
  let feedbackTimers: number[] = [];

  function resetFeedback() {
    feedbackTimers.forEach((timer) => window.clearTimeout(timer));
    feedbackTimers = [];
    feedbackVisible.value = false;
    feedbackDetailed.value = false;
    feedbackSlow.value = false;
  }

  function begin(action: LandingAction, kind: LandingFeedbackKind) {
    if (pending.value) return false;
    resetFeedback();
    activeAction.value = action;
    feedbackKind.value = kind;
    // 快速命中缓存时只显示按钮内即时反馈；超过阈值才浮出解释，避免短任务闪屏。
    feedbackTimers = [
      window.setTimeout(() => (feedbackVisible.value = true), 350),
      window.setTimeout(() => (feedbackDetailed.value = true), 1_200),
      window.setTimeout(() => (feedbackSlow.value = true), 8_000),
    ];
    return true;
  }

  function finish() {
    resetFeedback();
    activeAction.value = null;
  }

  async function run(action: LandingAction, kind: LandingFeedbackKind, task: () => Promise<unknown>) {
    if (!begin(action, kind)) return;
    try {
      await task();
    } catch {
      warnUnavailable();
    } finally {
      finish();
    }
  }

  function warnUnavailable() {
    message.warning(t('landing.navigation.unavailable'));
  }

  function log(operation: string) {
    void recordOperation({ module: OPERATION_MODULE, operation });
  }

  function primaryTarget() {
    return isLoggedIn.value ? getRuntimeApplicationEntryPath(user.preferences, window.innerWidth) : '/workbenches';
  }

  function prefetchRoute(target: string) {
    void prefetchResolvedRoute(router, target).catch(() => undefined);
  }

  function confirmedIdentity() {
    const status = landingAuth?.status.value;
    if (status === 'authenticated' && isLoggedIn.value) return 'authenticated';
    return status === 'anonymous' ? 'anonymous' : null;
  }

  // 仅在身份检查确认登录后进入应用，近期登录记录不作为跳转依据；身份未知时先重试一次。
  async function resolveIdentity() {
    const known = confirmedIdentity();
    if (known) return known;
    await landingAuth?.retry();
    return confirmedIdentity();
  }

  function navigateWithIdentity(action: 'primary' | 'account', source: string) {
    return run(action, 'app', async () => {
      const identity = await resolveIdentity();
      if (!identity) return warnUnavailable();
      if (identity === 'authenticated') {
        // 统一进入 /app，再由稳定应用入口按设备与首页偏好分发。
        log('进入我的轻笺');
        await router.push('/app');
      } else if (action === 'primary') {
        trackConversion('demo_enter', source);
        await router.push('/workbenches');
      } else {
        feedbackKind.value = 'registration';
        await loadUserAuthModal();
        log('打开注册或登录');
        bookmark.openAuthModal('注册', source);
      }
    });
  }

  function openStore(event: MouseEvent) {
    if (!isPlainLeftClick(event)) return;
    event.preventDefault();
    log('从官网页脚打开资源商店');
    void run('store', 'page', () => router.push('/store'));
  }

  function handlePageShow(event: PageTransitionEvent) {
    if (event.persisted) finish();
  }

  let disposePreload: (() => void) | null = null;
  onMounted(() => {
    disposePreload = scheduleLandingStartupPreload(router, primaryTarget());
    window.addEventListener('pageshow', handlePageShow);
    // 预渲染官网在脚本接管前被点过主按钮：按原处理函数补执行一次，来源加 _early 便于统计救回的点击。
    const early = takeLandingEarlyIntent();
    if (early) void navigateWithIdentity(early.action, `${early.source}_early`);
  });
  onBeforeUnmount(() => {
    finish();
    disposePreload?.();
    window.removeEventListener('pageshow', handlePageShow);
  });

  return {
    activeAction,
    pending,
    feedbackVisible,
    feedbackDetailed,
    feedbackTitle,
    log,
    start: (source: string) => navigateWithIdentity('primary', source),
    openAccount: () => navigateWithIdentity('account', 'landing_account'),
    prefetchStart: () => prefetchRoute(primaryTarget()),
    prefetchAccount: () => void loadUserAuthModal().catch(() => undefined),
    prefetchStore: () => prefetchRoute('/store'),
    openStore,
    /** 保留原生链接、SEO 和浏览器打开方式，只在服务器响应较慢时补充旧页上的状态说明。 */
    leaveByLink: (event: MouseEvent) => {
      if (isPlainLeftClick(event)) begin('document', 'page');
    },
  };
}

export type LandingActions = ReturnType<typeof createLandingActions>;
const LANDING_ACTIONS: InjectionKey<LandingActions> = Symbol('landing-actions');

export function provideLandingActions() {
  const actions = createLandingActions();
  provide(LANDING_ACTIONS, actions);
  return actions;
}

export function useLandingActions() {
  return inject(LANDING_ACTIONS)!;
}

export function isPlainLeftClick(event: MouseEvent) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * 页内跳转不写 URL hash：手机回访者换地址会被路由守卫带进应用，刷新也应回到原来的滚动位置而不是锚点。
 * 链接仍保留 href="#id"，新标签页打开和脚本接管前的点击照常可用。
 */
export function jumpToSection(event: MouseEvent, id: string) {
  const target = document.getElementById(id);
  if (!target || !isPlainLeftClick(event)) return;
  event.preventDefault();
  target.scrollIntoView({
    block: 'start',
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
  target.focus({ preventScroll: true });
}
