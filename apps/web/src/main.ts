import { isLocallyHandledModuleLoadError } from '@/utils/retryableModuleLoader';
import { createApp } from 'vue';
import App from '@/App.vue';
import { installEscapeFocusRing } from '@/utils/escapeFocusRing';
import { configureStaticPrewarmEntry } from '@/utils/staticPrewarm';
import router, { getPendingNavigationTarget, reloadOnceTo } from '@/router';
import '@/assets/css/index.less';
import globalDirect from '@/config/globalDirect';
import { createPinia } from 'pinia';
import i18n, { prepareInitialLocale } from '@/i18n';
import { initializePwaInstall, registerAppAssetServiceWorker } from '@/composables/usePwaInstall';
import { isAndroidWebViewRuntime, isLightNoteAndroidApp } from '@/utils/androidBridge';
import { installRenderingProfileSync } from '@/config/renderingProfile';
import {
  captureContinuousAnimationHandoff,
  hasPrerenderedApplicationContent,
  waitForApplicationMountReadiness,
} from '@/utils/appMountReadiness';

// Android 系统 WebView 的部分旧版本会把 color-mix() 与多层阴影渲染成实心黑框。
// 原生壳会在 UA 中追加 LightNoteAndroid；`; wv)` 保留给旧调试包与系统 WebView。
const isAndroidApp = isLightNoteAndroidApp();
const isAndroidWebView = isAndroidWebViewRuntime();
// 首屏内联脚本会在 CSS 绘制前先设置同样的类；这里继续负责窗口缩放、横竖屏和
// 粗指针变化后的动态同步。Android 身份类只标记引擎，所有可见规则走共享移动基线。
installRenderingProfileSync({ androidWebView: isAndroidWebView });
installEscapeFocusRing();

const appRoot = document.querySelector<HTMLElement>('#app');
if (!appRoot) throw new Error('Application root not found');
const hasPrerenderedContent = hasPrerenderedApplicationContent(appRoot);

const app = createApp(App);
configureStaticPrewarmEntry(import.meta.url);
const pinia = createPinia();

app.use(pinia);
app.use(router);
app.use(i18n);
app.config.globalProperties.$t = i18n.global.t;
globalDirect(app);
// 必须在 mount 前监听 beforeinstallprompt，否则浏览器可能在应用组件挂载前触发事件而丢失安装入口。
// 轻笺原生 APK 已经安装完成，不注册安装提示监听，只注册用于缓存构建资源的 App 模式 Service Worker。
if (!isAndroidApp) {
  initializePwaInstall();
} else {
  registerAppAssetServiceWorker();
}
async function mountApplication() {
  // 公开页的构建产物已经包含完整首屏。保留它直到语言与首路由分包同时就绪，
  // 避免 Vue 先清空预渲染内容、再等待异步 RouterView 而产生明显白闪。
  await waitForApplicationMountReadiness({
    appRoot,
    prepareLocale: prepareInitialLocale,
    waitForInitialRoute: () => router.isReady(),
    // 匿名表单没有预渲染正文，仍须先确定路由，避免根组件按普通页面启动账号运行时。
    requireInitialRoute: /^\/f(?:\/|$)/.test(window.location.pathname),
  });
  // 客户端 mount 会重建预渲染节点。同步移交持续动画相位，避免慢网络下已经运行数秒的
  // 光晕与标题动画在接管瞬间跳回首帧；空壳应用和不支持 Web Animations API 的浏览器无操作。
  const restoreContinuousAnimations = hasPrerenderedContent
    ? captureContinuousAnimationHandoff(appRoot)
    : undefined;
  const scrollTop = window.scrollY;
  app.mount(appRoot);
  restoreContinuousAnimations?.();
  // 重建节点的瞬间页面高度归零，浏览器可能把刷新后恢复好的滚动位置一并清掉。
  if (scrollTop) window.scrollTo({ top: scrollTop, behavior: 'instant' });
}

void mountApplication();

// 游客访问量埋点(page_view)已移至 App.vue initApp():需等 window.fingerprint 生成后再上报,
// 否则 fingerprint 为空会导致漏斗按 DISTINCT fingerprint 统计失真。

// 部署会用新构建产物整体替换旧文件(哈希文件名不同),已打开页面若不刷新,
// 懒加载路由时会去请求已被删除的旧 chunk 导致 404。Vite 官方推荐:监听
// preload 失败事件自动刷新页面拉取最新版本,避免用户手动强制刷新。
// 跳转目标用 router.beforeEach 记录的"用户正要去哪"(见 router/index.ts),
// 而不是简单 reload 当前页——否则可能刷新回点击前的旧页面,还得用户再点一次。
window.addEventListener('vite:preloadError', (event) => {
  // Optional features can retry their own entry without discarding page state.
  if (isLocallyHandledModuleLoadError((event as Event & { payload?: unknown }).payload)) return;
  reloadOnceTo(getPendingNavigationTarget());
});
