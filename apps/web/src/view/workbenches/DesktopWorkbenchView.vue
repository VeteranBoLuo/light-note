<template>
  <div class="workbenches-container desk-base" :class="{ handset: mobile }">
    <header v-if="!mobile" class="desk-header">
      <h1>
        <SvgIcon :src="icon.resource.workbenchEmblem" size="36" aria-hidden="true" />
        {{ t('workbench.title') }}
      </h1>
      <BButton
        type="text"
        tone="muted"
        class="date"
        :leading-icon="icon.common.calendar"
        :title="refreshLabel"
        :aria-label="refreshLabel"
        :loading="initRunning && !!initializedOwner"
        :disabled="initRunning" :aria-busy="initRunning || undefined"
        @click="refreshWorkbench"
      >
        <span class="date-label">{{ dateLabel }}</span>
        <SvgIcon class="date-refresh" :src="icon.infrastructure.refresh" size="16" aria-hidden="true" />
      </BButton>
      <div class="actions" v-if="!growthReadOnly">
        <BButton
          v-for="action in quickCreateActions"
          :key="action.type"
          type="secondary"
          :leading-icon="action.icon"
          @click="openQuickCapture(action.type)"
          >{{ action.label }}</BButton
        >
      </div>
    </header>
    <div class="desk-shell">
      <div v-if="workbenchError" class="workbench-error" role="alert" aria-live="assertive">
        <strong>{{ t('common.requestFailed') }}</strong>
        <span>{{ workbenchError.message }}</span>
        <small v-if="workbenchError.requestId">
          {{ t('common.requestIdLabel') }}: {{ workbenchError.requestId }}
        </small>
        <BButton
          :leading-icon="icon.infrastructure.refresh"
          type="text"
          size="small"
          :loading="loadingWorkbench"
          :disabled="initRunning"
          @click="refreshWorkbench"
        >
          {{ t('common.retry') }}
        </BButton>
      </div>

      <InlineReceipt ref="importReceipt" v-model="importResult" />
      <div class="desk-body" :aria-busy="firstLoad">
        <div class="workbench-brief" :class="{ starter }">
          <DailyBriefCard
            ref="dailyBriefCardRef"
            compact
            strip
            :starter="starter"
            :has-sample-note="Boolean(recentNoteTable[0]?.id)"
            @open-sample="openSample"
            @onboarding-dismiss="skipGuide"
            :eligible="Boolean(user.id && user.role !== 'visitor')"
            :owner-key="dailyBriefOwnerKey"
            :visitor="
              Boolean(user.visitorWorkspace || user.role === 'visitor' || user.adminContext?.subjectRole === 'visitor')
            "
            :read-only="growthReadOnly"
            @onboarding-create="openQuickCapture"
          />
        </div>
        <div class="desk-main">
          <section class="continue-panel" :class="{ 'with-tags': showTags }">
            <header class="row">
              <h2>{{ t('workbench.desk.resume') }}</h2>
              <div class="links">
                <BButton
                  type="secondary"
                  :leading-icon="icon.growth.organize"
                  @click="openTodaySummaryItem(organizeEntry.key)"
                >
                  {{ t('workbench.desk.organize') }}
                  <b v-if="organizeEntry.value">{{ t('workbench.desk.attention', { count: displayCount(organizeEntry.value) }) }}</b>
                </BButton>
                <BButton type="text" tone="muted" :leading-icon="icon.growth.rank" aria-haspopup="dialog" @click="panel = 'stats'">
                  {{ t('workbench.desk.stats') }}
                </BButton>
              </div>
            </header>
            <div v-if="firstLoad && pinKeys.length" class="pins" aria-hidden="true">
              <div v-for="key in pinKeys" :key="key" class="pin placeholder">
                <div class="pin-main">
                  <i class="desk-bone resource-icon"></i>
                  <span class="pin-copy"><strong><i class="desk-bone"></i></strong></span>
                </div>
              </div>
            </div>
            <div v-else-if="pins.length" ref="pinShelf" class="pins">
              <div v-for="item in pins" :key="item.key" class="pin" :class="item.type">
                <BButton type="text" class="pin-main" :title="item.nameHint?.full || item.title" @click="openContinueItem(item)">
                  <span class="resource-icon"><SvgIcon :src="item.icon" size="17" /></span>
                  <span class="pin-copy">
                    <strong><span v-if="item.nameHint" class="name-hint">{{ item.nameHint.short }}</span>{{ item.title }}</strong>
                  </span>
                </BButton>
                <BButton
                  type="text"
                  icon-only
                  size="small"
                  class="unpin"
                  :aria-label="pinLabel(item)"
                  :title="pinLabel(item)"
                  @click="togglePin(item)"
                >
                  <SvgIcon :src="icon.contextMenu.unpin" size="15" />
                </BButton>
              </div>
            </div>
            <div class="row tabs">
              <BTabs v-model:active-tab="activeContinueTab" variant="pill" :options="continueTabOptions" />
              <BButton v-if="canViewAll" type="text" tone="muted" size="small" trailing-chevron @click="openActiveCollection">{{
                t(mobile ? 'workbench.desk.all' : 'workbench.panel.viewAll')
              }}</BButton>
            </div>
            <WorkshopProjectEntry
              v-show="activeContinueTab === 'projects'"
              inline
              tab-panel
              @state="projectEntryVisible = $event.visible"
            />
            <template v-if="activeContinueTab !== 'projects'">
              <div class="list" :aria-busy="summaryLoading">
                <template v-if="listPending">
                  <div v-for="n in placeholderRows" :key="n" class="item placeholder">
                    <div v-if="n === placeholderRows && listPhase === 'slow'" class="item-main" role="status">
                      {{ t('common.stillLoading') }}
                    </div>
                    <div v-else class="item-main" aria-hidden="true">
                      <i class="desk-bone resource-icon"></i>
                      <strong><i class="desk-bone"></i></strong><small><i class="desk-bone"></i></small
                      ><time><i class="desk-bone"></i></time>
                    </div>
                    <BButton v-if="allowPins" class="desk-bone-action" type="text" icon-only size="small" disabled />
                  </div>
                </template>
                <WorkbenchState
                  v-else-if="activeContinueTab === 'bookmarks' && extraFailed.bookmarks"
                  error
                  :title="t('workbench.desk.bookmarksFailed')"
                  :description="t('common.requestFailedDescription')"
                  :action="t('common.retry')"
                  @action="loadExtra('bookmarks')"
                />
                <WorkbenchState
                  v-else-if="activeContinueTab === 'bookmarks' && !collection.length"
                  :symbol="icon.resource.bookmark"
                  :title="t('workbench.desk.noFrequent')"
                  :description="t('workbench.desk.frequentHint')"
                  :action="t('workbench.desk.allBookmarks')"
                  @action="openActiveCollection"
                />
                <WorkbenchState
                  v-else-if="generatedAt && activeContinueTab === 'opened' && !collection.length"
                  :symbol="icon.noteDetail.history"
                  :title="historyTitle"
                  :description="historyHint"
                  :action="t('workbench.desk.viewUpdated')"
                  @action="activeContinueTab = 'updated'"
                />
                <div v-else-if="generatedAt && !activeContinueItems.length" class="empty">{{ t('workbench.desk.empty') }}</div>
                <div v-for="item in activeContinueItems" :key="item.key" class="item" :class="item.type">
                  <BButton type="text" class="item-main" :title="item.nameHint?.full || item.title" @click="openContinueItem(item)">
                    <span class="resource-icon"><SvgIcon :src="item.icon" size="17" /></span>
                    <strong><span v-if="item.nameHint" class="name-hint">{{ item.nameHint.short }}</span>{{ item.title }}</strong
                    ><small>{{ item.description }}</small
                    ><time>{{ item.meta }}</time>
                  </BButton>
                  <BButton
                    v-if="allowPins"
                    type="text"
                    class="pin-button"
                    icon-only
                    size="small"
                    :aria-pressed="pinKeys.includes(item.key)"
                    :aria-label="pinLabel(item)"
                    :title="pinLabel(item)"
                    @click="togglePin(item)"
                  >
                    <SvgIcon
                      :src="pinKeys.includes(item.key) ? icon.contextMenu.unpin : icon.contextMenu.pin"
                      size="15"
                    />
                  </BButton>
                </div>
              </div>
            </template>
            <footer class="row tags" v-if="showTags">
              <span>{{ t('workbench.panel.popularTags') }}</span>
              <template v-if="firstLoad">
                <i v-for="n in mobile ? 2 : 4" :key="n" class="desk-bone" aria-hidden="true"></i>
              </template>
              <BButton
                v-for="tag in visibleTags"
                :key="tag.raw.id"
                :title="tag.nameHint?.full || tag.title"
                size="small"
                type="text"
                @click="handleHotTagClick(tag.raw)"
                ># {{ tag.nameHint ? tag.nameHint.short + ' / ' : '' }}{{ tag.title }}</BButton
              >
              <BButton
                class="all-tags"
                type="text"
                size="small"
                tone="muted"
                trailing-chevron
                @click="router.push('/manage/tagMg')"
                >{{ t('workbench.panel.manageTags') }}</BButton
              >
            </footer>
          </section>
          <WorkbenchImports v-if="starter" :key="dailyBriefOwnerKey" @imported="importResult = $event" />
        </div>
        <aside>
          <WorkbenchGrowth :key="dailyBriefOwnerKey" desk :member-hint="shape.member" @tasks="panel = 'tasks'" />
          <WorkbenchTodos
            :key="dailyBriefOwnerKey"
            :total="inbox.todoPendingTotal"
            :todos="smartTodos"
            :placeholders="firstLoad ? shape.todos : 0"
            :read-only="growthReadOnly"
            @refresh="refreshAfterWrite()"
          />
          <DailyReviewCard desk compact :read-only="growthReadOnly" />
        </aside>
      </div>
      <slot />
      <BDrawer :open="panel === 'tasks'" :title="t('growth.pageTitle')" width="min(36em,96vw)" @close="panel = null">
        <div v-if="panel === 'tasks'" class="drawer-body">
          <DailyQuests
            v-if="dashboard"
            :quests="dailyGrowthQuests"
            :bonus="dailyGrowthBonus"
            :read-only="growthReadOnly"
            compact
            :manor="dailyQuestManor"
            :show-claim-action="false"
            @go="handleDailyQuestAction"
          />
          <GrowthTasks
            v-if="growthTasks"
            :data="growthTasks"
            compact
            :max-visible="6"
            show-view-all
            :read-only="growthReadOnly"
            @view="openGrowthTasks"
          />
          <BButton type="text" trailing-chevron @click="openGrowthTasks">{{ t('growth.pageTitle') }}</BButton>
        </div>
      </BDrawer>
      <BModal
        v-model:visible="statVisible"
        :title="t('workbench.desk.stats')"
        :show-footer="false"
        width="min(94vw,80em)"
        content-class="desk-stats-content"
        fullscreen-mobile
      >
        <WorkbenchState
          v-if="extraFailed.stats"
          error
          :title="t('workbench.desk.statsFailed')"
          :description="t('common.requestFailedDescription')"
          :action="t('common.retry')"
          @action="loadExtra('stats')"
        />
        <template v-else-if="!extraLoading.stats">
          <div class="summary-grid">
            <BButton
              v-for="card in summaryCards"
              :key="card.key"
              type="secondary"
              class="summary-entry"
              block
              trailing-chevron
              @click="openStatsModule(card.to)"
            >
              <span class="summary-icon" :class="card.key" aria-hidden="true">
                <SvgIcon :src="card.icon" size="21" color="currentColor" />
              </span>
              <span class="summary-copy">
                <span>{{ card.label }}</span>
                <strong>{{ card.value.toLocaleString(locale) }}</strong>
              </span>
            </BButton>
          </div>
          <div class="storage-usage">
            <SvgIcon :src="icon.growth.storage" size="15" aria-hidden="true" />
            {{ t('workbench.summary.storageUsage') }}
            <span>{{ storageLabel }}</span>
            <BProgress size="small" :percent="storagePercent" :aria-label="t('workbench.summary.storageUsage')" />
          </div>
        </template>
        <WorkbenchCharts
          v-if="statVisible && !extraFailed.stats"
          :loading="extraLoading.stats"
          :theme-key="user.currentTheme || 'day'"
          :trend-data="trendChartData"
          :file-type-data="fileTypeChartData"
          @open-files="openQuickCapture('file')"
        />
      </BModal>
      <BModal
        v-model:visible="listVisible"
        :title="t('workbench.desk.' + (activeContinueTab === 'opened' ? 'opened' : 'updated'))"
        :show-footer="false"
      >
        <div class="list">
          <div class="item" v-for="item in collection" :key="item.key" :class="item.type">
            <BButton class="item-main" type="text" :title="item.nameHint?.full || item.title" @click="openContinueItem(item)">
              <span class="resource-icon"><SvgIcon :src="item.icon" size="16" /></span><strong><span v-if="item.nameHint" class="name-hint">{{ item.nameHint.short }}</span>{{ item.title }}</strong
              ><time>{{ item.meta }}</time>
            </BButton>
            <BButton
              v-if="allowPins"
              icon-only
              type="text"
              :aria-label="pinLabel(item)"
              :title="pinLabel(item)"
              @click="togglePin(item)"
              ><SvgIcon :src="pinKeys.includes(item.key) ? icon.contextMenu.unpin : icon.contextMenu.pin" size="16"
            /></BButton>
          </div>
          <p v-if="!collection.length">{{ activeContinueTab === 'opened' ? historyHint : t('workbench.desk.empty') }}</p>
        </div>
      </BModal>
      <FilePreview
        v-if="fileVisible"
        v-model:visible="fileVisible"
        :file-info="activeFile"
        @close="fileVisible = false"
      />
    </div>
  </div>
</template>
<script lang="ts">
  import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
  import { buildResourceReadScope, resourceEntryKey } from '@/utils/resourceReadScope';
  import type { ApiResponse } from '@/http/request';

  const deskEntry = createRecentPageRead<ApiResponse['data']>(RESOURCE_ENTRY_MAX_AGE_MS);
</script>

<script lang="ts" setup>
  import { useLoadingPhase } from '@/composables/useLoadingHint';
  import InlineReceipt, { type Receipt } from '@/components/base/InlineReceipt.vue';
  import type { TodoItem } from '@/api/todoApi';
  import WorkshopProjectEntry from '@/components/workbenches/WorkshopProjectEntry.vue';
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { apiBasePost } from '@/http/request.ts';
  import { openBookmarkUrl } from '@/utils/openBookmark.ts';
  import { cloudSpaceStore, inboxStore, organizeStore, useUserStore } from '@/store';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import WorkbenchState from '@/components/workbenches/WorkbenchState.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import DailyBriefCard from '@/components/workbenches/DailyBriefCard.vue';
  import DailyReviewCard from '@/components/workbenches/DailyReviewCard.vue';
  import WorkbenchGrowth from '@/components/workbenches/WorkbenchGrowth.vue';
  import DailyQuests from '@/components/growth/DailyQuests.vue';
  import GrowthTasks from '@/components/growth/GrowthTasks.vue';
  import icon from '@/config/icon.ts';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { CLOUD_FILE_CATEGORY_LABEL_KEY } from '@/constants/cloudFileCategory.ts';
  import { formatStorageSize } from '@/utils/common.ts';
  import { recordOperation } from '@/api/commonApi.ts';
  import { OPERATION_LOG_MAP } from '@/config/logMap.ts';
  import { blockGuestWrite } from '@/composables/useGuestGuard.ts';
  import { useDailyReview } from '@/composables/useDailyReview.ts';
  import { useGrowth } from '@/composables/useGrowth.ts';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import type { ActionCaptureType } from '@/store/inbox.ts';
  import { resolveDailyQuestRoute } from '@/utils/growthNavigation';
  import { useManorAttention } from '@/composables/useManorAttention';

  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import WorkbenchTodos from '@/components/workbenches/WorkbenchTodos.vue';
  import WorkbenchImports from '@/components/workbenches/WorkbenchImports.vue';
  import { withNameHints, type ResourceNameHint } from '@/utils/resourceNameHints';
  import {
    deskOwnerKey,
    dismissDeskGuide,
    personalDeskOwner,
    readDesk,
    readDeskShape,
    saveDeskPins,
    saveDeskShape,
    useDeskChanges,
  } from '@/utils/deskHistory';
  import './desk.less';
  type ContinueItemType = 'note' | 'file' | 'bookmark';
  const props = defineProps<{ mobile?: boolean }>();
  const WorkbenchCharts = defineAsyncComponent(() => import('@/components/workbenches/WorkbenchCharts.vue'));
  type ContinueTab = 'opened' | 'updated' | 'projects' | 'bookmarks';

  interface ContinueItem {
    nameHint?: ResourceNameHint;
    key: string;
    type: ContinueItemType;
    title: string;
    description: string;
    meta: string;
    icon: string;
    raw: any;
    timestamp: number;
  }

  const FilePreview = defineAsyncComponent(() => import('@/components/FilePreview.vue'));
  const { t, locale } = useI18n();
  const { visibleAttention: dailyQuestManor } = useManorAttention();
  const router = useRouter();
  const user = useUserStore();

  const cloud = cloudSpaceStore();
  const inbox = inboxStore();
  const organizer = organizeStore();
  const { growth, dashboard, growthTasks, loadDashboard, loadGrowthTasks, loadClaimable, refreshProgress, load } =
    useGrowth();
  const growthReadOnly = computed(() => Boolean(user.adminContext));
  const { loadDailyReview } = useDailyReview();
  const dailyBriefCardRef = ref<InstanceType<typeof DailyBriefCard> | null>(null);
  const dailyBriefOwnerKey = computed(() => deskOwnerKey(user));

  function refreshDailyReview() {
    if (user.role === 'visitor') return Promise.resolve(null);
    return loadDailyReview({ ensure: !growthReadOnly.value });
  }
  const dailyGrowthQuests = computed(() => dashboard.value?.quests || []);
  const dailyGrowthBonus = computed(
    () => dashboard.value?.questBonus || { exp: 0, points: 0, claimed: false, claimable: false },
  );
  const loadingWorkbench = ref(true);
  const extraFailed = ref({ stats: false, bookmarks: false });
  const extraLoading = ref({ stats: false, bookmarks: false });
  const summaryLoading = computed(
    () => loadingWorkbench.value || (activeContinueTab.value === 'bookmarks' && extraLoading.value.bookmarks),
  );
  const shape = ref(readDeskShape(user));
  const showStarter = ref(false);
  const guideDismissed = ref(false);

  const workbenchError = ref<{ message: string; requestId?: string } | null>(null);

  const workbenchCounts = ref({
    bookmarkTotal: 0,
    tagTotal: 0,
    noteTotal: 0,
    fileTotal: 0,
    usedSpace: 0,
    trashFileSize: 0,
  });
  const todayStats = ref({
    actionTotal: 0,
    todoPendingTotal: 0,
    unreadNotificationTotal: 0,
    inboxPendingTotal: 0,
  });
  const smartTodos = ref<TodoItem[]>([]);
  const generatedAt = ref('');
  const trendSummary = ref<any[]>([]);
  const fileTypeSummary = ref<any[]>([]);
  const commonBookmarkTable = ref<any[]>([]);
  const hotTagTable = ref<any[]>([]);
  const recentNoteTable = ref<any[]>([]);
  const recentFileTable = ref<any[]>([]);
  const projectEntryVisible = ref(false);
  const fileVisible = ref(false);
  const activeFile = ref<any>(null);

  const maxSpaceMb = computed(() => growth.value?.spaceMb || cloud.maxSpace || 1024);
  const storagePercent = computed(() => {
    if (!maxSpaceMb.value) return 0;
    return Math.min(100, Number(((cloud.usedSpace / maxSpaceMb.value) * 100).toFixed(1)));
  });

  const recentBookmarkTable = ref<any[]>([]);
  const restored = ref<{ notes: any[]; files: any[]; bookmarks: any[] }>({ notes: [], files: [], bookmarks: [] });
  const panel = ref<'tasks' | 'stats' | 'list' | null>(null);
  const statVisible = computed({ get: () => panel.value === 'stats', set: (v) => (panel.value = v ? 'stats' : null) });
  const listVisible = computed({ get: () => panel.value === 'list', set: (v) => (panel.value = v ? 'list' : null) });
  const dateLabel = computed(() =>
    new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric', weekday: 'short' }).format(
      generatedAt.value ? new Date(generatedAt.value) : new Date(),
    ),
  );
  const storageLabel = computed(() =>
    t('workbench.summary.cloudOverviewExtra', {
      used: formatStorageSize(cloud.usedSpace),
      total: formatStorageSize(maxSpaceMb.value),
      percent: storagePercent.value,
    }),
  );
  const summaryCards = computed(() => [
    {
      key: 'bookmark',
      label: t('workbench.summary.bookmarkTotal'),
      value: workbenchCounts.value.bookmarkTotal,
      icon: icon.resource.bookmark,
      to: '/home',
    },
    {
      key: 'note',
      label: t('workbench.summary.noteTotal'),
      value: workbenchCounts.value.noteTotal,
      icon: icon.resource.note,
      to: '/noteLibrary',
    },
    {
      key: 'file',
      label: t('workbench.chart.fileTotal'),
      value: workbenchCounts.value.fileTotal,
      icon: icon.resource.file,
      to: '/cloudSpace',
    },
    {
      key: 'tag',
      label: t('workbench.summary.tagTotal'),
      value: workbenchCounts.value.tagTotal,
      icon: icon.resource.tag,
      to: '/manage/tagMg',
    },
  ]);
  const importResult = ref<Receipt | null>(null);
  watch(dailyBriefOwnerKey, () => { importResult.value = null; });
  // 导入卡片在页面底部，结果在顶部，小屏上要滚回来才看得到。
  const importReceipt = ref<InstanceType<typeof InlineReceipt>>();
  watch(
    importResult,
    (receipt) => {
      if (receipt) importReceipt.value?.$el.scrollIntoView({ block: 'nearest' });
    },
    { flush: 'post' },
  );
  const allowPins = computed(() => Boolean(personalDeskOwner(user)));
  const starter = computed(() => allowPins.value && showStarter.value && !guideDismissed.value);
  function skipGuide() {
    guideDismissed.value = true;
    try {
      dismissDeskGuide(user);
    } catch {
      // 存储不可用时，至少在当前工作台隐藏。
    }
  }
  const organizeEntry = computed(() => ({ key: 'organize', value: organizer.attentionCount ?? inbox.pendingTotal }));
  const quickCreateActions = computed(
    () =>
      [
        { type: 'bookmark', label: t('workbench.actions.addBookmark.label'), icon: icon.resource.bookmark },
        { type: 'note', label: t('workbench.actions.addNote.label'), icon: icon.resource.note },
        { type: 'file', label: t('workbench.actions.uploadFile.label'), icon: icon.toolbox.upload },
        { type: 'todo', label: t('workbench.actions.addTodo.label'), icon: icon.todoWorkspace.checkSquare },
      ] as const,
  );
  const pinShelf = ref<HTMLElement>();
  const pinKeys = ref<string[]>([]);
  const opened = ref<{ key: string; at: number }[]>([]);
  const activeContinueTab = ref<ContinueTab>('updated');
  watch(projectEntryVisible, (visible) => {
    if (!visible && activeContinueTab.value === 'projects') activeContinueTab.value = 'updated';
  });
  const continueTabOptions = computed(() => [
    { key: 'opened', label: t('workbench.desk.opened') },
    { key: 'updated', label: t(props.mobile ? 'workbench.desk.shortUpdated' : 'workbench.desk.updated') },
    { key: 'bookmarks', label: t('workbench.desk.frequent') },
    ...(projectEntryVisible.value
      ? [{ key: 'projects', label: t(props.mobile ? 'workbench.desk.projects' : 'toolbox.project.myProjects') }]
      : []),
  ]);
  function itemFor(type: ContinueItemType, raw: any): ContinueItem {
    const stamp = raw.updateTime || raw.uploadTime || raw.savedAt;
    return {
      key: type + '-' + raw.id,
      type,
      raw,
      icon: icon.resource[type],
      title: raw.title || raw.fileName || raw.name || t('noteDetail.unnamedDoc'),
      description:
        raw.folderName ||
        (raw.tagCount ? t('workbench.meta.tagCount', { count: raw.tagCount }) : t('workbench.chart.' + type)),
      meta: stamp ? formatDateLabel(stamp) : t('workbench.meta.visitCount', { count: Number(raw.count || 0) }),
      timestamp: Date.parse(stamp) || 0,
    };
  }
  function itemsFor(type: ContinueItemType, rows: any[]) {
    return rows.filter((row) => row?.id).map((row) => itemFor(type, row));
  }
  const updated = computed(() =>
    [
      ...itemsFor('file', recentFileTable.value),
      ...itemsFor('note', recentNoteTable.value),
      ...itemsFor('bookmark', recentBookmarkTable.value),
    ].sort((a, b) => b.timestamp - a.timestamp),
  );
  const frequent = computed(() => itemsFor('bookmark', commonBookmarkTable.value));
  const deskMap = computed(
    () =>
      new Map(
        [
          ...itemsFor('file', restored.value.files),
          ...itemsFor('note', restored.value.notes),
          ...itemsFor('bookmark', restored.value.bookmarks),
          ...frequent.value,
          ...updated.value,
        ].map((item) => [item.key, item]),
      ),
  );
  const pins = computed(() => withNameHints(pinKeys.value.flatMap((key) => deskMap.value.get(key) || [])));
  const visibleTags = computed(() => withNameHints(
    hotTagTable.value.slice(0, props.mobile ? 2 : 5).map((raw) => ({ type: 'tag', title: raw.name, raw })),
  ));
  const historyItems = computed(() =>
    opened.value.flatMap(({ key, at }) => {
      const item = deskMap.value.get(key);
      return item ? [{ ...item, meta: formatDateLabel(at) }] : [];
    }),
  );
  const collection = computed(() => {
    if (activeContinueTab.value === 'opened') return withNameHints(historyItems.value);
    return withNameHints(activeContinueTab.value === 'bookmarks' ? frequent.value : updated.value);
  });
  const historyTitle = computed(() => {
    if (growthReadOnly.value) return t('workbench.desk.readOnlyHistory');
    return t(allowPins.value ? 'workbench.desk.historyTitle' : 'workbench.desk.guestHistory');
  });
  const historyHint = computed(() => {
    if (growthReadOnly.value) return '';
    return t(allowPins.value ? 'workbench.desk.noHistory' : 'workbench.desk.guestHistoryHint');
  });
  const canViewAll = computed(() =>
    activeContinueTab.value === 'projects' || activeContinueTab.value === 'bookmarks' || collection.value.length > 0,
  );
  const rowLimit = computed(() => (props.mobile ? 4 : 7));
  const activeContinueItems = computed(() => collection.value.slice(0, rowLimit.value));
  // 首屏还没有任何结果时，标题、页签和按钮照常显示，只给未到的内容预留位置。刷新时保留原内容。
  const firstLoad = computed(() => !generatedAt.value && loadingWorkbench.value);
  const listPending = computed(
    () =>
      !activeContinueItems.value.length &&
      (firstLoad.value || (activeContinueTab.value === 'bookmarks' && extraLoading.value.bookmarks)),
  );
  const listPhase = useLoadingPhase(() => listPending.value);
  const placeholderRows = computed(() => {
    const tab = activeContinueTab.value;
    const expected = tab === 'opened' ? opened.value.length : tab === 'updated' ? shape.value.rows : rowLimit.value;
    return Math.max(1, Math.min(expected, rowLimit.value));
  });
  const showTags = computed(() => (firstLoad.value ? shape.value.tags : hotTagTable.value.length > 0));
  watch(
    () =>
      generatedAt.value &&
      growth.value && {
        rows: updated.value.length,
        todos: smartTodos.value.length,
        tags: hotTagTable.value.length > 0,
        starter: showStarter.value,
        member: Boolean(growth.value.memberActive),
      },
    (next) => {
      if (next) saveDeskShape(user, next);
    },
  );
  function pinLabel(item: ContinueItem) {
    return t(pinKeys.value.includes(item.key) ? 'workbench.desk.unpin' : 'workbench.desk.pin') + ' · ' + item.title;
  }
  function togglePin(item: ContinueItem) {
    if (!allowPins.value) return;
    const keys = pins.value.map((pin) => pin.key);
    if (keys.includes(item.key)) pinKeys.value = keys.filter((key) => key !== item.key);
    else if (keys.length === 3) return message.info(t('workbench.desk.limit'));
    else {
      pinKeys.value = [...keys, item.key];
      void nextTick(() => {
        const shelf = pinShelf.value;
        if (shelf) shelf.scrollLeft = shelf.scrollWidth;
      });
    }
    try {
      saveDeskPins(user, pinKeys.value);
    } catch {
      message.warning(t('workbench.desk.localOnly'));
    }
  }
  function openActiveCollection() {
    if (activeContinueTab.value === 'projects') return router.push('/toolbox/research_workspace?entry=workbench');
    if (activeContinueTab.value === 'bookmarks') return router.push('/manage/bookmarkMg');
    panel.value = 'list';
  }
  function openStatsModule(path: string) {
    void closeCurrentMobileOverlayThen(
      () => (statVisible.value = false),
      () => router.push(path),
    );
  }
  function openTodaySummaryItem(key: string) {
    if (key === 'organize') void router.push({ path: '/organize' });
  }
  const lastUpdatedAt = computed(() => {
    if (!generatedAt.value) return '';
    const date = new Date(generatedAt.value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(date);
  });
  const refreshLabel = computed(() => {
    const action = t('workbench.desk.refresh');
    return lastUpdatedAt.value ? action + ' · ' + t('workbench.meta.lastUpdated', { time: lastUpdatedAt.value }) : action;
  });
  const trendChartData = computed(() => {
    const data: { date: string; type: string; value: number }[] = [];
    trendSummary.value.forEach((item) => {
      data.push({ date: item.date, type: t('workbench.chart.bookmark'), value: Number(item.bookmark || 0) });
      data.push({ date: item.date, type: t('workbench.chart.note'), value: Number(item.note || 0) });
      data.push({ date: item.date, type: t('workbench.chart.file'), value: Number(item.file || 0) });
    });
    return data;
  });

  const fileTypeChartData = computed(() =>
    fileTypeSummary.value.map((item) => ({
      type: t(CLOUD_FILE_CATEGORY_LABEL_KEY[item.category] || 'workbench.table.other'),
      value: Number(item.value || 0),
    })),
  );
  function displayCount(value: number) {
    return value > 99 ? '99+' : String(Number(value || 0));
  }

  function formatDateLabel(value: string | number | undefined) {
    if (!value) return '-';
    const date = new Date(typeof value === 'string' ? value.replace(' ', 'T') : value);
    if (Number.isNaN(date.getTime())) return String(value);
    const now = new Date();
    const sameDay = date.toDateString() === now.toDateString();
    const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    if (sameDay) return t('workbench.meta.todayAt', { time });
    return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${time}`;
  }

  function openGrowthTasks() {
    void router.push({ path: '/growth', hash: '#growth-tasks' });
  }

  function handleDailyQuestAction(key: string) {
    const target = resolveDailyQuestRoute(key, false);
    if (!target) {
      openGrowthTasks();
      return;
    }
    void router.push(target);
  }

  function openQuickCapture(type?: ActionCaptureType) {
    if (blockGuestWrite('workbench-quick-capture', t('inbox.guestPrompt'))) return;
    recordOperation(OPERATION_LOG_MAP.inbox.openCapture);
    if (type) {
      inbox.openQuickCapture(type);
      return;
    }
    // 空态入口保持中立：打开完整快捷创建器，不替用户擅自决定是书签、笔记、文件还是待办。
    inbox.openQuickCapture();
  }

  function openSample() {
    const note = recentNoteTable.value[0];
    if (note?.id) openContinueItem(itemFor('note', note));
    else void router.push('/noteLibrary');
  }

  function openContinueItem(item: ContinueItem) {
    panel.value = null;
    if (item.type === 'note') {
      recordOperation({ module: '工作台', operation: `查看近期笔记【${item.title}】` });
      router.push(
        item.raw?.id
          ? {
              path: `/noteLibrary/${item.raw.id}`,
              query: { from: router.currentRoute.value.fullPath },
            }
          : '/noteLibrary',
      );
      return;
    }
    if (item.type === 'file') {
      recordOperation({ module: '工作台', operation: `预览近期文件【${item.title}】` });
      if (props.mobile) {
        void router.push({ path: '/cloudSpace', query: { fileId: String(item.raw.id) } });
        return;
      }
      activeFile.value = item.raw;
      fileVisible.value = true;
      return;
    }
    recordOperation({ module: '工作台', operation: `打开高频书签【${item.title}】` });
    if (item.raw?.url) {
      openBookmarkUrl(item.raw.url, { resourceId: item.raw.id });
      return;
    }
    router.push('/home');
  }

  function handleHotTagClick(tag: any) {
    recordOperation({ module: '工作台', operation: `查看热门标签【${tag?.name || '未知标签'}】` });
    router.push(tag?.id ? `/tag/${tag.id}` : '/manage/tagMg');
  }

  /**
   * silent: 回到前台的静默补刷 —— 不进骨架屏、失败不弹错误条(保留屏上旧数据),
   * 并把失败抛给调用方，让 useForegroundRefresh 保留陈旧计时、下次唤醒再试。
   * 用户点刷新按钮走的仍是非静默路径：主动操作要有 loading 和失败反馈。
   */
  let restoreHistory = false;
  let workbenchRequestId = 0;
  let disposed = false;
  onBeforeUnmount(() => {
    disposed = true;
    workbenchRequestId++;
    extraRequest.stats++;
    extraRequest.bookmarks++;
  });

  function applyWorkbench(data: ApiResponse['data'], cached = false) {
    showStarter.value =
      data.showStarter ??
      data.emptyWorkspace ??
      (data.counts?.noteTotal === 0 && data.counts?.fileTotal === 0 && data.counts?.bookmarkTotal === 0);
    if (props.mobile && !cached) {
      inbox.todoOverdueTotal = Number(data.today?.overdueTotal || 0);
      inbox.todoDueTodayTotal = Number(data.today?.dueTodayTotal || 0);
      inbox.todoAttentionTotal = inbox.todoOverdueTotal + inbox.todoDueTodayTotal;
    }
    todayStats.value = {
      actionTotal: Number(data.today?.actionTotal || 0),
      todoPendingTotal: Number(data.today?.todoPendingTotal || 0),
      unreadNotificationTotal: Number(data.today?.unreadNotificationTotal || 0),
      inboxPendingTotal: Number(data.today?.inboxPendingTotal || 0),
    };
    smartTodos.value = Array.isArray(data.today?.smartTodos) ? data.today.smartTodos : [];

    if (!cached) {
      inbox.pendingTotal = todayStats.value.inboxPendingTotal;
      inbox.todoPendingTotal = todayStats.value.todoPendingTotal;
      inbox.actionTotal = todayStats.value.actionTotal;
    }
    generatedAt.value = String(data.generatedAt || new Date().toISOString());
    hotTagTable.value = Array.isArray(data.hotTags) ? data.hotTags : [];
    recentNoteTable.value = Array.isArray(data.recentNotes) ? data.recentNotes : [];
    recentBookmarkTable.value = Array.isArray(data.recentBookmarks) ? data.recentBookmarks : [];
    restored.value = data.desk || { notes: [], files: [], bookmarks: [] };
    recentFileTable.value = Array.isArray(data.recentFiles) ? data.recentFiles : [];
    // 仅首次恢复的本机记录全部失效时回退，主动查看空历史后刷新仍保留页签。
    if (!cached && restoreHistory && activeContinueTab.value === 'opened' && !historyItems.value.length) {
      activeContinueTab.value = 'updated';
    }
    if (!cached) restoreHistory = false;
  }

  async function fetchWorkbenchSummary(options: { silent?: boolean; entry?: boolean } = {}) {
    const requestId = ++workbenchRequestId;
    const owner = buildResourceReadScope(user);
    const isCurrent = () => requestId === workbenchRequestId && owner === buildResourceReadScope(user);
    const url = props.mobile ? '/api/workbench/today' : '/api/workbench/summary';
    const deskKeys = [...pinKeys.value, ...opened.value.map((item) => item.key)];
    const key = resourceEntryKey(user, url, locale.value, deskKeys);
    const cached = options.entry && deskEntry.peek(key);
    if (cached) applyWorkbench(cached, true);
    const silent = options.silent === true;
    loadingWorkbench.value = !cached && !silent;
    try {
      const data = await deskEntry.read(key, async () => {
        const res = await apiBasePost(url, { deskKeys }, { silent: silent || Boolean(cached) });
        if (res.status !== 200) {
          throw Object.assign(new Error(res.msg || t('common.requestFailedDescription')), { requestId: res.requestId });
        }
        return res.data || {};
      }, !options.entry);
      if (!isCurrent()) return;
      workbenchError.value = null;
      applyWorkbench(data);
    } catch (error: any) {
      if (!isCurrent()) return;
      if (silent) throw error;
      workbenchError.value = {
        message: error?.message || t('common.requestFailedDescription'),
        requestId: error?.requestId,
      };
    } finally {
      if (isCurrent()) loadingWorkbench.value = false;
    }
  }

  const extraRequest = { stats: 0, bookmarks: 0 };
  async function loadExtra(section: 'stats' | 'bookmarks') {
    const request = ++extraRequest[section];
    extraFailed.value[section] = false;
    extraLoading.value[section] = true;
    try {
      const res = await apiBasePost('/api/workbench/summary', { section }, { silent: true });
      if (request !== extraRequest[section]) return;
      if (res.status !== 200) throw new Error(res.msg || t('common.requestFailed'));
      const data = res.data || {};
      if (section === 'bookmarks') {
        commonBookmarkTable.value = Array.isArray(data.commonBookmarks) ? data.commonBookmarks : [];
        return;
      }
      workbenchCounts.value = {
        bookmarkTotal: Number(data.counts?.bookmarkTotal || 0),
        tagTotal: Number(data.counts?.tagTotal || 0),
        noteTotal: Number(data.counts?.noteTotal || 0),
        fileTotal: Number(data.counts?.fileTotal || 0),
        usedSpace: Number(data.counts?.usedSpace || 0),
        trashFileSize: Number(data.counts?.trashFileSize || 0),
      };
      user.bookmarkTotal = workbenchCounts.value.bookmarkTotal;
      user.tagTotal = workbenchCounts.value.tagTotal;
      user.noteTotal = workbenchCounts.value.noteTotal;
      cloud.usedSpace = workbenchCounts.value.usedSpace;
      cloud.trashSpace = workbenchCounts.value.trashFileSize;
      cloud.activeSpace = Math.max(0, workbenchCounts.value.usedSpace - workbenchCounts.value.trashFileSize);

      trendSummary.value = Array.isArray(data.trend) ? data.trend : [];
      fileTypeSummary.value = Array.isArray(data.fileTypeStats) ? data.fileTypeStats : [];
    } catch {
      if (request === extraRequest[section]) extraFailed.value[section] = true;
    } finally {
      if (request === extraRequest[section]) extraLoading.value[section] = false;
    }
  }
  watch(statVisible, (visible) => {
    if (visible) void loadExtra('stats');
  });
  watch(activeContinueTab, (tab) => {
    if (tab === 'bookmarks') void loadExtra('bookmarks');
  });
  const initRunning = ref(false);
  const initializedOwner = ref('');
  const pendingInitOwner = ref('');

  async function init(force = false) {
    const owner = buildResourceReadScope(user);
    if (initRunning.value) {
      pendingInitOwner.value = owner;
      return;
    }
    if (!force && initializedOwner.value === owner) return;
    initRunning.value = true;
    if (initializedOwner.value !== owner) {
      workbenchError.value = null;
      inbox.resetForOwner(user.id || 'visitor');
      // 与资源中心导航、整理页使用相同的计数归属，切页时可复用未完成的读取。
      organizer.resetForOwner(
        [user.id || 'visitor', user.role || '', user.adminContext?.subjectUserId || '', user.adminContext?.mode || ''].join('|'),
      );
    }
    try {
      await Promise.allSettled([
        fetchWorkbenchSummary({ entry: !force }),
        // 从别的页面存完再回来时，成长卡手里还是旧缓存。
        load(true),
        loadDashboard(force ? undefined : 'entry'),
        loadGrowthTasks(true),
        refreshDailyReview(),
        organizer.loadSummary({ silent: Boolean(organizer.summary), entry: !force }),
      ]);
      if (disposed || (pendingInitOwner.value && pendingInitOwner.value !== owner)) return;
      if (user.id && user.role !== 'visitor') {
        // 待处理数量以导航角标共用的计数接口为最终口径，避免工作台与快速添加显示不一致。
        await inbox.refreshCount();
      }
      initializedOwner.value = owner;
    } finally {
      initRunning.value = false;
      const pendingOwner = pendingInitOwner.value;
      pendingInitOwner.value = '';
      if (!disposed && pendingOwner && pendingOwner !== initializedOwner.value) void init();
    }
  }

  async function refreshWorkbench() {
    if (initRunning.value) return;
    await Promise.all([
      init(true),
      loadClaimable(),
      dailyBriefCardRef.value?.refresh(),
      activeContinueTab.value === 'bookmarks' && !extraLoading.value.bookmarks ? loadExtra('bookmarks') : undefined,
    ]);
  }

  // 保存返回时，经验和首次任务还在服务端另行发放。排在摘要之后取，才不会取到发放前的数值。
  function refreshAfterWrite(options?: { silent?: boolean }) {
    return Promise.allSettled([
      fetchWorkbenchSummary(options).finally(refreshProgress),
      dailyBriefCardRef.value?.refresh(),
    ]);
  }

  watch(
    () => inbox.captureRevision,
    () => {
      if (inbox.lastCapturedType !== 'todo') activeContinueTab.value = 'updated';
      void Promise.allSettled([refreshAfterWrite({ silent: true }), organizer.loadSummary({ silent: true })]);
    },
  );

  useDeskChanges(user, (desk) => {
    guideDismissed.value = Boolean(desk.guideDismissed);
    const previousKeys = new Set([...pinKeys.value, ...opened.value.map((entry) => entry.key)]);
    pinKeys.value = desk.pins;
    opened.value = desk.opened;
    // 已有资料可直接重排。其他标签页新打开、且不在当前摘要内的资料需要补取。
    const keys = [...desk.pins, ...desk.opened.map((entry) => entry.key)];
    if (keys.some((key) => !previousKeys.has(key) && !deskMap.value.has(key))) {
      void fetchWorkbenchSummary({ silent: true }).catch(() => {});
    }
  });

  watch(
    () => [dailyBriefOwnerKey.value, allowPins.value, buildResourceReadScope(user)],
    () => {
      panel.value = null;
      fileVisible.value = false;
      generatedAt.value = '';
      extraRequest.stats++;
      extraRequest.bookmarks++;
      extraLoading.value = { stats: false, bookmarks: false };
      extraFailed.value = { stats: false, bookmarks: false };
      shape.value = readDeskShape(user);
      showStarter.value = shape.value.starter;
      trendSummary.value = [];
      fileTypeSummary.value = [];
      recentFileTable.value = [];
      recentNoteTable.value = [];
      recentBookmarkTable.value = [];
      commonBookmarkTable.value = [];
      hotTagTable.value = [];
      smartTodos.value = [];
      restored.value = { notes: [], files: [], bookmarks: [] };
      const desk = readDesk(personalDeskOwner(user));
      guideDismissed.value = Boolean(desk.guideDismissed);
      pinKeys.value = desk.pins;
      opened.value = desk.opened;
      restoreHistory = opened.value.length > 0;
      activeContinueTab.value = restoreHistory ? 'opened' : 'updated';
      void init();
    },
    { immediate: true },
  );

  /*
   * 从后台切回前台时补一次数据。原来这里是 onActivated（本意是「回到工作台时重新取数」），
   * 但全站没有 keep-alive，路由切回来就是重新挂载，那件事已由上面 immediate 的 watch 走 init 完成；
   * 剩下真正会拿到陈旧数据的只有「页面一直在、人离开了」—— 工作台正是最容易被丢在标签页里开一天的页面，
   * 而它满屏都是绑「今天」的内容（逾期/今日待办、收集箱、每日任务、签到）。
   * 请求都走静默路径：不进骨架屏、失败保留旧数据，唯一的反馈是顶部那条全局细进度条。
   */
  useForegroundRefresh({
    refresh: async () => {
      await Promise.all([
        fetchWorkbenchSummary({ silent: true }),
        refreshProgress(),
        refreshDailyReview(),
        organizer.loadSummary({ silent: true }),
      ]);
      // 待整理明细仍以 /inbox/count 为准；整理中心角标由 organize store 的统一摘要维护。
      if (user.id && user.role !== 'visitor') await inbox.refreshCount();
    },
    // 首屏还没成功过、或 init 正在跑时不插队：前者没有旧数据可保，后者会重复打同一批请求。
    canRefresh: () => Boolean(initializedOwner.value) && !initRunning.value,
  });
  defineExpose({ initRunning, refreshWorkbench, activeContinueTab, summaryLoading });
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .workbenches-container {
    height: 100%;
    width: 100%;
    overflow: auto;
    padding: 0 var(--workspace-gutter) .ui-space(24px) [];
    box-sizing: border-box;
    background: linear-gradient(
      var(--background-color) 0,
      var(--desk-background) var(--ui-layout-200, 200px)
    );
  }
  .desk-shell {
    display: grid;
    gap: var(--desk-gap);
    grid-template-columns: minmax(0, 1fr);
  }
  .desk-header,
  .row,
  .links,
  .actions,
  .pin,
  .item,
  .tags {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }
  .desk-header {
    box-sizing: border-box;
    min-height: .ui-layout(72px) [];
    padding-block: .ui-space(14px) [];
    gap: .ui-space(8px) [] .ui-space(9px) [];
    flex-wrap: wrap;
  }
  h1,
  h2 {
    margin: 0;
    line-height: 1.4;
    color: var(--text-color);
  }
  h1 {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    font-size: .ui-font(26px) [];
    font-weight: 750;
    line-height: 1.2;
    letter-spacing: -0.025em;
  }
  h2 {
    font-size: .ui-font(16px) [];
  }
  .date {
    gap: .ui-space(6px) [];
    font-weight: 400;
    font-size: .ui-font(13px) [];
    padding-inline: 0;
  }
  .actions {
    margin-left: auto;
    flex-wrap: wrap;
  }
  .actions > button {
    font-size: .ui-font(13px) [];
    height: .ui-control(36px) [];
    padding-inline: .ui-space(15px) [];
    border-radius: 0.72em;
    font-weight: 600;
    background: var(--card-background);
    border: 1px solid var(--workspace-border);
    box-shadow: 0 0.15em 0.3em #1f214506;
  }
  @media (hover: hover) and (pointer: fine) {
    .actions > button:hover {
      color: var(--workspace-purple-text);
      border-color: var(--workspace-purple-text);
    }
  }
  .desk-body {
    display: grid;
    grid-template-columns: var(--desk-columns);
    grid-template-rows: auto 1fr;
    gap: var(--desk-gap);
    align-items: start;
  }
  .desk-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--desk-gap);
  }
  .workbench-brief.starter {
    grid-column: 1 / -1;
  }
  .workbench-brief.starter:not(:empty) ~ aside {
    grid-row: 2;
  }
  .workbench-brief:empty {
    display: none;
  }
  aside {
    --desk-pad: var(--ui-space-18, 18px);
    grid-column: 2;
    grid-row: 1/3;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--desk-gap);
  }
  .continue-panel {
    display: flex;
    flex-direction: column;
    gap: .ui-space(12px) [];
    min-width: 0;
    border: 1px solid var(--workspace-border);
    border-radius: var(--desk-radius);
    padding: .ui-space(18px) [] var(--desk-pad) .ui-space(10px) [];
    background: var(--card-background);
    box-shadow: var(--desk-shadow);
  }
  .row {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .links {
    flex-wrap: wrap;
    gap: .ui-space(10px) [];
  }
  .links > .b_btn {
    padding-inline: .ui-space(9px) [];
    font-size: .ui-font(12.5px) [];
    font-weight: 500;
    border-radius: .ui-space(8px) [];
    min-height: .ui-control(32px) [];
  }
  .links .secondary_btn {
    border-color: var(--workspace-border);
  }
  .links .text_btn {
    padding-inline: .ui-space(6px) [];
  }
  .links .secondary_btn :deep(.btn-icon) {
    color: var(--workspace-purple-text);
  }
  .links b {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    border-radius: 1em;
    font-size: .ui-font(12px) [];
    line-height: .ui-layout(18px) [];
    padding-inline: .ui-space(6px) [];
  }
  .pins {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-12, 12px);
  }
  .note {
    --tone: var(--resource-note-color, #00a884);
  }
  .file {
    --tone: var(--resource-file-color, #fa8500);
  }
  .bookmark {
    --tone: var(--primary-color);
  }
  .pin {
    gap: 0;
    align-items: stretch;
    overflow: hidden;
    border: 1px solid var(--surface-divider-color);
    border-color: color-mix(in srgb, var(--tone) 20%, var(--card-background));
    border-radius: 0.85em;
    background: linear-gradient(
      105deg,
      color-mix(in srgb, var(--tone) 6%, var(--card-background)),
      var(--card-background)
    );
  }
  .pin-main,
  .item-main {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    min-width: 0;
    text-align: left;
    color: var(--text-color);
    height: auto;
    padding: 0;
    gap: .ui-space(12px) [];
    font-size: .ui-font(14px) [];
  }
  .pin-main {
    min-height: .ui-layout(58px) [];
    padding: .ui-space(10px) [];
    gap: .ui-space(8px) [];
    font-size: .ui-font(13px) [];
  }
  .pin .unpin {
    width: .ui-control(40px) [];
    height: auto;
    flex: none;
  }
  .pin button:focus-visible {
    outline-offset: -3px;
  }
  .pin-copy {
    display: grid;
    min-width: 0;
  }
  .item-main strong,
  .item-main small,
  .tags button {
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  .resource-icon {
    display: grid;
    place-items: center;
    width: .ui-layout(34px) [];
    height: .ui-layout(34px) [];
    border-radius: 0.8em;
    flex: none;
    color: var(--tone);
    background: color-mix(in srgb, var(--tone) 10%, var(--card-background));
  }
  .pin .resource-icon {
    width: .ui-layout(18px) [];
    height: .ui-layout(18px) [];
    background: transparent;
  }
  .pin-main strong {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    white-space: normal;
    overflow: hidden;
    overflow-wrap: anywhere;
    font-weight: 550;
  }
  .name-hint {
    display: block;
    font-size: .ui-font(12px) [];
    font-weight: 400;
    color: var(--desc-color);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .item-main strong {
    min-width: 0;
    font-weight: 550;
  }
  .item:not(.placeholder) .item-main small {
    flex: none;
    max-width: 22%;
    padding-left: .ui-space(12px) [];
    border-left: 1px solid var(--workspace-border);
    line-height: 1.1;
  }
  .item-main time {
    flex: none;
    margin-left: auto;
    min-width: .ui-layout(88px) [];
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .item-main small,
  time,
  .tags,
  .pin-button,
  .pin .unpin {
    font-size: .ui-font(12px) [];
    font-weight: 400;
    color: var(--desc-color);
  }
  .pin-button[aria-pressed='true'],
  .pin-button:hover,
  .pin .unpin:hover,
  .pin-main:hover,
  .item-main:hover {
    color: var(--workspace-purple-text);
  }
  .tabs {
    padding-bottom: .ui-space(12px) [];
    border-bottom: 1px solid var(--workspace-divider);
  }
  .tabs :deep(.tab-container.is-pill .tab) {
    font-weight: 400;
    white-space: nowrap;
  }
  .tabs :deep(.tab:focus-visible) {
    outline-offset: -2px;
  }
  .tabs :deep(.tab-container.is-pill .tab.is-active) {
    font-weight: 600;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    border-color: color-mix(in srgb, var(--workspace-purple-text) 24%, transparent);
    box-shadow: none;
  }
  .tabs > .b_btn,
  .tags > .b_btn {
    min-height: .ui-control(32px) [];
  }
  .continue-panel > .list {
    margin-top: calc(-1 * var(--ui-space-12, 12px));
  }
  .item {
    border-bottom: 1px solid var(--workspace-divider);
  }
  .item:last-child {
    border-bottom: 0;
  }
  @media (hover: hover) and (pointer: fine) {
    .item:hover {
      background: var(--desk-soft);
    }
    .item:hover .resource-icon {
      background: var(--card-background);
      box-shadow: inset 0 0 0 1px var(--workspace-border);
    }
  }
  .item-main {
    min-height: .ui-layout(60px) [];
    padding-inline-start: .ui-space(4px) [];
  }
  .placeholder {
    strong {
      flex: 1;
    }
    small {
      width: 17%;
    }
    --tone: var(--desc-color);
    pointer-events: none;
    [role='status'],
    small,
    time {
      color: var(--desc-color);
    }
    strong .desk-bone {
      width: 34%;
    }
    &:nth-child(3n + 2) strong .desk-bone {
      width: 24%;
    }
    &:nth-child(3n) strong .desk-bone {
      width: 42%;
    }
    time .desk-bone {
      width: .ui-layout(72px) [];
    }
    .pin-copy {
      flex: 1;
      strong .desk-bone {
        width: 70%;
      }
    }
  }
  // 移动渲染基线下资料图标没有底块，占位只留图标大小。
  html.light-note-mobile-rendering .item.placeholder .resource-icon {
    transform: scale(0.6);
  }
  .tags > .desk-bone {
    width: .ui-layout(64px) [];
    height: .ui-layout(20px) [];
  }
  // 常用标签占用一行时收紧桌面资料行距，保留相同的资料数量。
  @media (min-width: 768px) {
    .with-tags .item-main {
      min-height: .ui-layout(52px) [];
    }
  }
  .list + .tags {
    margin-top: calc(-1 * var(--ui-space-12, 12px));
  }
  .tags {
    border-top: 1px solid var(--surface-divider-color);
    padding-top: .ui-space(10px) [];
    justify-content: flex-start;
    gap: .ui-space(8px) [];
  }
  .tags button:not(.all-tags) {
    display: block;
    background: var(--desk-soft);
    padding-inline: .ui-space(10px) [];
    border-radius: .ui-space(8px) [];
    color: var(--desc-color);
    max-width: calc(var(--ui-layout-100, 100px) * 1.6);
  }
  .tags button:hover {
    color: var(--primary-color);
  }
  .all-tags {
    margin-left: auto;
  }
  .drawer-body {
    display: grid;
    gap: var(--ui-space-16, 16px);
  }
  :global(.modal-view.is-mobile-fullscreen .modal-content.desk-stats-content) {
    padding: .ui-space(12px) [] .ui-space(12px) [] calc(var(--ui-space-16, 16px) + env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .summary-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: .ui-space(12px) [];
  }
  .summary-entry.b_btn {
    height: auto;
    min-width: 0;
    padding: .ui-space(14px) [] .ui-space(16px) [];
    gap: .ui-space(12px) [];
    border-radius: 12px;
    text-align: left;
    line-height: 1.3;
  }
  .summary-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: .ui-layout(40px) [];
    height: .ui-layout(40px) [];
    border-radius: 10px;
    color: var(--workspace-purple-stat);
    background: var(--workspace-purple-selected);
  }
  .summary-icon.note {
    color: var(--workspace-note-stat);
    background: var(--workspace-note-selected);
  }
  .summary-icon.file {
    color: var(--workspace-file-stat);
    background: var(--workspace-file-selected);
  }
  .summary-icon.tag {
    color: var(--workspace-tag-stat);
    background: var(--workspace-tag-selected);
  }
  .summary-copy {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: .ui-space(3px) [];
    font-size: .ui-font(13px) [];
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .summary-copy strong {
    font-size: .ui-font(22px) [];
    font-variant-numeric: tabular-nums;
    line-height: 1.15;
  }
  .summary-entry :deep(.btn-chevron) {
    color: var(--workspace-purple-text);
  }
  .summary-entry:focus-visible,
  .summary-entry:not(:disabled):active {
    background: var(--workspace-purple-selected);
  }
  @media (hover: hover) and (pointer: fine) {
    .summary-entry:not(:disabled):hover {
      background: var(--workspace-purple-selected);
    }
  }
  .storage-usage {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .ui-space(6px) [];
    margin-block: .ui-space(14px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
  }
  .storage-usage .b-progress {
    flex: 1;
    max-width: .ui-layout(140px) [];
    min-width: .ui-layout(40px) [];
  }
  .storage-usage span {
    color: var(--text-color);
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 900px) {
    .summary-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 560px) {
    .summary-grid {
      gap: .ui-space(8px) [];
    }
    .summary-entry.b_btn {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      padding: .ui-space(10px) [] .ui-space(8px) [];
      gap: .ui-space(6px) [] .ui-space(4px) [];
    }
    .summary-icon {
      width: .ui-layout(28px) [];
      height: .ui-layout(28px) [];
      border-radius: 8px;
    }
    .summary-copy span,
    .storage-usage {
      font-size: .ui-font(12px) [];
    }
    .summary-copy strong {
      font-size: .ui-font(18px) [];
    }
    .storage-usage .b-progress {
      flex-basis: 100%;
      max-width: none;
    }
  }
  .empty,
  .workbench-error {
    padding: var(--ui-space-32, 32px);
    text-align: center;
    color: var(--desc-color);
  }
  .workbench-error {
    display: grid;
    justify-items: center;
    gap: var(--ui-space-8, 8px);
    padding-block: var(--ui-space-16, 16px);
    overflow-wrap: anywhere;
    strong {
      color: var(--danger-color);
    }
  }
  @media (max-width: 1080px) {
    .workbenches-container {
      padding-bottom: .ui-space(19px) [];
    }
    .actions > button {
      padding-inline: .ui-space(10px) [];
    }
    aside {
      --desk-pad: var(--ui-space-14, 14px);
    }
    .item-main small {
      display: none;
    }
  }
  @media (max-width: 1199px) {
    .pins {
      display: flex;
      overflow-x: auto;
      scroll-snap-type: x proximity;
      overscroll-behavior-inline: contain;
      scrollbar-width: none;
      gap: .ui-space(8px) [];
    }
    .pin {
      flex: 0 0 clamp(var(--ui-layout-154, 154px), 44%, var(--ui-layout-210, 210px));
      scroll-snap-align: start;
    }
    .pin .unpin {
      width: .ui-control(44px) [];
      border-left: 1px solid var(--workspace-divider);
      border-radius: 0;
    }
    .pin-main {
      gap: .ui-space(5px) [];
      padding: .ui-space(7px) [];
      min-height: .ui-layout(54px) [];
      font-size: .ui-font(12px) [];
    }
    .item-main strong {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      white-space: normal;
      overflow-wrap: anywhere;
      text-wrap: balance;
      font-weight: 450;
    }
  }
  @media (min-width: 768px) and (max-width: 980px) {
    .tabs,
    .tabs :deep(.tab-container) {
      gap: .ui-space(2px) [];
    }
    .tabs :deep(.tab) {
      font-size: .ui-font(12px) [];
      padding-inline: .ui-space(4px) [];
    }
    .tabs > .b_btn {
      padding-inline: 0;
    }
  }
  @media (max-width: 900px) {
    .date {
      width: .ui-control(44px) [];
      height: .ui-control(44px) [];
      gap: 0;
    }
    .date-label,
    .date:not(.loading) :deep(.btn-icon),
    .date.loading .date-refresh {
      display: none;
    }
  }
  @media (max-width: 760px) {
    .desk-body {
      display: flex;
      flex-direction: column;
      align-items: stretch;
    }
    .actions {
      margin-left: 0;
    }
    .desk-header h1 {
      font-size: .ui-font(21px) [];
    }
  }

  .workbench-brief:empty + .desk-main {
    grid-row: 1 / 3;
  }
  .pin-copy {
    line-height: 1.45;
  }
  .pin-main.b_btn,
  .item-main.b_btn {
    width: 100%;
    line-height: 1.45;
  }
  .handset {
    height: auto;
    min-height: 100%;
    overflow: visible;
    padding: .ui-space(12px) [] .ui-space(12px) [] calc(var(--ui-space-18, 18px) + env(safe-area-inset-bottom));
    .desk-body {
      display: flex;
      flex-direction: column;
      align-items: stretch;
    }
    aside > .todos {
      order: -1;
    }
    .continue-panel {
      gap: .ui-space(10px) [];
      padding: .ui-space(12px) [] .ui-space(14px) [] .ui-space(10px) [];
    }
    .continue-panel > .list,
    .list + .tags {
      margin-top: calc(-1 * var(--ui-space-10, 10px));
    }
    .continue-panel .empty {
      padding-inline: .ui-space(8px) [];
      font-size: .ui-font(14px) [];
      text-wrap: balance;
    }
    .tags > span {
      display: none;
    }
    .item {
      min-height: .ui-layout(54px) [];
      gap: .ui-space(4px) [];
      margin-right: calc(-1 * var(--ui-space-8, 8px));
    }
    .item-main {
      min-height: .ui-layout(54px) [];
      padding-inline-start: 0;
      font-size: .ui-font(13px) [];
      gap: .ui-space(7px) [];
    }
    .item-main strong {
      font-weight: 400;
    }
    .item-main .resource-icon {
      width: .ui-layout(24px) [];
    }
    .item-main time {
      min-width: 0;
      font-size: .ui-font(11px) [];
    }
    .row {
      gap: .ui-space(4px) [];
    }
    .links {
      gap: .ui-space(4px) [];
    }
    .links > .b_btn {
      font-size: .ui-font(12px) [];
      padding-inline: .ui-space(6px) [];
      gap: .ui-space(4px) [];
    }
    .links > .text_btn {
      padding-inline: .ui-space(4px) [] 0;
    }
    .tags button:not(.all-tags) {
      font-weight: 400;
      padding-inline: .ui-space(7px) [];
    }
    .tags button:nth-child(n + 4):not(.all-tags) {
      display: none;
    }
    .item.placeholder strong .desk-bone {
      width: 72%;
    }
    .item.placeholder:nth-child(even) strong .desk-bone {
      width: 90%;
    }
    .tabs {
      flex-wrap: nowrap;
      padding-bottom: .ui-space(9px) [];
    }
    .tabs :deep(.tab) {
      font-size: .ui-font(12px) [];
      padding-inline: .ui-space(5px) [];
    }
    .tabs > .b_btn {
      flex: none;
      padding-inline: .ui-space(2px) [];
    }
    .tabs > :first-child {
      min-width: 0;
      overflow-x: auto;
    }
  }
  @media (max-width: 369px) {
    .handset .continue-panel {
      padding-inline: .ui-space(12px) [];
    }
    .handset .links :deep(.btn-icon) {
      display: none;
    }
    .handset .tabs :deep(.tab-container) {
      gap: .ui-space(1px) [];
    }
    .handset .tabs :deep(.tab) {
      min-width: .ui-control(32px) [];
      padding-inline: .ui-space(3px) [];
    }
    .handset .tags button {
      padding-inline: .ui-space(5px) [];
    }
  }
  @media (max-width: 359px) {
    .handset .item-main time {
      width: .ui-layout(38px) [];
      line-height: 1.4;
      white-space: normal;
    }
  }
</style>
