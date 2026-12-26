/**
 * 官网与 Android 下载页按访客设备给不同的主操作。预渲染 HTML 同时包含各种情况的内容，
 * 由 <html> 上的属性配合 CSS 选择；head 内联脚本在首次绘制前写入。
 */
export const ANDROID_DOWNLOAD_PATH = '/download/android';
/** 机型：iPhone / iPad 为 ios（没有安装包，改为添加到主屏幕），其余一律为 android。 */
export const LANDING_OS_ATTRIBUTE = 'data-landing-os';
/** 手机端环境：app 轻笺 App 内、wechat 微信内、android 其他安卓或鸿蒙浏览器；电脑与 iPhone 浏览器不写。 */
export const LANDING_CLIENT_ATTRIBUTE = 'data-landing-client';
export const IOS_USER_AGENT_PATTERN = 'iPad|iPhone|iPod';
export const ANDROID_USER_AGENT_PATTERN = 'Android|HarmonyOS|OpenHarmony';
export const WECHAT_USER_AGENT_PATTERN = 'MicroMessenger';

/** iPadOS 默认伪装成 Mac，只能靠触点数识别；iPad 上的浏览器都没有 userAgentData，有它的一定是电脑上的 Chrome 或 Edge。 */
export function isIosDevice(): boolean {
  const { userAgent, platform, maxTouchPoints } = navigator;
  if (new RegExp(IOS_USER_AGENT_PATTERN, 'i').test(userAgent)) return true;
  return platform === 'MacIntel' && maxTouchPoints > 1 && !('userAgentData' in navigator);
}

/** 应用内跳转到这两个页面时补写属性；判断口径与 vite/earlyAppEntryBootstrap.ts 的首帧脚本一致。 */
export function applyLandingPlatform(insideApp = false) {
  const root = document.documentElement;
  const ios = isIosDevice();
  const android = new RegExp(ANDROID_USER_AGENT_PATTERN, 'i').test(navigator.userAgent);
  const wechat = (ios || android) && new RegExp(WECHAT_USER_AGENT_PATTERN, 'i').test(navigator.userAgent);
  root.setAttribute(LANDING_OS_ATTRIBUTE, ios ? 'ios' : 'android');
  const client = insideApp ? 'app' : wechat ? 'wechat' : android ? 'android' : '';
  if (client) root.setAttribute(LANDING_CLIENT_ATTRIBUTE, client);
  else root.removeAttribute(LANDING_CLIENT_ATTRIBUTE);
}
