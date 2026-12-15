<template>
  <BModal v-model:visible="visible" :title="$t('bookmarkMg.snapshotTitle')" :show-footer="false" width="auto">
    <div class="bsnap" :class="{ 'bsnap--compact': archiveFailed && !snap?.content }">
      <p v-if="draftContext" class="bsnap-time">{{ $t('organizeWorkspace.archiveReadyHint') }}</p>
      <div v-if="archiveFailed" class="bsnap-failure" role="status">
        <div class="bsnap-failure-body">
          <span class="bsnap-warning" aria-hidden="true"><SvgIcon :src="icon.message.warning" size="22" /></span>
          <div>
            <strong>{{ $t(snap.content ? 'bookmarkMg.archiveUpdateFailed' : 'bookmarkMg.archiveState_failed') }}</strong>
            <p>{{ failureMessage }}</p>
            <div v-if="snap.content || bookmarkUrl" class="bsnap-kept">
              <SvgIcon :src="icon.message.success" size="14" aria-hidden="true" />
              <span>{{ $t(snap.content ? 'bookmarkMg.archivePreserved' : 'bookmarkMg.archiveBookmarkSafe') }}</span>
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
            @click="action === 'retry' ? generateArchive() : openOriginal()"
          >
            {{ action === 'retry' ? retryLabel : $t('bookmarkMg.archiveOpenOriginal') }}
          </BButton>
        </div>
      </div>
      <div v-if="!archiveFailed || snap?.content" class="bsnap-bar">
        <div v-if="archiveSaved || snap?.updateTime || snap?.update_time" class="bsnap-meta">
          <span v-if="archiveSaved" class="bsnap-saved" role="status">
            <SvgIcon :src="icon.message.success" size="16" aria-hidden="true" />
            <strong>{{ $t('bookmarkMg.archiveState_succeeded') }}</strong>
          </span>
          <span v-if="snap?.updateTime || snap?.update_time" class="bsnap-time">{{
            $t(draftContext ? 'organizeWorkspace.archiveGeneratedAt' : 'bookmarkMg.snapshotUpdatedAt', {
              t: fmtTime(snap.updateTime || snap.update_time),
            })
          }}</span>
        </div>
        <BButton v-if="readOnly && bookmarkUrl && !archiveFailed" size="small" @click="openOriginal">
          {{ $t('bookmarkMg.archiveOpenOriginal') }}
        </BButton>
        <BSpace v-if="!isGuest && !draftContext && !readOnly">
          <BButton
            v-if="canArchive && !archiveFailed"
            :leading-icon="icon.bookmarkManage.snapshot"
            :type="snap?.content ? 'ghost' : 'secondary'"
            :loading="archiving || taskActive"
            :disabled="busy || loading || loadError"
            @click="generateArchive"
          >
            {{
              archiving || taskActive
                ? $t('bookmarkMg.snapshotArchiving')
                : snap?.content
                  ? $t('bookmarkMg.snapshotArchive')
                  : $t('bookmarkMg.snapshotCreateArchive')
            }}
          </BButton>
          <BButton
            :leading-icon="icon.ai.summary"
            :type="archiveFailed ? 'soft' : 'primary'"
            :loading="summarizing"
            :disabled="busy || loading || !snap?.content"
            @click="generateSummary"
          >
            <span class="bsnap-action-label" :data-label="summaryLabel">
              <span>{{ summarizing ? $t('bookmarkMg.aiSummaryGenerating') : summaryLabel }}</span>
            </span>
          </BButton>
        </BSpace>
      </div>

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
        <div class="bsnap-summary-head">
          <SvgIcon :src="icon.ai.summary" size="16" aria-hidden="true" />
          {{ $t('bookmarkMg.aiSummaryTitle') }}
        </div>
        <div class="bsnap-summary-body">
          <template v-for="(block, index) in summaryBlocks" :key="index">
            <ul v-if="block.list">
              <li v-for="(line, i) in block.lines" :key="i">{{ line }}</li>
            </ul>
            <p v-else>{{ block.lines[0] }}</p>
          </template>
        </div>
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
        <div v-if="snap.title" class="bsnap-doc-title">{{ snap.title }}</div>
        <div class="bsnap-text">{{ snap.content }}</div>
      </div>
      <div v-else-if="taskActive" class="bsnap-empty">{{ $t('organizeWorkspace.archiveWaitingPreview') }}</div>
      <div v-else-if="!loadError && snap?.archiveTask?.status !== 'failed'" class="bsnap-empty">{{
        $t(readOnly ? 'resourceCenter.archiveEmpty' : 'bookmarkMg.snapshotEmpty')
      }}</div>
    </div>
  </BModal>
</template>

<script lang="ts" setup>
  import { getOrganizeArchiveDraft } from '@/api/organizeSuggestionApi';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { apiBasePost } from '@/http/request.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { getAiQuotaErrorPresentation } from '@/utils/aiQuotaErrorPresentation';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BSpace from '@/components/base/BasicComponents/BSpace.vue';
  import { useUserStore } from '@/store';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { archiveOwner, archiveSubmitted } from '@/composables/useBookmarkArchives';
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

  const snap = ref<any>(null);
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
  const archiveInfo = computed(() => {
    const page = snap.value;
    if (!page?.content) return '';
    const count = page.charCount || page.char_count || page.content.length;
    const length = t(props.draftContext ? 'organizeWorkspace.archiveGeneratedCharacters' : 'bookmarkMg.archiveCharacters', { count });
    if (!page.source) return length;
    return length + ' · ' + t(page.source === 'rendered_dom' ? 'bookmarkMg.archiveSourceRendered' : 'bookmarkMg.archiveSourceStatic');
  });
  const bookmarkHost = computed(() => {
    try {
      return new URL(bookmarkUrl.value).hostname;
    } catch {
      return '';
    }
  });
  const retryLabel = computed(() =>
    t(archiving.value ? 'bookmarkMg.snapshotArchiving'
      : retryRecommended.value ? 'bookmarkMg.archiveRetryRead' : 'bookmarkMg.archiveReread'),
  );
  const recoveryActions = computed(() => {
    const actions: ('retry' | 'original')[] = [];
    if (canArchive.value) actions.push('retry');
    if (bookmarkUrl.value) actions.push('original');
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
        snap.value =
          changed && (props.readOnly || resolveBookmarkUrlInput(currentUrl, { allowTextExtraction: false }).canonicalUrl)
            ? { ...data, content: null, summary: null, updateTime: null, update_time: null }
            : data;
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
    if (props.readOnly || !props.bookmarkId || !snap.value?.content || busy.value) return;
    const bookmarkId = props.bookmarkId;
    const version = contextVersion;
    summarizing.value = true;
    try {
      const res = await apiBasePost('/api/bookmark/summarize', { id: bookmarkId, force: true }, { silent: true });
      if (bookmarkId !== props.bookmarkId || version !== contextVersion || !visible.value) return;
      if (res?.status === 200 && res.data?.ok) {
        message.success(t('bookmarkMg.aiSummaryGenerated'));
        recordOperation({
          module: '书签详情',
          operation: `生成网页存档 AI 摘要成功【${snap.value?.title || bookmarkId}】`,
        });
        await loadSnap();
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
      if (!isVisible || !bookmarkId || !user.id) return;
      await loadSnap();
    },
    { immediate: true, flush: 'sync' },
  );
</script>

<style scoped lang="less">
  /* 固定宽度:约束 BModal 的 min-width:max-content,否则长文本会把弹框撑到整行宽 */
  .bsnap {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    /* ui-density-fixed: Keep the original viewport clearance for modal padding and narrow windows. */
    width: min(var(--ui-layout-600, 600px), calc(90vw - 40px));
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
  .bsnap--compact {
    width: var(--ui-layout-460, 460px);
  }
  .bsnap-failure-body {
    display: flex;
    gap: var(--ui-space-12, 12px);
    padding-block: var(--ui-space-4, 4px);
    overflow-wrap: anywhere;
    > div { min-width: 0; }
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
  .bsnap--compact .bsnap-recovery-actions {
    border-top: 1px solid var(--surface-border-color);
    padding-top: var(--ui-space-16, 16px);
  }
  .bsnap-failure + .bsnap-bar {
    border-top: 1px solid var(--surface-border-color);
    padding-top: var(--ui-space-12, 12px);
    align-items: center;
    :deep(.space-body) { width: auto; }
  }
  .bsnap-bar > :deep(.b_btn) {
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
    strong { font-weight: 600; }
  }
  .bsnap-time {
    min-width: 0;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    overflow-wrap: anywhere;
  }
  .bsnap-bar :deep(.space-body) {
    width: auto;
    max-width: 100%;
    flex-wrap: wrap;
    margin-inline-start: auto;
  }
  /* 按各语言的常态文案预留宽度，加载时按钮和相邻操作保持原位。 */
  .bsnap-action-label {
    display: grid;
    &::before {
      content: attr(data-label);
      visibility: hidden;
    }
    &::before, > span { grid-area: 1 / 1; }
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
    border-radius: 12px;
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
    background: var(--workspace-purple-selected);
  }
  .bsnap-summary-head {
    color: var(--workspace-purple-text);
    margin-bottom: var(--ui-space-6, 6px);
  }
  .bsnap-summary-body {
    display: grid;
    gap: var(--ui-space-6, 6px);
    p, ul { margin: 0; }
    p { white-space: pre-wrap; }
    ul {
      list-style: disc;
      padding-inline-start: var(--ui-space-18, 18px);
    }
    li::marker { color: var(--workspace-purple-text); }
    li + li { margin-top: var(--ui-space-4, 4px); }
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
    font-size: var(--ui-font-18, 18px);
    line-height: 1.5;
    font-weight: 700;
    margin-bottom: var(--ui-space-8, 8px);
  }
  .bsnap-text {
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
      width: calc(90vw - 32px);
    }
    .bsnap-bar :deep(.space-body) {
      width: 100%;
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
