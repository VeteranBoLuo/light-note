<template>
  <!-- 数据与备份：内嵌状态面板负责一键备份、进度与下载；弹框只用于自定义内容和查看未完成项目。 -->
  <div class="data-backup" :class="{ 'is-stacked': stacked }">
    <p v-if="error" role="alert" class="backup-error">{{ error }}</p>
    <BLoading delayed v-if="!ready" :loading="true" />
    <template v-else>
      <div class="backup-status" :data-state="state">
        <div class="folder-art" aria-hidden="true" v-if="!stacked"
          ><em></em><SvgIcon class="folder-mark" :src="icon.toolbox.download" size="26"
        /></div>
        <div class="backup-main" role="status">
          <BChip v-if="state !== 'unknown'" :tone="chip.tone" class="backup-chip">
            <SvgIcon :src="chip.icon" size="13" />
            {{ t(`dataExport.chip.${state}`) }}
          </BChip>
          <p class="backup-headline">{{ headline }}</p>
          <p v-if="sub" class="backup-sub">{{ sub }}</p>
          <p v-if="filesTooLarge && ['never', 'expired', 'unknown'].includes(state)" class="backup-notice">
            <SvgIcon :src="icon.message.info" size="14" />
            <span>{{ t('dataExport.filesTooLarge', { size: formatSize(summary!.fileBytes) }) }}</span>
            <BButton type="text" size="small" class="backup-link" @click="openCloudSpace">{{
              t('dataExport.openCloudSpace')
            }}</BButton>
          </p>
          <BButton v-if="state === 'partial'" type="text" size="small" class="backup-link" @click="openFailures">
            {{ t('dataExport.failures') }}
          </BButton>
        </div>
        <div class="backup-actions">
          <template v-if="state === 'running'">
            <BButton :block="stacked" :loading="busy" :disabled="!owner" @click="cancel">{{
              t('dataExport.cancelBackup')
            }}</BButton>
          </template>
          <template v-else-if="state === 'done' || state === 'partial'">
            <BButton type="primary" :block="stacked" :loading="busy" :disabled="!owner" @click="download">
              <SvgIcon :src="icon.toolbox.download" size="16" />{{ t('dataExport.downloadBackup') }}
            </BButton>
            <BButton
              type="text"
              size="small"
              class="backup-link"
              :disabled="busy || !owner"
              @click="repeatBackup"
            >
              {{ t('dataExport.rebackup') }}
            </BButton>
          </template>
          <template v-else>
            <BButton type="primary" :block="stacked" :loading="busy" :disabled="!owner" @click="submitPrimary">
              <SvgIcon :src="state === 'failed' ? icon.infrastructure.refresh : icon.toolbox.download" size="16" />
              {{ primaryLabel }}
            </BButton>
            <BButton type="text" size="small" class="backup-link" :disabled="busy || !owner" @click="openOptions">
              {{ t('dataExport.customize') }}
            </BButton>
            <p v-if="largeFiles && !filesTooLarge && state !== 'failed'" class="backup-hint">{{
              t('dataExport.largeHint')
            }}</p>
          </template>
        </div>
        <div v-if="state === 'running' && task" class="backup-progress">
          <BProgress :percent="task.total ? (task.completed / task.total) * 100 : 0" :aria-label="stageLabel" />
        </div>
      </div>
      <component
        :is="stacked ? BButton : 'div'"
        class="backup-restore"
        v-bind="stacked ? { disabled: !owner } : {}"
        @click="stacked && restoreUpload?.open()"
      >
        <span class="include-icon"><SvgIcon :src="icon.noteDetail.history" size="18" aria-hidden="true" /></span>
        <span class="include-text">
          <b>{{ t('dataRestore.title') }}</b>
          <small>{{ t('dataRestore.entryHint') }}</small>
        </span>
        <SvgIcon v-if="stacked" class="backup-restore__arrow" :src="icon.arrow_right" size="14" aria-hidden="true" />
        <BButton v-else type="secondary" :disabled="!owner" @click="restoreUpload?.open()">{{
          t('dataRestore.pick')
        }}</BButton>
      </component>
      <BUpload
        ref="restoreUpload"
        triggerless
        raw-file
        :multiple="false"
        :max-total-size="null"
        :accept="BACKUP_ACCEPT"
        @change="restoreRequest = $event[0] || null"
      />
      <section class="backup-includes" :aria-label="t('dataExport.includesTitle')">
        <h3>{{ t('dataExport.includesTitle') }}</h3>
        <p class="backup-sub">{{ t('dataExport.exclusions') }}</p>
        <div v-if="summaryFailed || latestFailed" role="status" class="backup-sub">
          {{ t(latestFailed ? 'dataExport.latestFailed' : 'dataExport.summaryFailed') }}
          <BButton type="text" size="small" :disabled="busy || loading" @click="retryStatus">
            {{ t('dataExport.reload') }}
          </BButton>
        </div>
        <ul>
          <li v-for="item in includes" :key="item.kind" :class="`is-${item.kind}`">
            <span class="include-icon"><SvgIcon :src="item.icon" size="18" /></span>
            <span class="include-text">
              <b>{{ item.title }}</b>
              <small>{{ item.hint }}</small>
            </span>
            <BButton v-if="item.kind === 'file' && filesTooLarge" type="text" size="small" @click="openCloudSpace">{{
              t('dataExport.openCloudSpace')
            }}</BButton>
            <span class="available" v-else-if="summary && item.count">{{ t('settingsRefine.included') }}</span>
          </li>
        </ul>
      </section>
    </template>

    <BModalSheet
      v-model:visible="visible"
      :title="t(mode === 'failures' ? 'dataExport.failuresTitle' : 'dataExport.title')"
      mobile-height="auto"
    >
      <p v-if="error" role="alert" class="export-error">{{ error }}</p>
      <ul v-if="mode === 'options'" class="export-list">
        <li v-for="item in choices" :key="item.type" :class="`is-${item.kind}`">
          <BCheckbox
            class="export-choice"
            :model-value="item.selected"
            :disabled="busy || item.disabled"
            @update:model-value="toggle(item.type, $event)"
          >
            <span class="include-icon"><SvgIcon :src="item.icon" size="18" /></span>
            <span class="include-text">
              <b>{{ item.title }}</b>
              <small>{{ item.hint }}</small>
            </span>
          </BCheckbox>
          <div v-if="item.type === 'notes' && item.selected" class="export-settings">
            <div class="export-setting is-format">
              <b>{{ t('dataExport.format') }}</b>
              <BRadio
                v-model:value="options.noteFormat"
                variant="segment"
                :options="formats"
                :disabled="busy"
                :aria-label="t('dataExport.format')"
              />
              <small>{{ t(`dataExport.formatHint.${options.noteFormat}`) }}</small>
            </div>
            <div class="export-setting">
              <span class="include-text">
                <b>{{ t('dataExport.images') }}</b>
                <small>{{ t('dataExport.imageHint') }}</small>
              </span>
              <BSwitch v-model:checked="options.includeImages" :disabled="busy" :aria-label="t('dataExport.images')" />
            </div>
          </div>
        </li>
      </ul>
      <ul v-else class="export-list">
        <li v-for="(failure, index) in failures" :key="index" class="export-failure include-text">
          <b>{{ failure.title }}</b>
          <small>{{ reason(failure.code) }}</small>
        </li>
      </ul>
      <template #footer>
        <BModalActions v-if="mode === 'options'">
          <template #hint
            ><span :role="empty ? 'status' : undefined">{{ selectionHint }}</span></template
          >
          <BButton type="secondary" @click="visible = false">{{ t('common.cancel') }}</BButton>
          <BButton
            type="primary"
            :loading="busy"
            :disabled="!options.types.length || !owner"
            @click="submit(options, true)"
            >{{ t('dataExport.start') }}</BButton
          >
        </BModalActions>
        <BModalActions v-else>
          <BButton v-if="hasMoreFailures" type="secondary" :loading="failureLoading" @click="loadFailures">{{
            t('dataExport.more')
          }}</BButton>
          <BButton type="secondary" @click="visible = false">{{ t('dataExport.close') }}</BButton>
        </BModalActions>
      </template>
    </BModalSheet>
  </div>
</template>
<script setup lang="ts">
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import {
    DATA_EXPORT_ACTIVE,
    DATA_EXPORT_FULL_BACKUP,
    isFullDataBackup,
    normalizeDataExportOptions,
    type DataBackupSummary,
    type DataExportOptions,
    type DataExportType,
    type DataExportTask,
    type DataExportFailure,
  } from '@lightnote/shared/data-export';
  import { useRouter } from 'vue-router';
  import { apiBasePost } from '@/http/request';
  import { isLightNoteAndroidApp, postAndroidMessage } from '@/utils/androidBridge';
  import icon from '@/config/icon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import { BACKUP_ACCEPT, restoreRequest } from '@/utils/dataRestore/request';

  type BackupState = 'unknown' | 'never' | 'running' | 'done' | 'partial' | 'expired' | 'failed';

  // stacked：手机等窄屏把操作放到说明下方，主按钮撑满宽度。
  const props = defineProps<{ owner: string; stacked?: boolean }>();
  const { t, locale } = useI18n();
  const router = useRouter();
  // 超过 1GB 的文件原件打包和下载都更慢，提前说明，不拦截。
  const LARGE_FILE_BYTES = 1024 * 1024 * 1024;
  const fullBackup = (): DataExportOptions => ({
    ...DATA_EXPORT_FULL_BACKUP,
    types: [...DATA_EXPORT_FULL_BACKUP.types],
  });

  const visible = ref(false),
    mode = ref<'options' | 'failures'>('options'),
    busy = ref(false),
    loading = ref(false),
    loaded = ref(false),
    empty = ref(false),
    error = ref('');
  const options = ref<DataExportOptions>(fullBackup());
  const task = ref<DataExportTask | null>(null),
    summary = ref<DataBackupSummary | null>(null),
    summaryFailed = ref(false),
    latestFailed = ref(false),
    failures = ref<DataExportFailure[]>([]),
    failureLoading = ref(false),
    hasMoreFailures = ref(false);
  const restoreUpload = ref<InstanceType<typeof BUpload> | null>(null);
  const formats = computed(() => [
    { label: t('dataExport.original'), value: 'original' },
    { label: 'HTML', value: 'html' },
    { label: 'Markdown', value: 'markdown' },
  ]);
  const ready = computed(() => loaded.value || !props.owner);
  const active = computed(() => !!task.value && DATA_EXPORT_ACTIVE.includes(task.value.status));

  /** 任务状态优先；没有可展示的任务时看是否备份过。 */
  const state = computed<BackupState>(() => {
    const current = task.value;
    if (active.value) return 'running';
    if (current?.canDownload) return current.status === 'partial' ? 'partial' : 'done';
    if (current?.status === 'failed') return 'failed';
    if (!summary.value || latestFailed.value) return 'unknown';
    return summary.value.lastBackup ? 'expired' : 'never';
  });
  // 进行中用品牌紫（pin），完成绿、部分完成橙、失败红；标签同时带图标和文字。
  const CHIPS: Record<BackupState, { tone: 'neutral' | 'pin' | 'success' | 'pending' | 'danger'; icon: string }> = {
    unknown: { tone: 'neutral', icon: icon.message.info },
    never: { tone: 'neutral', icon: icon.message.info },
    running: { tone: 'pin', icon: icon.todoWorkspace.clock },
    done: { tone: 'success', icon: icon.organize.check },
    partial: { tone: 'pending', icon: icon.message.warning },
    expired: { tone: 'neutral', icon: icon.todoWorkspace.clock },
    failed: { tone: 'danger', icon: icon.message.error },
  };
  const chip = computed(() => CHIPS[state.value]);

  function formatSize(bytes: number) {
    if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
    if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  function formatTime(value: number | string, withTime = true) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(locale.value, {
      month: 'short',
      day: 'numeric',
      ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
    }).format(date);
  }
  const largeFiles = computed(() => (summary.value?.fileBytes || 0) > LARGE_FILE_BYTES);
  // 文件总量超出服务器一次能打包的大小：一键备份只含笔记和书签，文件引导到云空间批量下载。
  const filesTooLarge = computed(() => summary.value?.filesFit === false);
  function fitOptions(input: DataExportOptions): DataExportOptions {
    if (!filesTooLarge.value || !input.types.includes('files')) return input;
    const types = input.types.filter((type) => type !== 'files');
    return { ...input, types: types.length ? types : ['notes', 'bookmarks'] };
  }
  const oneClickBackup = () => fitOptions(fullBackup());
  const stageLabel = computed(() => {
    const stage = task.value?.stage || '';
    if (['notes', 'bookmarks', 'files'].includes(stage)) return t(`dataExport.stage.${stage}`);
    return t(`dataExport.${['packing', 'preparing', 'queued'].includes(stage) ? stage : 'running'}`);
  });

  const headline = computed(() => {
    const current = task.value;
    switch (state.value) {
      case 'unknown':
        if (!props.owner) return t('dataExport.readOnly');
        return t(summaryFailed.value || latestFailed.value ? 'dataExport.statusUnknown' : 'dataExport.reading');
      case 'running':
        return t('dataExport.headline.running', { completed: current?.completed || 0, total: current?.total || 0 });
      case 'done':
        // 完成时把保留期重置为 24 小时，用它倒推完成时刻。
        return t('dataExport.headline.done', {
          time: formatTime(Date.parse(current!.expiresAt) - 24 * 3600 * 1000),
          total: current!.total,
        });
      case 'partial':
        return t('dataExport.headline.partial', { done: current!.total - current!.failed, total: current!.total });
      case 'expired': {
        const last = summary.value!.lastBackup!;
        const withoutFiles =
          !last.types.includes('files') && last.types.includes('notes') && last.types.includes('bookmarks');
        const key = isFullDataBackup(last.types)
          ? 'dataExport.headline.expired'
          : withoutFiles
            ? 'dataExport.headline.expiredNoFiles'
            : 'dataExport.headline.expiredCustom';
        return t(key, { date: formatTime(last.at, false), total: last.total });
      }
      case 'failed':
        return t('dataExport.headline.failed');
      case 'never': {
        const { notes, bookmarks, files, fileBytes } = summary.value!;
        const total = notes + bookmarks + files;
        return fileBytes
          ? t('dataExport.headline.neverWithSize', { total, size: formatSize(fileBytes) })
          : t('dataExport.headline.never', { total });
      }
    }
  });
  const sub = computed(() => {
    const current = task.value;
    switch (state.value) {
      case 'unknown':
        return '';
      case 'running':
        return t('dataExport.sub.running', { stage: stageLabel.value });
      case 'done': {
        const expires = formatTime(current!.expiresAt);
        return current!.archiveBytes
          ? t('dataExport.sub.doneWithSize', { size: formatSize(current!.archiveBytes), expires })
          : t('dataExport.sub.done', { expires });
      }
      case 'partial':
        return t('dataExport.sub.partial', { failed: current!.failed, expires: formatTime(current!.expiresAt) });
      case 'expired':
        return t('dataExport.sub.expired');
      case 'failed':
        return current?.errorCode === 'DATA_EXPORT_DISK_FULL'
          ? t('dataExport.sub.failedReason', { reason: t('dataExport.diskFull') })
          : t('dataExport.sub.failed');
      default:
        return t('dataExport.sub.never');
    }
  });
  const primaryLabel = computed(() => {
    if (state.value === 'failed') return t('dataExport.retry');
    if (filesTooLarge.value) return t('dataExport.backupNotesBookmarks');
    return t(state.value === 'expired' ? 'dataExport.backupAgain' : 'dataExport.backupAll');
  });
  const includes = computed(() => {
    const value = summary.value;
    // 数量未知时只显示资料类型，破折号放在量词前容易被误读成「一」。
    const title = (kind: DataExportType) =>
      value ? t('dataExport.include.' + kind, { n: value[kind] }) : t('dataExport.' + kind);
    return [
      {
        type: 'notes' as const,
        kind: 'note',
        count: value?.notes,
        icon: icon.resource.note,
        title: title('notes'),
        hint: t('dataExport.include.notesHint'),
      },
      {
        type: 'bookmarks' as const,
        kind: 'bookmark',
        count: value?.bookmarks,
        icon: icon.resource.bookmark,
        title: title('bookmarks'),
        hint: t('dataExport.include.bookmarksHint'),
      },
      {
        type: 'files' as const,
        kind: 'file',
        count: value?.files,
        icon: icon.resource.file,
        title: title('files'),
        hint: filesTooLarge.value
          ? t('dataExport.include.filesTooLarge', { size: formatSize(value!.fileBytes) })
          : value?.fileBytes
            ? t('dataExport.include.filesHintWithSize', { size: formatSize(value.fileBytes) })
            : t('dataExport.include.filesHint'),
      },
    ];
  });
  /** 弹框里的选项沿用页面上的资料清单，只有笔记和超限文件的说明随选择变化。 */
  const choices = computed(() => {
    const { types } = options.value;
    const canAddFiles = types.includes('notes') && !types.includes('files') && !filesTooLarge.value;
    return includes.value.map((item) => {
      const disabled = item.type === 'files' && filesTooLarge.value;
      const hint =
        item.type === 'notes'
          ? t(canAddFiles ? 'dataExport.noteHintWithoutFiles' : 'dataExport.noteHint')
          : disabled
            ? t('dataExport.fileTooLargeHint', { size: formatSize(summary.value!.fileBytes) })
            : item.hint;
      return { ...item, hint, disabled, selected: types.includes(item.type) };
    });
  });
  const selectionHint = computed(() => {
    if (empty.value) return t('dataExport.empty');
    const selected = choices.value.filter((item) => item.selected);
    if (!selected.length) return t('dataExport.chooseOne');
    if (!summary.value) return t('dataExport.trashExcluded');
    return t('dataExport.selected', { n: selected.reduce((total, item) => total + (item.count || 0), 0) });
  });

  let generation = 0,
    sequence = 0,
    summarySequence = 0,
    timer: ReturnType<typeof setTimeout> | undefined,
    requestId = '',
    requestKey = '';
  const storageKey = () => `light-note:data-export:${props.owner}`;
  function reason(code: string) {
    return t(
      'dataExport.' +
        ({
          DATA_EXPORT_SOURCE_CHANGED: 'sourceChanged',
          DATA_EXPORT_SOURCE_MISSING: 'sourceMissing',
          DATA_EXPORT_IMAGE_FAILED: 'imageFailed',
          DATA_EXPORT_CONVERSION_FAILED: 'conversionFailed',
          DATA_EXPORT_DISK_FULL: 'diskFull',
        }[code] || 'itemFailed'),
    );
  }
  async function api(action: string, body: Record<string, unknown> = {}) {
    const res = await apiBasePost('/api/user/dataExports/' + action, body, { silent: true });
    if (res?.status !== 200) {
      const code = res?.data?.errorCode;
      throw new Error(
        code === 'DATA_EXPORT_UNAVAILABLE' ? 'unavailable' : code === 'DATA_EXPORT_DISK_FULL' ? 'diskFull' : 'failure',
      );
    }
    return res.data;
  }
  function report(e: unknown) {
    const message = e instanceof Error ? e.message : '';
    error.value = t(
      message === 'unavailable'
        ? 'dataExport.unavailable'
        : message === 'diskFull'
          ? 'dataExport.diskFull'
          : 'dataExport.failure',
    );
  }
  function schedule() {
    clearTimeout(timer);
    if (active.value && !document.hidden) timer = setTimeout(() => refresh(), 3000);
  }
  async function loadSummary() {
    const g = generation, request = ++summarySequence;
    summaryFailed.value = false;
    try {
      const result: DataBackupSummary = await api('summary');
      if (g !== generation || request !== summarySequence) return;
      if (!result || ![result.notes, result.bookmarks, result.files].every(Number.isFinite)) {
        throw new Error('Invalid backup summary');
      }
      summary.value = result;
    } catch {
      if (g !== generation || request !== summarySequence) return;
      summary.value = null;
      summaryFailed.value = true;
    }
  }
  function retryStatus() {
    if (summaryFailed.value) void loadSummary();
    if (latestFailed.value) void refresh();
  }
  async function refresh() {
    if (!props.owner || document.hidden || loading.value) return;
    const g = generation,
      s = ++sequence,
      wasActive = active.value;
    loading.value = true;
    try {
      const result = await api('latest');
      if (g !== generation || s !== sequence) return;
      task.value = result;
      latestFailed.value = false;
      error.value = '';
      // 任务刚结束时上次备份已更新，重新读取清单。
      if (wasActive && !active.value) void loadSummary();
      schedule();
    } catch {
      if (g === generation && s === sequence) latestFailed.value = true;
    } finally {
      if (g === generation && s === sequence) {
        loading.value = false;
        loaded.value = true;
      }
    }
  }
  /** 注销前导出等外部入口：进行中时面板已显示进度，否则打开自定义内容。 */
  async function open() {
    if (!active.value) openOptions();
  }
  function openCloudSpace() {
    void router.push('/cloudSpace');
  }
  function openOptions() {
    options.value = fitOptions(options.value);
    mode.value = 'options';
    empty.value = false;
    error.value = '';
    visible.value = true;
  }
  async function openFailures() {
    mode.value = 'failures';
    failures.value = [];
    hasMoreFailures.value = false;
    visible.value = true;
    await loadFailures();
  }
  function toggle(kind: DataExportType, checked: boolean) {
    options.value.types = checked ? [...options.value.types, kind] : options.value.types.filter((k) => k !== kind);
    empty.value = false;
  }
  function submitPrimary() {
    if (state.value === 'failed') return repeatBackup();
    void submit(oneClickBackup());
  }
  function repeatBackup() {
    if (!task.value) return;
    const previous = task.value.options;
    // 不能照原样备份时，让用户确认变更后的范围。
    if (filesTooLarge.value && previous.types.includes('files')) {
      options.value = previous;
      return openOptions();
    }
    void submit(previous);
  }
  async function submit(input: DataExportOptions, fromDialog = false) {
    if (busy.value || !props.owner) return;
    const g = generation;
    ++sequence;
    clearTimeout(timer);
    busy.value = true;
    error.value = '';
    const selected = normalizeDataExportOptions(input);
    // 同一组选项重复提交（如网络重试）复用同一请求 ID，服务端据此去重。
    const key = JSON.stringify(selected);
    if (key !== requestKey) {
      requestId = crypto.randomUUID();
      requestKey = key;
    }
    try {
      const result = await api('create', { ...selected, requestId });
      if (g !== generation) return;
      try {
        localStorage.setItem(storageKey(), JSON.stringify(selected));
      } catch {
        /* storage may be unavailable */
      }
      requestId = '';
      requestKey = '';
      empty.value = !!result?.empty;
      if (empty.value) {
        if (!fromDialog) openOptions();
        empty.value = true;
      } else {
        task.value = result;
        latestFailed.value = false;
        visible.value = false;
        failures.value = [];
        schedule();
      }
    } catch (e) {
      if (g === generation) report(e);
    } finally {
      if (g === generation) {
        busy.value = false;
        loading.value = false;
      }
    }
  }
  async function cancel() {
    if (!task.value || busy.value) return;
    const g = generation;
    ++sequence;
    busy.value = true;
    clearTimeout(timer);
    try {
      const result = await api('cancel', { id: task.value.id });
      if (g === generation) task.value = result;
    } catch (e) {
      if (g === generation) report(e);
    } finally {
      if (g === generation) {
        busy.value = false;
        schedule();
      }
    }
  }
  async function loadFailures() {
    if (!task.value || failureLoading.value) return;
    const g = generation,
      id = task.value.id;
    failureLoading.value = true;
    try {
      const rows = await api('failures', { id, offset: failures.value.length });
      if (g !== generation || task.value?.id !== id) return;
      failures.value.push(...rows);
      hasMoreFailures.value = rows.length === 50;
    } catch (e) {
      if (g === generation) report(e);
    } finally {
      if (g === generation) failureLoading.value = false;
    }
  }
  async function download() {
    if (!task.value?.canDownload || busy.value) return;
    const g = generation,
      id = task.value.id;
    busy.value = true;
    try {
      const current = await api('detail', { id });
      if (g !== generation || task.value?.id !== id) return;
      task.value = current;
      if (!current.canDownload) return;
    } catch (e) {
      if (g === generation) report(e);
      return;
    } finally {
      if (g === generation) busy.value = false;
    }
    const url = new URL('/api/user/dataExports/download/' + task.value.id, window.location.origin).href;
    if (isLightNoteAndroidApp()) {
      if (!postAndroidMessage({ type: 'download', url, fileName: '轻笺备份.zip' }))
        error.value = t('dataExport.failure');
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  useForegroundRefresh({
    refresh,
    trailingWake: true,
    staleMs: 1000,
    canRefresh: () => Boolean(props.owner) && !busy.value,
  });
  function visibility() {
    if (document.hidden) clearTimeout(timer);
  }
  watch(
    () => props.owner,
    () => {
      generation++;
      sequence++;
      clearTimeout(timer);
      task.value = null;
      summary.value = null;
      summaryFailed.value = false;
      latestFailed.value = false;
      visible.value = false;
      mode.value = 'options';
      busy.value = false;
      loading.value = false;
      loaded.value = false;
      error.value = '';
      empty.value = false;
      requestId = '';
      requestKey = '';
      failures.value = [];
      failureLoading.value = false;
      try {
        options.value = normalizeDataExportOptions(JSON.parse(localStorage.getItem(storageKey()) || 'null'));
      } catch {
        options.value = fullBackup();
      }
      void refresh();
      if (props.owner) void loadSummary();
    },
    { immediate: true },
  );
  document.addEventListener('visibilitychange', visibility);
  onBeforeUnmount(() => {
    generation++;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visibility);
  });
  defineExpose({ open, ready });
</script>
<style scoped lang="less">
  .data-backup {
    color: var(--text-color);
    min-width: 0;
  }
  .backup-error {
    margin: 0 0 var(--ui-space-12, 12px);
    color: var(--danger-color);
  }
  .backup-status {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-160, 160px);
    background: var(--settings-banner);
    gap: var(--ui-space-14, 14px);
    border-radius: 16px;
    padding: var(--ui-space-22, 22px);
  }
  .is-stacked .backup-status {
    grid-template-columns: minmax(0, 1fr);
    padding: var(--ui-space-16, 16px);
  }
  .folder-art {
    grid-area: 1/2/3/3;
    align-self: center;
    justify-self: center;
    display: grid;
    place-items: center;
    width: var(--ui-layout-144, 144px);
    height: var(--ui-layout-100, 100px);
    position: relative;
    transform: rotate(-7deg);
    filter: drop-shadow(0 12px 8px #3b318526);
  }
  .folder-art::before {
    content: '';
    width: 80%;
    height: 78%;
    position: absolute;
    top: 15%;
    background: linear-gradient(140deg, #6557c9, #a992fc);
    border-radius: 10px;
    clip-path: polygon(0 0, 40% 0, 48% 10%, 100% 10%, 100% 100%, 0 100%);
  }
  .folder-art::after {
    content: '';
    position: absolute;
    bottom: 1%;
    width: 82%;
    height: 60%;
    background: linear-gradient(145deg, #cdc6ff, #8075f0 92%);
    transform: skew(-10deg);
    border-radius: 9px;
    box-shadow: inset 0 2px 1px #fff7;
  }
  .folder-art em {
    position: absolute;
    width: 59%;
    height: 66%;
    background: repeating-linear-gradient(0deg, #fff 0 10%, #dcdbf3 10% 14%);
    top: 8%;
    transform: rotate(13deg);
    border: 0.65em solid #fff;
    border-radius: 5px;
    box-shadow: -8px -4px #f4c491;
  }
  .folder-art .folder-mark {
    position: absolute;
    z-index: 1;
    bottom: 16%;
    color: white;
  }
  .backup-main {
    min-width: 0;
  }
  .backup-chip :deep(.b-chip__content) {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
  }
  .backup-headline {
    margin: var(--ui-space-10, 10px) 0 var(--ui-space-4, 4px);
    font-size: var(--ui-font-20, 20px);
    font-weight: 650;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }
  .backup-sub {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.65;
  }
  .backup-link {
    margin-top: var(--ui-space-6, 6px);
    color: var(--workspace-purple-text, var(--primary-color));
  }
  .backup-notice {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--ui-space-4, 4px) var(--ui-space-6, 6px);
    margin: var(--ui-space-10, 10px) 0 0;
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    border: 1px solid var(--workspace-divider, var(--border-color));
    border-left: 3px solid var(--warning-color);
    border-radius: 8px;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .backup-notice > :first-child {
    align-self: center;
    color: var(--warning-color);
  }
  .backup-notice span {
    flex: 1 1 var(--ui-layout-220, 220px);
  }
  .backup-notice .backup-link {
    margin-top: 0;
  }
  .backup-actions {
    display: flex;
    gap: var(--ui-space-12, 12px);
    align-items: center;
    flex-wrap: wrap;
  }
  .backup-actions .backup-link {
    margin-top: 0;
  }
  .backup-actions :deep(.b_btn) {
    gap: var(--ui-space-6, 6px);
  }
  .backup-hint {
    max-width: var(--ui-layout-220, 220px);
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
    text-align: right;
  }
  .backup-progress {
    grid-column: 1/-1;
  }
  .backup-restore,
  .backup-restore.b_btn {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--ui-space-14, 14px);
    width: 100%;
    height: auto;
    box-sizing: border-box;
    margin-top: var(--ui-space-14, 14px);
    padding: var(--ui-space-18, 18px) var(--ui-space-22, 22px);
    border: 1px solid var(--surface-border-color);
    border-radius: 16px;
    background: transparent;
    color: var(--text-color);
    font-weight: inherit;
    line-height: inherit;
    text-align: start;
    white-space: normal;
  }
  .backup-restore .include-icon {
    color: var(--workspace-purple-text, var(--primary-color));
  }
  .backup-restore > .b_btn {
    flex: none;
  }
  .is-stacked .backup-restore.b_btn {
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
  }
  .backup-restore__arrow {
    flex: none;
    color: var(--desc-color);
  }
  .backup-includes {
    margin-top: var(--ui-space-24, 24px);
  }
  .backup-includes h3 {
    margin: 0;
    font-size: var(--ui-font-16, 16px);
  }
  .backup-includes ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .backup-includes li {
    display: flex;
    align-items: center;
    gap: var(--ui-space-14, 14px);
    padding-block: var(--ui-space-16, 16px);
  }
  .backup-includes li + li {
    border-top: 1px solid var(--surface-divider-color);
  }
  .available {
    color: var(--success-color);
    font-size: var(--ui-font-12, 12px);
    flex: none;
  }
  .available::before {
    content: '';
    display: inline-block;
    width: var(--ui-layout-6, 6px);
    height: var(--ui-layout-6, 6px);
    border-radius: 50%;
    background: currentColor;
    margin-right: var(--ui-space-6, 6px);
    vertical-align: middle;
  }
  .include-icon {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
    background: var(--workspace-purple-selected);
    border-radius: 9px;
  }
  .is-note .include-icon {
    color: var(--resource-note-color);
  }
  .is-bookmark .include-icon {
    color: var(--resource-bookmark-color);
  }
  .is-file .include-icon {
    color: var(--resource-file-color);
  }
  .include-text {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
    min-width: 0;
  }
  .include-text b {
    font-size: var(--ui-font-14, 14px);
  }
  .include-text small {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;
  }
  .is-stacked .backup-actions {
    flex-direction: column;
    flex: 1 1 100%;
    align-items: stretch;
    margin-left: 0;
  }
  .is-stacked .backup-actions .backup-link {
    align-self: center;
  }
  .is-stacked .backup-hint {
    max-width: none;
    text-align: center;
  }

  .export-error {
    margin: 0;
    color: var(--danger-color);
    font-size: var(--ui-font-13, 13px);
  }
  .export-list {
    margin: 0;
    padding: 0;
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    list-style: none;
  }
  .export-list > li + li {
    border-top: 1px solid var(--surface-divider-color);
  }
  /* 整行可点：图标和说明在左，勾选框在右，与下方开关对齐。 */
  .export-choice {
    display: flex;
    flex-direction: row-reverse;
    gap: var(--ui-space-14, 14px);
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
  }
  .export-choice :deep(.b-checkbox__label) {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--ui-space-14, 14px);
    min-width: 0;
  }
  /* 不能选时只淡化图标、名称和勾选框，原因仍要看得清。 */
  .export-choice.is-disabled {
    opacity: 1;
  }
  .export-choice.is-disabled :is(.include-icon, b, :deep(.b-checkbox__input)) {
    opacity: 0.45;
  }
  .export-settings {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-14, 14px);
    /* 左缘与上方文字对齐：图标宽度加间距。 */
    margin: 0 var(--ui-space-16, 16px) var(--ui-space-16, 16px)
      calc(var(--ui-space-16, 16px) + var(--ui-layout-34, 34px) + var(--ui-space-14, 14px));
    padding-top: var(--ui-space-14, 14px);
    border-top: 1px solid var(--surface-divider-color);
  }
  .export-setting {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-14, 14px);
  }
  .export-settings b {
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
  }
  .export-settings small {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;
  }
  .is-format {
    flex-wrap: wrap;
    row-gap: var(--ui-space-6, 6px);
  }
  .is-format small {
    flex: 1 0 100%;
  }
  .export-failure {
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
    overflow-wrap: anywhere;
  }
  @media (max-width: 767px) {
    .export-settings {
      margin-left: var(--ui-space-16, 16px);
    }
    .export-setting.is-format :deep(.b-radio-options.is-segment) {
      --segment-option-padding: var(--ui-space-4, 4px);
      display: grid;
      width: 100%;
    }
  }
</style>
