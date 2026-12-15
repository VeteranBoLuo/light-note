<template>
  <section class="ln-extension-view ln-extension-form-view">
    <div class="ln-row folders">
      <span><SvgIcon :src="icon.common.folderOutline" size="16" /> {{ t('browserExtension.panel.saveTo') }}</span>
      <BSelect
        v-model:value="folderId"
        :options="folders"
        :show-search="true"
        :loading="loadingFolders"
        :disabled="!ownerId || uploading || loadingFolders"
        :aria-label="t('browserExtension.panel.saveTo')"
      />
    </div>
    <p v-if="folderError" role="alert" class="ln-hint">
      {{ t('browserExtension.panel.folderError') }}
      <BButton type="text" size="inline" @click="loadFolders">{{ t('common.retry') }}</BButton>
    </p>

    <div
      class="ln-extension-drop-zone"
      :class="{ 'is-dragging': dragActive, 'is-disabled': uploading }"
      @dragenter.prevent="activateDrag"
      @dragover.prevent="activateDrag"
      @dragleave.prevent="handleDragLeave"
      @drop.prevent="handleDrop"
    >
      <span class="ln-extension-drop-zone__icon"
        ><SvgIcon :src="icon.resource.file" size="34" aria-hidden="true"
      /></span>
      <strong>{{ t('browserExtension.file.dropTitle') }}</strong>
      <p>{{ t('browserExtension.file.dropDescription') }}</p>
      <BUpload
        :multiple="true"
        raw-file
        :disabled="uploading"
        :max-total-size="MAX_TOTAL_BYTES"
        :aria-label="t('browserExtension.file.choose')"
        @change="addFiles"
      >
        <BButton size="small" :disabled="uploading">{{ t('browserExtension.file.choose') }}</BButton>
      </BUpload>
    </div>

    <div v-if="tasks.length" class="ln-row ln-hint">
      {{ t('browserExtension.panel.total', { count: tasks.length }) }} · {{ formatSize(totalSize) }}
      <BButton type="text" size="inline" :disabled="uploading" @click="clearFiles">{{
        t('browserExtension.panel.clear')
      }}</BButton>
    </div>
    <div v-if="tasks.length" class="ln-extension-file-list ln-card" :aria-label="t('browserExtension.file.queue')">
      <article v-for="task in tasks" :key="task.id" class="ln-extension-file-item" :class="`is-${task.status}`">
        <div class="ln-extension-file-item__header">
          <SvgIcon :src="icon.organize.file" size="22" />
          <div class="file-info">
            <strong :title="task.file.name">{{ task.file.name }}</strong>
            <small>{{ formatSize(task.file.size) }} · {{ statusLabel(task) }}</small>
          </div>
          <div class="ln-extension-file-item__actions">
            <BButton v-if="task.status === 'uploading'" size="small" @click="cancelTask(task)">
              {{ t('browserExtension.file.cancel') }}
            </BButton>
            <BButton
              v-else-if="task.status === 'error' || task.status === 'cancelled'"
              size="small"
              :disabled="uploading"
              @click="retryTask(task)"
            >
              {{ t('browserExtension.file.retry') }}
            </BButton>
            <BButton
              v-if="task.status !== 'success' && task.status !== 'uploading'"
              size="small"
              :disabled="uploading"
              @click="removeTask(task.id)"
            >
              {{ t('browserExtension.file.remove') }}
            </BButton>
          </div>
        </div>
        <BProgress
          v-if="task.status === 'uploading' || task.status === 'success'"
          :percent="task.progress"
          size="small"
          :aria-label="t('browserExtension.file.progress', { name: task.file.name })"
        />
        <p v-if="task.error" class="ln-extension-file-item__error" role="alert">{{ task.error }}</p>
      </article>
    </div>

    <p v-if="errorMessage" class="ln-extension-inline-error" role="alert">{{ errorMessage }}</p>
    <footer class="ln-actions">
      <BCheckbox v-model:checked="addToInbox" :disabled="uploading">{{ t('browserExtension.batch.save') }}</BCheckbox>
      <BButton v-if="uploading" :disabled="stopping" @click="cancelUploads">{{ t('cloudSpace.cancelUpload') }}</BButton>
      <BButton v-else type="primary" :disabled="!canUpload" @click="uploadAll">
        {{ tasks.length ? uploadButtonLabel : t('browserExtension.home.uploadFile') }}
      </BButton>
    </footer>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { extensionRequest, isExtensionAuthError } from '../api';
  import { EXTENSION_UPLOAD_MAX_TOTAL_BYTES, uploadExtensionFile } from '../upload';
  import { runConcurrentExtensionQueue, summarizeExtensionUploads } from '../uploadQueue';
  import type { ExtensionSuccess } from '../types';

  type TaskStatus = 'queued' | 'uploading' | 'success' | 'error' | 'cancelled';
  interface UploadTask {
    id: string;
    file: File;
    status: TaskStatus;
    progress: number;
    error: string;
    controller: AbortController | null;
    fileId?: string;
  }

  const MAX_TOTAL_BYTES = EXTENSION_UPLOAD_MAX_TOTAL_BYTES;
  const CONCURRENCY = 3;
  const props = defineProps<{ ownerId: string; active: boolean }>();
  const emit = defineEmits<{
    summary: [title: string];
    'auth-required': [];
    busy: [value: boolean];
    success: [result: ExtensionSuccess];
  }>();
  const { t } = useI18n();
  const tasks = ref<UploadTask[]>([]);
  const addToInbox = ref(true);
  const dragActive = ref(false);
  const uploading = ref(false);
  const errorMessage = ref('');
  let disposed = false;
  const folderId = ref('root');
  const choices = ref<Array<{ value: string; label: string }>>([]);
  const folders = computed(() => [{ value: 'root', label: t('browserExtension.panel.root') }, ...choices.value]);
  const loadingFolders = ref(false);
  const folderError = ref(false);
  let folderRequest: AbortController | undefined;
  async function loadFolders() {
    const owner = props.ownerId;
    if (!owner || !props.active || loadingFolders.value) return;
    loadingFolders.value = true;
    folderError.value = false;
    const controller = new AbortController();
    folderRequest = controller;
    try {
      const result = await extensionRequest<{ items: Array<{ id: string; name: string; fullPath?: string }> }>(
        '/api/file/queryFolder',
        {
          body: { filters: {}, treeVersion: 2 },
          requireAuth: true,
          expectedUserId: owner,
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted || owner !== props.ownerId) return;
      choices.value = result.items
        .filter((item) => item.id != null && item.name)
        .map((item) => ({
          value: String(item.id),
          label: item.fullPath || item.name,
        }));
    } catch (error) {
      if (controller.signal.aborted) return;
      folderError.value = true;
      if (isExtensionAuthError(error)) emit('auth-required');
    } finally {
      if (controller === folderRequest) loadingFolders.value = false;
    }
  }
  watch(
    () => [props.active, props.ownerId] as const,
    ([active, owner], _, cleanup) => {
      if (!active) return;
      if (owner && !choices.value.length) void loadFolders();
      document.addEventListener('paste', pasteFiles);
      cleanup(() => {
        document.removeEventListener('paste', pasteFiles);
        folderRequest?.abort();
        loadingFolders.value = false;
      });
    },
    { immediate: true },
  );
  function pasteFiles(event: ClipboardEvent) {
    if (uploading.value || !event.clipboardData?.files.length) return;
    event.preventDefault();
    addFiles(Array.from(event.clipboardData.files));
  }
  function clearFiles() {
    Alert.alert({
      title: t('browserExtension.panel.clearQueue'),
      content: t('browserExtension.panel.queueHint'),
      okText: t('browserExtension.panel.clear'),
      cancelText: t('common.cancel'),
      onOk: () => {
        if (!uploading.value) {
          tasks.value = [];
          errorMessage.value = '';
        }
      },
    });
  }
  const totalSize = computed(() => tasks.value.reduce((sum, task) => sum + task.file.size, 0));
  watch(
    () => tasks.value.length,
    (count) => emit('summary', count ? t('browserExtension.panel.total', { count }) : ''),
  );

  onBeforeUnmount(() => {
    disposed = true;
    for (const task of tasks.value) task.controller?.abort();
  });

  const pendingTasks = computed(() => tasks.value.filter((task) => task.status !== 'success'));
  const canUpload = computed(() => !uploading.value && pendingTasks.value.length > 0);
  const uploadButtonLabel = computed(() => {
    const failed = tasks.value.filter((task) => task.status === 'error' || task.status === 'cancelled').length;
    return failed && failed === pendingTasks.value.length
      ? t('browserExtension.file.retryFailed', { count: failed })
      : t('browserExtension.file.upload', { count: pendingTasks.value.length });
  });

  function taskKey(file: File) {
    return `${file.name}:${file.size}:${file.lastModified}`;
  }

  function addFiles(files: File[]) {
    if (uploading.value) return;
    errorMessage.value = '';
    const existing = new Set(tasks.value.map((task) => taskKey(task.file)));
    const next = files.filter((file) => {
      const key = taskKey(file);
      if (existing.has(key)) return false;
      existing.add(key);
      return true;
    });
    const nextTotal = [...tasks.value.map((task) => task.file), ...next].reduce((sum, file) => sum + file.size, 0);
    if (nextTotal > MAX_TOTAL_BYTES) {
      errorMessage.value = t('browserExtension.file.tooLarge');
      return;
    }
    tasks.value.push(
      ...next.map((file) => ({
        id: crypto.randomUUID(),
        file,
        status: 'queued' as TaskStatus,
        progress: 0,
        error: '',
        controller: null,
      })),
    );
  }

  function handleDrop(event: DragEvent) {
    dragActive.value = false;
    if (uploading.value) return;
    addFiles(Array.from(event.dataTransfer?.files || []));
  }

  function activateDrag() {
    if (!uploading.value) dragActive.value = true;
  }

  function handleDragLeave(event: DragEvent) {
    const target = event.currentTarget as HTMLElement;
    if (!target.contains(event.relatedTarget as Node | null)) dragActive.value = false;
  }

  function removeTask(id: string) {
    tasks.value = tasks.value.filter((task) => task.id !== id);
    errorMessage.value = '';
    finishIfComplete();
  }

  function cancelTask(task: UploadTask) {
    task.controller?.abort();
  }

  const stopping = ref(false);
  function cancelUploads() {
    stopping.value = true;
    for (const task of tasks.value) {
      if (task.status === 'uploading') cancelTask(task);
    }
  }

  async function runTask(task: UploadTask, ownerId: string) {
    if (disposed || props.ownerId !== ownerId) return;
    if (stopping.value) {
      task.status = 'cancelled';
      task.error = '';
      return;
    }
    task.controller = new AbortController();
    task.status = 'uploading';
    task.progress = 0;
    task.error = '';
    try {
      const result = await uploadExtensionFile(task.file, {
        ownerId,
        folderId: folderId.value === 'root' ? null : folderId.value,
        addToInbox: addToInbox.value,
        signal: task.controller.signal,
        onProgress: (percent) => {
          task.progress = percent;
        },
      });
      task.fileId = result.fileId;
      task.progress = 100;
      task.status = 'success';
    } catch (error: any) {
      if (disposed) return;
      if (isExtensionAuthError(error)) {
        task.status = 'queued';
        emit('auth-required');
      } else if (error?.name === 'AbortError') {
        task.status = 'cancelled';
        task.error = '';
      } else {
        task.status = 'error';
        task.error = error?.message || t('browserExtension.file.uploadFailed');
      }
    } finally {
      task.controller = null;
    }
  }

  function setUploading(value: boolean) {
    if (!value) stopping.value = false;
    uploading.value = value;
    if (!disposed) emit('busy', value);
  }

  function uploadAll() {
    return uploadSelection(pendingTasks.value);
  }

  function retryTask(task: UploadTask) {
    return uploadSelection([task]);
  }

  async function uploadSelection(queue: UploadTask[]) {
    if (uploading.value || !queue.length) return;
    const owner = props.ownerId;
    if (!owner) return emit('auth-required');
    setUploading(true);
    errorMessage.value = '';
    try {
      await runConcurrentExtensionQueue(queue, CONCURRENCY, (task) => runTask(task, owner));
    } finally {
      setUploading(false);
    }
    if (disposed || props.ownerId !== owner) return;
    const failed = tasks.value.filter((task) => task.status === 'error').length;
    if (failed) {
      errorMessage.value = t('browserExtension.file.partialFailure', {
        success: tasks.value.length - pendingTasks.value.length,
        failed,
      });
    }
    finishIfComplete();
  }

  function finishIfComplete() {
    if (!tasks.value.length || !summarizeExtensionUploads(tasks.value).complete) return;
    emit('success', {
      type: 'file',
      count: tasks.value.length,
      resourceId: tasks.value.length === 1 ? tasks.value[0]?.fileId : undefined,
      title:
        tasks.value.length === 1
          ? tasks.value[0].file.name
          : t('browserExtension.file.successTitle', { count: tasks.value.length }),
    });
  }

  function formatSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  function statusLabel(task: UploadTask) {
    return t(`browserExtension.file.status.${task.status}`);
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .folders {
    > span {
      display: inline-flex;
      align-items: center;
      gap: .ui-space(6px) [];
      color: var(--workspace-muted);
    }
    .b-select {
      width: 62%;
    }
  }
  .ln-extension-drop-zone {
    display: grid;
    justify-items: center;
    gap: .ui-space(7px) [];
    padding: .ui-space(18px) [] .ui-space(10px) [];
    text-align: center;
    border-radius: 12px;
    background: var(--workspace-content);
    border: 1px dashed var(--workspace-purple-text);
    &.is-dragging {
      background: var(--workspace-purple-selected);
      border-style: solid;
    }
    p {
      margin: 0;
      font-size: .ui-font(12px) [];
      color: var(--workspace-muted);
    }
    &__icon {
      color: #f5911d;
    }
  }
  .ln-extension-file-item {
    padding: .ui-space(10px) [];
    & + & {
      border-top: 1px solid var(--workspace-border);
    }
    &__header {
      display: flex;
      align-items: center;
      gap: .ui-space(8px) [];
    }
    &__actions {
      display: flex;
      gap: .ui-space(4px) [];
    }
    &__error {
      color: var(--message-error-color);
      overflow-wrap: anywhere;
    }
    small {
      color: var(--workspace-muted);
    }
    .file-info {
      min-width: 0;
      flex: 1;
    }
    strong {
      display: block;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
</style>
