<template>
  <BUpload
    ref="picker"
    triggerless
    multiple
    raw-file
    :disabled="upload.checking"
    :max-count="upload.selectionLimit"
    :max-total-size="null"
    @change="selectedFiles"
  />
  <Teleport to="body">
    <div
      v-auto-scrollbar
      class="cloud-transfer-dock"
      :class="{ 'cloud-transfer-dock--mobile': bookmark.isMobile, 'cloud-transfer-dock--batch': selection.module }"
    >
      <Teleport :to="upload.receiptHost || 'body'" :disabled="!upload.receiptHost">
        <Transition name="upload-fade">
          <InlineReceipt
            v-if="receipt"
            :model-value="receipt"
            :auto-close-ms="5000"
            class="upload-receipt"
            :class="{ 'upload-receipt--floating': !upload.receiptHost }"
            @update:model-value="upload.dismissReceipt"
          >
            <template v-if="bookmark.isMobile" #suffix>
              <BButton type="text" size="inline" class="continue-upload" @click="upload.openPicker()">
                {{ t('cloudSpace.uploadQueueContinue') }}
              </BButton>
            </template>
          </InlineReceipt>
        </Transition>
      </Teleport>
      <Transition name="upload-fade">
        <section
          v-if="visible && !receipt"
          class="upload-progress"
          :class="{ 'upload-progress--collapsed': upload.collapsed }"
          :aria-label="t('cloudSpace.uploadQueueTitle')"
        >
          <div class="progress-header">
            <BButton
              type="text"
              class="queue-toggle"
              :aria-label="t(upload.collapsed ? 'cloudSpace.uploadQueueExpand' : 'cloudSpace.uploadQueueCollapse')"
              :aria-expanded="!upload.collapsed"
              aria-describedby="cloud-upload-heading"
              @click="upload.collapsed = !upload.collapsed"
            >
              <span class="queue-symbol" :class="{ 'is-error': hasError }">
                <SvgIcon :src="hasError ? icon.message.error : icon.file_upload" size="17" aria-hidden="true" />
              </span>
              <span id="cloud-upload-heading" class="queue-heading">
                <strong>{{ title }}</strong>
                <span v-if="upload.collapsed && summary" class="queue-subtitle">{{ summary }}</span>
              </span>
              <span v-if="upload.collapsed && showPercent" class="progress-percent">{{ percent }}%</span>
              <span class="toggle-label">{{
                t(upload.collapsed ? 'cloudSpace.uploadQueueExpandLabel' : 'cloudSpace.uploadQueueCollapseLabel')
              }}</span>
              <SvgIcon
                class="queue-chevron"
                :class="{ 'is-up': upload.collapsed }"
                :src="icon.pagination.chevron"
                size="11"
                aria-hidden="true"
              />
            </BButton>
            <BButton
              v-if="!state?.running && !upload.checking"
              type="ghost"
              icon-only
              class="queue-close"
              :aria-label="t('common.close')"
              @click="closeQueue"
              ><SvgIcon :src="icon.common.close" size="16"
            /></BButton>
          </div>
          <BProgress
            v-if="upload.collapsed && showPercent"
            class="compact-bar"
            size="small"
            :percent="percent"
            :aria-label="t('cloudSpace.uploadQueueOverallProgress')"
          />
          <BCollapse :open="!upload.collapsed">
            <div class="queue-body">
              <p v-if="upload.selectionError" class="queue-error" role="alert">{{ upload.selectionError }}</p>
              <p v-if="upload.checking" role="status">{{ checkingText }}</p>
              <template v-if="state && upload.remaining">
                <div v-if="state.total > 1" class="progress-summary">
                  <span role="status">{{ savedText }}</span>
                  <span v-if="state.failed" class="queue-error">{{
                    t('cloudSpace.uploadQueueFailedCount', { count: state.failed })
                  }}</span>
                  <strong v-if="showPercent" class="progress-percent">{{ percent }}%</strong>
                </div>
                <BProgress
                  v-if="showPercent && state.total > 1"
                  size="small"
                  :percent="percent"
                  :aria-label="t('cloudSpace.uploadQueueOverallProgress')"
                />
                <p v-if="state.blocked" class="queue-error" role="alert">{{
                  t(state.blocked === 'quota' ? 'cloudSpace.uploadQueueQuota' : 'cloudSpace.uploadQueueAuth')
                }}</p>
                <div class="file-progress-list">
                  <div v-for="file in state.preview.slice(0, 3)" :key="file.id" class="file-progress-item">
                    <SvgIcon :src="getFileIcon({ fileName: file.name })" size="20" aria-hidden="true" />
                    <span class="file-name" :title="file.name">{{ file.name }}</span>
                    <span
                      class="file-status"
                      :class="{ 'queue-error': file.status === 'error', 'is-live': isTransferring(file) }"
                    >
                      {{ fileStatus(file) }}
                    </span>
                  </div>
                </div>
                <BProgress
                  v-if="showPercent && state.total === 1"
                  size="small"
                  :percent="percent"
                  :aria-label="t('cloudSpace.uploadQueueFileProgress', { name: state.preview[0]?.name })"
                />
                <div class="queue-hint">
                  <span v-if="showPercent && state.speed >= 100" class="transfer-speed">{{
                    formatSpeed(state.speed)
                  }}</span>
                  <span>{{
                    t(
                      state.running
                        ? 'cloudSpace.uploadQueueExitHint'
                        : state.total === 1
                          ? 'cloudSpace.uploadQueueSessionHint'
                          : 'cloudSpace.uploadQueueRetryHint',
                    )
                  }}</span>
                </div>
              </template>
              <div class="upload-actions">
                <BButton
                  type="text"
                  tone="muted"
                  size="inline"
                  class="upload-help-toggle"
                  :aria-expanded="helpExpanded"
                  aria-controls="cloud-upload-help"
                  @click="helpExpanded = !helpExpanded"
                >
                  {{ t('cloudSpace.uploadQueueHelp') }}
                  <SvgIcon
                    :src="icon.pagination.chevron"
                    size="10"
                    class="queue-chevron"
                    :class="{ 'is-up': helpExpanded }"
                    aria-hidden="true"
                  />
                </BButton>
                <BButton
                  v-if="state?.running || upload.checking"
                  type="text"
                  tone="muted"
                  size="inline"
                  class="cancel-upload"
                  @click="confirmCancel"
                  >{{ t('cloudSpace.cancelUpload') }}</BButton
                >
                <BButton
                  :type="canRetry ? 'text' : 'soft'"
                  size="inline"
                  :loading="upload.checking"
                  @click="upload.openPicker()"
                  >{{ t('cloudSpace.uploadQueueAppend') }}</BButton
                >
                <BButton v-if="canRetry" type="primary" size="inline" @click="upload.retry()">
                  {{ t('cloudSpace.uploadQueueRetry', { count: upload.remaining }) }}
                </BButton>
              </div>
              <BCollapse class="upload-help" :open="helpExpanded">
                <div id="cloud-upload-help" class="upload-help-copy">
                  <p>{{ t('cloudSpace.uploadQueueSizeHint') }}</p>
                  <p>{{
                    t(
                      upload.selectionLimit
                        ? 'cloudSpace.uploadQueueAppendMobileHint'
                        : 'cloudSpace.uploadQueueAppendHint',
                      { count: upload.selectionLimit },
                    )
                  }}</p>
                </div>
              </BCollapse>
            </div>
          </BCollapse>
        </section>
      </Transition>
      <div id="cloud-transfer-downloads" class="cloud-transfer-downloads"></div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import useCloudUpload from '@/store/cloudUpload';
  import { useResourceSelectionStore } from '@/store/resourceSelection';
  import { bookmarkStore } from '@/store';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCollapse from '@/components/base/BasicComponents/BCollapse.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import InlineReceipt from '@/components/base/InlineReceipt.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { getFileIcon } from '@/utils/fileIcon';
  import type { CloudUploadSnapshot } from '@/utils/cloudUploadQueue';

  type PreviewFile = CloudUploadSnapshot['preview'][number];
  const upload = useCloudUpload();
  const selection = useResourceSelectionStore();
  const bookmark = bookmarkStore();
  const { t } = useI18n();
  const picker = ref<{ open: () => void } | null>(null);
  const helpExpanded = ref(false);
  let pendingFolder: string | null = null;
  let pendingOwner = upload.selectionOwner();
  const state = computed(() => upload.progress);
  const visible = computed(() => Boolean(state.value || upload.checking || upload.selectionError));
  const hasError = computed(() => Boolean(upload.selectionError || state.value?.failed || state.value?.blocked));
  const receipt = computed(() => {
    const current = state.value;
    if (!current?.total || current.running || upload.remaining || upload.checking || hasError.value) return null;
    return { text: t('cloudSpace.uploadQueueCompleted', { count: current.success }) };
  });
  const canRetry = computed(() => Boolean(upload.remaining && !state.value?.running && !upload.checking));
  const percent = computed(() => Math.floor(state.value?.overall || 0));
  const showPercent = computed(() => Boolean(state.value?.running && state.value.transferring && percent.value < 100));
  const checkingText = computed(() =>
    t('cloudSpace.uploadQueueChecked', { checked: upload.checked, total: upload.selectionTotal }),
  );
  const savedText = computed(() => state.value && t('cloudSpace.uploadQueueUploaded', state.value));
  const summary = computed(() => {
    if (upload.checking) return checkingText.value;
    if (upload.selectionError) return upload.selectionError;
    if (state.value?.total === 1) return state.value.preview[0]?.name;
    return savedText.value;
  });
  const title = computed(() => {
    const current = state.value;
    if (upload.checking) return t('cloudSpace.uploadQueueChecking');
    if (!current || upload.selectionError) return t('cloudSpace.uploadQueueSelectionFailed');
    if (current.running) {
      return t(
        current.saving && current.saving === current.pending ? 'cloudSpace.uploadQueueSaving' : 'cloudSpace.uploading',
      );
    }
    if (current.failed) return t(current.success ? 'cloudSpace.uploadQueuePartial' : 'cloudSpace.uploadQueueFailed');
    return t('cloudSpace.uploadQueueStopped');
  });
  watch([visible, receipt], ([shown, done]) => {
    if (!shown || done) helpExpanded.value = false;
  });
  const formatSpeed = (speed: number) =>
    speed < 1024 * 1024 ? `${(speed / 1024).toFixed(1)} KB/s` : `${(speed / 1024 / 1024).toFixed(1)} MB/s`;
  const isTransferring = (file: PreviewFile) => file.status === 'uploading' && file.progress < 100;
  function fileStatus(file: PreviewFile) {
    if (isTransferring(file)) return `${Math.floor(file.progress)}%`;
    if (file.status === 'uploading') return t('cloudSpace.uploadQueueWaitingResponse');
    if (file.status === 'error' && file.uploaded) return t('cloudSpace.uploadQueueSaveFailed');
    if (!state.value?.running && file.status === 'queued') return t('cloudSpace.uploadQueueWaitingRetry');
    return t(`cloudSpace.uploadQueueStates.${file.status}`);
  }
  const detach = upload.attachLifecycle();
  onMounted(() =>
    upload.setPicker((folderId) => {
      pendingFolder = folderId;
      pendingOwner = upload.selectionOwner();
      picker.value?.open();
    }),
  );
  onBeforeUnmount(() => {
    upload.setPicker(undefined);
    detach();
  });
  function selectedFiles(files: File[]) {
    const folder = pendingFolder;
    pendingFolder = null;
    if (pendingOwner !== upload.selectionOwner()) return;
    void upload.enqueue(files, folder);
  }
  function confirmCancel() {
    const owner = upload.selectionOwner();
    Alert.alert({
      title: t('cloudSpace.cancelUpload'),
      content: t('cloudSpace.uploadQueueCancelConfirm'),
      onOk: () => {
        if (owner === upload.selectionOwner()) upload.cancel();
      },
    });
  }
  function closeQueue() {
    const owner = upload.selectionOwner();
    if (!upload.remaining) {
      upload.clear();
      return;
    }
    Alert.alert({
      title: t('cloudSpace.cancelUpload'),
      content: t('cloudSpace.uploadQueueDiscard'),
      onOk: () => {
        if (owner === upload.selectionOwner()) upload.clear();
      },
    });
  }
</script>

<style scoped lang="less">
  .cloud-transfer-dock {
    // 避开底部浮动入口。手机还需留出共享导航和系统安全区。
    --dock-bottom: var(--ui-layout-88, 88px);
    position: fixed;
    bottom: var(--dock-bottom);
    right: var(--ui-space-20, 20px);
    z-index: 300;
    width: min(var(--ui-layout-380, 380px), calc(100vw - var(--ui-space-40, 40px)));
    max-height: calc(100vh - var(--dock-bottom) - var(--ui-layout-80, 80px));
    max-height: calc(100dvh - var(--dock-bottom) - var(--ui-layout-80, 80px));
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--ui-space-8, 8px);
    overflow-y: auto;
    padding: var(--ui-space-16, 16px);
    margin: calc(-1 * var(--ui-space-16, 16px));
    box-sizing: content-box;
    pointer-events: none;
  }
  .cloud-transfer-dock--mobile {
    --dock-bottom: calc(var(--ui-layout-126, 126px) + env(safe-area-inset-bottom));
    left: var(--ui-space-12, 12px);
    right: var(--ui-space-12, 12px);
    width: auto;
    max-height: calc(100vh - var(--dock-bottom) - var(--ui-layout-68, 68px));
    max-height: calc(100dvh - var(--dock-bottom) - var(--ui-layout-68, 68px));
  }
  .cloud-transfer-dock--batch {
    --dock-bottom: var(--ui-layout-112, 112px);
  }
  .cloud-transfer-dock--batch.cloud-transfer-dock--mobile {
    --dock-bottom: min(50vh, calc(var(--ui-layout-200, 200px) + env(safe-area-inset-bottom)));
  }
  .upload-progress,
  .upload-receipt--floating {
    box-sizing: border-box;
    flex: none;
    width: 100%;
    max-width: 100%;
    color: var(--text-color);
    background: var(--menu-body-bg-color);
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    box-shadow: var(--action-menu-shadow);
    pointer-events: auto;
  }
  .upload-progress {
    padding: var(--ui-space-10, 10px) var(--ui-space-16, 16px);
    font-size: var(--ui-font-13, 13px);
    font-variant-numeric: tabular-nums;
    line-height: 1.5;
    transition: width 180ms ease;
  }
  .upload-progress--collapsed {
    width: min(100%, var(--ui-layout-308, 308px));
  }
  .upload-receipt:not(.upload-receipt--floating) {
    padding-block: 0;
    font-size: var(--ui-font-12, 12px);
    column-gap: var(--ui-space-4, 4px);
    .continue-upload {
      padding-inline: var(--ui-space-4, 4px);
    }
  }
  .upload-receipt--floating {
    width: max-content;
    padding-inline: var(--ui-space-14, 14px) var(--ui-space-8, 8px);
  }
  .upload-receipt :deep(.is-icon-only) {
    width: var(--ui-control-28, 28px);
    height: var(--ui-control-28, 28px);
  }
  :global(html.light-note-mobile-rendering .upload-receipt .is-icon-only) {
    min-width: var(--ui-control-44, 44px);
    min-height: var(--ui-control-44, 44px);
  }
  .progress-header,
  .queue-toggle,
  .progress-summary,
  .file-progress-item,
  .upload-actions,
  .queue-hint {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }
  .queue-toggle.b_btn {
    flex: 1;
    padding-inline: 0;
    height: auto;
    min-height: var(--ui-control-36, 36px);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.4;
    text-align: start;
    font-weight: 400;
    color: var(--desc-color);
  }
  .queue-symbol {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    border-radius: 9px;
    color: var(--button-soft-fg);
    background: var(--button-soft-bg);
  }
  .queue-symbol.is-error {
    background: transparent;
    color: var(--danger-color);
  }
  .queue-heading {
    flex: 1;
    min-width: 0;
  }
  .queue-heading strong {
    display: block;
    font-weight: 600;
    font-size: var(--ui-font-14, 14px);
    color: var(--text-color);
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .queue-subtitle,
  .file-name {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .queue-chevron {
    flex: none;
    transition: transform 180ms ease;
  }
  .queue-chevron.is-up {
    transform: rotate(180deg);
  }
  .queue-close {
    color: var(--desc-color);
  }
  .compact-bar {
    margin-top: var(--ui-space-8, 8px);
  }
  .compact-bar :deep(.b-progress__trail) {
    height: var(--ui-layout-3, 3px);
  }
  .queue-body {
    padding-block: var(--ui-space-8, 8px) var(--ui-space-2, 2px);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-10, 10px);
  }
  .queue-body p {
    margin: 0;
  }
  .progress-summary {
    flex-wrap: wrap;
  }
  .progress-percent,
  .file-status.is-live {
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
  .progress-percent {
    margin-inline-start: auto;
  }
  .file-progress-list {
    display: grid;
    gap: var(--ui-space-6, 6px);
    grid-template-columns: minmax(0, 1fr);
  }
  .file-progress-item {
    min-height: var(--ui-layout-22, 22px);
    color: var(--desc-color);
  }
  .file-name {
    flex: 1;
    min-width: 0;
    color: var(--text-color);
  }
  .file-status {
    font-size: var(--ui-font-12, 12px);
    text-align: end;
    max-width: 55%;
    overflow-wrap: anywhere;
  }
  .queue-hint,
  .upload-help-copy {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .queue-hint {
    flex-wrap: wrap;
    row-gap: var(--ui-space-2, 2px);
    justify-content: space-between;
  }
  .transfer-speed {
    color: var(--text-color);
  }
  .queue-error {
    color: var(--danger-color);
    overflow-wrap: anywhere;
  }
  .upload-actions {
    flex-wrap: wrap;
    justify-content: flex-end;
    border-top: 1px solid var(--surface-divider-color);
    padding-top: var(--ui-space-10, 10px);
  }
  .upload-help-toggle.b_btn {
    padding-inline: 0;
    gap: var(--ui-space-5, 5px);
    margin-inline-end: auto;
    font-size: var(--ui-font-12, 12px);
  }
  .cancel-upload.b_btn {
    padding-inline: var(--ui-space-4, 4px);
  }
  .upload-help {
    margin-top: calc(-1 * var(--ui-space-10, 10px));
  }
  .upload-help-copy {
    padding-top: var(--ui-space-10, 10px);
  }
  .upload-help-copy p + p {
    margin-top: var(--ui-space-4, 4px);
  }
  .cloud-transfer-downloads {
    width: 100%;
    flex: none;
    pointer-events: auto;
  }
  .cloud-transfer-downloads:empty {
    display: none;
  }
  .cloud-transfer-dock--mobile {
    .upload-progress {
      padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    }
    .queue-toggle,
    .queue-close {
      min-height: var(--ui-control-44, 44px);
    }
    .queue-close {
      min-width: var(--ui-control-44, 44px);
    }
    .upload-actions .b_btn {
      min-height: var(--ui-control-32, 32px);
    }
  }
  .upload-fade-enter-active,
  .upload-fade-leave-active {
    transition: opacity 140ms ease;
    pointer-events: none;
  }
  .upload-fade-enter-from,
  .upload-fade-leave-to {
    opacity: 0;
  }
  .upload-progress.upload-fade-leave-active,
  .upload-receipt--floating.upload-fade-leave-active {
    position: absolute;
    max-width: calc(100% - var(--ui-space-32, 32px));
    bottom: var(--ui-space-16, 16px);
  }
  @media (prefers-reduced-motion: reduce) {
    .upload-fade-enter-active,
    .upload-fade-leave-active,
    .upload-progress,
    .queue-chevron,
    .upload-progress :deep(.b-progress__bar) {
      transition: none;
    }
  }
</style>
