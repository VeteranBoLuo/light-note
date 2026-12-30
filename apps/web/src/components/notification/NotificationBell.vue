<template>
  <section v-if="page" class="nt-page" :class="isMobileLayout ? 'is-mobile-page' : 'is-desktop-page'">
    <component
      :is="isMobileLayout ? MobilePageHeader : 'header'"
      :class="isMobileLayout ? 'nt-page__header' : 'nt-desktop-header'"
      v-bind="isMobileLayout ? { title: mobileTitle, onBack: leaveNotificationPage } : {}"
    >
      <div v-if="!isMobileLayout" class="nt-heading">
        <span class="nt-heading-icon" aria-hidden="true">
          <SvgIcon :src="icon.settings.notification" size="21" />
        </span>
        <h1>{{ t('notification.pageTitle') }}</h1>
        <span v-if="unreadTotal" class="nt-count" :aria-label="unreadLabel">{{ unreadLabel }}</span>
      </div>
      <div class="nt-actions">
        <BButton
          v-if="!isMobileLayout"
          type="secondary"
          :leading-icon="icon.userCenter.settingsGear"
          @click="openNotificationPreferences"
        >
          {{ t('notification.preferences') }}
        </BButton>
        <BButton
          :type="isMobileLayout ? 'text' : 'soft'"
          class="nt-page__markall"
          :leading-icon="isMobileLayout && (scopeUnread || markPending) ? undefined : icon.settings.notificationReadAll"
          :disabled="markDisabled"
          :loading="markPending"
          @click="onMarkAll"
          >{{ markLabel }}</BButton
        >
      </div>
    </component>
    <NotificationCenterPanel
      ref="pagePanel"
      v-bind="panelProps"
      v-on="panelEvents"
      :mobile="isMobileLayout"
      :desktop-page="!isMobileLayout"
    >
      <template #browser-push-prompt><BrowserPushPrompt /><NativeNotificationStatus /></template>
    </NotificationCenterPanel>
  </section>
  <BPopover
    v-else-if="!isMobileLayout"
    trigger="click"
    placement="bottom-right"
    overlay-class-name="notification-popover"
    v-model:open="open"
    @openChange="onOpenChange"
  >
    <BTooltip :title="t('notification.title')">
      <BButton
        class="nt-bell"
        :aria-label="bellLabel"
        :class="{ 'is-open': open }"
        :aria-expanded="open"
        @mouseenter="preloadList(activeTab, unreadOnly)"
        @focus="preloadList(activeTab, unreadOnly)"
        v-click-log="{ module: '通知中心', operation: '打开通知铃铛' }"
      >
        <SvgIcon :src="icon.settings.notification" size="24" aria-hidden="true" />
        <span v-if="unreadTotal > 0" class="nt-badge">{{ shortCount }}</span>
      </BButton>
    </BTooltip>

    <template #content>
      <div class="nt-popover-content">
        <header class="nt-head">
          <strong>{{ t('notification.title') }}</strong>
          <span v-if="unreadTotal" class="nt-count">{{ unreadLabel }}</span>
          <BButton
            class="nt-markall"
            type="text"
            :leading-icon="icon.settings.notificationReadAll"
            :disabled="markDisabled"
            :loading="markPending"
            @click="onMarkAll"
            >{{ markLabel }}</BButton
          >
        </header>
        <NotificationCenterPanel v-bind="panelProps" v-on="panelEvents">
          <template #browser-push-prompt><BrowserPushPrompt /><NativeNotificationStatus /></template>
        </NotificationCenterPanel>
        <BButton
          class="nt-open-page"
          type="text"
          trailing-chevron
          @mouseenter="preloadList()"
          @focus="preloadList()"
          @click="openNotificationPage"
        >
          {{ t('notification.viewAll') }}
        </BButton>
      </div>
    </template>
  </BPopover>
  <template v-else>
    <BTooltip :title="t('notification.title')">
      <BButton class="nt-bell" :aria-label="bellLabel" @click="openMobileNotifications">
        <SvgIcon :src="icon.settings.notification" size="24" aria-hidden="true" />
        <span v-if="unreadTotal > 0" class="nt-badge">{{ shortCount }}</span>
      </BButton>
    </BTooltip>
  </template>
  <MobilePageActionsDrawer
    v-model:open="notificationActionsOpen"
    plain
    :object-title="activeNotification ? rowTitle(activeNotification) : t('notification.title')"
    :actions="notificationActions"
    @action="handleNotificationAction"
  />
  <WeeklyReportModal v-if="wrData" v-model:visible="wrVisible" :snapshot="wrData" initial-period="last" />

  <!-- 无跳转链接的通知:点击弹框看完整标题 + 正文(列表里被截两行) -->
  <BModal
    v-model:visible="detailVisible"
    :title="detailItem ? renderTitle(detailItem) : ''"
    :show-footer="false"
    width="var(--ui-layout-440, 440px)"
  >
    <div class="nt-detail">
      <div v-if="detailItem" class="nt-detail-time">{{ detailTime(detailItem.createTime) }}</div>
      <div v-if="detailHint" class="nt-detail-empty">{{ t(detailHint) }}</div>
      <div v-if="detailItem && renderContent(detailItem)" class="nt-detail-content">{{
        renderContent(detailItem)
      }}</div>
      <div v-else class="nt-detail-empty">{{ t('notification.noContent') }}</div>
    </div>
  </BModal>
</template>

<script setup lang="ts">
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import BrowserPushPrompt from './BrowserPushPrompt.vue';
  import NativeNotificationStatus from './NativeNotificationStatus.vue';
  import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
  import { notificationPresentation } from '@lightnote/shared/notification-presentation';
  import { useI18n } from 'vue-i18n';
  import { onBeforeRouteLeave, useRouter } from 'vue-router';
  import { bookmarkStore, inboxStore, useUserStore } from '@/store';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import { useNotification, type NotificationItem } from '@/composables/useNotification.ts';
  import { useNotificationRealtime } from '@/composables/useNotificationRealtime';
  import AsyncFeatureLoadingOverlay from '@/components/base/AsyncFeatureLoadingOverlay.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { completeTodo } from '@/api/todoApi';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import { recordOperation } from '@/api/commonApi.ts';
  import { OPERATION_LOG_MAP } from '@/config/logMap.ts';
  import { NOTIFICATION_PANEL_OPEN_EVENT, openNotificationPanel } from '@/utils/notificationEntry';
  import { resolveNotificationLink } from '@/utils/notificationLink';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import { escapeHtml } from '@/utils/globalSearchHighlight';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { notificationCategory, type NotificationCategory } from '@lightnote/shared';
  import NotificationCenterPanel from '@/components/notification/NotificationCenterPanel.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import { notificationMeta, notificationRow, reminderAction, reminderId, reminderState } from './notificationRow';
  import { useMobileLayout } from '@/composables/useMobileLayout';

  const WeeklyReportModal = defineAsyncComponent({
    loader: () => import('@/components/growth/WeeklyReportModal.vue'),
    loadingComponent: AsyncFeatureLoadingOverlay,
    delay: 120,
  });

  const props = withDefaults(defineProps<{ page?: boolean }>(), { page: false });

  const { t, locale } = useI18n();
  const router = useRouter();
  const user = useUserStore();
  const bookmark = bookmarkStore();
  const inbox = inboxStore();
  const isMobileLayout = useMobileLayout();
  const {
    unreadTotal,
    unreadByType,
    refreshUnread,
    fetchList,
    markRead,
    setReadState,
    markAllRead,
    deleteNotifications,
  } = useNotification();

  const readStatePendingId = ref('');
  let notificationDisposed = false;
  const open = ref(false);
  const targetId = ref('');
  const locateState = ref<'idle' | 'loading' | 'found' | 'unavailable' | 'error'>('idle');
  let listGeneration = 0;
  let skippedItems = 0;
  const wrVisible = ref(false);
  const wrData = ref<any>(null);
  const detailVisible = ref(false);
  const detailItem = ref<NotificationItem | null>(null);
  const detailHint = ref('');
  const pagePanel = ref<InstanceType<typeof NotificationCenterPanel>>();
  const items = ref<NotificationItem[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const validating = ref(false);
  const blockingLoad = computed(() => loading.value && !validating.value);
  const completingTodoId = ref('');
  const notificationActionsOpen = ref(false);
  const activeNotificationId = ref('');
  const activeNotification = computed(() => items.value.find((item) => item.id === activeNotificationId.value));
  const unreadOnly = ref(false);
  const loadFailed = ref(false);
  const markPending = ref(false);
  const activeTab = ref('all');
  const currentPage = ref(1);
  const pageSize = 20;

  if (props.page) useMobileTopBar(['notifications'], { ownTopBar: true, onBack: leaveNotificationPage });

  const shortCount = computed(() => (unreadTotal.value > 99 ? '99+' : unreadTotal.value));
  const mobileTitle = computed(() =>
    unreadTotal.value ? t('notification.mobileTitleWithCount', { count: shortCount.value }) : t('notification.mobileTitle'),
  );
  const unreadLabel = computed(() => t('notification.unreadCount', { count: unreadTotal.value }));
  const bellLabel = computed(() =>
    [t('notification.title'), unreadTotal.value && unreadLabel.value].filter(Boolean).join(' · '),
  );
  const tabs = computed(() => {
    const compact = !props.page || isMobileLayout.value;
    const labels: Record<'all' | NotificationCategory, string> = {
      all: t('notification.tabAll'),
      todo_reminder: t(compact ? 'notification.tabTodo' : 'notification.tabTodoReminder'),
      growth: t(compact ? 'notification.tabGrowthShort' : 'notification.tabGrowth'),
      community_feed: t('community.feed.title'),
      system_rest: t('notification.tabSystem'),
      feedback: t('notification.tabFeedback'),
      ai_routine: t(compact ? 'notification.tabAiShort' : 'notification.tabAiRoutine'),
      community_chat: t('notification.tabCommunityChat'),
      public_resource: t('publicResources.publicResourceNotices'),
    };
    const counts: Record<string, number> = { all: unreadTotal.value };
    for (const [type, count] of Object.entries(unreadByType.value)) {
      const category = notificationCategory(type);
      counts[category] = (counts[category] || 0) + Number(count);
    }
    return Object.entries(labels).map(([key, label]) => ({ key, label, count: counts[key] || 0 }));
  });
  const scopeUnread = computed(() => tabs.value.find((tab) => tab.key === activeTab.value)?.count || 0);
  const markLabel = computed(() =>
    activeTab.value === 'all'
      ? t(scopeUnread.value || markPending.value ? 'notification.markAllRead' : 'notification.allRead')
      : t(scopeUnread.value || markPending.value ? 'notification.markCategoryRead' : 'notification.categoryRead'),
  );
  // 批量已读针对整个分类，不依赖筛选结果或当前页。并发写入由列表版本校验保护。
  const markDisabled = computed(
    () =>
      !scopeUnread.value ||
      notificationWrites.value > 0 ||
      locateState.value === 'loading' ||
      (loadFailed.value && !items.value.length),
  );

  const groupedItems = computed(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
    const buckets: Record<string, NotificationItem[]> = { today: [], week: [], earlier: [] };
    for (const it of items.value) {
      const ts = new Date(String(it.createTime).replace(' ', 'T')).getTime();
      if (Number.isNaN(ts) || ts >= todayStart) buckets.today.push(it);
      else if (ts >= weekStart) buckets.week.push(it);
      else buckets.earlier.push(it);
    }
    return [
      { key: 'today', label: t('notification.groupToday'), items: buckets.today },
      { key: 'week', label: t('notification.groupWeek'), items: buckets.week },
      { key: 'earlier', label: t('notification.groupEarlier'), items: buckets.earlier },
    ].filter((g) => g.items.length);
  });

  function rowTitle(item: NotificationItem) {
    return notificationRow(item, locale.value, t).title;
  }
  function removeVisible(id: string) {
    const index = items.value.findIndex((n) => n.id === id);
    if (index < 0) return;
    items.value.splice(index, 1);
    total.value = Math.max(0, total.value - 1);
    if (targetId.value === id) locateState.value = 'unavailable';
  }
  function applyReadState(id: string, read: boolean) {
    const current = items.value.find((item) => item.id === id);
    if (!current) return;
    if (unreadOnly.value && read) removeVisible(id);
    else current.isRead = read ? 1 : 0;
  }
  async function markNotificationRead(n: NotificationItem) {
    if (n.isRead) return;
    const owner = user.id;
    await withNotificationWrite(async () => {
      const success = await markRead([n.id]);
      if (notificationDisposed || owner !== user.id) return;
      if (success) applyReadState(n.id, true);
      else message.error(t('notification.readStateFailed'));
    });
  }
  // 升级通知按 type+meta 渲染 i18n(国际化);其余(反馈回复/系统/其他)用后端原文
  function renderTitle(n: NotificationItem): string {
    return notificationPresentation(n, locale.value).title;
  }
  function renderContent(n: NotificationItem): string {
    return notificationPresentation(n, locale.value).content;
  }

  function detailTime(ts: string) {
    if (!ts) return '';
    const date = new Date(ts.replace(' ', 'T'));
    return Number.isNaN(date.getTime()) ? ts : date.toLocaleString(locale.value);
  }

  function fmtTime(ts: string): string {
    if (!ts) return '';
    const d = new Date(ts.replace(' ', 'T'));
    if (isNaN(d.getTime())) return ts;
    const diffSec = Math.round((d.getTime() - Date.now()) / 1000);
    const abs = Math.abs(diffSec);
    try {
      const rtf = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' });
      if (abs < 60) return rtf.format(Math.round(diffSec), 'second');
      if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
      if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
      if (abs < 2592000) return rtf.format(Math.round(diffSec / 86400), 'day');
    } catch {
      /* Intl 不可用时回退到日期 */
    }
    return d.toLocaleDateString();
  }

  function clearList() {
    items.value = [];
    total.value = 0;
    skippedItems = 0;
    currentPage.value = 1;
    loadFailed.value = false;
    targetId.value = '';
    locateState.value = 'idle';
    notificationActionsOpen.value = false;
  }

  type ListPosition = { top: number; pages: number };
  function preloadList(type = 'all', onlyUnread = false) {
    if (!user.id || notificationWrites.value) return;
    void fetchList(
      { currentPage: 1, pageSize, type, unreadOnly: onlyUnread },
      { preload: true, syncUnread: false },
    ).catch(() => {
      // 预取失败不打断当前操作，打开时重新请求。
    });
  }

  async function load(reset = true, restore?: ListPosition) {
    const mutationVersion = notificationMutationVersion;
    validating.value = false;
    const generation = ++listGeneration;
    if (reset) clearList();
    loading.value = true;
    loadFailed.value = false;
    // 已删或已读的行会使页码偏移。保留完整页，重读尾部的不足一页和后续项。
    const offset = skippedItems + items.value.length;
    const pageNumber = Math.floor(offset / pageSize) + 1;
    const keep = items.value.length - (offset % pageSize);
    try {
      const page = await fetchList(
        { currentPage: pageNumber, pageSize, type: activeTab.value, unreadOnly: unreadOnly.value },
        {
          activity: reset ? 'foreground' : 'incremental',
          throwOnError: true,
          syncUnread: false,
          onRecent: reset
            ? (recent) => {
                validating.value = true;
                items.value = recent.items.map((item) => ({ ...item }));
                total.value = recent.total;
              }
            : undefined,
        },
      );
      if (generation !== listGeneration) return;
      if (mutationVersion !== notificationMutationVersion) return;
      const retained = reset ? [] : items.value.slice(0, keep);
      const ids = new Set(retained.map((item) => item.id));
      const incoming = page.items.filter((item) => !ids.has(item.id));
      currentPage.value = pageNumber;
      if (page.items.length !== incoming.length) {
        // 新通知插入可能让分页边界重复，从第一页同步后再继续。
        visibleRefreshQueued = true;
        return;
      }
      items.value = retained.concat(incoming.map((item) => ({ ...item })));
      total.value = incoming.length < pageSize ? items.value.length : Math.max(0, page.total - skippedItems);
      if (restore && restore.top > 0) {
        await nextTick();
        const list = pagePanel.value?.list;
        if (!list || generation !== listGeneration || list.scrollTop) return;
        // 最多补到离开时已看过的页，避免密度或数据变化后向后翻遍整个列表。
        if (
          pageNumber < restore.pages &&
          list.scrollHeight - list.clientHeight < restore.top &&
          items.value.length < total.value
        ) {
          await load(false, restore);
        } else list.scrollTop = restore.top;
      }
    } catch {
      if (generation === listGeneration && (!validating.value || !items.value.length)) loadFailed.value = true;
    } finally {
      if (generation === listGeneration) loading.value = false;
    }
  }
  async function locateNotification(id: string) {
    if (!id) return;
    const generation = ++listGeneration;
    const owner = user.id;
    clearList();
    unreadOnly.value = false;
    targetId.value = id;
    locateState.value = 'loading';
    validating.value = false;
    loading.value = true;
    activeTab.value = 'all';
    try {
      const page = await fetchList({ notificationId: id, pageSize, type: 'all' }, { syncUnread: false });
      if (generation !== listGeneration || owner !== user.id) return;
      items.value = page.items;
      skippedItems = (page.currentPage - 1) * page.pageSize;
      total.value = Math.max(0, page.total - skippedItems);
      currentPage.value = page.currentPage;
      locateState.value = page.targetFound && page.items.some((item) => item.id === id) ? 'found' : 'unavailable';
      await nextTick();
      // Scoped through the unique notification ID; no item click or markRead is dispatched.
      Array.from(document.querySelectorAll<HTMLElement>('[data-notification-id]'))
        .find((element) => element.dataset.notificationId === id && element.getClientRects().length > 0)
        ?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    } catch {
      if (generation === listGeneration) locateState.value = 'error';
    } finally {
      if (generation === listGeneration) loading.value = false;
    }
  }
  function switchTab(v: string) {
    if (activeTab.value === v && !targetId.value) return;
    activeTab.value = v;
    load(true);
  }
  function loadMore() {
    if (!loading.value && !notificationWrites.value) void load(false);
  }
  function filterUnread(value: boolean) {
    unreadOnly.value = value;
    void load(true);
  }
  function clearFilters() {
    activeTab.value = 'all';
    filterUnread(false);
  }
  function onOpenChange(v: boolean) {
    if (v && locateState.value !== 'loading' && !targetId.value) load(true);
    if (!v) {
      listGeneration++;
      loading.value = false;
      targetId.value = '';
      locateState.value = 'idle';
    }
  }
  function openMobileNotifications() {
    preloadList();
    void router.push({ name: 'notifications' });
  }

  async function openNotificationPage() {
    await closePanelThen(() => {
      const route = router.currentRoute.value;
      if (route.name === 'notifications' && !route.query.notificationId) {
        openNotificationPanel();
        return;
      }
      return router.push({ name: 'notifications' });
    });
  }
  function handleExternalOpen(event?: Event) {
    const id = String((event as CustomEvent)?.detail?.notificationId || '');
    if (!props.page && router.currentRoute.value.name === 'notifications') return;
    event?.preventDefault();
    if (!props.page && isMobileLayout.value) {
      void router.push({ name: 'notifications', query: id ? { notificationId: id } : {} });
      return;
    }
    if (id) {
      targetId.value = id;
      locateState.value = 'loading';
    }
    const opening = !props.page && !open.value;
    if (!props.page) open.value = true;
    if (id) void nextTick().then(() => locateNotification(id));
    else if (!opening) clearFilters();
  }
  // 只保存当前历史条目的筛选和位置，不缓存通知正文，也不影响铃铛浮层。
  if (props.page) {
    onBeforeRouteLeave((_to, from) => {
      const { history } = router.options;
      if (history.location !== from.fullPath || from.query.notificationId || !user.id) return;
      history.replace(from.fullPath, {
        notificationList: {
          owner: user.id,
          tab: activeTab.value,
          unread: unreadOnly.value,
          top: pagePanel.value?.list?.scrollTop || 0,
          pages: currentPage.value,
        },
      });
    });
  }

  function locateFromRoute() {
    if (!props.page) return;
    const query = router.currentRoute.value.query;
    if ((!user.id || user.role === 'visitor') && query.notificationId) {
      bookmark.openAuthModal('登录', 'preview_guide', router.currentRoute.value.fullPath);
      return;
    }
    const id = String(query.notificationId || '');
    activeTab.value = 'all';
    unreadOnly.value = false;
    if (query.pushOwner && query.pushOwner !== user.id) {
      void load(true);
      locateState.value = 'unavailable';
    } else if (id) void locateNotification(id);
    else {
      const saved = router.options.history.state.notificationList as
        | (ListPosition & { owner: string; tab: string; unread: boolean })
        | undefined;
      if (saved && saved.owner === user.id && tabs.value.some((tab) => tab.key === saved.tab)) {
        activeTab.value = saved.tab;
        unreadOnly.value = saved.unread;
        void load(true, saved);
      } else void load(true);
    }
  }

  function leaveNotificationPage() {
    if (typeof router.options.history.state.back === 'string') {
      router.back();
      return;
    }
    void router.replace({ name: 'workbenches' });
  }

  function openNotificationPreferences() {
    void router.push({ path: '/settings', query: { section: 'notification' } });
  }

  async function onToggleRead(n: NotificationItem) {
    if (notificationWrites.value || blockingLoad.value) return;
    const id = n.id;
    const isRead = !n.isRead;
    const owner = user.id;
    const focused =
      document.activeElement instanceof HTMLButtonElement && document.activeElement.classList.contains('nt-read-state')
        ? document.activeElement
        : null;
    readStatePendingId.value = id;
    await withNotificationWrite(async () => {
      try {
        if (await setReadState(id, isRead)) {
          if (!notificationDisposed && owner === user.id) applyReadState(id, isRead);
          recordOperation({ module: '通知中心', operation: isRead ? '通知标记已读成功' : '通知标记未读成功' });
        } else if (!notificationDisposed && owner === user.id) {
          message.error(t(isRead ? 'notification.readStateFailed' : 'notification.unreadStateFailed'));
        }
      } finally {
        readStatePendingId.value = '';
      }
    });
    await nextTick();
    if (
      !notificationDisposed &&
      owner === user.id &&
      focused?.isConnected &&
      document.activeElement === document.body
    ) {
      focused.focus({ preventScroll: true });
    }
  }

  async function onMarkAll() {
    if (markDisabled.value) return;
    const owner = user.id;
    const category = activeTab.value;
    markPending.value = true;
    try {
      await withNotificationWrite(async () => {
        const succeeded = await markAllRead(category);
        if (notificationDisposed || owner !== user.id) return;
        if (!succeeded) {
          message.error(t('notification.markAllFailed'));
          return;
        }
        if (category === activeTab.value) {
          if (unreadOnly.value) {
            items.value = [];
            total.value = 0;
            currentPage.value = 1;
          } else
            items.value.forEach((n) => {
              n.isRead = 1;
            });
          if (scopeUnread.value) visibleRefreshQueued = true;
        }
        recordOperation({
          module: '通知中心',
          operation: category === 'all' ? '全部通知标记已读成功' : '本分类通知标记已读成功',
        });
      });
    } finally {
      markPending.value = false;
    }
  }
  function showDetail(item: NotificationItem, hint = '') {
    detailItem.value = item;
    detailHint.value = hint;
    return closePanelThen(() => {
      detailVisible.value = true;
    });
  }
  async function onItemClick(n: NotificationItem) {
    if (notificationWrites.value) return;
    const owner = user.id;
    const category = activeTab.value;
    const filter = unreadOnly.value;
    await markNotificationRead(n);
    if (
      notificationDisposed ||
      owner !== user.id ||
      (!props.page && !open.value) ||
      category !== activeTab.value ||
      filter !== unreadOnly.value
    )
      return;
    if (n.type === 'todo_reminder' && reminderState(n) === 'unavailable') {
      return showDetail(n, 'notification.todoUnavailableHint');
    }
    const m = notificationMeta(n);
    if (n.type === 'community_feed' && m.kind === 'follow') return;
    // 周报通知:点击弹出周报大图,不跳转
    if (m?.weeklyReport) {
      wrData.value = m.weeklyReport;
      await closePanelThen(() => {
        wrVisible.value = true;
      });
      return;
    }
    if (n.link) {
      const target = resolveNotificationLink(n.link, window.location.origin);
      if (!target) {
        return showDetail(n, n.type === 'todo_reminder' ? 'notification.invalidTodoLink' : 'notification.invalidLink');
      }
      if (target.kind === 'internal') {
        const url =
          n.type === 'opinion_received' && isMobileLayout.value
            ? target.url.replace(/^\/admin\/userOpinion(?=[?#]|$)/, '/userOpinion')
            : target.url;
        await closePanelThen(() => router.push(url).catch(() => {}));
      } else {
        await closePanelThen(() => window.location.assign(target.url));
      }
    } else {
      // 系统/其他等无跳转链接的通知:弹框展示完整标题+正文(列表里被截成两行,弹框看全)
      await showDetail(n);
    }
  }
  async function completeReminderTodo(n: NotificationItem) {
    if (notificationWrites.value) return;
    const owner = user.id;
    if (blockingLoad.value || completingTodoId.value || reminderState(n) !== 'pending') return;
    const todoId = reminderId(n);
    const focused = document.activeElement?.closest('.nt-todo-action')?.closest('.nt-item');
    const focusTarget = focused?.querySelector<HTMLButtonElement>('.nt-open');
    completingTodoId.value = todoId;
    await withNotificationWrite(async () => {
      try {
        const res = await completeTodo(todoId, { silent: true });
        if (notificationDisposed || owner !== user.id) return;
        if (res.status === 200) {
          for (const row of items.value) if (reminderId(row) === todoId) row.todoState = 'completed';
          // 通知、顶部导航与移动底栏分别持有通知未读数和待办注意力计数。
          // 完成成功后同步两份权威读模型，不能依赖进入待办页时顺带刷新角标。
          await Promise.all([markNotificationRead(n), inbox.refreshCount()]);
          message.success(t('notification.todoCompleted'));
        } else if (res.status === 404) {
          for (const row of items.value) if (reminderId(row) === todoId) row.todoState = 'unavailable';
          await markNotificationRead(n);
          message.warning(t('notification.todoUnavailableHint'));
        } else {
          message.warning(t('notification.todoCompleteFailed'));
        }
      } catch {
        message.warning(t('notification.todoCompleteFailed'));
      } finally {
        completingTodoId.value = '';
      }
    });
    await nextTick();
    if (owner === user.id && focusTarget?.isConnected && document.activeElement === document.body) {
      focusTarget.focus({ preventScroll: true });
    }
  }

  function deletePrompt(n: NotificationItem) {
    const { title, content, meta } = notificationRow(n, locale.value, t);
    if (n.type === 'public_resource' && content) {
      const description = meta.kind === 'result' && !meta.counts && meta.resourceTitle
        ? t('notification.resourceTitle', { name: meta.resourceTitle })
        : content;
      return [title, description, t('notification.deleteResourceNotice')].map((line) => escapeHtml(line)).join('<br>');
    }
    const subject = n.type === 'todo_reminder' ? [content, title].filter(Boolean).join(' · ') : title;
    return escapeHtml(t('notification.confirmDeleteBody', { title: subject }));
  }

  function onDelete(n: NotificationItem) {
    if (notificationWrites.value) return;
    const owner = user.id;
    Alert.alert({
      title: t('notification.confirmDelete'),
      content: deletePrompt(n),
      keyboard: true,
      okType: 'danger',
      okText: t('notification.delete'),
      cancelText: t('common.cancel'),
      mobilePlacement: 'center',
      onOk: () => {
        if (notificationDisposed || owner !== user.id || notificationWrites.value) return;
        void withNotificationWrite(async () => {
          const succeeded = await deleteNotifications([n.id]);
          if (notificationDisposed || owner !== user.id) return;
          if (!succeeded) {
            message.error(t('notification.deleteFailed'));
            return;
          }
          removeVisible(n.id);
          recordOperation(OPERATION_LOG_MAP.notification.deleteOne);
        });
      },
    });
  }

  async function closePanelThen(next: () => void | Promise<unknown>) {
    if (props.page) {
      await next();
      return;
    }
    open.value = false;
    await next();
  }

  const notificationActions = computed<MobilePageActionItem[]>(() => [
    ...(activeNotification.value
      ? reminderAction(
          activeNotification.value,
          t('notification.todoComplete'),
          blockingLoad.value || notificationWrites.value > 0,
        )
      : []),
    {
      key: 'toggle-read',
      label: t(activeNotification.value?.isRead ? 'notification.markUnread' : 'notification.markRead'),
      icon: activeNotification.value?.isRead
        ? icon.settings.notificationMarkUnread
        : icon.settings.notificationMarkRead,
      disabled: notificationWrites.value > 0 || blockingLoad.value,
    },
    {
      key: 'delete',
      label: t('notification.deleteNotice'),
      icon: icon.noteDetail.delete,
      danger: true,
      dividerBefore: true,
      disabled: notificationWrites.value > 0,
    },
  ]);

  function openNotificationActions(item: NotificationItem) {
    activeNotificationId.value = item.id;
    notificationActionsOpen.value = true;
  }

  function handleNotificationAction(action: MobilePageActionItem) {
    if (action.key === 'complete-todo' && activeNotification.value) void completeReminderTodo(activeNotification.value);
    if (action.key === 'toggle-read' && activeNotification.value) void onToggleRead(activeNotification.value);
    if (action.key === 'delete' && activeNotification.value) void onDelete(activeNotification.value);
  }

  useNotificationRealtime(() => {
    if (detailVisible.value && detailItem.value) void refreshNotificationDetail();
    if (props.page || open.value) {
      visibleRefreshQueued = true;
      void refreshVisibleNotifications();
    }
  });

  let refreshingVisible = false;
  let visibleRefreshQueued = false;
  const notificationWrites = ref(0);
  let notificationMutationVersion = 0;
  let detailRefreshGeneration = 0;
  watch(detailVisible, () => {
    detailRefreshGeneration++;
  });
  async function refreshNotificationDetail() {
    const id = detailItem.value?.id;
    if (!id) return;
    const generation = ++detailRefreshGeneration;
    const owner = user.id;
    try {
      const page = await fetchList({ notificationId: id, pageSize: 1 }, { throwOnError: true, syncUnread: false });
      if (
        generation !== detailRefreshGeneration ||
        owner !== user.id ||
        !detailVisible.value ||
        detailItem.value?.id !== id
      )
        return;
      const current = page.targetFound ? page.items.find((item) => item.id === id) : null;
      if (current) detailItem.value = current;
      else {
        detailVisible.value = false;
        detailItem.value = null;
        message.warning(t('browserPush.unavailable'));
      }
    } catch {
      /* Keep the current modal on transient transport failure. */
    }
  }
  async function withNotificationWrite(action: () => Promise<void>) {
    const generation = listGeneration;
    if (refreshingVisible || loading.value) visibleRefreshQueued = true;
    notificationWrites.value++;
    notificationMutationVersion++;
    try {
      await action();
    } finally {
      notificationWrites.value--;
      if (!notificationDisposed && generation !== listGeneration) visibleRefreshQueued = true;
      if (visibleRefreshQueued) void refreshVisibleNotifications();
    }
  }
  watch([loading, locateState], () => {
    if (visibleRefreshQueued) void refreshVisibleNotifications();
  });
  async function refreshVisibleNotifications() {
    if (refreshingVisible || notificationWrites.value || loading.value || locateState.value === 'loading') return;
    if (!props.page && !open.value) {
      visibleRefreshQueued = false;
      return;
    }
    visibleRefreshQueued = false;
    refreshingVisible = true;
    const generation = listGeneration;
    const mutationVersion = notificationMutationVersion;
    const owner = user.id;
    const pages = currentPage.value;
    const firstPage = Math.floor(skippedItems / pageSize) + 1;
    const skipped = skippedItems;
    const focusedId = targetId.value;
    const tab = activeTab.value;
    const nextItems: NotificationItem[] = [];
    let nextTotal = total.value;
    let nextSkipped = skipped;
    let nextLastPage = pages;
    let lastLoadedPage = firstPage;
    let nextLocateState = locateState.value;
    let targetLocated = false;
    try {
      for (let pageNumber = firstPage; pageNumber <= nextLastPage; pageNumber++) {
        const locateTarget = focusedId && !targetLocated;
        const page = await fetchList(
          locateTarget
            ? { notificationId: focusedId, pageSize, type: tab }
            : { currentPage: pageNumber, pageSize, type: tab, unreadOnly: unreadOnly.value },
          { throwOnError: true, syncUnread: false },
        );
        if (
          generation !== listGeneration ||
          mutationVersion !== notificationMutationVersion ||
          owner !== user.id ||
          tab !== activeTab.value
        )
          return;
        if (locateTarget) {
          targetLocated = true;
          // Re-locate the target directly, even if other removals have shifted thousands of earlier rows.
          pageNumber = page.currentPage;
          nextSkipped = (pageNumber - 1) * pageSize;
          nextLastPage = pageNumber + (pages - firstPage);
          nextLocateState =
            page.targetFound && page.items.some((item) => item.id === focusedId) ? 'found' : 'unavailable';
        }
        nextItems.push(...page.items);
        nextTotal = page.total;
        lastLoadedPage = pageNumber;
        if (page.items.length < pageSize) {
          nextTotal = nextSkipped + nextItems.length;
          break;
        }
        if (nextSkipped + nextItems.length >= nextTotal) break;
      }
      loadFailed.value = false;
      items.value = Array.from(new Map(nextItems.map((item) => [item.id, item])).values());
      total.value = Math.max(0, nextTotal - nextSkipped);
      skippedItems = nextSkipped;
      currentPage.value = lastLoadedPage;
      if (focusedId) locateState.value = nextLocateState;
      if (!activeNotification.value) notificationActionsOpen.value = false;
    } catch {
      /* Retain the current list on transient refresh failures. */
    } finally {
      refreshingVisible = false;
      if (visibleRefreshQueued) void refreshVisibleNotifications();
    }
  }

  onMounted(() => {
    void refreshUnread();
    if (props.page) locateFromRoute();
    window.addEventListener(NOTIFICATION_PANEL_OPEN_EVENT, handleExternalOpen);
  });
  onUnmounted(() => {
    notificationDisposed = true;
    listGeneration++;
    detailRefreshGeneration++;
    visibleRefreshQueued = false;
    window.removeEventListener(NOTIFICATION_PANEL_OPEN_EVENT, handleExternalOpen);
  });
  watch(
    () => user.id,
    () => {
      listGeneration++;
      detailRefreshGeneration++;
      detailVisible.value = false;
      detailItem.value = null;
      wrVisible.value = false;
      wrData.value = null;
      notificationActionsOpen.value = false;
      activeNotificationId.value = '';
      activeTab.value = 'all';
      unreadOnly.value = false;
      loading.value = false;
      items.value = [];
      targetId.value = '';
      locateState.value = 'idle';
      total.value = 0;
      void refreshUnread();
      if (props.page) locateFromRoute();
      else if (open.value) void load(true);
    },
  );
  watch(() => router.currentRoute.value.query.notificationId, locateFromRoute);
  const panelProps = computed(() => ({
    items: items.value,
    groups: groupedItems.value,
    tabs: tabs.value,
    activeTab: activeTab.value,
    unreadOnly: unreadOnly.value,
    total: total.value,
    loading: blockingLoad.value,
    validating: loading.value && validating.value,
    loadFailed: loadFailed.value,
    completingTodoId: completingTodoId.value,
    readStatePendingId: readStatePendingId.value,
    readStateDisabled: notificationWrites.value > 0,
    targetId: locateState.value === 'found' ? targetId.value : '',
    locateState: locateState.value,
    formatTime: fmtTime,
  }));
  const panelEvents = {
    retryLocate: () => locateNotification(targetId.value),
    switchTab,
    itemClick: onItemClick,
    completeTodo: completeReminderTodo,
    toggleRead: onToggleRead,
    more: openNotificationActions,
    delete: onDelete,
    loadMore,
    filterUnread,
    clearFilters,
  };
</script>

<style scoped lang="less">
  .nt-bell {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-color);
    cursor: pointer;
    padding: var(--ui-space-6, 6px);
    border-radius: 8px;
    background: transparent !important;
    box-sizing: border-box;
  }
  @media (hover: hover) and (pointer: fine) {
    .nt-bell:hover {
      background-color: var(--menu-item-h-bg-color) !important;
    }
  }
  .nt-bell.is-open {
    color: var(--primary-color);
    background-color: color-mix(in srgb, var(--primary-color) 10%, transparent) !important;
  }
  .nt-badge {
    position: absolute;
    top: -1px;
    right: -1px;
    min-width: var(--ui-layout-16, 16px);
    height: var(--ui-layout-16, 16px);
    padding: 0 var(--ui-space-4, 4px);
    border-radius: 999px;
    background: var(--danger-fill-bg);
    color: var(--danger-fill-fg);
    font-size: var(--ui-font-10, 10px);
    line-height: var(--ui-layout-16, 16px);
    text-align: center;
    box-sizing: border-box;
    box-shadow: 0 0 0 1.5px var(--background-color);
  }

  .nt-popover-content,
  .nt-page {
    display: flex;
    flex-direction: column;
    min-height: 0;
    color: var(--text-color);
  }
  .nt-popover-content .nt-open-page {
    border-radius: 0;
    border-top: 1px solid var(--surface-border-color);
    width: 100%;
    flex: none;
    min-height: var(--ui-space-44, 44px);
    justify-content: center;
    font-size: var(--ui-font-14, 14px);
    &:hover {
      background: var(--button-soft-bg);
    }
  }
  .nt-head,
  .nt-desktop-header,
  .nt-actions,
  .nt-heading {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    flex: none;
  }
  .nt-head {
    padding: var(--ui-space-10, 10px) var(--ui-space-20, 20px) var(--ui-space-4, 4px);
    gap: var(--ui-space-9, 9px);
    min-height: var(--ui-space-40, 40px);
    font-size: var(--ui-font-17, 17px);
  }
  .nt-head .nt-markall {
    margin-left: auto;
    padding: 0;
    font-size: var(--ui-font-13, 13px);
  }
  .nt-count,
  .nt-heading-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--button-soft-bg);
    color: var(--button-soft-fg);
  }
  .nt-count {
    min-width: var(--ui-space-20, 20px);
    box-sizing: border-box;
    padding: 0 var(--ui-space-8, 8px);
    line-height: var(--ui-space-22, 22px);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
    border-radius: 999px;
    white-space: nowrap;
  }
  .nt-heading-icon {
    width: var(--ui-space-40, 40px);
    height: var(--ui-space-40, 40px);
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-12, 12px);
  }
  .nt-heading h1 {
    margin: 0;
    font-size: var(--ui-font-24, 24px);
    line-height: 1.25;
  }
  .nt-page {
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    overflow: hidden;
    background: var(--surface-page-bg);
  }
  .nt-page.is-desktop-page {
    max-width: calc(var(--ui-layout-1040, 1040px) + var(--ui-space-48, 48px));
    margin: auto;
    padding: var(--ui-space-22, 22px) var(--ui-space-24, 24px);
    gap: var(--ui-space-22, 22px);
  }
  .nt-desktop-header {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .nt-desktop-header .nt-page__markall {
    min-width: var(--ui-layout-140, 140px);
  }
  .nt-desktop-header .nt-page__markall:disabled:not(.loading) {
    justify-content: flex-end;
  }
  .nt-page .nt-actions .nt-page__markall.b_btn:disabled:not(.loading),
  .nt-head .nt-markall:disabled:not(.loading) {
    color: var(--desc-color);
    background: none;
    border-color: transparent;
    opacity: 1;
    cursor: default;
  }
  .nt-page__header .nt-page__markall.b_btn {
    font-size: var(--ui-font-13, 13px);
    height: var(--ui-control-44, 44px);
    line-height: 1.35;
    padding: 0 var(--ui-space-4, 4px);
    white-space: normal;
    text-wrap: balance;
    max-width: var(--ui-space-96, 96px);
  }
  .nt-detail {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-2, 2px);
    width: var(--ui-layout-400, 400px);
    max-width: 84vw;
    box-sizing: border-box;
  }
  .nt-detail-time {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .nt-detail-content {
    font-size: var(--ui-font-14, 14px);
    line-height: 1.7;
    color: var(--text-color);
    white-space: pre-wrap;
    word-break: break-word;
    overflow-wrap: anywhere;
    max-height: 56vh;
    overflow-y: auto;
  }
  .nt-detail-empty {
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    padding: var(--ui-space-8, 8px) 0;
  }
</style>
<style lang="less">
  .b-popover-panel.notification-popover {
    // 短列表按内容收起。标准密度下，视口的 69% 能容纳下一档时再增加一行。
    width: var(--ui-layout-400, 400px);
    --nt-max-height: var(--ui-layout-440, 440px);
    @media (min-width: 1400px) {
      width: var(--ui-layout-420, 420px);
      --nt-max-height: var(--ui-layout-500, 500px);
    }
    @media (min-width: 1600px) {
      width: var(--ui-layout-450, 450px);
    }
    @media (min-width: 1600px) and (min-height: 812px) {
      --nt-max-height: var(--ui-layout-560, 560px);
    }
    @media (min-width: 1800px) {
      width: var(--ui-layout-470, 470px);
    }
    @media (min-width: 2200px) {
      width: var(--ui-layout-480, 480px);
    }
    @media (min-width: 2200px) and (min-height: 899px) {
      --nt-max-height: var(--ui-layout-620, 620px);
    }
    &:not([hidden]) {
      display: flex;
      flex-direction: column;
    }
    max-height: min(var(--nt-max-height), 69vh, calc(100vh - var(--ui-space-96, 96px)));
    max-width: calc(100vw - var(--ui-space-24, 24px));
    border-color: var(--surface-border-color);
    background: var(--card-background);
    border-radius: 16px;
    box-sizing: border-box;
    overflow: hidden;
    z-index: 400;
  }
</style>
