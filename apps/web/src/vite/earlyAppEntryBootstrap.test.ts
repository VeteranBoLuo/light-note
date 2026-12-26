// @vitest-environment node
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  LOGIN_HISTORY_STORAGE_KEYS,
  LOGIN_HISTORY_TTL_MS,
  MOBILE_LANDING_VISIT_STORAGE_KEY,
  PWA_LAUNCH_QUERY_KEY,
  PWA_LAUNCH_QUERY_VALUE,
  PWA_RUNTIME_SESSION_KEY,
} from '../config/appEntryBootstrap';
import { LANDING_CLIENT_ATTRIBUTE, LANDING_OS_ATTRIBUTE } from '../config/landingPlatform';
import { createEarlyAppEntryScript } from './earlyAppEntryBootstrap';
import { ANDROID_WEBVIEW_CLASS, MOBILE_RENDERING_CLASS, RENDER_PROFILE_SESSION_KEY } from '../config/renderingProfile';

interface ScriptExecutionOptions {
  pathname?: string;
  search?: string;
  viewportWidth?: number;
  screenWidth?: number;
  screenHeight?: number;
  storage?: Record<string, string>;
  storageThrows?: boolean;
  userAgent?: string;
  standalone?: boolean;
  coarsePointer?: boolean;
  androidBridge?: boolean;
  platform?: string;
  maxTouchPoints?: number;
  userAgentData?: object;
  prefersDark?: boolean;
}

function executeBootstrap({
  pathname = '/',
  search = '',
  viewportWidth = 390,
  screenWidth = viewportWidth,
  screenHeight = 844,
  storage: initialStorage = {},
  storageThrows = false,
  userAgent = 'Mozilla/5.0 Mobile Safari/537.36',
  standalone = false,
  coarsePointer = false,
  androidBridge = false,
  platform = '',
  maxTouchPoints = 0,
  userAgentData,
  prefersDark = false,
}: ScriptExecutionOptions = {}) {
  const values = new Map(Object.entries(initialStorage));
  const removedKeys: string[] = [];
  let replacedWith = '';
  const styleProperties = new Map<string, string>();
  const style = {
    visibility: '',
    setProperty: (name: string, value: string) => void styleProperties.set(name, value),
  };
  const classes = new Set<string>();
  const attributes = new Map<string, string>();
  const localStorage = {
    getItem(key: string) {
      if (storageThrows) throw new Error('storage unavailable');
      return values.get(key) ?? null;
    },
    removeItem(key: string) {
      if (storageThrows) throw new Error('storage unavailable');
      values.delete(key);
      removedKeys.push(key);
    },
  };
  const sessionValues = new Map<string, string>();
  const sessionStorage = {
    getItem(key: string) {
      return sessionValues.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      sessionValues.set(key, value);
    },
    removeItem(key: string) {
      sessionValues.delete(key);
    },
  };

  vm.runInNewContext(createEarlyAppEntryScript(), {
    Date,
    Number,
    URLSearchParams,
    document: {
      documentElement: {
        style,
        classList: {
          toggle(className: string, force?: boolean) {
            if (force === false) classes.delete(className);
            else classes.add(className);
          },
        },
        setAttribute(name: string, value: string) {
          attributes.set(name, value);
        },
      },
    },
    window: {
      innerWidth: viewportWidth,
      screen: {
        width: screenWidth,
        height: screenHeight,
      },
      localStorage,
      sessionStorage,
      navigator: {
        userAgent,
        standalone,
        platform,
        maxTouchPoints,
        ...(userAgentData && { userAgentData }),
      },
      matchMedia(query: string) {
        if (query === '(pointer: coarse)') return { matches: coarsePointer };
        if (query === '(prefers-color-scheme: dark)') return { matches: prefersDark };
        return { matches: standalone };
      },
      LightNoteAndroid: androidBridge ? { postMessage() {} } : undefined,
      location: {
        pathname,
        search,
        replace(target: string) {
          replacedWith = target;
        },
      },
    },
  });

  return {
    removedKeys,
    replacedWith,
    visibility: style.visibility,
    pwaRuntime: sessionValues.get(PWA_RUNTIME_SESSION_KEY) ?? '',
    renderProfile: sessionValues.get(RENDER_PROFILE_SESSION_KEY) ?? '',
    classes,
    attributes,
    styleProperties,
  };
}

describe('首屏前移动应用入口守卫', () => {
  it('庄园直达首帧使用专属加载样式，其他页面不改变加载外观', () => {
    expect(executeBootstrap({ pathname: '/knowledge-manor' }).classes.has('light-note-manor-entry')).toBe(true);
    expect(executeBootstrap({ pathname: '/home' }).classes.has('light-note-manor-entry')).toBe(false);
  });
  it('不包含搜索引擎 UA 特判', () => {
    expect(createEarlyAppEntryScript()).not.toMatch(/googlebot|baiduspider|bingbot/i);
  });

  it('已经看过移动官网的回访浏览器在官网绘制前进入 /app', () => {
    const result = executeBootstrap({
      storage: {
        [MOBILE_LANDING_VISIT_STORAGE_KEY]: '1',
      },
    });

    expect(result.replacedWith).toBe('/app');
    expect(result.visibility).toBe('hidden');
  });

  it('viewport meta 生效前 innerWidth 为桌面宽度时仍可用手机屏幕短边识别回访', () => {
    const result = executeBootstrap({
      viewportWidth: 980,
      screenWidth: 844,
      screenHeight: 390,
      storage: {
        [MOBILE_LANDING_VISIT_STORAGE_KEY]: '1',
      },
    });

    expect(result.replacedWith).toBe('/app');
    expect(result.visibility).toBe('hidden');
  });

  it('兼容近期登录过但尚无新版首访记录的移动浏览器', () => {
    const result = executeBootstrap({
      storage: {
        [LOGIN_HISTORY_STORAGE_KEYS.loggedIn]: String(Date.now()),
      },
    });

    expect(result.replacedWith).toBe('/app');
    expect(result.visibility).toBe('hidden');
  });

  it.each([
    [LOGIN_HISTORY_STORAGE_KEYS.rememberedEmail, 'owner@example.com'],
    [LOGIN_HISTORY_STORAGE_KEYS.rememberedSession, 'remembered-session'],
    [LOGIN_HISTORY_STORAGE_KEYS.loggedIn, '1'],
  ])('兼容本地身份信号 %s', (key, value) => {
    expect(executeBootstrap({ storage: { [key]: value } }).replacedWith).toBe('/app');
  });

  it('过期登录记录不跳转并主动清理', () => {
    const result = executeBootstrap({
      storage: {
        [LOGIN_HISTORY_STORAGE_KEYS.loggedIn]: String(Date.now() - LOGIN_HISTORY_TTL_MS - 1),
      },
    });

    expect(result.replacedWith).toBe('');
    expect(result.visibility).toBe('');
    expect(result.removedKeys).toEqual([LOGIN_HISTORY_STORAGE_KEYS.loggedIn]);
  });

  it('无本地记录的手机首访与移动搜索引擎都保留完整官网', () => {
    expect(executeBootstrap().replacedWith).toBe('');
  });

  it('移动 PWA 首次启动也不展示官网', () => {
    expect(executeBootstrap({ standalone: true }).replacedWith).toBe('/app');
  });

  it('轻笺 APK 即使在宽屏模式误入根路径也进入 /app', () => {
    expect(executeBootstrap({ viewportWidth: 1280, androidBridge: true }).replacedWith).toBe('/app');
    expect(
      executeBootstrap({
        viewportWidth: 1280,
        userAgent: 'Mozilla/5.0 LightNoteAndroid/1.2.3',
      }).replacedWith,
    ).toBe('/app');
  });

  it('普通 Android WebView 即使报告 standalone 仍按移动浏览器首访处理', () => {
    const result = executeBootstrap({
      standalone: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP3A; wv) AppleWebKit/537.36',
    });

    expect(result.replacedWith).toBe('');
  });

  it('桌面浏览器和桌面 PWA 即使已登录也保留根官网', () => {
    const result = executeBootstrap({
      viewportWidth: 1440,
      screenWidth: 1440,
      screenHeight: 900,
      standalone: true,
      storage: {
        [LOGIN_HISTORY_STORAGE_KEYS.loggedIn]: String(Date.now()),
      },
    });

    expect(result.replacedWith).toBe('');
    expect(result.classes.has(MOBILE_RENDERING_CLASS)).toBe(false);
    expect(result.attributes.get('data-light-note-render-profile')).toBe('desktop');
  });

  it('桌面屏幕高度低于桌面断点时不会把高度误判成移动布局宽度', () => {
    const result = executeBootstrap({
      pathname: '/workbenches',
      viewportWidth: 1440,
      screenWidth: 1920,
      screenHeight: 900,
    });

    expect(result.classes.has(MOBILE_RENDERING_CLASS)).toBe(false);
    expect(result.attributes.get('data-light-note-render-profile')).toBe('desktop');
  });

  it('非根路径不参与官网入口分流', () => {
    const result = executeBootstrap({
      pathname: '/noteLibrary',
      storage: {
        [LOGIN_HISTORY_STORAGE_KEYS.loggedIn]: String(Date.now()),
      },
    });

    expect(result.replacedWith).toBe('');
    expect(result.classes.has(MOBILE_RENDERING_CLASS)).toBe(true);
  });

  it('移动浏览器首屏命中共享渲染基线但不伪装 Android 引擎', () => {
    const result = executeBootstrap({ pathname: '/workbenches', viewportWidth: 390 });

    expect(result.classes.has(MOBILE_RENDERING_CLASS)).toBe(true);
    expect(result.classes.has(ANDROID_WEBVIEW_CLASS)).toBe(false);
    expect(result.attributes.get('data-light-note-render-profile')).toBe('mobile');
    expect(result.attributes.get('data-light-note-render-engine')).toBe('browser');
  });

  it('Android App 在宽屏也同时设置共享移动基线和引擎身份', () => {
    const result = executeBootstrap({
      pathname: '/workbenches',
      viewportWidth: 1440,
      screenWidth: 1440,
      screenHeight: 900,
      androidBridge: true,
    });

    expect(result.classes.has(MOBILE_RENDERING_CLASS)).toBe(true);
    expect(result.classes.has(ANDROID_WEBVIEW_CLASS)).toBe(true);
  });

  it('电脑宽屏可用 renderProfile=mobile 强制验收共享基线', () => {
    const result = executeBootstrap({
      pathname: '/workbenches',
      search: '?renderProfile=mobile',
      viewportWidth: 1440,
      screenWidth: 1440,
      screenHeight: 900,
    });

    expect(result.classes.has(MOBILE_RENDERING_CLASS)).toBe(true);
    expect(result.renderProfile).toBe('mobile');
  });

  it('manifest 的 PWA 启动入口在当前窗口写入运行环境标记', () => {
    const result = executeBootstrap({
      pathname: '/app',
      search: `?${PWA_LAUNCH_QUERY_KEY}=${PWA_LAUNCH_QUERY_VALUE}`,
    });

    expect(result.replacedWith).toBe('');
    expect(result.pwaRuntime).toBe('1');
  });

  it('普通 /app 入口不会伪装成 PWA', () => {
    expect(executeBootstrap({ pathname: '/app' }).pwaRuntime).toBe('');
  });

  it.each([
    ['Android', { userAgent: 'Mozilla/5.0 (Linux; Android 15) Mobile Safari/537.36' }, 'android'],
    ['iPhone', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }, 'ios'],
    [
      '伪装成 Mac 的 iPad',
      { viewportWidth: 1024, screenWidth: 1024, screenHeight: 1366, platform: 'MacIntel', maxTouchPoints: 5 },
      'ios',
    ],
    ['电脑', { viewportWidth: 1440, screenWidth: 1440, screenHeight: 900, platform: 'MacIntel' }, 'android'],
    [
      '接了触摸设备的 Mac Chrome',
      { viewportWidth: 1440, screenWidth: 1440, platform: 'MacIntel', maxTouchPoints: 5, userAgentData: {} },
      'android',
    ],
  ])('官网首次绘制前写好机型：%s', (_name, options, expected) => {
    expect(executeBootstrap(options).attributes.get(LANDING_OS_ATTRIBUTE)).toBe(expected);
  });

  it.each([
    ['已选深色', { theme: 'night' }, false, 'night'],
    ['跟随系统且系统为深色', { theme: 'system' }, true, 'night'],
    ['跟随系统且系统为浅色', { theme: 'system' }, false, undefined],
    ['已选浅色时不看系统', { theme: 'day' }, true, undefined],
  ])('官网首次绘制前套用已保存的主题：%s', (_name, preferences, prefersDark, expected) => {
    const result = executeBootstrap({ prefersDark, storage: { preferences: JSON.stringify(preferences) } });
    expect(result.attributes.get('data-theme')).toBe(expected);
    expect(result.styleProperties.get('color-scheme')).toBe(expected && 'dark');
  });

  it('保存的偏好损坏时仍保留官网与回访分流', () => {
    expect(executeBootstrap({ storage: { preferences: '{' } }).replacedWith).toBe('');
    expect(
      executeBootstrap({ storage: { preferences: '{', [MOBILE_LANDING_VISIT_STORAGE_KEY]: '1' } }).replacedWith,
    ).toBe('/app');
  });

  it.each([
    ['安卓浏览器', { userAgent: 'Mozilla/5.0 (Linux; Android 15) Mobile Safari/537.36' }, 'android', 'android'],
    ['鸿蒙浏览器', { userAgent: 'Mozilla/5.0 (Phone; OpenHarmony 5.0) Mobile' }, 'android', 'android'],
    ['安卓微信', { userAgent: 'Mozilla/5.0 (Linux; Android 15) MicroMessenger/8.0' }, 'android', 'wechat'],
    ['iPhone 微信', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) MicroMessenger/8.0' }, 'ios', 'wechat'],
    ['iPhone 浏览器', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)' }, 'ios', undefined],
    ['轻笺 App', { userAgent: 'Mozilla/5.0 (Linux; Android 15) LightNoteAndroid/1.0.4' }, 'android', 'app'],
    ['电脑', { viewportWidth: 1440, screenWidth: 1440, userAgent: 'Mozilla/5.0 (Macintosh)' }, 'android', undefined],
    [
      '电脑微信',
      { viewportWidth: 1440, screenWidth: 1440, userAgent: 'Mozilla/5.0 MicroMessenger/7' },
      'android',
      undefined,
    ],
  ])('下载页首次绘制前写好设备与环境，且不参与官网分流：%s', (_name, options, os, client) => {
    const result = executeBootstrap({
      pathname: '/download/android/',
      storage: { [MOBILE_LANDING_VISIT_STORAGE_KEY]: '1', preferences: '{"theme":"night"}' },
      ...options,
    });
    expect(result.attributes.get(LANDING_OS_ATTRIBUTE)).toBe(os);
    expect(result.attributes.get(LANDING_CLIENT_ATTRIBUTE)).toBe(client);
    expect(result.attributes.get('data-theme')).toBe('night');
    expect(result.replacedWith).toBe('');
  });

  it('设备与主题只写在官网和下载页，应用内页面不受影响', () => {
    const result = executeBootstrap({ pathname: '/noteLibrary', storage: { preferences: '{"theme":"night"}' } });
    expect(result.attributes.has(LANDING_OS_ATTRIBUTE)).toBe(false);
    expect(result.attributes.has('data-theme')).toBe(false);
  });

  it('localStorage 不可用时 fail-open 到公开官网', () => {
    const result = executeBootstrap({ storageThrows: true });

    expect(result.replacedWith).toBe('');
    expect(result.visibility).toBe('');
  });
});
