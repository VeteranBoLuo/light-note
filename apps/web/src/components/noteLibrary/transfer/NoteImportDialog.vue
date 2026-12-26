<template>
  <BModal
    v-model:visible="store.visible"
    :title="heading"
    width="min(var(--ui-layout-1080, 1080px), calc(100% - 32px))"
    height="min(86vh, var(--ui-layout-700, 700px))"
    fullscreen-mobile
    :mask-closable="false"
    :show-footer="false"
    modal-class="note-import-modal"
    content-class="note-import-modal__content"
    initial-focus=".note-import"
  >
    <template #title>
      <div class="note-import-head">
        <BButton
          v-if="canGoBack"
          type="ghost"
          icon-only
          class="note-import-head__back"
          :aria-label="t('note.back')"
          @click="goBack"
        >
          <SvgIcon :src="icon.noteDetail.back" size="18" aria-hidden="true" />
        </BButton>
        <span class="note-import-head__title">{{ heading }}</span>
        <BButton
          v-if="screen !== 'records' && !previewing"
          type="ghost"
          class="note-import-head__target"
          :class="{ 'is-fixed': !canRetarget }"
          :disabled="!canRetarget"
          :title="parentPath"
          :aria-label="t('noteTransfer.changeTarget', { name: parentName })"
          @click="picking = true"
        >
          <SvgIcon :src="parentId ? icon.resource.note : icon.noteTree.root" size="16" aria-hidden="true" />
          <span>{{ parentName }}</span>
          <SvgIcon v-if="canRetarget" :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
        </BButton>
      </div>
    </template>
    <template #headerActions>
      <BCheckbox
        v-if="previewing && active && active.status !== 'failed' && active.type !== 'folder'"
        controlled
        class="note-import-head__pick"
        :checked="active.selected"
        @change="toggleNotes([active.id])"
      >
        {{ t('noteTransfer.importThis') }}
      </BCheckbox>
      <BButton
        v-else-if="screen === 'records' && clearable && !detailLayer.active.value"
        type="ghost"
        @click="recordsRef?.clearDone()"
      >
        {{ t('noteTransfer.clearDone') }}
      </BButton>
      <BButton
        v-else-if="screen === 'pick' || screen === 'result'"
        type="ghost"
        class="note-import-head__records"
        :icon-only="mobile"
        :aria-label="t('noteTransfer.records')"
        @click="openRecords"
      >
        <SvgIcon :src="icon.noteDetail.history" size="18" aria-hidden="true" />
        <template v-if="!mobile">{{ t('noteTransfer.records') }}</template>
      </BButton>
    </template>

    <div class="note-import" tabindex="-1" @keydown.esc="onEscape">
      <NoteImportRecords
        v-if="screen === 'records'"
        ref="recordsRef"
        v-model:detail-open="detailOpen"
        :mobile="mobile"
        @pick="restart"
        @open-task="openTask"
        @open-note="openNote"
        @open-library="openLibrary"
        @clearable="clearable = $event"
      />
      <BLoading
        v-else-if="screen === 'opening'"
        class="note-import__opening"
        delayed
        loading
        :title="t('noteTransfer.opening')"
      />
      <NoteImportPick
        v-else-if="screen === 'pick' || screen === 'reading'"
        :mobile="mobile"
        :over="over"
        :busy="reading"
        :canceling="busy === 'cancel'"
        :problem="problem"
        :pending="pending"
        @pick="pick"
        @cancel="cancelReading"
        @resume="pending && openTask(pending.id)"
        @cloud="sendToCloud"
      />
      <template v-else-if="task">
        <div v-if="screen === 'review'" class="note-import__columns">
          <NoteImportList
            v-show="!previewing"
            v-model:only-attention="onlyAttention"
            mode="review"
            :rows="rows"
            :mobile="mobile"
            :active-id="activeId"
            :selected="selectedCount"
            :total="importable.length"
            :attention="attentionCount"
            :has-folders="hasFolders"
            :keep-folders="keepFolders"
            @toggle-all="toggleNotes(importable.map((item) => item.id))"
            @toggle="toggleRow"
            @fold="toggleFold"
            @activate="activate"
            @keep-folders="setKeepFolders"
          />
          <NoteImportPaper
            v-if="active && (!mobile || previewing)"
            :task-id="task.id"
            :item="active"
            :folder="active.type === 'folder' ? { count: tree.notesUnder.get(active.id)?.length || 0 } : null"
            :keep-folders="keepFolders"
            :editable="active.status === 'ready' && active.type !== 'folder'"
            @title="renameActive"
            @title-blur="restoreTitle"
            @navigate="navigate"
          />
          <NoteImportStage v-else-if="!mobile" :title="t('noteTransfer.cannotImport')" full />
        </div>
        <div v-else class="note-import__columns">
          <NoteImportList
            v-if="!mobile"
            :mode="screen === 'running' ? 'running' : 'result'"
            :rows="rows"
            :mobile="mobile"
            :marks="marks"
            @fold="toggleFold"
            @activate="(row) => row.item?.noteId && openNote(row.item.noteId)"
          />
          <NoteImportStage
            :title="outcome.title"
            :description="outcome.description"
            :state="outcome.state"
            :failed="outcome.failed"
            full
            live
          >
            <BProgress
              v-if="screen === 'running'"
              class="note-import__progress"
              :percent="percent"
              trail-color="var(--note-import-track)"
              :aria-label="outcome.title"
            />
            <div v-if="outcome.failures.length" class="note-import__failures">
              <NoteImportMark mark="failed" />
              <div v-if="outcome.failures.length === 1">
                <strong>{{ t('noteTransfer.failedOne', { name: outcome.failures[0].title }) }}</strong>
                <small>{{ t(noteImportErrorKey(outcome.failures[0].errorCode)) }}</small>
              </div>
              <div v-else-if="!mobile">
                <strong>{{ t('noteTransfer.failedCount', { count: outcome.failures.length }) }}</strong>
                <small>{{ t('noteTransfer.failedList') }}</small>
              </div>
              <ul v-else>
                <li v-for="item in outcome.failures.slice(0, 20)" :key="item.id">
                  <strong>{{ item.title }}</strong>
                  <small>{{ t(noteImportErrorKey(item.errorCode)) }}</small>
                </li>
              </ul>
            </div>
          </NoteImportStage>
        </div>
      </template>

      <footer v-if="footer && !previewing" class="note-import__footer">
        <BButton
          type="ghost"
          :disabled="Boolean(busy)"
          :loading="footer.secondary.loading"
          @click="footer.secondary.run"
        >
          {{ footer.secondary.label }}
        </BButton>
        <BButton
          v-if="footer.extra"
          class="note-import__extra"
          type="secondary"
          :loading="footer.extra.loading"
          @click="footer.extra.run"
        >
          {{ footer.extra.label }}
        </BButton>
        <BButton
          type="primary"
          :disabled="footer.primary.disabled"
          :loading="footer.primary.loading"
          @click="footer.primary.run"
        >
          {{ footer.primary.label }}
        </BButton>
      </footer>
    </div>
    <NoteDirectoryPicker v-model:visible="picking" :initial-parent-id="parentId" @selected="retarget" />
  </BModal>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import type { NoteImportItem, NoteImportRecord, NoteImportTask } from '@lightnote/shared/note-transfer';
  import { NOTE_IMPORT_LIMITS } from '@lightnote/shared/note-transfer';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useMobileLayer } from '@/composables/useMobileLayer';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import icon from '@/config/icon';
  import { apiBasePost } from '@/http/request';
  import { useNoteImportStore } from '@/store';
  import useCloudUploadStore from '@/store/cloudUpload';
  import { isActiveImport } from '@/store/noteImport';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { isPermanentImportError, noteImportErrorKey, noteImportPauseKey } from '@/utils/noteImportError';
  import { NoteImportSelectionError, pickedFromDrop, type PickedImportFile } from '@/utils/noteImportFiles';
  import {
    buildNoteImportRows,
    isImportable,
    noteImportAttention,
    noteImportMarks,
    noteImportName,
    noteImportRecordName,
    noteImportTime,
    noteImportTree,
    type NoteImportRow,
  } from '@/utils/noteImportPresentation';
  import NoteDirectoryPicker from '../tree/NoteDirectoryPicker.vue';
  import NoteImportList from './NoteImportList.vue';
  import NoteImportMark from './NoteImportMark.vue';
  import NoteImportPaper from './NoteImportPaper.vue';
  import NoteImportPick from './NoteImportPick.vue';
  import NoteImportRecords from './NoteImportRecords.vue';
  import NoteImportStage from './NoteImportStage.vue';

  const store = useNoteImportStore();
  const cloudUpload = useCloudUploadStore();
  const router = useRouter();
  const { t, locale } = useI18n();
  const mobile = useMobileLayout();
  const recordsLayer = useMobileLayer(mobile);
  const detailLayer = useMobileLayer(mobile);
  const previewLayer = useMobileLayer(mobile);
  const previewing = previewLayer.active;

  const task = ref<NoteImportTask | null>(null);
  const taskId = ref('');
  const opening = ref(false);
  const busy = ref<'' | 'start' | 'stop' | 'cancel' | 'abandon'>('');
  const problem = ref<{ title: string; description: string; toCloud?: boolean } | null>(null);
  const rejected = ref<File[]>([]);
  const pending = ref<{ id: string; name: string; count: number; time: string } | null>(null);
  const over = ref(false);
  const picking = ref(false);
  const clearable = ref(false);
  const recordsRef = ref<InstanceType<typeof NoteImportRecords> | null>(null);
  const parentId = ref<string | null>(null);
  const parentTitle = ref('');
  const parentPath = ref('');
  /** 每次打开或换一批都递增，晚到的结果据此丢弃。 */
  let session = 0;

  const live = computed(() => store.tasks[taskId.value] || null);
  const status = computed(() => task.value?.status || '');
  const screen = computed(() => {
    if (recordsLayer.active.value) return 'records';
    if (opening.value) return 'opening';
    if (store.upload || status.value === 'parsing') return 'reading';
    if (status.value === 'review') return 'review';
    if (['queued', 'running'].includes(status.value)) return 'running';
    if (task.value && (['completed', 'paused'].includes(status.value) || finished.value.length)) return 'result';
    return 'pick';
  });
  const heading = computed(() => {
    if (screen.value === 'records')
      return t(detailLayer.active.value && mobile.value ? 'noteTransfer.recordDetail' : 'noteTransfer.records');
    return previewing.value ? t('noteTransfer.preview') : t('noteTransfer.importTo');
  });
  const parentName = computed(() => (parentId.value ? parentTitle.value || '…' : t('note.knowledgeRoot')));
  const canRetarget = computed(() => screen.value === 'pick' || screen.value === 'review');
  const canGoBack = computed(() => previewing.value || recordsLayer.active.value);
  const detailOpen = computed({
    get: () => detailLayer.active.value,
    set: (value) => (value ? detailLayer.enter() : detailLayer.leave()),
  });
  function goBack() {
    if (previewing.value) previewLayer.leave();
    else if (detailLayer.active.value) detailLayer.leave();
    else recordsLayer.leave();
  }
  function onEscape(event: KeyboardEvent) {
    // 手机全屏的下一级先退回上一级；桌面端交给弹窗自己关闭。
    if (!mobile.value || !canGoBack.value) return;
    event.preventDefault();
    event.stopPropagation();
    goBack();
  }

  // ———— 清单与核对 ————
  const folded = reactive(new Set<string>());
  const onlyAttention = ref(false);
  const activeId = ref('');
  const keepFolders = ref(true);
  const items = computed(() => task.value?.items || []);
  const tree = computed(() => noteImportTree(items.value));
  const importable = computed(() => items.value.filter(isImportable));
  const selectedCount = computed(() => importable.value.filter((item) => item.selected).length);
  const hasFolders = computed(() => items.value.some((item) => item.parentItemId));
  const attentionCount = computed(
    () =>
      importable.value.filter((item) => noteImportAttention(item).length).length +
      items.value.filter((item) => item.status === 'failed').length +
      (task.value?.source?.skippedCount || 0),
  );
  const active = computed(() => tree.value.byId.get(activeId.value) || null);
  const rows = computed(() =>
    buildNoteImportRows(
      items.value,
      {
        mode: screen.value === 'review' ? 'review' : screen.value === 'running' ? 'running' : 'result',
        keepFolders: keepFolders.value,
        folded,
        onlyAttention: screen.value === 'review' && onlyAttention.value,
        source: task.value?.source,
      },
      t,
    ),
  );
  function toggleFold(id: string) {
    if (!folded.delete(id)) folded.add(id);
  }
  function activate(row: NoteImportRow) {
    if (!row.item) return;
    activeId.value = row.id;
    if (mobile.value) previewLayer.enter();
  }
  function navigate(id: string) {
    if (tree.value.byId.has(id)) activeId.value = id;
  }
  function toggleRow(row: NoteImportRow) {
    toggleNotes(row.kind === 'folder' ? tree.value.notesUnder.get(row.id) || [] : [row.id]);
  }
  /** 已经全部选中时改为全部不选，否则补齐选中。 */
  function toggleNotes(ids: string[]) {
    const targets = ids.map((id) => tree.value.byId.get(id)!).filter(Boolean);
    const selected = targets.some((item) => !item.selected);
    for (const item of targets) {
      if (item.selected === selected) continue;
      item.selected = selected;
      remember(item.id, { selected });
    }
  }
  function renameActive(title: string) {
    if (!active.value) return;
    active.value.title = title;
    if (title.trim()) remember(active.value.id, { title });
  }
  /** 标题不能为空，清空后离开就用文件名补回来。 */
  function restoreTitle() {
    const item = active.value;
    if (!item || item.title.trim()) return;
    renameActive(
      item.sourceName
        .split('/')
        .pop()!
        .replace(/\.[^.]+$/, '') || item.sourceName,
    );
  }
  function setKeepFolders(value: boolean) {
    keepFolders.value = value;
    draft.keepFolders = value;
    scheduleDraft();
  }

  // ———— 边改边存，关窗或换设备都接得上 ————
  const draft: {
    keepFolders?: boolean;
    parentId?: string | null;
    items: Map<string, { title?: string; selected?: boolean }>;
  } = {
    items: new Map(),
  };
  let draftTimer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<void> | null = null;
  function remember(id: string, change: { title?: string; selected?: boolean }) {
    draft.items.set(id, { ...draft.items.get(id), ...change });
    scheduleDraft();
  }
  function scheduleDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => void flushDraft().catch(() => undefined), 600);
  }
  function clearDraft() {
    clearTimeout(draftTimer);
    draft.items.clear();
    delete draft.keepFolders;
    delete draft.parentId;
  }
  async function flushDraft(): Promise<void> {
    clearTimeout(draftTimer);
    if (saving) await saving.catch(() => undefined);
    if (!task.value || (!draft.items.size && draft.keepFolders === undefined && draft.parentId === undefined)) return;
    const changes = new Map(draft.items);
    const body = {
      id: task.value.id,
      ...(draft.keepFolders === undefined ? {} : { keepFolders: draft.keepFolders }),
      ...(draft.parentId === undefined ? {} : { parentId: draft.parentId }),
      items: [...changes].map(([id, change]) => ({ id, ...change })),
    };
    clearDraft();
    saving = store
      .call('draft', body)
      .then(() => undefined)
      .catch((error) => {
        // 没存上的放回去，下次修改、关窗或开始导入时再存；期间的新改动优先。
        if (task.value?.id === body.id) {
          for (const [id, change] of changes) draft.items.set(id, { ...change, ...draft.items.get(id) });
          draft.keepFolders ??= body.keepFolders;
          if (draft.parentId === undefined && 'parentId' in body) draft.parentId = body.parentId;
        }
        throw error;
      });
    try {
      await saving;
    } finally {
      saving = null;
    }
  }

  // ———— 导入位置 ————
  async function loadParent(id: string | null) {
    parentId.value = id;
    parentTitle.value = '';
    parentPath.value = '';
    if (!id) return;
    const current = session;
    const response = await apiBasePost('/api/note/queryNoteBreadcrumb', { noteId: id }, { silent: true }).catch(
      () => null,
    );
    if (current !== session || parentId.value !== id || !response) return;
    const trail: { title: string }[] = response.data?.items || [];
    if (trail.length) {
      parentTitle.value = trail[trail.length - 1].title;
      parentPath.value = trail.map((page) => page.title).join(' / ');
    } else if (canRetarget.value) retarget(null); // 原来的页面已经不在，改放到最外层。
  }
  function retarget(id: string | null) {
    void loadParent(id);
    if (screen.value !== 'review') return;
    draft.parentId = id;
    scheduleDraft();
  }

  // ———— 选文件与读取 ————
  const reading = computed(() => {
    const upload = store.upload;
    if (upload?.stage === 'packing')
      return {
        title: t('noteTransfer.packing'),
        description: t('noteTransfer.packingHint', { count: upload.count }),
        percent: upload.percent,
      };
    if (upload)
      return {
        title: t('noteTransfer.uploading', { percent: upload.percent }),
        description: t('noteTransfer.uploadingHint'),
        percent: upload.percent,
      };
    if (status.value !== 'parsing') return null;
    const progress = live.value?.progress;
    const total = progress?.filesTotal || 0;
    return {
      title: total ? t('noteTransfer.reading', { done: progress!.filesDone, total }) : t('noteTransfer.preparing'),
      description: t(store.stale ? 'noteTransfer.stale' : 'noteTransfer.readingHint'),
      percent: total ? (progress!.filesDone / total) * 100 : null,
    };
  });
  const megabytes = (size = 0) => Math.ceil(size / 1024 / 1024);
  function describe(error: any) {
    if (!(error instanceof NoteImportSelectionError))
      return { title: t('noteTransfer.problem.title'), description: t(noteImportErrorKey(error?.code)) };
    const { name = '', extension = '', count = 0, size } = error.params;
    const kind =
      error.code !== 'unsupported'
        ? error.code
        : ['pdf', 'image', 'doc'].includes(extension)
          ? extension
          : ['rar', '7z', 'tar', 'gz', 'tgz'].includes(extension)
            ? 'archive'
            : 'other';
    const limit = kind === 'bytes' ? megabytes(NOTE_IMPORT_LIMITS.uploadBytes) : NOTE_IMPORT_LIMITS.documents;
    return {
      title: t(`noteTransfer.problem.${kind}`, { name, count, size: megabytes(size), limit }),
      description: t(`noteTransfer.problem.${kind}Hint`),
      toCloud: kind === 'pdf' || kind === 'image',
    };
  }
  async function pick(files: PickedImportFile[]) {
    if (!files.length || store.upload) return;
    clearTask();
    rejected.value = files.map(({ file }) => file);
    await attach(store.start(files, parentId.value));
  }
  /** 接上正在进行的上传；窗口已经关掉时，失败改用提示告诉用户。 */
  async function attach(work: Promise<string | null>) {
    const current = session;
    try {
      const id = await work;
      if (id && current === session) await loadTask(id);
    } catch (error) {
      if (current === session) problem.value = describe(error);
      else message.error(describe(error).title);
    }
  }
  async function cancelReading() {
    if (store.upload) return store.cancelUpload();
    busy.value = 'cancel';
    await discard();
  }
  function sendToCloud() {
    const files = rejected.value;
    void leaveThen(() => cloudUpload.enqueue(files));
  }

  async function loadTask(id: string) {
    const current = session;
    taskId.value = id;
    const next = await store.call<NoteImportTask>('detail', { id });
    if (current !== session) return;
    if (next.status === 'uploading' && next.uploadBytes) {
      await store.call('parse', { id });
      if (current !== session) return;
      next.status = 'parsing';
    }
    const first = task.value?.id !== id;
    task.value = next;
    keepFolders.value = next.keepFolders !== false;
    if (isActiveImport(next.status)) store.track(next);
    else store.forget(id);
    if (first || parentId.value !== next.parentId) void loadParent(next.parentId);
    if (next.status === 'review' && !active.value) {
      clearDraft();
      activeId.value =
        (importable.value.find((item) => item.selected) || importable.value[0] || items.value[0])?.id || '';
    }
    if (next.status === 'failed' || next.status === 'expired')
      problem.value = {
        title: t('noteTransfer.problem.title'),
        description: t(
          noteImportErrorKey(next.status === 'expired' ? 'NOTE_IMPORT_SOURCE_UNAVAILABLE' : next.errorCode),
        ),
      };
  }
  async function openTask(id: string) {
    session++;
    clearTask();
    opening.value = true;
    await Promise.all([detailLayer.exit(), recordsLayer.exit()]);
    const current = session;
    try {
      await loadTask(id);
    } catch (error: any) {
      if (current === session) {
        taskId.value = '';
        problem.value = { title: t('noteTransfer.problem.title'), description: t(noteImportErrorKey(error?.code)) };
      }
    } finally {
      if (current === session) opening.value = false;
    }
  }
  function clearTask() {
    clearDraft();
    task.value = null;
    taskId.value = '';
    problem.value = null;
    activeId.value = '';
    onlyAttention.value = false;
    folded.clear();
    busy.value = '';
  }
  async function restart() {
    session++;
    clearTask();
    await detailLayer.exit();
    await recordsLayer.exit();
    void findPending();
  }
  async function discard() {
    const id = taskId.value;
    const current = session;
    try {
      await store.call('dismiss', { id });
      store.forget(id);
      if (current === session) await restart();
    } catch (error: any) {
      if (current !== session) return;
      busy.value = '';
      message.error(t(noteImportErrorKey(error?.code)));
    }
  }
  function abandon() {
    const name = noteImportName(task.value?.source, importable.value[0]?.title, importable.value.length, t);
    Alert.alert({
      title: t('noteTransfer.abandon'),
      content: t('noteTransfer.abandonHint', { name }),
      okText: t('noteTransfer.giveUp'),
      okType: 'danger',
      onOk: () => {
        busy.value = 'abandon';
        void discard();
      },
    });
  }
  async function findPending() {
    const current = session;
    pending.value = null;
    const records = await store.call<NoteImportRecord[]>('list').catch(() => []);
    if (current !== session) return;
    const record = records.find(
      ({ status, uploadBytes }) => status === 'review' || (status === 'uploading' && uploadBytes),
    );
    if (record)
      pending.value = {
        id: record.id,
        name: noteImportRecordName(record, t),
        count: record.itemCount,
        time: noteImportTime(record.createTime, t, locale.value),
      };
  }

  // ———— 写入与结果 ————
  const notesOf = (list: NoteImportItem[]) => list.filter((item) => item.type !== 'folder' && item.selected);
  const finished = computed(() => notesOf(items.value).filter((item) => item.status === 'completed'));
  const counts = computed(
    () => live.value?.counts || { total: notesOf(items.value).length, completed: finished.value.length, failed: 0 },
  );
  const percent = computed(() =>
    counts.value.total ? ((counts.value.completed + counts.value.failed) / counts.value.total) * 100 : 0,
  );
  const marks = computed(() =>
    noteImportMarks(items.value, live.value?.progress?.currentItemId, screen.value === 'running'),
  );
  const outcome = computed(() => {
    if (screen.value === 'running') {
      const queued = status.value === 'queued';
      return {
        title: queued
          ? t('noteTransfer.waiting')
          : t('noteTransfer.importing', {
              done: counts.value.completed + counts.value.failed,
              total: counts.value.total,
            }),
        description: t(store.stale ? 'noteTransfer.stale' : 'noteTransfer.importingHint'),
        state: 'in' as const,
        failed: false,
        failures: [] as NoteImportItem[],
      };
    }
    const failures = notesOf(items.value).filter((item) => item.status === 'failed');
    const done = finished.value.length;
    const left = notesOf(items.value).length - done - failures.length;
    if (left > 0)
      return {
        title: t('noteTransfer.stoppedTitle', { count: done }),
        description: t(
          status.value === 'paused' ? noteImportPauseKey(task.value?.errorCode) : 'noteTransfer.expiredHint',
          { count: left },
        ),
        state: 'in' as const,
        failed: false,
        failures,
      };
    const inFolders = items.value.some((item) => item.type === 'folder' && item.status === 'completed');
    return {
      title: done ? t('noteTransfer.doneTitle', { count: done }) : t('noteTransfer.noneTitle'),
      description: done
        ? t(inFolders ? 'noteTransfer.doneFolders' : 'noteTransfer.doneHint', { name: parentName.value })
        : t('noteTransfer.noneHint'),
      state: done ? ('done' as const) : ('in' as const),
      failed: !done,
      failures,
    };
  });
  const footer = computed(() => {
    if (screen.value === 'review')
      return {
        secondary: { label: t('noteTransfer.abandon'), loading: busy.value === 'abandon', run: abandon },
        extra: null,
        primary: {
          label: t('noteTransfer.submit', { count: selectedCount.value }),
          disabled: !selectedCount.value || Boolean(busy.value),
          loading: busy.value === 'start',
          run: () => begin(),
        },
      };
    if (screen.value === 'running')
      return {
        secondary: {
          label: t(busy.value === 'stop' ? 'noteTransfer.stopping' : 'noteTransfer.stop'),
          loading: busy.value === 'stop',
          run: stop,
        },
        extra: null,
        primary: {
          label: t('noteTransfer.background'),
          disabled: false,
          loading: false,
          run: () => leaveThen(() => undefined),
        },
      };
    if (screen.value !== 'result') return null;
    const paused = status.value === 'paused';
    const retryable =
      status.value === 'completed' && outcome.value.failures.some((item) => !isPermanentImportError(item.errorCode));
    const again =
      paused || retryable
        ? { label: t(paused ? 'noteTransfer.continue' : 'noteTransfer.retry'), run: () => begin() }
        : null;
    const library = {
      label: t('noteTransfer.viewInLibrary'),
      run: () => openLibrary(parentTitle.value ? parentId.value : null),
    };
    const more = { label: t('noteTransfer.importMore'), run: restart };
    const close = { label: t('common.close'), run: () => leaveThen(() => undefined) };
    // 停下时先接着导；一篇都没成功时没有东西可看，给下一步；其余情况去看结果。
    const [secondary, extra, primary] = paused
      ? [more, finished.value.length ? library : null, again!]
      : finished.value.length
        ? [more, again, library]
        : again
          ? [more, null, again]
          : [close, null, more];
    const starting = busy.value === 'start';
    return {
      secondary: { ...secondary, loading: false },
      extra: extra && { ...extra, loading: extra === again && starting },
      primary: { ...primary, disabled: Boolean(busy.value), loading: primary === again && starting },
    };
  });

  async function begin(acknowledged = false) {
    const id = taskId.value;
    if (!id || busy.value) return;
    const current = session;
    busy.value = 'start';
    try {
      await flushDraft();
      const next = await store.call<NoteImportTask>('start', { id, shareExposureAcknowledged: acknowledged });
      if (current !== session) return;
      task.value = next;
      store.track(next);
    } catch (error: any) {
      if (current !== session) return;
      if (error?.code === 'NOTE_SHARE_EXPOSURE_CONFIRMATION_REQUIRED')
        Alert.alert({
          title: t('noteTransfer.shareTitle'),
          content: t('noteTransfer.share', { name: parentName.value }),
          okText: t('noteTransfer.continue'),
          onOk: () => {
            if (current === session) void begin(true);
          },
        });
      else {
        message.error(t(noteImportErrorKey(error?.code)));
        // 没收到回应时，任务可能其实已经开始或变了状态，以服务端为准。
        if (!error?.code || error.code === 'NOTE_IMPORT_STATE') await loadTask(id).catch(() => undefined);
      }
    } finally {
      if (current === session) busy.value = '';
    }
  }
  async function stop() {
    if (busy.value) return;
    const current = session;
    busy.value = 'stop';
    try {
      await store.call('stop', { id: taskId.value });
      void store.refresh();
    } catch (error: any) {
      if (current !== session) return;
      busy.value = '';
      message.error(t(noteImportErrorKey(error?.code)));
    }
  }
  // 后台状态变了就换画面；读完和导完时再取一次完整内容。
  watch(
    () => live.value?.status,
    async (next) => {
      if (!next || !task.value || next === task.value.status || !store.visible) return;
      if (isActiveImport(next)) {
        task.value.status = next;
        return;
      }
      const current = session;
      await loadTask(taskId.value).catch(() => undefined);
      if (current === session) busy.value = '';
    },
  );

  // ———— 打开、关闭与离开 ————
  async function openRecords() {
    recordsLayer.enter();
  }
  async function leaveThen(next: () => unknown) {
    for (const layer of [previewLayer, detailLayer, recordsLayer]) await layer.exit();
    await closeCurrentMobileOverlayThen(() => {
      store.visible = false;
    }, next);
  }
  const openNote = (id: string) => leaveThen(() => router.push({ name: 'noteDetail', params: { id } }));
  const openLibrary = (id: string | null) =>
    leaveThen(() => router.push({ name: 'noteLibrary', query: id ? { parent: id } : {} }));

  watch(
    () => store.request,
    (request) => {
      if (!request) return;
      session++;
      clearTask();
      opening.value = false;
      if (request.kind === 'task') void openTask(request.id);
      else {
        void loadParent(store.upload ? store.upload.parentId : request.parentId);
        if (store.uploading) void attach(store.uploading);
        else void findPending();
      }
    },
    { immediate: true },
  );
  watch(
    () => store.visible,
    (visible) => {
      if (visible) return;
      void flushDraft().catch(() => undefined);
      session++;
      // 导入结果已经看过，不再用进度卡重复提醒。
      if (task.value && !isActiveImport(task.value.status)) store.forget(task.value.id);
      clearTask();
      pending.value = null;
      picking.value = false;
      over.value = false;
      for (const layer of [previewLayer, detailLayer, recordsLayer]) layer.active.value = false;
    },
  );
  watch(screen, async (next) => {
    await nextTick();
    if (next !== 'review') document.querySelector<HTMLElement>('.note-import')?.focus({ preventScroll: true });
  });

  /** 弹窗打开时整个窗口都能放文件，也不会因为拖偏而离开当前页面。 */
  const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types || []).includes('Files');
  function onDrag(event: DragEvent) {
    if (!store.visible || !hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.type === 'dragleave') {
      if (!event.relatedTarget) over.value = false;
      return;
    }
    const accepts = screen.value === 'pick' && !picking.value;
    if (event.dataTransfer) event.dataTransfer.dropEffect = accepts ? 'copy' : 'none';
    if (event.type !== 'drop') {
      over.value = accepts;
      return;
    }
    over.value = false;
    if (accepts)
      void pickedFromDrop(event.dataTransfer)
        .then(pick)
        .catch(() => {
          problem.value = { title: t('noteTransfer.problem.title'), description: t('noteTransfer.error.parse') };
        });
  }
  const DRAG_EVENTS = ['dragenter', 'dragover', 'dragleave', 'drop'] as const;
  DRAG_EVENTS.forEach((name) => window.addEventListener(name, onDrag, true));
  onBeforeUnmount(() => {
    session++;
    clearTimeout(draftTimer);
    DRAG_EVENTS.forEach((name) => window.removeEventListener(name, onDrag, true));
  });
</script>

<style lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  /* 弹窗外壳挂在 body 下，标题栏和内容区的留白在这里统一调整。 */
  .modal-view.note-import-modal {
    overflow: hidden;
    border-radius: 16px;
    background: var(--menu-body-bg-color);
    > .modal-header {
      gap: .ui-space(4px) [];
      min-height: .ui-layout(60px) [];
      box-sizing: border-box;
      padding: .ui-space(8px) [] .ui-space(16px) [] .ui-space(8px) [] .ui-space(24px) [];
      border-bottom-color: var(--surface-divider-color);
    }
    > .modal-content.note-import-modal__content {
      display: flex;
      flex-direction: column;
      padding: 0;
      overflow: hidden;
    }
  }
  .modal-view.note-import-modal.is-mobile-fullscreen {
    border-radius: 0;
    > .modal-header {
      padding-inline: .ui-space(16px) [] .ui-space(8px) [];
    }
  }
</style>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .note-import {
    --note-import-stage: linear-gradient(168deg, #f8f6ff 0%, #efebff 46%, #fdf0e6 100%);
    --note-import-stage-sub: #5f5c78;
    --note-import-track: #d8d2fa;
    --s1a: #dcd6fc;
    --s1b: #ece9fe;
    --s2a: #c3baf8;
    --s2b: #d9d3fb;
    --s3a: #a79df2;
    --s3b: #bdb4f7;
    --sg: #ffe2c4;
    --sgo: 0.95;
    --sua: #ffe6c8;
    --sub2: #fbc496;
    --sno: #ffffff80;
    --st1: #7a6fe2;
    --st2: #9288ea;
    --sln: #8d83ee;
    --ssp: #fff;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    outline: 0;
    color: var(--text-color);
  }
  html[data-theme='night'] .note-import {
    --note-import-stage: linear-gradient(168deg, #2c2a3c 0%, #322e4b 52%, #403747 100%);
    --note-import-stage-sub: #bdbad0;
    --note-import-track: #4b4670;
    --s1a: #48436e;
    --s1b: #3b375c;
    --s2a: #3f3968;
    --s2b: #383358;
    --s3a: #352f5d;
    --s3b: #2b274a;
    --sg: #a98654;
    --sgo: 0.42;
    --sua: #f6dcae;
    --sub2: #d6ad6d;
    --sno: #ffffff14;
    --st1: #27234a;
    --st2: #2e2a53;
    --sln: #8078c9;
    --ssp: #c9c3ff;
  }
  .note-import-head {
    display: flex;
    align-items: center;
    gap: .ui-space(6px) [];
    min-width: 0;
  }
  .note-import-head__back.b_btn {
    flex: none;
    margin-inline-start: calc(-1 * .ui-space(10px) []);
  }
  .note-import-head__title {
    flex: none;
    font-size: .ui-font(17px) [];
    font-weight: 600;
    white-space: nowrap;
  }
  .note-import-head__target.b_btn {
    gap: .ui-space(7px) [];
    min-width: 0;
    max-width: .ui-layout(420px) [];
    height: .ui-control(34px) [];
    padding: 0 .ui-space(8px) [] 0 .ui-space(10px) [];
    border-radius: 9px;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: .ui-font(15px) [];
    font-weight: 600;
  }
  .note-import-head__target > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .note-import-head__target.is-fixed.b_btn {
    padding-inline-start: .ui-space(2px) [];
    background: none;
    cursor: default;
  }
  .note-import-head__target.is-fixed {
    --button-disabled-fg: var(--text-color);
  }
  .note-import-head__records.b_btn {
    flex: none;
    gap: .ui-space(6px) [];
  }
  .note-import-head__pick {
    flex: none;
    font-size: .ui-font(14px) [];
  }
  .note-import__opening {
    flex: 1;
  }
  .note-import__columns {
    display: grid;
    flex: 1;
    grid-template-columns: .ui-layout(380px) [] minmax(0, 1fr);
    min-height: 0;
  }
  .note-import__progress {
    width: .ui-layout(300px) [];
    max-width: 100%;
    margin-top: .ui-space(26px) [];
  }
  .note-import__failures {
    display: flex;
    align-items: flex-start;
    gap: .ui-space(12px) [];
    width: fit-content;
    max-width: 100%;
    box-sizing: border-box;
    margin-top: .ui-space(22px) [];
    padding: .ui-space(12px) [] .ui-space(18px) [] .ui-space(12px) [] .ui-space(14px) [];
    border-radius: 12px;
    background: var(--menu-body-bg-color);
    box-shadow: 0 8px 24px -10px rgba(42, 34, 96, 0.25);
    font-size: .ui-font(14px) [];
  }
  .note-import__failures > .note-import-mark {
    margin-top: .ui-space(2px) [];
  }
  .note-import__failures > :last-child {
    min-width: 0;
  }
  .note-import__failures strong {
    display: block;
    font-weight: 600;
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .note-import__failures small {
    display: block;
    color: var(--danger-color);
    font-size: .ui-font(13px) [];
    line-height: 1.5;
  }
  .note-import__failures ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .note-import__failures li + li {
    margin-top: .ui-space(8px) [];
  }
  .note-import__footer {
    display: flex;
    flex: none;
    align-items: center;
    gap: .ui-space(10px) [];
    min-height: .ui-layout(64px) [];
    box-sizing: border-box;
    padding: .ui-space(8px) [] .ui-space(24px) [] .ui-space(8px) [] .ui-space(14px) [];
    border-top: 1px solid var(--surface-divider-color);
  }
  .note-import__footer .b_btn {
    min-height: .ui-control(36px) [];
  }
  .note-import__footer > :first-child {
    margin-inline-end: auto;
  }
  .note-import__footer .primary_btn {
    padding-inline: .ui-space(20px) [];
    font-weight: 600;
  }
  @media (max-width: 767px) {
    .note-import-head__title {
      font-size: .ui-font(16px) [];
    }
    .note-import-head__target.b_btn,
    .note-import-head__records.b_btn,
    .note-import-head__back.b_btn {
      min-height: .ui-control(40px) [];
    }
    .note-import-head__records.b_btn,
    .note-import-head__back.b_btn {
      min-width: .ui-control(40px) [];
    }
    .note-import-head__pick {
      min-height: .ui-control(40px) [];
    }
    .note-import__columns {
      display: flex;
      flex-direction: column;
      overflow: auto;
    }
    .note-import__progress {
      width: 100%;
    }
    .note-import__footer {
      flex-wrap: wrap;
      padding: .ui-space(12px) [] .ui-space(16px) [];
      padding-bottom: calc(.ui-space(12px) [] + env(safe-area-inset-bottom));
    }
    .note-import__footer .b_btn {
      min-height: .ui-control(46px) [];
    }
    .note-import__footer .note-import__extra,
    .note-import__footer .primary_btn {
      flex: 1 0 auto;
      padding-inline: .ui-space(12px) [];
    }
    .note-import__footer > :first-child {
      margin-inline-end: 0;
    }
  }
</style>
