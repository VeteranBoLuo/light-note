import { computed, shallowRef } from 'vue';
import { isNavigationFailure, NavigationFailureType, type RouteLocationNormalized, type Router } from 'vue-router';

/** 已缓存的模块通常几十毫秒内切换完成，延迟出现避免每次首次切换都闪一下等待页。 */
export const ROUTE_PENDING_SHOW_DELAY = 150;
export const ROUTE_PENDING_SLOW_DELAY = 3000;

interface RoutePendingState {
  to: RouteLocationNormalized;
  visible: boolean;
  slow: boolean;
}

const state = shallowRef<RoutePendingState | null>(null);
let timers: ReturnType<typeof setTimeout>[] = [];
let latestTarget: RouteLocationNormalized | null = null;

function clear() {
  timers.forEach(clearTimeout);
  timers = [];
  state.value = null;
}

function update(to: RouteLocationNormalized, patch: Partial<RoutePendingState>) {
  const pending = state.value;
  if (pending && (pending.to.redirectedFrom ?? pending.to) === (to.redirectedFrom ?? to)) {
    state.value = { ...pending, ...patch };
  }
}

function finishNavigation(to: RouteLocationNormalized) {
  const pending = state.value?.to;
  // 重定向回当前页会跳过 beforeEach，结束时仍需清理同一次导航的等待状态。
  if (pending && (pending.redirectedFrom ?? pending) === (to.redirectedFrom ?? to)) clear();
}

/** Vue Router 解析懒加载组件后会把记录里的加载函数替换成组件对象。 */
function hasUnresolvedComponent(to: RouteLocationNormalized) {
  return to.matched.some((record) =>
    Object.values(record.components || {}).some((component) => typeof component === 'function'),
  );
}

/**
 * 记录“目标模块代码还没到”的导航，供布局立即切换导航高亮并在内容区显示等待态。
 * 路由解析方式、守卫与分包失败自愈都保持不变；导航完成、取消、重定向或出错都会清除状态。
 */
export function installRoutePending(router: Router) {
  router.beforeEach((to, from) => {
    latestTarget = to;
    // 守卫重定向仍是同一次点击，沿用已显示的等待页和计时，避免短暂露出来源页。
    if (state.value && to.redirectedFrom === (state.value.to.redirectedFrom ?? state.value.to)) {
      state.value = { ...state.value, to };
      return;
    }
    clear();
    // 首次进入由应用启动加载态负责。
    if (!from.matched.length || !hasUnresolvedComponent(to)) return;
    state.value = { to, visible: false, slow: false };
    timers = [
      setTimeout(() => update(to, { visible: true }), ROUTE_PENDING_SHOW_DELAY),
      setTimeout(() => update(to, { slow: true }), ROUTE_PENDING_SLOW_DELAY),
    ];
  });
  router.afterEach((to, _from, failure) => {
    // 等待中重新点击当前页会取消上一次导航，但重复跳转不经过 beforeEach。
    if (isNavigationFailure(failure, NavigationFailureType.duplicated)) {
      clear();
      latestTarget = null;
    } else finishNavigation(to);
  });
  router.onError((_error, to) => finishNavigation(to));
}

/**
 * 守卫等待异步结果后再重定向前，用它确认用户没有改去别处。
 * Vue Router 不检查重定向是否过期，晚到的结果会覆盖之后的导航；过期时返回 true，由路由取消旧导航。
 */
export function isLatestNavigation(to: RouteLocationNormalized) {
  return latestTarget === to;
}

export function useRoutePending() {
  return {
    /** 正在等待代码的目标路由，用于立即切换导航高亮。 */
    target: computed(() => state.value?.to ?? null),
    visible: computed(() => Boolean(state.value?.visible)),
    slow: computed(() => Boolean(state.value?.slow)),
  };
}
