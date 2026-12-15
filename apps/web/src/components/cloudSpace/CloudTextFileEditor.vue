<template>
  <section class="cloud-text-editor" :aria-label="t('cloudSpace.textEdit.edit')">
    <BLoading v-if="loading" inline loading :title="t('cloudSpace.previewPanel.loading')" />
    <template v-else-if="source">
      <label :for="contentId">{{ t('cloudSpace.textEdit.content') }}</label>
      <BInput
        :id="contentId"
        v-model:value="draft"
        type="textarea"
        class="cloud-text-editor__input"
        :readonly="saving || copyOpen"
      />
      <div v-if="copyOpen" class="cloud-text-editor__copy">
        <div>
          <label :for="copyNameId">{{ t('cloudSpace.fileName') }}</label>
          <BInput :id="copyNameId" ref="copyNameInput" v-model:value="copyName" :readonly="saving || copyPending" />
        </div>
        <div>
          <label :id="copyFolderLabelId">{{ t('cloudSpace.textEdit.destination') }}</label>
          <BSelect
            variant="default"
            :leading-icon="icon.common.folderOutline"
            search-in-dropdown
            truncate-start
            v-model:value="copyFolder"
            :options="folderOptions"
            :aria-labelledby="copyFolderLabelId"
            :disabled="saving || copyPending"
            show-search
          />
        </div>
      </div>
    </template>
    <p v-if="error" class="cloud-text-editor__error" role="alert">{{ error }}</p>
    <div class="cloud-text-editor__actions">
      <BButton :disabled="saving" @click="requestClose">
        {{ t(copyOpen ? 'common.cancel' : 'cloudSpace.textEdit.back') }}
      </BButton>
      <BButton v-if="copyOpen" type="primary" :loading="saving" :disabled="saving" @click="saveCopy">
        {{ t('cloudSpace.textEdit.copy') }}
      </BButton>
      <BButton v-else-if="dirty" type="primary" :loading="saving" :disabled="saving" @click="chooseSave">
        {{ t('cloudSpace.textEdit.save') }}
      </BButton>
    </div>
  </section>
</template>

<script setup lang="ts">
  import icon from '@/config/icon';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { CLOUD_TEXT_EDIT_MAX_BYTES } from '@lightnote/shared/cloud-upload';
  import { uploadManagedCloudFile, type ManagedCloudUploadReceipt } from '@/api/cloudFileUploadApi';
  import {
    CloudTextEditError,
    encodeCloudTextEdit,
    openCloudTextEdit,
    overwriteCloudTextFile,
    type CloudTextEditResult,
    type CloudTextEditSource,
  } from '@/api/cloudTextEditApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import { randomRequestId } from '@/utils/randomRequestId';
  import type { CloudFolderNode } from '@/types/cloudFolder';

  const props = defineProps<{ id: string; folders: CloudFolderNode[] }>();
  const emit = defineEmits<{ close: []; saved: [result: CloudTextEditResult] }>();
  const { t } = useI18n();
  const contentId = useId();
  const copyNameId = useId();
  const copyFolderLabelId = useId();
  const controller = new AbortController();
  const source = shallowRef<CloudTextEditSource>();
  const draft = ref('');
  const loading = ref(true);
  const saving = ref(false);
  const error = ref('');
  const overwriteUnavailable = ref(false);
  const copyOpen = ref(false);
  const copyPending = ref(false);
  const copyName = ref('');
  const copyNameInput = ref<{ focus: () => void; select: () => void }>();
  const copyFolder = ref('all');
  const dirty = computed(() => !!source.value && draft.value !== source.value.content);
  const folderOptions = computed(() => [
    { value: 'all', label: t('cloudSpace.allFile') },
    ...props.folders.map((folder) => ({ value: folder.id, label: folder.fullPath || folder.name })),
  ]);
  let confirming = false;
  let requestId = randomRequestId();
  let copyAttempt: { file: File; folderId: string | null; receipt: ManagedCloudUploadReceipt } | undefined;

  async function load() {
    try {
      const edit = await openCloudTextEdit(props.id, controller.signal);
      if (controller.signal.aborted) return;
      source.value = edit;
      draft.value = edit.content;
    } catch (reason) {
      if (controller.signal.aborted) return;
      error.value = (reason instanceof CloudTextEditError && reason.message) || t('cloudSpace.textEdit.loadFailed');
    } finally {
      loading.value = false;
    }
  }

  function openCopy() {
    if (!source.value) return;
    copyName.value = source.value.fileName;
    copyFolder.value = source.value.folderId ?? 'all';
    copyOpen.value = true;
    error.value = '';
    void nextTick(() => {
      copyNameInput.value?.focus();
      copyNameInput.value?.select();
    });
  }

  function chooseSave() {
    if (!dirty.value || saving.value || confirming) return;
    if (overwriteUnavailable.value) {
      openCopy();
      return;
    }

    confirming = true;
    Alert.alert({
      title: t('cloudSpace.textEdit.save'),
      content: '',
      okText: t('common.confirm'),
      cancelText: t('common.cancel'),
      defaultChoice: 'copy',
      choiceLabel: t('cloudSpace.textEdit.saveMode'),
      choices: [
        {
          value: 'overwrite',
          label: t('cloudSpace.textEdit.overwrite'),
          description: t('cloudSpace.textEdit.overwriteHint'),
        },
        { value: 'copy', label: t('cloudSpace.textEdit.copy'), description: t('cloudSpace.textEdit.copyHint') },
      ],
      onOk: (choice?: string) => {
        confirming = false;
        if (choice === 'overwrite') void saveOverwrite();
        else openCopy();
      },
      onCancel: () => {
        confirming = false;
      },
    });
  }

  function draftBytes() {
    if (!source.value) return;
    const bytes = encodeCloudTextEdit(source.value, draft.value);
    if (bytes.size > CLOUD_TEXT_EDIT_MAX_BYTES) {
      error.value = t('cloudSpace.textEdit.sizeLimit');
      return;
    }
    return bytes;
  }

  async function saveOverwrite() {
    if (!source.value || !dirty.value || saving.value) return;
    const bytes = draftBytes();
    if (!bytes) return;
    saving.value = true;
    error.value = '';
    try {
      const file = await overwriteCloudTextFile(props.id, source.value.version, requestId, bytes, controller.signal);
      if (!controller.signal.aborted) emit('saved', { kind: 'overwrite', file });
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason instanceof CloudTextEditError) {
        overwriteUnavailable.value = ['CLOUD_TEXT_EDIT_CONFLICT', 'CLOUD_TEXT_EDIT_NOT_FOUND'].includes(reason.code);
        if (reason.code === 'UPLOAD_OBJECT_RETIRED') requestId = randomRequestId();
      }
      error.value = (reason instanceof CloudTextEditError && reason.message) || t('cloudSpace.textEdit.saveFailed');
    } finally {
      saving.value = false;
    }
  }

  async function saveCopy() {
    if (!source.value || !dirty.value || saving.value) return;
    if (!copyAttempt) {
      const name = copyName.value.trim();
      if (!name || ['.', '..'].includes(name) || /[\\/<>\u0000-\u001f\u007f]/u.test(name)) {
        error.value = t('cloudSpace.textEdit.invalidName');
        return;
      }
      const extensionStart = source.value.fileName.lastIndexOf('.');
      const extension =
        extensionStart > 0 && extensionStart < source.value.fileName.length - 1
          ? source.value.fileName.slice(extensionStart)
          : '';
      const filename = name.toLowerCase().endsWith(extension.toLowerCase()) ? name : name + extension;
      if (filename.length > 255) {
        error.value = t('cloudSpace.textEdit.invalidName');
        return;
      }
      const bytes = draftBytes();
      if (!bytes) return;
      copyAttempt = {
        file: new File([bytes], filename, { type: source.value.fileType || 'text/plain' }),
        folderId: copyFolder.value === 'all' ? null : copyFolder.value,
        receipt: {},
      };
    }
    const { file, folderId, receipt } = copyAttempt;
    saving.value = true;
    error.value = '';
    try {
      const result = await uploadManagedCloudFile(file, { folderId, receipt, signal: controller.signal });
      if (!controller.signal.aborted) emit('saved', { kind: 'copy', fileName: result.filename });
    } catch (reason) {
      if (controller.signal.aborted) return;
      copyPending.value = Boolean(receipt.pending);
      if (!copyPending.value) copyAttempt = undefined;
      error.value = copyPending.value ? t('cloudSpace.textEdit.confirmPending') : t('cloudSpace.textEdit.saveFailed');
    } finally {
      saving.value = false;
    }
  }

  function requestClose() {
    if (saving.value || confirming) return;
    if (copyOpen.value && !copyPending.value) {
      copyOpen.value = false;
      error.value = '';
      return;
    }
    if (!dirty.value) {
      emit('close');
      return;
    }
    confirming = true;
    Alert.alert({
      title: t('cloudSpace.textEdit.discardTitle'),
      content: t(copyPending.value ? 'cloudSpace.textEdit.confirmPending' : 'cloudSpace.textEdit.discardHint'),
      okText: t('cloudSpace.textEdit.discard'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: () => {
        confirming = false;
        emit('close');
      },
      onCancel: () => {
        confirming = false;
      },
    });
  }

  function handleBeforeUnload(event: BeforeUnloadEvent) {
    if (!dirty.value) return;
    event.preventDefault();
    event.returnValue = '';
  }

  onMounted(() => {
    window.addEventListener('beforeunload', handleBeforeUnload);
    void load();
  });

  onBeforeUnmount(() => {
    controller.abort();
    window.removeEventListener('beforeunload', handleBeforeUnload);
    if (confirming) Alert.destroy();
  });

  defineExpose({ requestClose });
</script>

<style lang="less" scoped>
  .cloud-text-editor {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    min-width: 0;
    box-sizing: border-box;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-16, 16px);
    padding-bottom: max(var(--ui-space-16, 16px), env(safe-area-inset-bottom));
    overflow: auto;
  }

  .cloud-text-editor__input {
    flex: 1;
    display: flex;
    min-height: 0;

    :deep(.b-textarea) {
      resize: none;
      font:
        var(--ui-font-16, 16px)/1.5 ui-monospace,
        monospace;
    }
  }

  .cloud-text-editor__copy {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--ui-layout-220, 220px)), 1fr));
    gap: var(--ui-space-12, 12px);
    width: min(100%, var(--ui-layout-720, 720px));

    > div {
      display: grid;
      min-width: 0;
      gap: var(--ui-space-4, 4px);
    }
  }

  .cloud-text-editor__actions {
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
    margin-top: auto;
  }

  .cloud-text-editor__error {
    margin: 0;
    color: var(--error-color);
  }
</style>
