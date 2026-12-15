<template>
  <div
    :class="[
      'navigation',
      {
        'navigation-open-canvas': isCommunityRoute(route) || OPEN_CANVAS_ROUTE_NAMES.includes(String(route.name)),
        'navigation-desk': pagePath === '/workbenches',
      },
    ]"
  >
    <div id="navigation-container" class="flex-align-center">
      <div class="navigation-title">
        <div
          class="navigation-title-link"
          @click="handleToApplicationHome"
          v-click-log="OPERATION_LOG_MAP.navigation.applicationHome"
        >
          <img src="/favicon.svg?v=7" :title="$t('navigation.title')" width="25" height="25" alt="" />
          <span style="font-size: 18px" v-if="!bookmark.isMobile">{{ $t('navigation.title') }}</span>
        </div>
      </div>
      <div ref="navTabs" class="navigation-tab flex-align-center">
        <template v-if="navigationFucVisible">
          <BButton
            type="text"
            :aria-current="activeRoute.path === '/workbenches' ? 'page' : undefined"
            class="navigation-entry"
            v-click-log="OPERATION_LOG_MAP.navigation.work"
            @click="router.push('/workbenches')"
            >{{ $t('navigation.workbench') }}</BButton
          >

          <BButton
            type="text"
            id="nav-bookmark-entry"
            v-route-prefetch="'/home'"
            :aria-current="activeRoute.path.includes('/home') ? 'page' : undefined"
            class="navigation-entry"
            v-click-log="OPERATION_LOG_MAP.navigation.home"
            @click="handleToBookmark"
            >{{ $t('navigation.bookmark') }}</BButton
          >
          <BButton
            type="text"
            id="nav-note-entry"
            v-route-prefetch="'/noteLibrary'"
            :aria-current="activeRoute.path.includes('/noteLibrary') ? 'page' : undefined"
            class="navigation-entry"
            v-click-log="OPERATION_LOG_MAP.navigation.note"
            @click="handleToNoteLibrary"
            >{{ $t('navigation.note') }}</BButton
          >
          <BButton
            type="text"
            id="nav-cloud-entry"
            v-route-prefetch="'/cloudSpace'"
            :aria-current="activeRoute.path.includes('/cloudSpace') ? 'page' : undefined"
            class="navigation-entry"
            v-click-log="OPERATION_LOG_MAP.navigation.cloudSpace"
            @click="handleToCloudSpace"
            >{{ $t('navigation.cloudSpace') }}</BButton
          >

          <!--
            待办是唯一挂注意力角标的导航项：它的数字是「逾期 + 今天到期」，做完今天的事
            就能归零，点进去即可处理。角标绝对定位，出现或消失都不改变导航项宽度，
            其他一级导航不会左右跳动。
          -->
          <BButton
            id="nav-todo-entry"
            :aria-current="isTodoRoute ? 'page' : undefined"
            class="navigation-entry navigation-todo-entry"
            type="text"
            :title="inbox.todoAttentionTotal > 0 ? todoAttentionLabel : undefined"
            :aria-label="inbox.todoAttentionTotal > 0 ? todoAttentionLabel : $t('navigation.todo')"
            v-click-log="OPERATION_LOG_MAP.navigation.todo"
            @click="router.push(todoNavigationTarget())"
            >{{ $t('navigation.todo')
            }}<span
              v-if="inbox.todoAttentionTotal > 0"
              class="navigation-attention-badge"
              :class="{ 'is-due-today': inbox.todoOverdueTotal === 0 }"
              role="status"
              :aria-label="todoAttentionLabel"
              >{{ displayTodoAttention }}</span
            ></BButton
          >

          <BButton
            type="text"
            id="nav-tag-entry"
            v-route-prefetch="'/manage/tagMg'"
            :aria-current="isTagRoute ? 'page' : undefined"
            class="navigation-entry"
            v-click-log="OPERATION_LOG_MAP.navigation.tag"
            @click="router.push('/manage/tagMg')"
            >{{ $t('navigation.tag') }}</BButton
          >

          <BButton
            type="text"
            id="nav-resource-center-entry"
            v-route-prefetch="'/search'"
            :aria-current="isResourceRoute ? 'page' : undefined"
            class="navigation-entry"
            v-click-log="OPERATION_LOG_MAP.navigation.resourceCenter"
            @click="router.push('/search')"
            >{{ $t('navigation.resourceCenter') }}</BButton
          >

          <BButton
            id="nav-community-entry"
            class="navigation-pill-entry navigation-community-entry"
            :class="{ 'is-active': isCommunityRoute(activeRoute) }"
            :aria-current="isCommunityRoute(activeRoute) ? 'page' : undefined"
            :aria-label="communityEntryLabel"
            :title="communityEntryLabel"
            v-click-log="{ module: '导航栏', operation: '打开社区' }"
            @click="openCommunity"
          >
            <SvgIcon class="navigation-pill-entry__icon" :src="icon.ai.conversations" size="16" aria-hidden="true" />
            <span>{{ $t('community.title') }}</span>
            <span
              v-if="communityUnreadTotal > 0"
              class="navigation-community-entry__badge"
              role="status"
              :aria-label="$t('communityChat.unreadBadge', { count: communityUnreadTotal })"
            >
              {{ communityUnreadTotal > 99 ? '99+' : communityUnreadTotal }}
            </span>
          </BButton>

          <BButton
            v-if="user.role === 'root'"
            id="nav-admin-entry"
            class="navigation-management-entry"
            :class="{ 'is-active': adminRouteActive }"
            :aria-current="adminRouteActive ? 'page' : undefined"
            v-click-log="OPERATION_LOG_MAP.navigation.admin"
            @click="router.push('/admin')"
          >
            {{ $t('navigation.management') }}
          </BButton>
        </template>
      </div>
      <RightArea />
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { OPEN_CANVAS_ROUTE_NAMES } from '@/config/navigation';
  import { isCommunityRoute } from '@/utils/communityNavigation';
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { scrollNearestHorizontallyIntoContainer } from '@/utils/scrolling';
  import router from '@/router';
  import { bookmarkStore, inboxStore, useNoteWorkspaceStore, useUserStore } from '@/store';
  import { useRoute } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import { OPERATION_LOG_MAP } from '@/config/logMap.ts';
  import RightArea from '@/components/home/navigation/RightArea.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';
  import icon from '@/config/icon';
  import { createRoutePrefetchDirective } from '@/directives/routePrefetch';
  import { useRoutePending } from '@/utils/routePending';
  import { todoNavigationTarget } from '@/utils/todoNavigation';

  const vRoutePrefetch = createRoutePrefetchDirective(router);
  const route = useRoute();
  const user = useUserStore();
  const inbox = inboxStore();
  const noteWorkspace = useNoteWorkspaceStore();
  function openCommunity() {
    if (!isCommunityRoute(route)) void router.push('/community');
  }
  const communityUnread = useCommunityChatUnread();
  const { totalUnread: communityUnreadTotal } = communityUnread;

  const navigationFucVisible = computed(() => !bookmark.isMobile);
  const { t, locale } = useI18n();

  // 目标模块代码还在下载时先高亮目标入口，让点击立即有反馈；跳转判断仍以当前路由为准。
  const { target: pendingTarget } = useRoutePending();
  const activeRoute = computed(() => pendingTarget.value ?? route);
  const navTabs = ref<HTMLElement | null>(null);
  function revealCurrentEntry() {
    const tabs = navTabs.value;
    if (!tabs || tabs.scrollWidth <= tabs.clientWidth) return;
    const entry = tabs.querySelector<HTMLElement>('[aria-current="page"]');
    if (entry) scrollNearestHorizontallyIntoContainer(tabs, entry);
  }
  let tabsObserver: ResizeObserver | undefined;
  onMounted(() => {
    revealCurrentEntry();
    if (navTabs.value && typeof ResizeObserver !== 'undefined') {
      tabsObserver = new ResizeObserver(revealCurrentEntry);
      tabsObserver.observe(navTabs.value);
    } else {
      window.addEventListener('resize', revealCurrentEntry);
    }
  });
  onBeforeUnmount(() => {
    tabsObserver?.disconnect();
    window.removeEventListener('resize', revealCurrentEntry);
  });
  watch([() => activeRoute.value.fullPath, locale, () => user.role], revealCurrentEntry, { flush: 'post' });

  const adminRouteActive = computed(() => {
    const path = activeRoute.value.path;
    return (
      path.includes('/knowledgeBase') ||
      path.includes('/admin') ||
      path.includes('/securityCenter') ||
      path.includes('/notificationCenter') ||
      path.includes('/serverManagement')
    );
  });
  const isTodoRoute = computed(
    () => activeRoute.value.path === '/inbox' && String(activeRoute.value.query?.tab || '') === 'todo',
  );
  const isResourceRoute = computed(() =>
    ['/search', '/organize', '/public-resources/'].some((prefix) => activeRoute.value.path.startsWith(prefix)),
  );
  const isTagRoute = computed(
    () => activeRoute.value.path.startsWith('/manage/tag') || activeRoute.value.path.startsWith('/tag/'),
  );
  const displayTodoAttention = computed(() =>
    inbox.todoAttentionTotal > 99 ? '99+' : String(inbox.todoAttentionTotal),
  );
  // 屏幕阅读器听到的是完整语义，而不是一个孤立数字
  const todoAttentionLabel = computed(() =>
    t('navigation.todoAttention', {
      count: inbox.todoAttentionTotal,
      overdue: inbox.todoOverdueTotal,
      dueToday: inbox.todoDueTodayTotal,
    }),
  );
  const communityEntryLabel = computed(() =>
    communityUnreadTotal.value > 0
      ? `${t('community.title')}，${t('communityChat.unreadBadge', { count: communityUnreadTotal.value })}`
      : t('community.title'),
  );

  const bookmark = bookmarkStore();
  async function handleToApplicationHome() {
    await router.push('/app');
    bookmark.isFold = true;
  }

  function handleToBookmark() {
    router.push('/home');
    bookmark.type = 'all';
    bookmark.refreshData();
  }
  async function handleToNoteLibrary() {
    const requestToken = noteWorkspace.beginLibraryRootEntryRequest();
    try {
      await router.push('/noteLibrary');
    } finally {
      noteWorkspace.finishLibraryRootEntryRequest(requestToken);
    }
  }
  function handleToCloudSpace() {
    router.push('/cloudSpace');
  }

  watch(
    () => user.id,
    async (id) => {
      inbox.resetForOwner(id || 'visitor');
      await inbox.refreshCount();
    },
  );

  onMounted(() => {
    inbox.resetForOwner(user.id || 'visitor');
    inbox.refreshCount().catch(() => {});
  });

  watch(
    () => bookmark.type,
    (val) => {
      if (val !== 'search') {
        bookmark.bookmarkSearch = '';
      }
    },
  );

  watch(
    () => route.path,
    () => {
      if (bookmark.isMobile) {
        bookmark.isFold = true;
      }
    },
  );

  const pagePath = computed(() => {
    return route.path;
  });
</script>

<style lang="less" scoped>
  .navigation-entry {
    font-size: var(--ui-font-14, 14px);
    font-weight: inherit;
    cursor: pointer;
  }

  /* 角标绝对定位在文字右上角：数字出现或消失都不占导航流宽度，后续导航项不会跳动 */
  .navigation-tab .navigation-entry {
    position: relative;
    height: auto;
    min-height: 0;
    padding: 0;
    color: var(--text-color);
    line-height: normal;
  }
  .navigation-tab .navigation-entry[aria-current='page'] {
    color: var(--workspace-purple-text);
  }
  .navigation-tab .navigation-entry:hover,
  .navigation-tab .navigation-entry:focus-visible {
    color: var(--workspace-purple-text);
    text-decoration: none;
  }
  .navigation-pill-entry {
    position: relative;
    min-height: var(--ui-control-34, 34px);
    padding: var(--ui-space-5, 5px) var(--ui-space-11, 11px);
    gap: var(--ui-space-6, 6px);
    border: 1px solid var(--navigation-pill-border) !important;
    border-radius: 999px;
    color: var(--navigation-pill-fg);
    background: var(--navigation-pill-bg) !important;
    font-size: var(--ui-font-13, 13px);
    font-weight: 650;
    white-space: nowrap;
    transition:
      color 220ms cubic-bezier(0.2, 0.65, 0.3, 1),
      background-color 220ms cubic-bezier(0.2, 0.65, 0.3, 1),
      border-color 220ms cubic-bezier(0.2, 0.65, 0.3, 1);
  }
  .navigation-pill-entry__icon {
    color: var(--navigation-pill-icon-fg);
  }
  .navigation-management-entry {
    gap: var(--ui-space-4, 4px);
    height: var(--ui-control-34, 34px);
    padding: 0 var(--ui-space-3, 3px);
    border-radius: 4px;
    color: var(--text-color);
    background: transparent !important;
    font-size: var(--ui-font-14, 14px);
  }
  .navigation-management-entry:hover,
  .navigation-management-entry.is-active {
    color: var(--primary-color, #615ced);
  }
  .navigation-pill-entry:hover {
    color: var(--navigation-pill-hover-fg);
    border-color: var(--navigation-pill-hover-border) !important;
    background: var(--navigation-pill-hover-bg) !important;
  }
  .navigation-pill-entry.is-active {
    color: var(--navigation-pill-active-fg);
    border-color: var(--navigation-pill-active-border) !important;
    background: var(--navigation-pill-active-bg) !important;
  }
  .navigation-community-entry__badge {
    position: absolute;
    top: -7px;
    right: -8px;
    min-width: var(--ui-layout-17, 17px);
    height: var(--ui-layout-17, 17px);
    padding: 0 var(--ui-space-4, 4px);
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 2px solid var(--surface-page-bg, var(--background-color));
    border-radius: 999px;
    color: var(--danger-fill-fg, #fff);
    background: var(--danger-fill-bg, #d93b3b);
    font-size: var(--ui-font-9, 9px);
    line-height: 1;
    pointer-events: none;
  }
  /* 为最大计数 99+ 保留固定间隔，未读数变化时不推移其他入口。 */
  .navigation-todo-entry {
    margin-inline-end: max(0px, calc(var(--ui-layout-22, 22px) - var(--nav-entry-gap)));
  }
  .navigation-attention-badge {
    position: absolute;
    top: calc(-1 * var(--ui-space-13, 13px));
    inset-inline-start: calc(100% - var(--ui-space-10, 10px));
    display: inline-flex;
    min-width: var(--ui-layout-16, 16px);
    height: var(--ui-layout-16, 16px);
    align-items: center;
    justify-content: center;
    padding: 0 var(--ui-space-4, 4px);
    box-sizing: border-box;
    border-radius: 999px;
    /*
     * 实色背景 + 白字：Android WebView 会把 color-mix() 塌缩成稳定实色、
     * 把混色阴影回退成透明，时间提醒这种关键状态不能只靠混色或阴影表达
     * （见 docs/development.md 的「移动浏览器 / Android App 共享渲染基线」）。
     * 默认红色兜底：有逾期时才是最需要警示的情况，class 逻辑失效也不会弱化提醒。
     */
    /* 用 --danger-fill-* 而不是 --danger-color：后者是前景色，深色主题会提亮到
       #ff6b6b，配白字只有 2.78:1。填充色对在两套主题都保证数字可读。 */
    background: var(--danger-fill-bg, #d93b3b);
    color: var(--danger-fill-fg, #fff);
    font-size: var(--ui-font-10, 10px);
    font-weight: 600;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  /* 没有历史逾期、只有今天到期：降一档为警示色，不与真正的逾期混为一谈 */
  .navigation-attention-badge.is-due-today {
    background: var(--warning-fill-bg, #a05f00);
    color: var(--warning-fill-fg, #fff);
  }

  .navigation {
    height: var(--ui-layout-60, 60px);
    display: flex;
    align-items: center;
    width: 100%;
    position: fixed;
    top: 0;
    z-index: 200;
    background: var(--background-color);
  }
  .navigation--search-open {
    z-index: 1000;
  }
  .navigation-title {
    height: 100%;
    width: var(--ui-layout-200, 200px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    font-weight: 550;
    font-size: var(--ui-font-20, 20px);
    padding-left: var(--ui-space-20, 20px);
    .navigation-title-link {
      display: flex;
      align-items: center;
      gap: var(--ui-space-10, 10px);
      height: 100%;
      cursor: pointer;
    }
  }
  .user-icon-text {
    text-align: left;
  }
  @media (max-width: 767px) {
    .navigation-title {
      width: 64px;
      gap: 0;
      padding-left: var(--ui-space-20, 20px);
      position: relative;
      z-index: 2;

      .navigation-title-link {
        width: 25px;
        overflow: hidden;
      }
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .navigation-pill-entry {
      transition: none;
    }
  }
  @media (min-width: 768px) and (max-width: 1399px) {
    .navigation-title {
      width: var(--ui-layout-140, 140px);
    }
  }
  @media (min-width: 768px) and (max-width: 1199px) {
    .navigation-title {
      width: var(--ui-layout-108, 108px);
    }
    .navigation-pill-entry {
      padding-right: var(--ui-space-8, 8px);
      padding-left: var(--ui-space-8, 8px);
    }
  }
  .navigation-open-canvas {
    background: var(--workspace-open-canvas);
  }
  #navigation-container {
    width: 100%;
    box-sizing: border-box;
    padding-inline-end: var(--ui-space-40, 40px);
    @media (max-width: 1199px) {
      padding-inline-end: var(--ui-space-16, 16px);
    }
  }
  .navigation-title {
    flex: none;
  }
  .navigation-right-area {
    flex: none;
  }
  .navigation-tab {
    --nav-entry-gap: var(--ui-space-30, 30px);
    gap: var(--nav-entry-gap);
    @media (max-width: 1399px) {
      --nav-entry-gap: var(--ui-space-20, 20px);
    }
    @media (max-width: 1199px) {
      --nav-entry-gap: var(--ui-space-13, 13px);
    }
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
    white-space: nowrap;
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px) var(--ui-space-8, 8px) 0;
  }
  .navigation-tab > * {
    flex: none;
  }
  .navigation-desk {
    justify-content: center;

    #navigation-container {
      width: var(--desk-width, 100%);
      padding-inline-end: 0;
      gap: var(--ui-space-12, 12px);
    }
    .navigation-title {
      flex: none;
      width: clamp(var(--ui-layout-100, 100px), 8.5vw, var(--ui-layout-140, 140px));
      padding-left: 0;
    }
  }
  @media (max-width: 960px) {
    .navigation-title,
    .navigation-desk .navigation-title {
      width: auto;
      margin-inline-end: var(--ui-space-16, 16px);
    }
    .navigation-tab {
      --nav-entry-gap: var(--ui-space-12, 12px);
    }
    .navigation-tab .navigation-entry {
      font-size: var(--ui-font-13, 13px);
    }
  }
  @media (max-width: 900px) {
    .navigation-title-link span {
      display: none;
    }
    #navigation-container {
      gap: var(--ui-space-6, 6px);
    }
    .navigation-right-area {
      gap: 0 !important;
    }
    .navigation-pill-entry {
      padding-inline: var(--ui-space-5, 5px);
    }
  }
  @media (max-width: 860px) {
    .navigation-title,
    .navigation-desk .navigation-title {
      margin-inline-end: 0;
    }
    .navigation-desk #navigation-container {
      gap: var(--ui-space-6, 6px);
    }
    html[data-density='comfortable'] .navigation-tab {
      --nav-entry-gap: var(--ui-space-7, 7px);
    }
    .navigation-pill-entry__icon {
      display: none;
    }
  }
</style>
