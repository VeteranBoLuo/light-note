<template>
  <BDrawer
    :open="!!visible"
    :title="t('bookmarkMg.snapshotTitle')"
    width="var(--ui-layout-640, 640px)"
    body-padding="0"
    mobile-full-screen
    @close="visible = false"
  >
    <template #header-leading
      ><SvgIcon :src="icon.bookmarkManage.snapshot" size="18" color="var(--workspace-purple-text)"
    /></template>
    <template #header-actions>
      <BButton
        v-if="bookmarkUrl && (!archiveFailed || snap?.content)"
        type="ghost"
        class="bsnap-original"
        @click="openOriginal"
      >
        {{ t('bookmarkMg.archiveOpenOriginal') }}
        <SvgIcon :src="icon.ai.sourceExternal" size="15" />
      </BButton>
      <template v-if="actions.length">
        <BButton
          v-if="mobile"
          icon-only
          type="ghost"
          :aria-label="t('bookmarkMg.archiveActions')"
          @click="actionsOpen = true"
        >
          <SvgIcon :src="icon.common.more" size="20" />
        </BButton>
        <BActionMenu
          v-else
          :z-index="800"
          :items="actions"
          :triggers="['click']"
          placement="bottom-right"
          @select="confirmAction"
        >
          <BButton type="ghost" icon-only :aria-label="t('bookmarkMg.archiveActions')">
            <SvgIcon :src="icon.common.more" size="20" />
          </BButton>
        </BActionMenu>
      </template>
    </template>
    <div ref="workspace" class="bsnap-workspace">
      <div ref="reader" class="bsnap">
        <template v-if="snap?.content">
          <h2 v-if="snap.title" class="bsnap-doc-title">{{ snap.title }}</h2>
          <div class="bsnap-meta">
            <span v-if="bookmarkHost" class="bsnap-host">{{ bookmarkHost }}</span>
            <span v-if="snap.updateTime || snap.update_time" class="bsnap-time">{{
              $t(draftContext ? 'organizeWorkspace.archiveGeneratedAt' : 'bookmarkMg.snapshotUpdatedAt', {
                t: fmtTime(snap.updateTime || snap.update_time),
              })
            }}</span>
            <span v-if="!draftContext && !taskActive" class="bsnap-saved" role="status">
              <SvgIcon :src="icon.message.success" size="15" aria-hidden="true" />
              <strong>{{ $t(archiveFailed ? 'bookmarkMg.savedContent' : 'bookmarkMg.archiveState_succeeded') }}</strong>
            </span>
          </div>
        </template>
        <p v-if="draftContext" class="bsnap-time">{{ $t('organizeWorkspace.archiveReadyHint') }}</p>
        <div v-if="archiveFailed" class="bsnap-failure" :class="{ kept: snap.content }" role="status">
          <div class="bsnap-failure-body">
            <span class="bsnap-warning" aria-hidden="true"><SvgIcon :src="icon.message.warning" size="22" /></span>
            <div>
              <strong>{{
                $t(snap.content ? 'bookmarkMg.archiveUpdateFailed' : 'bookmarkMg.archiveState_failed')
              }}</strong>
              <p>{{ failureMessage }}</p>
              <div v-if="snap.content || bookmarkUrl" class="bsnap-kept">
                <SvgIcon :src="icon.message.success" size="14" aria-hidden="true" />
                <span>{{
                  $t(
                    snap.content
                      ? snap.summary
                        ? 'bookmarkMg.savedBoth'
                        : 'bookmarkMg.archivePreserved'
                      : 'bookmarkMg.archiveBookmarkSafe',
                  )
                }}</span>
                <span v-if="!snap.content && bookmarkHost" class="bsnap-host">{{ bookmarkHost }}</span>
              </div>
            </div>
          </div>
          <div v-if="recoveryActions.length" class="bsnap-recovery-actions">
            <BButton
              v-for="(action, index) in recoveryActions"
              :key="action"
              :type="index === recoveryActions.length - 1 ? 'primary' : undefined"
              :loading="action === 'retry' && archiving"
              :disabled="action === 'retry' && (busy || loading || loadError)"
              @click="action === 'retry' ? confirmAction('archive') : openOriginal()"
            >
              {{ action === 'retry' ? retryLabel : $t('bookmarkMg.archiveOpenOriginal') }}
            </BButton>
          </div>
        </div>
        <div v-if="canArchive && !snap?.content && !archiveFailed && !taskActive" class="bsnap-bar">
          <BButton
            type="secondary"
            :loading="archiving"
            :disabled="busy || loading || loadError"
            @click="generateArchive"
          >
            {{ $t(archiving ? 'bookmarkMg.snapshotArchiving' : 'bookmarkMg.snapshotCreateArchive') }}
          </BButton>
        </div>
        <div v-if="canSummarize && !snap?.summary && !taskActive" class="bsnap-bar">
          <span class="bsnap-time">{{ $t(replaced ? 'bookmarkMg.updatedContent' : 'bookmarkMg.summaryHint') }}</span>
          <BButton
            type="soft"
            :leading-icon="icon.ai.summary"
            :loading="summarizing"
            :disabled="busy || loading || loadError"
            @click="confirmAction('summary')"
          >
            {{ summarizing ? $t('bookmarkMg.aiSummaryGenerating') : summaryLabel }}
          </BButton>
        </div>
        <p v-if="summarizing && snap?.summary" role="status" class="bsnap-time">{{
          $t('bookmarkMg.aiSummaryGenerating')
        }}</p>
        <p v-if="archiving && snap?.content && !archiveFailed" role="status" class="bsnap-time">{{
          $t('bookmarkMg.snapshotArchiving')
        }}</p>
        <div v-if="snap?.archiveTask && !archiveFailed && !archiveSaved" class="bsnap-task" role="status">
          <strong>{{ $t(`bookmarkMg.archiveState_${snap.archiveTask.status}`) }}</strong>
          <p v-if="failureMessage">{{ failureMessage }}</p>
          <p v-if="snap.content">{{ $t('bookmarkMg.archivePreserved') }}</p>
        </div>
        <div v-if="archiveSubmitError" class="bsnap-task bsnap-task--failed" role="alert">
          {{ archiveSubmitError }}
        </div>
        <div v-if="loadError" class="bsnap-task bsnap-task--failed" role="alert"
          >{{ $t('bookmarkMg.archiveLoadError') }}
          <BButton size="small" :loading="loading" :disabled="loading" @click="loadSnap()">{{
            $t('common.retry')
          }}</BButton>
        </div>
        <section v-if="snap?.summary" class="bsnap-summary">
          <BButton type="ghost" class="bsnap-summary-head" :aria-expanded="!folded" @click="folded = !folded">
            <SvgIcon :src="icon.ai.summary" size="16" aria-hidden="true" />
            {{ $t('bookmarkMg.aiSummaryTitle') }}
            <span class="bsnap-fold">{{ foldLabel }}</span>
            <SvgIcon :src="icon.pagination.chevron" :class="{ expanded: !folded }" size="12" />
          </BButton>
          <div v-if="folded && longSummary" class="bsnap-abstract">{{ summaryLead }}</div>
          <div v-show="!folded" class="bsnap-summary-body">
            <template v-for="(block, index) in summaryBlocks" :key="index">
              <ul v-if="block.list">
                <li v-for="(line, i) in block.lines" :key="i">{{ line }}</li>
              </ul>
              <p v-else>{{ block.lines[0] }}</p>
            </template>
          </div>
          <p v-if="summaryLimit" class="bsnap-limit">{{ t('bookmarkMg.summaryScope', { count: summaryLimit }) }}</p>
          <p v-if="temporarySummary" class="bsnap-limit">{{ t('bookmarkMg.onlyForSession') }}</p>
        </section>
        <div v-if="loading && !snap?.content" class="bsnap-empty">…</div>
        <div v-else-if="snap?.content" class="bsnap-content">
          <div class="bsnap-content-label">
            <span class="bsnap-content-heading">
              <SvgIcon :src="icon.bookmarkManage.snapshot" size="16" aria-hidden="true" />
              {{ $t(draftContext ? 'organizeWorkspace.archiveDraftText' : 'bookmarkMg.snapshotFullText') }}
            </span>
            <span class="bsnap-time">{{ archiveInfo }}</span>
          </div>
          <div ref="archiveText" class="bsnap-text">{{ snap.content }}</div>
        </div>
        <div v-else-if="taskActive" class="bsnap-empty">{{ $t('organizeWorkspace.archiveWaitingPreview') }}</div>
        <div v-else-if="!loadError && snap?.archiveTask?.status !== 'failed'" class="bsnap-empty">{{
          $t(readOnly ? 'resourceCenter.archiveEmpty' : 'bookmarkMg.snapshotEmpty')
        }}</div>
      </div>
      <ContentSelectionMenu
        v-if="snap?.content"
        :workspace="workspace"
        :viewport="reader"
        :content="archiveText"
        :source="selectionSource"
      />
    </div>
    <MobilePageActionsDrawer
      v-if="mobile"
      v-model:open="actionsOpen"
      :title="t('bookmarkMg.archiveActions')"
      :actions="actions"
      @action="confirmAction($event.key)"
    />
  </BDrawer>
</template>

<script lang="ts" setup>
  import { getOrganizeArchiveDraft } from '@/api/organizeSuggestionApi';
  import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { apiBasePost } from '@/http/request.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { getAiQuotaErrorPresentation } from '@/utils/aiQuotaErrorPresentation';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import MobilePageActionsDrawer from '@/components/mobile/MobilePageActionsDrawer.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { useUserStore } from '@/store';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { archiveOwner, archiveSubmitted, summarySaved } from '@/composables/useBookmarkArchives';
  import { recordOperation } from '@/api/commonApi.ts';
  import { resolveBookmarkUrlInput } from '@lightnote/shared';
  import { recordDeskVisit } from '@/utils/deskHistory';
  import { openBookmarkUrl } from '@/utils/openBookmark';

  const { t, te } = useI18n();
  const props = defineProps<{
    bookmarkId?: string;
    draftContext?: { runId: string; suggestionId: string };
    readOnly?: boolean;
    originalUrl?: string;
  }>();
  const emit = defineEmits<{ read: [bookmarkId: string] }>();
  const visible = defineModel<boolean>('visible');

  // 游客(共享 visitor 账号)可查看快照,但「归档 / AI 摘要」是写/消耗操作,对游客隐藏,避免点了被后端拦。
  const user = useUserStore();
  const isGuest = computed(() => !user.id || user.role === 'visitor');
  const isReadonlyAdminContext = computed(() => user.adminContext?.mode === 'readonly');
  const canArchive = computed(
    () => !props.readOnly && !isGuest.value && !isReadonlyAdminContext.value && !props.draftContext,
  );

  const mobile = useMobileLayout();
  const reader = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(reader);
  // 首页书签卡片也会挂载本组件，打开存档后才加载划词菜单。
  const ContentSelectionMenu = defineAsyncComponent(() => import('@/components/ContentSelectionMenu.vue'));
  // 划词按钮和解释卡片浮在正文上，定位在不随正文滚动的外层。
  const workspace = ref<HTMLElement | null>(null);
  const archiveText = ref<HTMLElement | null>(null);
  const selectionSource = computed(() =>
    props.bookmarkId ? { type: 'bookmark' as const, id: props.bookmarkId } : undefined,
  );
  const actionsOpen = ref(false);
  const snap = ref<any>(null);
  const folded = ref(false);
  const replaced = ref(false);
  const temporarySummary = ref(false);
  const canSummarize = computed(
    () => !isGuest.value && !props.draftContext && !props.readOnly && !!snap.value?.content,
  );
  const loading = ref(false);
  const archiving = ref(false);
  const summarizing = ref(false);
  const taskActive = computed(() => ['pending', 'running', 'retry_wait'].includes(snap.value?.archiveTask?.status));
  const busy = computed(() => archiving.value || summarizing.value || taskActive.value);
  const loadError = ref(false);
  const archiveSubmitError = ref('');
  const archiveFailed = computed(() => snap.value?.archiveTask?.status === 'failed');
  const bookmarkUrl = computed(() =>
    props.draftContext
      ? ''
      : resolveBookmarkUrlInput(snap.value?.bookmarkUrl || (props.readOnly ? props.originalUrl : '') || '', {
          allowTextExtraction: false,
        }).canonicalUrl,
  );
  const taskReason = computed(() => snap.value?.archiveTask?.reasonCode ?? snap.value?.archiveTask?.reason_code);
  const failureMessage = computed(() => {
    const task = snap.value?.archiveTask;
    const reason = taskReason.value;
    if (!reason) return task?.msg || (archiveFailed.value ? t('bookmarkMg.archiveFailureUnknown') : '');
    const key = `bookmarkMg.archiveFailure.${reason}`;
    return te(key) ? t(key) : task.msg || t('bookmarkMg.archiveFailureUnknown');
  });
  const retryRecommended = computed(
    () =>
      snap.value?.archiveTask?.retryable === true ||
      ['QUEUE_FULL', 'INTERRUPTED', 'RENDERER_FAILED'].includes(taskReason.value),
  );
  const archiveSaved = computed(() => snap.value?.archiveTask?.status === 'succeeded');
  const summaryLabel = computed(() =>
    t(snap.value?.summary ? 'bookmarkMg.aiSummaryRefresh' : 'bookmarkMg.aiSummaryGenerate'),
  );
  // 摘要按纯文本显示，只把连续的项目符号行排成列表。
  const summaryBlocks = computed(() => {
    const blocks: { list: boolean; lines: string[] }[] = [];
    for (const line of String(snap.value?.summary || '').split(/\r?\n/)) {
      if (!line.trim()) continue;
      const bullet = line.match(/^\s*[-*•]\s+(.+)$/);
      const last = blocks[blocks.length - 1];
      const text = bullet ? bullet[1] : line;
      if (bullet && last?.list) last.lines.push(text);
      else blocks.push({ list: Boolean(bullet), lines: [text] });
    }
    return blocks;
  });
  const summaryLead = computed(() => summaryBlocks.value[0]?.lines[0] || '');
  const points = computed(() =>
    summaryBlocks.value.slice(1).reduce((n, block) => n + (block.list ? block.lines.length : 0), 0),
  );
  const longSummary = computed(() => {
    const length = snap.value?.summary?.length || 0;
    return mobile.value ? length > 120 || points.value > 3 : length > 300 || points.value > 5;
  });
  const foldLabel = computed(() =>
    folded.value && longSummary.value && points.value
      ? t('bookmarkMg.summaryPoints', { count: points.value })
      : t(folded.value ? 'bookmarkMg.summaryExpand' : 'bookmarkMg.summaryFold'),
  );
  const summaryLimit = computed(() => {
    const limit = Number(snap.value?.summaryInputLimit);
    return limit > 0 && snap.value?.content?.length > limit ? limit.toLocaleString() : '';
  });
  const actions = computed(() => {
    const disabled = busy.value || loading.value || loadError.value;
    return [
      ...(canArchive.value && snap.value?.content && !archiveFailed.value
        ? [{ key: 'archive', label: t('bookmarkMg.snapshotArchive'), icon: icon.bookmarkManage.snapshot, disabled }]
        : []),
      ...(canSummarize.value && snap.value?.summary
        ? [{ key: 'summary', label: summaryLabel.value, icon: icon.ai.summary, disabled }]
        : []),
    ];
  });
  function confirmAction(action: string) {
    if (busy.value || loading.value || loadError.value || !visible.value) return;
    const archive = action === 'archive';
    if (archive && !snap.value?.summary) return generateArchive();
    const version = contextVersion;
    const existing = !!snap.value?.summary && !isReadonlyAdminContext.value;
    const notices = [t(existing ? 'bookmarkMg.summaryReplaceWarning' : 'bookmarkMg.summaryHint')];
    if (isReadonlyAdminContext.value) notices.push(t('bookmarkMg.onlyForSession'));
    if (summaryLimit.value) notices.push(t('bookmarkMg.summaryScope', { count: summaryLimit.value }));
    Alert.alert({
      title: t(
        archive
          ? 'bookmarkMg.archiveRefreshConfirm'
          : existing
            ? 'bookmarkMg.summaryRefreshConfirm'
            : 'bookmarkMg.generateConfirm',
      ),
      content: archive ? t('bookmarkMg.archiveRefreshWarning') : notices.join(' '),
      okText: archive ? t('bookmarkMg.snapshotArchive') : summaryLabel.value,
      onOk: () => {
        if (version !== contextVersion || !visible.value) return;
        if (archive) void generateArchive();
        else void generateSummary();
      },
    });
  }
  const archiveInfo = computed(() => {
    const page = snap.value;
    if (!page?.content) return '';
    const count = page.charCount || page.char_count || page.content.length;
    const length = t(
      props.draftContext ? 'organizeWorkspace.archiveGeneratedCharacters' : 'bookmarkMg.archiveCharacters',
      { count },
    );
    if (!page.source) return length;
    return (
      length +
      ' · ' +
      t(page.source === 'rendered_dom' ? 'bookmarkMg.archiveSourceRendered' : 'bookmarkMg.archiveSourceStatic')
    );
  });
  const bookmarkHost = computed(() => {
    try {
      return new URL(bookmarkUrl.value).hostname;
    } catch {
      return '';
    }
  });
  const retryLabel = computed(() =>
    t(
      archiving.value
        ? 'bookmarkMg.snapshotArchiving'
        : retryRecommended.value
          ? 'bookmarkMg.archiveRetryRead'
          : 'bookmarkMg.archiveReread',
    ),
  );
  const recoveryActions = computed(() => {
    const actions: ('retry' | 'original')[] = [];
    if (canArchive.value) actions.push('retry');
    if (bookmarkUrl.value && !snap.value?.content) actions.push('original');
    return retryRecommended.value ? actions.reverse() : actions;
  });
  let awaitingStatus = false;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let contextVersion = 0;
  let readReported = false;
  function stopPolling() {
    clearTimeout(pollTimer);
    pollTimer = undefined;
  }
  function onVisibilityChange() {
    stopPolling();
    if (!document.hidden && visible.value && (taskActive.value || awaitingStatus)) void loadSnap(true);
  }
  document.addEventListener('visibilitychange', onVisibilityChange);
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    contextVersion++;
    loadSequence++;
    stopPolling();
  });
  let loadSequence = 0;

  function openOriginal() {
    if (visible.value && bookmarkUrl.value) openBookmarkUrl(bookmarkUrl.value, { resourceId: props.bookmarkId });
  }

  function fmtTime(v: string) {
    const d = new Date(v);
    if (isNaN(d.getTime())) return String(v || '');
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  async function loadSnap(background = false) {
    const bookmarkId = props.bookmarkId;
    if (!bookmarkId || !visible.value) return null;
    const current = ++loadSequence;
    stopPolling();
    if (!background) loading.value = true;
    try {
      const res = props.draftContext
        ? await getOrganizeArchiveDraft(props.draftContext.runId, props.draftContext.suggestionId)
        : await apiBasePost('/api/bookmark/snapshot', { id: bookmarkId });
      if (current !== loadSequence || bookmarkId !== props.bookmarkId || !visible.value) return null;
      loadError.value = res?.status !== 200;
      if (res?.status === 200) {
        awaitingStatus = false;
        const data = res.data;
        // 已换到其他有效网址时隐藏旧正文。网址失效时仍可从编辑入口找回存档。
        const currentUrl = data?.bookmarkUrl || props.originalUrl;
        const changed = data?.url && currentUrl && data.url !== currentUrl;
        const previousSummary = snap.value?.summary;
        snap.value =
          changed &&
          (props.readOnly || resolveBookmarkUrlInput(currentUrl, { allowTextExtraction: false }).canonicalUrl)
            ? {
                ...data,
                content: null,
                summary: null,
                updateTime: null,
                update_time: null,
                archiveTask: data.archiveTask?.status === 'succeeded' ? null : data.archiveTask,
              }
            : data;
        if (previousSummary !== snap.value?.summary) folded.value = longSummary.value;
        if (snap.value?.summary) replaced.value = false;
        else if (previousSummary && snap.value?.content && archiveSaved.value) replaced.value = true;
        if (!props.draftContext && snap.value?.content && !readReported) {
          readReported = true;
          recordDeskVisit(user, 'bookmark', bookmarkId);
          if (props.readOnly) emit('read', bookmarkId);
        }
      }
      return snap.value;
    } catch {
      if (current === loadSequence) loadError.value = true;
      return null;
    } finally {
      if (current === loadSequence) {
        loading.value = false;
        if (!document.hidden && visible.value && (taskActive.value || awaitingStatus))
          pollTimer = setTimeout(() => void loadSnap(true), loadError.value ? 10000 : 2500);
      }
    }
  }

  async function generateArchive() {
    if (!visible.value || !props.bookmarkId || busy.value || loading.value || loadError.value || !canArchive.value)
      return;
    const bookmarkId = props.bookmarkId;
    const version = contextVersion;
    const owner = archiveOwner(user);
    archiving.value = true;
    archiveSubmitError.value = '';
    try {
      const res = await apiBasePost('/api/bookmark/archive', { id: bookmarkId }, { silent: true });
      if (res?.data?.ok || res?.data?.reason === 'QUEUE_FULL') archiveSubmitted(owner, bookmarkId);
      if (bookmarkId !== props.bookmarkId || version !== contextVersion || !visible.value) return;
      if (res?.status === 200 && res.data?.ok) {
        message.success(t('bookmarkMg.archiveQueued'));
        // 入队后首个状态请求也可能失败，保留活动状态以便自动恢复。
        awaitingStatus = true;
        await loadSnap();
      } else {
        archiveSubmitError.value =
          res?.data?.reason === 'QUEUE_FULL'
            ? t('bookmarkMg.archiveFailure.QUEUE_FULL')
            : t('bookmarkMg.archiveSubmitFailed');
      }
    } catch {
      if (version === contextVersion) archiveSubmitError.value = t('bookmarkMg.archiveSubmitFailed');
    } finally {
      if (version === contextVersion) archiving.value = false;
    }
  }

  async function generateSummary() {
    if (!visible.value || !canSummarize.value || !props.bookmarkId || busy.value || loading.value || loadError.value)
      return;
    const owner = archiveOwner(user);
    const url = snap.value?.bookmarkUrl || snap.value?.url;
    const persist = !isReadonlyAdminContext.value;
    const bookmarkId = props.bookmarkId;
    const version = contextVersion;
    summarizing.value = true;
    try {
      const res = await apiBasePost('/api/bookmark/summarize', { id: bookmarkId, force: true }, { silent: true });
      if (persist && res?.status === 200 && res.data?.ok) summarySaved(owner, bookmarkId, url);
      if (bookmarkId !== props.bookmarkId || version !== contextVersion || !visible.value) return;
      if (res?.status === 200 && res.data?.ok) {
        message.success(t('bookmarkMg.aiSummaryGenerated'));
        recordOperation({
          module: '书签详情',
          operation: `生成网页存档 AI 摘要成功【${snap.value?.title || bookmarkId}】`,
        });
        if (persist) await loadSnap();
        else if (res.data.summary) {
          snap.value.summary = res.data.summary;
          temporarySummary.value = true;
          folded.value = longSummary.value;
        }
      } else {
        const quotaFailure = getAiQuotaErrorPresentation(res?.data, (key, params) => t(key, params));
        if (quotaFailure) message.warning(quotaFailure.message);
        else message.info(res?.data?.msg || t('bookmarkMg.aiSummaryFail'));
      }
    } catch (error: any) {
      if (version !== contextVersion) return;
      const quotaFailure = getAiQuotaErrorPresentation(error, (key, params) => t(key, params));
      if (quotaFailure) {
        message.warning(quotaFailure.message);
      } else {
        message.info(error?.message || t('bookmarkMg.aiSummaryFail'));
      }
    } finally {
      if (version === contextVersion) summarizing.value = false;
    }
  }

  watch(
    [
      () => visible.value,
      () => props.bookmarkId,
      () => props.readOnly,
      () => props.originalUrl,
      () => props.draftContext?.runId,
      () => props.draftContext?.suggestionId,
      () => user.id,
      () => user.role,
      () => user.visitorWorkspace,
      () => user.adminContext?.subjectUserId,
      () => user.adminContext?.mode,
    ],
    async ([isVisible, bookmarkId]) => {
      loadSequence += 1;
      contextVersion++;
      readReported = false;
      awaitingStatus = false;
      stopPolling();
      archiving.value = false;
      summarizing.value = false;
      loading.value = false;
      loadError.value = false;
      archiveSubmitError.value = '';
      snap.value = null;
      actionsOpen.value = folded.value = replaced.value = temporarySummary.value = false;
      if (reader.value) reader.value.scrollTop = 0;
      if (!isVisible || !bookmarkId || !user.id) return;
      await loadSnap();
    },
    { immediate: true, flush: 'sync' },
  );
</script>

<style scoped lang="less">
  .bsnap-workspace {
    position: relative;
    height: 100%;
    min-width: 0;
  }
  /* 固定宽度:约束 BModal 的 min-width:max-content,否则长文本会把弹框撑到整行宽 */
  .bsnap {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-24, 24px) var(--ui-space-32, 32px);
    height: 100%;
    overflow-y: auto;
    overflow-wrap: anywhere;
    > * {
      flex: none;
    }
    min-width: 0;
    max-width: 100%;
    box-sizing: border-box;
  }
  .bsnap-task {
    padding: var(--ui-space-12, 12px);
    border: 1px solid var(--primary-color);
    border-radius: 10px;
    font-size: var(--ui-font-13, 13px);
    color: var(--text-color);
    overflow-wrap: anywhere;
    strong {
      color: var(--primary-color);
      margin-right: var(--ui-space-8, 8px);
    }
    p {
      margin: var(--ui-space-6, 6px) 0 0;
    }
  }
  .bsnap-task--failed {
    border-color: var(--danger-color, #d43845);
  }
  .bsnap-failure.kept {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    background: var(--mobile-notice-warning-bg);
    border-radius: 12px;
    .bsnap-failure-body {
      flex: 1 1 var(--ui-layout-240, 240px);
      padding: 0;
    }
    .bsnap-warning {
      width: auto;
      height: auto;
      align-self: flex-start;
    }
    strong {
      font-size: var(--ui-font-14, 14px);
    }
    p,
    .bsnap-kept {
      margin: 0;
      font-size: var(--ui-font-13, 13px);
    }
    .bsnap-host {
      display: none;
    }
    .bsnap-recovery-actions {
      margin: 0 0 0 auto;
    }
  }
  .bsnap-failure-body {
    display: flex;
    gap: var(--ui-space-12, 12px);
    padding-block: var(--ui-space-4, 4px);
    overflow-wrap: anywhere;
    > div {
      min-width: 0;
    }
    strong {
      color: var(--text-color);
      font-size: var(--ui-font-16, 16px);
      line-height: 1.5;
    }
    p {
      margin: var(--ui-space-6, 6px) 0 0;
      color: var(--desc-color);
      font-size: var(--ui-font-14, 14px);
      line-height: 1.65;
    }
  }
  .bsnap-warning {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    border-radius: 12px;
    background: var(--mobile-notice-warning-bg);
    color: var(--warning-color);
  }
  .bsnap-kept {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px);
    margin-top: var(--ui-space-12, 12px);
    font-size: var(--ui-font-13, 13px);
    color: var(--success-color);
  }
  .bsnap-host {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--desc-color);
  }
  .bsnap-recovery-actions {
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px);
    margin-top: var(--ui-space-16, 16px);
  }
  .bsnap-bar {
    justify-content: space-between;
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    border-radius: 12px;
    background: var(--workspace-canvas);
  }
  .bsnap-meta {
    margin-bottom: var(--ui-space-6, 6px);
  }
  .bsnap-meta .bsnap-saved {
    margin-inline-start: auto;
  }
  .bsnap-bar,
  .bsnap-meta,
  .bsnap-content-label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    min-width: 0;
  }
  .bsnap-saved,
  .bsnap-summary-head,
  .bsnap-content-heading {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-14, 14px);
    font-weight: 700;
  }
  .bsnap-saved {
    gap: var(--ui-space-4, 4px);
    font-size: var(--ui-font-13, 13px);
    color: var(--success-color);
    strong {
      font-weight: 600;
    }
  }
  .bsnap-time {
    min-width: 0;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    overflow-wrap: anywhere;
  }
  .bsnap-summary,
  .bsnap-content {
    min-width: 0;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.75;
    overflow-wrap: anywhere;
  }
  .bsnap-summary {
    border-radius: 14px;
    padding: var(--ui-space-6, 6px) var(--ui-space-16, 16px);
    background: var(--workspace-purple-selected);
    background-image:
      radial-gradient(
        ellipse 26% 42% at 98% 115%,
        color-mix(in srgb, var(--primary-color) 9%, transparent) 98%,
        transparent
      ),
      radial-gradient(
        ellipse 18% 60% at 105% 118%,
        color-mix(in srgb, var(--primary-color) 7%, transparent) 98%,
        transparent
      );
    border: 1px solid var(--workspace-border);
  }
  .bsnap-summary .bsnap-summary-head {
    color: var(--workspace-purple-text);
    width: 100%;
    justify-content: flex-start;
    padding: 0;
    gap: var(--ui-space-6, 6px);
    .expanded {
      transform: rotate(180deg);
    }
  }
  .bsnap-fold {
    margin-left: auto;
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
  }
  .bsnap-limit {
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    margin: 0;
  }
  .bsnap-abstract {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin-bottom: var(--ui-space-6, 6px);
  }
  .bsnap-summary-body {
    padding-bottom: var(--ui-space-8, 8px);
    display: grid;
    gap: var(--ui-space-6, 6px);
    p,
    ul {
      margin: 0;
    }
    p {
      white-space: pre-wrap;
    }
    ul {
      list-style: disc;
      padding-inline-start: var(--ui-space-18, 18px);
    }
    li::marker {
      color: var(--workspace-purple-text);
    }
    li + li {
      margin-top: var(--ui-space-4, 4px);
    }
  }
  .bsnap-content-label {
    justify-content: space-between;
    margin-bottom: var(--ui-space-12, 12px);
    padding-bottom: var(--ui-space-8, 8px);
    border-bottom: 1px solid var(--surface-border-color);
  }
  .bsnap-content-heading {
    color: var(--desc-color);
  }
  .bsnap-doc-title {
    margin: 0;
    font-size: var(--ui-font-24, 24px);
    line-height: 1.5;
    font-weight: 700;
  }
  .bsnap-text {
    font-size: var(--ui-font-15, 15px);
    line-height: 1.9;
    white-space: pre-wrap;
  }
  .bsnap-empty {
    text-align: center;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    padding: var(--ui-space-28, 28px) var(--ui-space-10, 10px);
  }
  @media (max-width: 767px) {
    .bsnap {
      padding: var(--ui-space-16, 16px);
    }
    .bsnap-summary {
      padding: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
    }
    .bsnap-doc-title {
      font-size: var(--ui-font-20, 20px);
    }
    .bsnap-summary .bsnap-summary-head {
      min-height: var(--ui-control-44, 44px);
    }
    .bsnap-original {
      padding-inline: var(--ui-space-4, 4px);
      font-size: var(--ui-font-12, 12px);
    }
    .bsnap-bar :deep(.b_btn),
    .bsnap-recovery-actions :deep(.b_btn) {
      flex: 1 1 auto;
      min-height: var(--ui-control-44, 44px);
    }
    .bsnap-task :deep(.b_btn) {
      min-height: var(--ui-control-44, 44px);
    }
  }
</style>
