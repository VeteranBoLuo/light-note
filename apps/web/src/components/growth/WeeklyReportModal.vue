<template>
  <BModal
    v-model:visible="modalVisible"
    :title="title"
    width="var(--ui-layout-880, 880px)"
    height="min(90vh, var(--ui-layout-620, 620px))"
    modal-class="weekly-report-modal"
    content-class="weekly-report-content"
    :fullscreen-mobile="true"
    :esc-closable="!subView"
    :show-footer="showFooter"
    initial-focus=".modal-close"
  >
    <template v-if="isMobile && subView" #mobileHeader>
      <div class="wr-head is-mobile">
        <BButton
          class="wr-back"
          type="ghost"
          icon-only
          :disabled="archiving"
          :aria-label="t('growth.wrBack')"
          @click="back"
        >
          <SvgIcon :src="icon.arrow_left" size="22" aria-hidden="true" />
        </BButton>
        <span class="wr-head-title">{{ title }}</span>
        <span class="wr-date">{{ dateText }}</span>
      </div>
    </template>
    <template v-if="!isMobile" #title>
      <div class="wr-head">
        <BButton
          v-if="subView"
          class="wr-back"
          type="ghost"
          size="inline"
          icon-only
          :disabled="archiving"
          :aria-label="t('growth.wrBack')"
          @click="back"
        >
          <SvgIcon :src="icon.arrow_left" size="18" aria-hidden="true" />
        </BButton>
        <span class="wr-head-title">{{ title }}</span>
        <BTabs
          v-if="!subView"
          v-model:active-tab="activeTab"
          class="wr-tabs"
          variant="segment"
          :options="periodOptions"
        />
        <span class="wr-date">{{ dateText }}</span>
      </div>
    </template>

    <div ref="bodyRef" class="wr-body" :class="{ 'is-mobile': isMobile }">
      <div v-if="isMobile && !subView" class="wr-toolbar">
        <BTabs v-model:active-tab="activeTab" class="wr-tabs" variant="segment" :options="periodOptions" />
        <span class="wr-date">{{ dateText }}</span>
      </div>

      <div v-if="!shown" class="wr-state">
        <BLoading v-if="loading" delayed :loading="true" />
        <template v-else-if="loadFailed">
          <p>{{ t('growth.weeklyReportFailed') }}</p>
          <BButton type="secondary" @click="retry">{{ t('growth.wrRetry') }}</BButton>
        </template>
      </div>
      <template v-else>
        <div v-show="!subView" v-auto-scrollbar class="wr-scroll">
          <BLoading delayed :loading="loading" :content-inert="loading">
            <WeeklyReportInsights
              :report="shown"
              :read-only="isAdminContext"
              :last-week="lastWeek"
              @navigate="navigate"
              @show-last="showPeriod('last')"
            />
          </BLoading>
        </div>
        <WeeklyReportDraft
          v-if="view === 'draft'"
          v-model:text="draftText"
          :report="shown"
          :generated="generatedDraft"
          :generating="generating"
          :saving="archiving"
          @busy="requesting = $event"
          @generated="receiveDraft"
          @open="openSource"
        />
        <!-- 保存笔记也要用这张卡片，因此始终挂载，只在分享页显示。 -->
        <div v-show="view === 'share'" ref="shareRef" class="wr-share">
          <div class="wr-poster-stage" :style="stageStyle">
            <WeeklyReportPoster
              ref="posterRef"
              :report="shown"
              :display-name="displayName"
              :avatar-src="avatarSrc"
              :style="posterStyle"
            />
          </div>
        </div>
      </template>
    </div>

    <template #footer>
      <footer class="wr-footer" :class="{ 'is-mobile': isMobile }">
        <template v-if="view === 'draft' && generating">
          <p v-if="requesting" class="wr-note" role="status">{{ t('growth.wrDrafting', { sources: sourceLabel }) }}</p>
          <BButton class="wr-action is-end" type="secondary" @click="stopGenerating">
            {{ stopLabel }}
          </BButton>
        </template>

        <template v-else-if="view === 'draft'">
          <BButton
            v-if="canGenerate"
            class="wr-action wr-regenerate"
            :type="isMobile ? 'secondary' : 'text'"
            :disabled="archiving"
            @click="regenerate"
          >
            {{ t('aiSkills.regenerate') }}
          </BButton>
          <p v-if="saveError" class="wr-note is-error is-end" role="alert">{{ saveError }}</p>
          <p v-else class="wr-note is-end">{{ t('growth.wrSaveOnce') }}</p>
          <BButton
            class="wr-action"
            type="primary"
            :leading-icon="icon.resource.note"
            :loading="archiving"
            :disabled="!hasDraft"
            @click="saveDraft"
          >
            {{ t('growth.wrArchiveNote') }}
          </BButton>
        </template>

        <template v-else-if="view === 'share'">
          <p class="wr-note">{{ t('growth.wrSaveTip') }}</p>
          <BButton
            class="wr-action is-end"
            type="secondary"
            :leading-icon="icon.cloudSpace.download"
            :loading="exporting"
            :disabled="exportDisabled || (posterActionBusy && !exporting)"
            @click="downloadPoster"
          >
            {{ t(isMobile ? 'growth.wrExportShort' : 'growth.wrExport') }}
          </BButton>
          <BButton
            class="wr-action is-lead"
            type="primary"
            :leading-icon="icon.cloudSpace.share"
            :loading="sharing"
            :disabled="exportDisabled || (posterActionBusy && !sharing)"
            @click="sharePoster"
          >
            {{ t('growth.wrShare') }}
          </BButton>
        </template>

        <template v-else>
          <p v-if="overviewNote" class="wr-note" role="status">
            <SvgIcon v-if="overviewState === 'saved'" :src="icon.message.success" size="16" aria-hidden="true" />
            {{ overviewNote }}
          </p>
          <BButton
            v-if="!shown?.blank"
            class="wr-action wr-open-share is-end"
            type="secondary"
            :leading-icon="isMobile ? undefined : icon.cloudSpace.share"
            :disabled="exportDisabled"
            @click="open('share')"
          >
            {{ t('growth.wrShareCard') }}
          </BButton>
          <BButton
            v-if="primaryAction"
            class="wr-action wr-open-draft is-lead"
            :class="{ 'is-end': shown?.blank }"
            type="primary"
            :leading-icon="primaryAction.icon"
            :disabled="loading || posterActionBusy"
            @click="primaryAction.run"
          >
            {{ primaryAction.label }}
          </BButton>
        </template>
      </footer>
    </template>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowReactive, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter, type RouteLocationRaw } from 'vue-router';
  import { useAiSkillAvailability } from '@/composables/useAiSkillAvailability';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { usePosterExport } from '@/composables/usePosterExport';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { useWeeklyReportDraft } from '@/composables/useWeeklyReportDraft';
  import { useUserStore } from '@/store';
  import { archiveWeeklyReport, getWeeklyReport } from '@/api/growthApi';
  import {
    closeCurrentMobileOverlayThen,
    registerMobileOverlayHistory,
    releaseMobileOverlayHistory,
    requestMobileOverlayHistoryClose,
    type MobileOverlayHistoryHandle,
  } from '@/utils/mobileOverlayHistory';
  import { resolveResourceRoute } from '@/utils/resourceNavigation';
  import {
    normalizeWeeklyReport,
    weeklyReportDraftSources,
    weeklyReportSourceLabel,
    type NormalizedWeeklyReport,
    type WeeklyReportData,
    type WeeklyReportEntry,
    type WeeklyReportGenerated,
    type WeeklyReportPeriodKind,
  } from '@/utils/weeklyReport';
  import WeeklyReportDraft from './WeeklyReportDraft.vue';
  import WeeklyReportInsights from './WeeklyReportInsights.vue';
  import WeeklyReportPoster from './WeeklyReportPoster.vue';

  const POSTER_WIDTH = 400;
  const POSTER_HEIGHT = 640;
  const EXPORT_SCALE = 3;

  const props = withDefaults(
    defineProps<{
      visible: boolean;
      /** 从成长中心打开时默认本周。 */
      initialPeriod?: WeeklyReportPeriodKind;
      /** 周报通知里的快照：仍是上周时换成实时数据，更早的周以快照原样展示。 */
      snapshot?: WeeklyReportData | null;
    }>(),
    { initialPeriod: 'current', snapshot: null },
  );
  const emit = defineEmits<{ 'update:visible': [value: boolean] }>();
  const { t, locale } = useI18n();
  const router = useRouter();
  const user = useUserStore();
  const isMobile = useMobileLayout();
  const { density } = useUiDensity();

  const modalVisible = computed({
    get: () => props.visible,
    set: (value: boolean) => emit('update:visible', value),
  });
  const isAdminContext = computed(() => Boolean(user.adminContext));
  const reportOwnerKey = computed(() =>
    JSON.stringify([user.id, user.adminContext?.id, user.adminContext?.subjectUserId, user.adminContext?.mode]),
  );
  const displayName = computed(
    () => user.adminContext?.subjectAlias || user.alias || user.userName || t('growth.wrUserFallback'),
  );
  const avatarSrc = computed(() =>
    user.adminContext ? icon.navigation.user : user.headPicture || icon.navigation.user,
  );

  const view = ref<'overview' | 'draft' | 'share'>('overview');
  const subView = computed(() => view.value !== 'overview');

  /* ---------- 周期与数据 ---------- */
  type ViewKey = WeeklyReportPeriodKind | 'history';
  const activeKey = ref<ViewKey>('current');
  const shownKey = ref<ViewKey>('current');
  const shown = shallowRef<NormalizedWeeklyReport | null>(null);
  const loading = ref(false);
  const loadFailed = ref(false);
  const cache = shallowReactive(new Map<WeeklyReportPeriodKind, NormalizedWeeklyReport>());
  const lastWeek = computed(() => (cache.get('last')?.total ? cache.get('last') : null));
  let generation = 0;

  const periodOptions = computed(() => [
    { key: 'current', label: t('growth.wrPeriodCurrent') },
    { key: 'last', label: t('growth.wrPeriodLast') },
  ]);
  const activeTab = computed({
    get: () => (activeKey.value === 'history' ? '' : activeKey.value),
    set: (value: string) => {
      if (posterActionBusy.value || archiving.value) return;
      if (value === 'current' || value === 'last') void showPeriod(value);
    },
  });

  async function fetchReport(period: WeeklyReportPeriodKind) {
    const res = await getWeeklyReport(period);
    const report = res?.status === 200 ? normalizeWeeklyReport(res.data as WeeklyReportData) : null;
    if (!report) throw new Error('weekly_report_unavailable');
    return report;
  }

  async function showPeriod(period: WeeklyReportPeriodKind, { force = false } = {}) {
    activeKey.value = period;
    const cached = cache.get(period);
    if (cached && !force) {
      generation++;
      loading.value = false;
      loadFailed.value = false;
      shown.value = cached;
      shownKey.value = period;
      return;
    }
    const token = ++generation;
    loading.value = true;
    loadFailed.value = false;
    try {
      const report = await fetchReport(period);
      if (token !== generation) return;
      cache.set(period, report);
      shown.value = report;
      shownKey.value = period;
      if (period === 'current' && !report.total) void loadLastWeek(token);
    } catch (error) {
      if (token !== generation) return;
      console.error('获取周报失败:', error);
      loadFailed.value = true;
      if (shown.value) {
        // 切换失败保留原内容，页签回到正在展示的周期。
        activeKey.value = shownKey.value;
        message.error(t('growth.weeklyReportFailed'));
      }
    } finally {
      if (token === generation) loading.value = false;
    }
  }

  /** 本周还没有记录时取上周数量，空状态据此给出回看入口；失败不影响当前页。 */
  async function loadLastWeek(token: number) {
    if (cache.has('last')) return;
    try {
      const report = await fetchReport('last');
      if (token === generation) cache.set('last', report);
    } catch (error) {
      console.warn('获取上周周报失败:', error);
    }
  }

  /** 通知快照先原样展示；若仍是上周，静默换成带条目的实时数据。 */
  async function adoptSnapshot(snapshot: NormalizedWeeklyReport) {
    const token = ++generation;
    try {
      const live = await fetchReport('last');
      if (token !== generation) return;
      cache.set('last', live);
      if (live.start && live.start === snapshot.start) {
        shown.value = live;
        shownKey.value = 'last';
        activeKey.value = 'last';
      }
    } catch (error) {
      console.warn('刷新周报快照失败:', error);
    }
  }

  function retry() {
    void showPeriod(activeKey.value === 'history' ? 'last' : activeKey.value, { force: true });
  }

  let snapshotOwnerKey = reportOwnerKey.value;
  watch(
    [() => props.visible, reportOwnerKey, () => props.snapshot],
    ([visible, owner, sourceSnapshot], previous) => {
      if (sourceSnapshot !== previous?.[2]) snapshotOwnerKey = owner;
      generation++;
      cache.clear();
      loading.value = false;
      loadFailed.value = false;
      shown.value = null;
      if (!visible) return;
      // 快照归属只随新快照更新；浮层关闭期间切换账号也不能在重开时复用旧内容。
      const snapshot = owner === snapshotOwnerKey ? normalizeWeeklyReport(sourceSnapshot) : null;
      if (snapshot) {
        // 快照可能来自几周前；实时接口确认属于上周后再使用“上周”的文案。
        shown.value = { ...snapshot, kind: null, inProgress: false };
        shownKey.value = 'history';
        activeKey.value = 'history';
        void adoptSnapshot(snapshot);
      } else {
        shown.value = null;
        void showPeriod(props.initialPeriod);
      }
    },
    { immediate: true },
  );

  function formatDay(value: string | null) {
    if (!value) return '--';
    return new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
      Date.parse(`${value}T00:00:00Z`),
    );
  }
  const periodRange = computed(() => {
    const report = shown.value;
    if (!report) return '';
    if (report.inProgress) {
      return report.elapsedDays > 1
        ? `${formatDay(report.start)} – ${formatDay(report.dataEnd)}`
        : formatDay(report.start);
    }
    return `${formatDay(report.start)} – ${formatDay(report.end)}`;
  });
  const dateText = computed(() =>
    shown.value && shownKey.value === 'history'
      ? `${periodRange.value} · ${t('growth.wrPeriodHistory')}`
      : periodRange.value,
  );

  /* ---------- 周报卡预览缩放 ---------- */
  const bodyRef = ref<HTMLElement | null>(null);
  const shareRef = ref<HTMLElement | null>(null);
  const posterRef = ref<InstanceType<typeof WeeklyReportPoster> | null>(null);
  const posterScale = ref(1);
  const stageStyle = computed(() => ({
    width: `${POSTER_WIDTH * posterScale.value}px`,
    height: `${POSTER_HEIGHT * posterScale.value}px`,
  }));
  const posterStyle = computed(() => ({ transform: `scale(${posterScale.value})`, transformOrigin: 'top left' }));

  function updatePosterScale() {
    const stage = shareRef.value;
    // 不在分享页时没有尺寸，保留上次比例。
    if (!stage?.clientWidth) return;
    const style = window.getComputedStyle(stage);
    const width = stage.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    const height = stage.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0);
    const scale = Math.min(isMobile.value ? 0.8 : 1, width / POSTER_WIDTH, height / POSTER_HEIGHT);
    // 横屏等极矮视口不再继续缩小，由分享区滚动。
    posterScale.value = Number.isFinite(scale) ? Math.max(0.45, scale) : 1;
  }

  let resizeObserver: ResizeObserver | null = null;
  watch(shareRef, (stage) => {
    resizeObserver?.disconnect();
    resizeObserver = null;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    resizeObserver = new ResizeObserver(() => updatePosterScale());
    resizeObserver.observe(stage);
  });
  // ResizeObserver 在部分 WebView 中不保证触发；进入分享页、数据替换和窗口变化时再算一次。
  watch([view, shown, isMobile, density], () => void nextTick(updatePosterScale));
  onMounted(() => window.addEventListener('resize', updatePosterScale, { passive: true }));
  onBeforeUnmount(() => {
    generation++;
    archiveGeneration++;
    resizeObserver?.disconnect();
    window.removeEventListener('resize', updatePosterScale);
    document.removeEventListener('keydown', handleSubViewEscape);
    releaseMobileOverlayHistory(subViewHistory);
  });

  /* ---------- 导航：先关闭弹框并等待移动端 history 出栈 ---------- */
  function navigate(target: RouteLocationRaw) {
    void closeCurrentMobileOverlayThen(
      () => {
        modalVisible.value = false;
      },
      () => router.push(target).catch(() => {}),
    );
  }

  /* ---------- 概览、写作、分享三个页面 ---------- */
  const title = computed(() => {
    if (view.value === 'draft') return t('growth.wrDraft');
    return t(view.value === 'share' ? 'growth.wrShareCard' : 'growth.weeklyReportTitle');
  });

  // 写作和分享是弹窗内的下一层：返回键、Esc 和系统返回都先回到概览，不直接关掉弹窗。
  let subViewHistory: MobileOverlayHistoryHandle | null = null;
  function leaveSubView() {
    generating.value = false;
    view.value = 'overview';
  }
  function back() {
    if (archiving.value) return;
    if (subViewHistory && requestMobileOverlayHistoryClose(subViewHistory)) return;
    leaveSubView();
  }
  function modalElement() {
    return bodyRef.value?.closest<HTMLElement>('.modal-view') ?? null;
  }
  function handleSubViewEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat) return;
    // 确认框等上层浮层不在弹窗内，它们的 Esc 由自己处理。
    if (!modalElement()?.contains(event.target as Node)) return;
    event.preventDefault();
    back();
  }
  watch([subView, isMobile], ([opened, mobile]) => {
    document.removeEventListener('keydown', handleSubViewEscape);
    if (opened) document.addEventListener('keydown', handleSubViewEscape);
    if (opened && mobile) {
      subViewHistory ??= registerMobileOverlayHistory(() => {
        subViewHistory = null;
        leaveSubView();
      });
    } else if (subViewHistory) {
      releaseMobileOverlayHistory(subViewHistory);
      subViewHistory = null;
    }
  });

  /* ---------- 周报正文 ---------- */
  const { available: aiAvailable } = useAiSkillAvailability('routine.weekly_report');
  const generating = ref(false);
  const requesting = ref(false);
  // 切换页面会移除刚才点击的按钮，把焦点交给新页面，键盘和读屏用户不会掉出弹窗。
  watch([view, generating], ([next], [previous]) => {
    void nextTick(() => {
      const modal = modalElement();
      if (!modalVisible.value || !modal || modal.contains(document.activeElement)) return;
      const target = next === 'overview' ? modal.querySelector<HTMLElement>(`.wr-open-${previous}`) : null;
      (target ?? modal.querySelector<HTMLElement>(next === 'overview' ? '.wr-open-share' : '.wr-back'))?.focus({
        preventScroll: true,
      });
    });
  });
  const archiving = ref(false);
  const saveError = ref('');
  const writable = computed(() => Boolean(shown.value) && !isAdminContext.value && shownKey.value !== 'history');
  const {
    text: draftText,
    generated: generatedDraft,
    hasDraft,
    edited: draftEdited,
    replace: replaceDraft,
    discard: discardDraft,
  } = useWeeklyReportDraft(() => (writable.value && shown.value?.start ? `${user.id}|${shown.value.start}` : ''));
  // 已经有周报笔记的周不再保留草稿，之后都在笔记里修改。
  watch(
    () => shown.value?.archive,
    (archive) => {
      if (archive) discardDraft();
    },
  );

  const sources = computed(() =>
    shown.value ? weeklyReportDraftSources(shown.value) : { notes: [], todos: [], others: [] },
  );
  const sourceLabel = computed(() => weeklyReportSourceLabel(sources.value, t, locale.value));
  // 分享卡可只含签到或经验；写周报需要具体的笔记、待办或资料，内容是否够用由服务端复核。
  const hasSources = computed(() => Object.values(sources.value).some((items) => items.length));
  const canGenerate = computed(() => writable.value && aiAvailable.value && hasSources.value);

  const overviewState = computed(() => {
    if (!writable.value) return 'readOnly';
    if (shown.value?.archive) return shown.value.archive.trashed ? 'trashed' : 'saved';
    if (hasDraft.value) return 'resume';
    if (!aiAvailable.value) return 'readOnly';
    return hasSources.value ? 'write' : 'needsMaterial';
  });
  const overviewNote = computed(() => {
    switch (overviewState.value) {
      case 'saved':
        return t('growth.wrSavedNote');
      case 'trashed':
        return t('growth.wrTrashed');
      case 'resume':
        return t('growth.wrResumeNote');
      case 'needsMaterial':
        return t(shown.value?.inProgress ? 'growth.wrNeedsMaterial' : 'growth.wrNeedsMaterialPast');
      case 'write':
        return isMobile.value ? '' : t('growth.wrDraftSources', { sources: sourceLabel.value });
      default:
        return '';
    }
  });
  const primaryAction = computed(() => {
    switch (overviewState.value) {
      case 'saved':
        return {
          label: t('growth.wrViewNote'),
          icon: icon.resource.note,
          run: () => navigate({ path: '/noteLibrary', query: { preview: shown.value!.archive!.noteId } }),
        };
      case 'trashed':
        return { label: t('growth.wrOpenTrash'), icon: icon.resource.note, run: () => navigate('/trash') };
      case 'resume':
        return { label: t('growth.wrResume'), icon: icon.resource.note, run: () => open('draft') };
      case 'write':
        return { label: t('growth.wrAnalyze'), icon: icon.common.magicWand, run: () => open('draft') };
      default:
        return null;
    }
  });
  // 只改了旧笔记的一周没有新增数量，仍然可以写周报。
  const showFooter = computed(
    () => Boolean(shown.value) && (!shown.value!.blank || Boolean(shown.value!.archive) || hasSources.value),
  );

  let archiveGeneration = 0;
  watch(
    [modalVisible, reportOwnerKey, () => shown.value?.start],
    () => {
      archiveGeneration++;
      view.value = 'overview';
      generating.value = false;
      archiving.value = false;
      saveError.value = '';
    },
    { flush: 'sync' },
  );

  function open(next: 'draft' | 'share') {
    if (loading.value || posterActionBusy.value) return;
    saveError.value = '';
    if (next === 'draft' && !hasDraft.value) startGenerating();
    view.value = next;
  }

  function startGenerating() {
    generating.value = true;
    requesting.value = true;
  }

  function regenerate() {
    if (!draftEdited.value) return startGenerating();
    Alert.alert({
      title: t('growth.wrRegenerateTitle'),
      content: t('growth.wrRegenerateContent'),
      okText: t('aiSkills.regenerate'),
      cancelText: t('common.cancel'),
      // 确认框先接管 Esc，避免连带退出写作页。
      keyboard: true,
      onOk: () => {
        if (view.value === 'draft' && !archiving.value) startGenerating();
      },
    });
  }

  const stopLabel = computed(() => {
    if (requesting.value) return t('aiSkills.stopGenerating');
    return t(hasDraft.value ? 'growth.wrBackToDraft' : 'growth.wrBack');
  });
  /** 新内容写完之前旧草稿一直保留，停止或失败都能回到原来的正文。 */
  function stopGenerating() {
    if (hasDraft.value) generating.value = false;
    else back();
  }

  function receiveDraft(draft: WeeklyReportGenerated) {
    replaceDraft(draft);
    generating.value = false;
  }

  function openSource(item: WeeklyReportEntry) {
    const target = resolveResourceRoute(item);
    if (!target) return;
    if (!isMobile.value) {
      window.open(router.resolve(target).href, '_blank', 'noopener,noreferrer');
      return;
    }
    // 手机在当前页打开。先收回写作这一层，再走弹窗的关闭与跳转；草稿仍在，回来可以继续写。
    void closeCurrentMobileOverlayThen(leaveSubView, () => navigate(target));
  }

  async function saveDraft() {
    const report = shown.value;
    const period = shownKey.value;
    if (archiving.value || !report?.start || !report.dataEnd || period === 'history' || !hasDraft.value) return;
    const token = ++archiveGeneration;
    const fields = {
      period,
      start: report.start,
      dataEnd: report.dataEnd,
      draft: draftText.value,
      locale: locale.value,
    };
    archiving.value = true;
    saveError.value = '';
    try {
      const card = await posterFile();
      if (token !== archiveGeneration) return;
      const response = await archiveWeeklyReport(card, fields);
      if (token !== archiveGeneration) return;
      if (response.status !== 200 || !response.data?.noteId)
        throw new Error(response.msg || t('growth.wrArchiveFailed'));
      const saved = { ...report, archive: { noteId: String(response.data.noteId), trashed: false } };
      cache.set(period, saved);
      shown.value = saved;
      view.value = 'overview';
    } catch (cause) {
      if (token !== archiveGeneration) return;
      saveError.value = cause instanceof Error ? cause.message : t('growth.wrArchiveFailed');
      // 手机系统返回可能已离开写作页，此时底栏看不到错误。
      if (view.value !== 'draft') message.error(saveError.value);
    } finally {
      if (token === archiveGeneration) archiving.value = false;
    }
  }

  /* ---------- 导出、分享与保存 ---------- */
  const exportDisabled = computed(() => !shown.value || shown.value.blank || loading.value);
  const {
    exporting,
    sharing,
    posterFile,
    busy: posterActionBusy,
    downloadPoster,
    sharePoster,
  } = usePosterExport({
    posterRoot: () => posterRef.value?.root,
    width: POSTER_WIDTH,
    height: POSTER_HEIGHT,
    background: '#0d1022',
    scale: EXPORT_SCALE,
    filename: () => `${t('growth.wrFileName')}-${shown.value?.start || 'weekly'}.png`,
    shareTitle: () => t('growth.weeklyReportTitle'),
    cloudFolder: '周报',
    ownerKey: () => reportOwnerKey.value,
    canExport: () => !exportDisabled.value,
    canSaveToCloud: () => !isAdminContext.value,
    text: {
      exportSuccess: () => t('growth.wrExportSuccess'),
      exportFailed: () => t('growth.wrExportFailed'),
      shareFallback: () => t('growth.wrShareFallback'),
      shareFailed: () => t('growth.wrShareFailed'),
      cloudSuccess: () => t('growth.wrCloudSaveSuccess'),
      cloudFailed: () => t('growth.wrCloudSaveFailed'),
    },
    log: {
      module: '成长',
      download: '导出成长周报图片成功',
      share: '分享成长周报图片成功',
      cloud: '保存成长周报到云空间成功',
    },
  });
</script>

<style lang="less">
  /* BModal 外壳上的类名不在本组件作用域内。这里只接管标题栏留白和内容区布局，滚动交给各页面自己的容器。 */
  .modal-view.weekly-report-modal {
    overflow: hidden;
  }
  .modal-view.weekly-report-modal .modal-header {
    gap: var(--ui-space-14, 14px);
    min-height: var(--ui-layout-58, 58px);
    box-sizing: border-box;
    padding: var(--ui-space-10, 10px) var(--ui-space-16, 16px) var(--ui-space-10, 10px) var(--ui-space-24, 24px);
    border-bottom-color: var(--surface-divider-color);
  }
  .modal-view.weekly-report-modal .modal-title {
    flex: 1;
    min-width: 0;
  }
  .modal-view.weekly-report-modal .weekly-report-content {
    display: flex;
    flex-direction: column;
    padding: 0;
    overflow: hidden;
  }
  .modal-view.weekly-report-modal.is-mobile-fullscreen .modal-header {
    /* ui-density-fixed: 移动端固定标准密度 */
    min-height: 54px;
    /* ui-density-fixed: 移动端固定标准密度 */
    padding: 0 8px 0 16px;
    border-bottom: 0;
  }
  .modal-view.weekly-report-modal.is-mobile-fullscreen .modal-title {
    /* ui-density-fixed: 移动端固定标准密度 */
    font-size: 18px;
    // 移动渲染基线会把 600 降为常规字重，标题用 700 保留层级。
    font-weight: 700;
  }
  .modal-view.weekly-report-modal.has-mobile-header-slot .modal-header {
    padding: 0;
    border-bottom: 1px solid var(--surface-divider-color);
  }
</style>

<style scoped lang="less">
  .wr-head {
    display: flex;
    align-items: center;
    gap: var(--ui-space-14, 14px);
    min-width: 0;
  }
  .wr-head-title {
    flex: none;
    color: var(--text-color);
  }
  .wr-back.b_btn {
    margin: 0 calc(var(--ui-space-8, 8px) * -1) 0 calc(var(--ui-space-10, 10px) * -1);
  }
  .wr-date {
    min-width: 0;
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .wr-head.is-mobile {
    width: 100%;
    /* ui-density-fixed: 移动端固定标准密度 */
    gap: 2px;
    /* ui-density-fixed: 移动端固定标准密度 */
    padding: 0 16px 0 4px;
  }
  .wr-head.is-mobile .wr-back.b_btn {
    /* ui-density-fixed: 移动端返回按钮固定触控尺寸 */
    height: 44px;
    margin: 0;
  }
  .wr-head.is-mobile .wr-head-title {
    /* ui-density-fixed: 移动端固定标准密度 */
    font-size: 18px;
    font-weight: 700;
  }
  .wr-head.is-mobile .wr-date {
    margin-left: auto;
  }

  // 只有两个选项，用浅底凹槽加白色滑块；选中项同时换文字色，不只靠阴影区分。
  .wr-tabs.tab-container.is-segment {
    flex: none;
    gap: var(--ui-space-2, 2px);
    padding: var(--ui-space-3, 3px);
    border: 0;
    border-radius: 10px;
    background: var(--surface-panel-bg);
  }
  .wr-tabs.is-segment :deep(.tab) {
    min-height: var(--ui-control-28, 28px);
    border-right: 0;
    border-radius: 7px;
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    line-height: var(--ui-control-28, 28px);
  }
  .wr-tabs.is-segment :deep(.tab.is-active) {
    color: var(--workspace-purple-text);
    background: var(--card-background);
    box-shadow: 0 1px 3px rgba(40, 44, 90, 0.12);
  }
  .is-mobile .wr-tabs.is-segment :deep(.tab) {
    /* ui-density-fixed: 移动端固定标准密度 */
    min-height: 34px;
    /* ui-density-fixed: 移动端固定标准密度 */
    padding: 0 18px;
    /* ui-density-fixed: 移动端固定标准密度 */
    font-size: 14px;
    /* ui-density-fixed: 移动端固定标准密度 */
    line-height: 34px;
  }
  .wr-tabs :deep(.tab:focus-visible) {
    outline: 2px solid var(--focus-ring-color);
    outline-offset: -2px;
  }

  .wr-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
  .wr-body.is-mobile {
    background: var(--surface-panel-bg);
  }
  .wr-toolbar {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    /* ui-density-fixed: 移动端固定标准密度 */
    gap: 8px 12px;
    /* ui-density-fixed: 移动端固定标准密度 */
    padding: 0 16px 12px;
    border-bottom: 1px solid var(--surface-divider-color);
    background: var(--background-color);
  }

  .wr-state {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-12, 12px);
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
  }
  .wr-state p {
    margin: 0;
  }

  .wr-scroll {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    padding: var(--ui-space-20, 20px) var(--ui-space-24, 24px) var(--ui-space-12, 12px);
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
  }
  .is-mobile .wr-scroll {
    /* ui-density-fixed: 移动端固定标准密度 */
    padding: 12px 14px 16px;
    touch-action: pan-y;
  }
  // 空状态需要在剩余高度里居中，让加载容器跟随滚动区撑开。
  .wr-scroll > :deep(.loader-container),
  .wr-scroll > :deep(.loader-container > .b-loading-content) {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    height: auto;
    min-width: 0;
  }

  .wr-share {
    display: flex;
    flex: 1;
    min-height: 0;
    padding: var(--ui-space-20, 20px);
    background: var(--surface-panel-bg);
    overflow: auto;
  }
  .wr-poster-stage {
    position: relative;
    flex: none;
    margin: auto;
    overflow: hidden;
    border-radius: 18px;
    box-shadow: var(--surface-raised-shadow);
  }
  html.light-note-mobile-rendering .wr-poster-stage {
    box-shadow: none;
  }

  .wr-footer {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    box-sizing: border-box;
    width: 100%;
    min-height: var(--ui-layout-62, 62px);
    padding: var(--ui-space-12, 12px) var(--ui-space-24, 24px);
    border-top: 1px solid var(--surface-divider-color);
    background: var(--background-color);
  }
  .wr-note {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    min-width: 0;
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.5;
  }
  .wr-note > :first-child {
    flex: none;
    color: var(--success-color);
  }
  .wr-note.is-error {
    color: var(--danger-color);
  }
  .is-end {
    margin-left: auto;
  }
  .wr-action.b_btn {
    flex: none;
    height: var(--ui-control-36, 36px);
    font-weight: 600;
  }
  .wr-regenerate.text_btn {
    padding-inline: 0;
  }

  /* 手机：说明独占一行，两个操作按 1.6:1 分配，主操作更宽。 */
  .wr-footer.is-mobile {
    flex-wrap: wrap;
    /* ui-density-fixed: 移动端固定标准密度 */
    gap: 10px;
    min-height: 0;
    /* ui-density-fixed: 移动端固定标准密度，底部操作栏预留安全区 */
    padding: 10px 16px calc(12px + env(safe-area-inset-bottom));
  }
  .wr-footer.is-mobile .wr-note {
    flex: 1 0 100%;
    order: -2;
    justify-content: center;
    margin: 0;
    text-align: center;
  }
  .wr-footer.is-mobile .wr-action.b_btn {
    flex: 1 1 0;
    min-width: min-content;
    margin: 0;
    /* ui-density-fixed: 底部固定操作栏使用固定触控高度 */
    height: 46px;
    /* ui-density-fixed: 移动端固定标准密度 */
    padding: 0 10px;
    /* ui-density-fixed: 移动端固定标准密度 */
    font-size: 15px;
  }
  .wr-footer.is-mobile .wr-action.primary_btn {
    flex-grow: 1.6;
  }
  .wr-footer.is-mobile .is-lead {
    order: -1;
  }
</style>
