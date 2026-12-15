<template>
  <BModal
    :visible="visible"
    :title="pageTitle"
    width="min(var(--ui-layout-1180, 1180px), calc(100vw - var(--ui-space-48, 48px)))"
    height="min(var(--ui-layout-820, 820px), calc(100vh - var(--ui-space-48, 48px)))"
    modal-class="tag-editor-dialog"
    content-class="tag-editor-dialog__content"
    :show-footer="false"
    :mask-closable="false"
    :history-closable="false"
    :close-disabled="saving || deleting"
    initial-focus=".tag-editor-base .b-input"
    fullscreen-mobile
    @update:visible="handleModalVisibleUpdate"
    @close="requestCancel"
  >
    <BLoading :loading="loading" class="tag-editor-dialog__loading">
      <TagEditorForm
        v-model:tag="tag"
        v-model:active-resource-type="activeResourceType"
        :search-map="searchMap"
        :resource-sections="resourceSections"
        :active-resource-section="activeResourceSection"
        :total-selected-count="totalSelectedCount"
        :saving="saving"
        :can-delete="handleType === 'edit'"
        :deleting="deleting"
        @toggle-resource="toggleResource"
        @submit="submit"
        @cancel="requestCancel"
        @delete="requestDelete"
      />
    </BLoading>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, watch } from 'vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useTagEditor } from '@/composables/useTagEditor';
  import {
    closeCurrentMobileOverlayThen,
    registerMobileOverlayHistory,
    releaseMobileOverlayHistory,
    type MobileOverlayHistoryHandle,
  } from '@/utils/mobileOverlayHistory';
  import TagEditorForm from './TagEditorForm.vue';

  const props = defineProps<{ tagId: string; excludeBookmarkId?: string }>();
  const emit = defineEmits<{
    saved: [id: string, name: string];
    deleted: [ids: string[]];
  }>();
  const visible = defineModel<boolean>('visible', { required: true });

  function closeDialog(afterClose?: () => void) {
    // 标签页会在关闭或保存时更新路由，先等弹框的返回记录释放完毕。
    const finish = () => {
      visible.value = false;
      afterClose?.();
    };
    if (historyHandle) return closeCurrentMobileOverlayThen(releaseHistory, finish);
    finish();
  }

  function handleModalVisibleUpdate(nextVisible: boolean) {
    // BModal 在没有识别到 close 监听器时会直接发出 update:visible；这里拦住该更新，
    // 统一交给编辑器的脏数据确认，避免标题栏关闭与 Escape 绕过“放弃修改”。
    if (!nextVisible && visible.value) requestCancel();
  }

  const {
    tag,
    loading,
    saving,
    isDirty,
    activeResourceType,
    searchMap,
    handleType,
    pageTitle,
    totalSelectedCount,
    resourceSections,
    activeResourceSection,
    toggleResource,
    submit,
    requestCancel,
    deleting,
    requestDelete,
  } = useTagEditor({
    tagId: computed(() => props.tagId),
    excludeBookmarkId: props.excludeBookmarkId,
    onSaved: (id, name) => closeDialog(() => emit('saved', id, name)),
    onDeleted: ids => closeDialog(() => emit('deleted', ids)),
    onClose: closeDialog,
  });

  const mobile = useMobileLayout();
  let historyHandle: MobileOverlayHistoryHandle | null = null;

  function onMobileBack() {
    historyHandle = null;
    if (!visible.value) return;
    // 系统返回已经弹出本层。先恢复编辑器占位，再让放弃确认框压栈，继续编辑后仍能逐层返回。
    if (isDirty.value || saving.value || deleting.value) historyHandle = registerMobileOverlayHistory(onMobileBack);
    requestCancel();
  }

  function releaseHistory() {
    releaseMobileOverlayHistory(historyHandle);
    historyHandle = null;
  }

  watch(
    [visible, mobile],
    ([open, isMobile]) => {
      if (!open || !isMobile) releaseHistory();
      else if (!historyHandle) historyHandle = registerMobileOverlayHistory(onMobileBack);
    },
    { immediate: true },
  );
  onBeforeUnmount(releaseHistory);
</script>

<style lang="less">
  .tag-editor-dialog {
    max-width: calc(100vw - var(--ui-space-24, 24px));
    max-height: calc(100vh - var(--ui-space-24, 24px));
  }

  .tag-editor-dialog__content {
    min-height: 0;
    padding: var(--ui-space-14, 14px) var(--ui-space-18, 18px) var(--ui-space-18, 18px);
    overflow: hidden;
  }

  .tag-editor-dialog__loading,
  .tag-editor-dialog__loading > div {
    height: 100%;
    min-height: 0;
  }

  .tag-editor-dialog .tag-editor-form {
    max-width: none;
  }

  @media (max-width: 767px) {
    .modal-view.tag-editor-dialog.is-mobile-fullscreen .modal-content.tag-editor-dialog__content {
      padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px) 0;
      overflow: auto;
    }

    .tag-editor-dialog__loading,
    .tag-editor-dialog__loading > div {
      height: auto;
      min-height: 100%;
    }
  }
</style>
