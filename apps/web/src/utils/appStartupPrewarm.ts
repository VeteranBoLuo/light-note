import { CODE_PREWARM_GROUPS, PREWARM_PRIORITY } from '@/config/staticPrewarmGroups';
import { isInstalledApplicationRuntime } from './appRuntime';
import { syncServiceWorkerAssets } from './assetCache';
import { scheduleStaticPrewarm } from './staticPrewarm';

/** 仅在调度器允许的网络上准备常驻入口，普通网页不下载全部功能代码。 */
export function scheduleAppStartupPrewarm() {
  const stops = [
    scheduleStaticPrewarm({
      groups: [
        'route.home',
        'route.noteLibrary',
        'route.inbox',
        'route.communityChat',
        'route.cloudSpace',
        'route.searchCenter',
        'route.tagMg',
        'route.growth',
        'route.workbenches',
        'route.personCenter',
        'route.entitlementStore',
      ],
      priority: PREWARM_PRIORITY.browsing,
    }),
    scheduleStaticPrewarm({
      groups: ['route.communityFeed', 'route.bookmarkMg', 'route.noteDetail', 'editor.html', 'editor.markdown'],
      priority: PREWARM_PRIORITY.detail,
      optional: true,
    }),
  ];
  // Service Worker 接管后最后补齐全部代码，之后任何模块都能从持久缓存打开。
  // 全部代码 gzip 后约 7MB，且多数发布会改名大部分分包，只在不限流量网络下补齐。
  let disposed = false;
  void syncServiceWorkerAssets().then((controlled) => {
    if (!controlled || disposed || !isInstalledApplicationRuntime()) return;
    stops.push(
      scheduleStaticPrewarm({ groups: [...CODE_PREWARM_GROUPS], priority: PREWARM_PRIORITY.decorative, optional: true }),
    );
  });
  return () => {
    disposed = true;
    stops.forEach((stop) => stop());
  };
}
