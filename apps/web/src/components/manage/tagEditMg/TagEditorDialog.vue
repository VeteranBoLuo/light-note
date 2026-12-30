<template>
  <BModal
    :visible="visible"
    :title="pageTitle"
    :width="folded ? 'min(var(--ui-layout-540, 540px), 94vw)' : 'min(var(--ui-layout-900, 900px), 96vw)'"
    :height="folded ? 'auto' : 'min(var(--ui-layout-640, 640px), calc(100vh - var(--ui-space-32, 32px)))'"
    :modal-class="folded ? 'tag-editor-dialog tag-editor-dialog--folded' : 'tag-editor-dialog'"
    content-class="tag-editor-dialog__content"
    :show-footer="false"
    :mask-closable="false"
    :history-closable="false"
    :close-disabled="saving || deleting"
    :initial-focus="handleType === 'add' ? '.tag-editor-base .b-input' : ':scope'"
    fullscreen-mobile
    @update:visible="handleModalVisibleUpdate"
    @close="requestCancel"
  >
    <template #title>
      <span class="tag-editor-title"><SvgIcon :src="icon.resource.tagEmblem" size="23" />{{ pageTitle }}</span>
    </template>
    <template v-if="handleType === 'edit' && editor.loaded" #headerActions>
      <BActionMenu
        placement="bottom-right"
        :z-index="800"
        :disabled="saving || deleting"
        :items="[{ key: 'delete', label: $t('tagManage.deleteTag'), danger: true, icon: icon.table_delete }]"
        @select="editor.requestDelete"
      >
        <BButton
          class="tag-editor-more"
          type="text"
          :disabled="saving || deleting"
          :aria-label="$t('tagManage.actions')"
        >
          <SvgIcon :src="icon.common.more" size="18" />
        </BButton>
      </BActionMenu>
    </template>
    <BLoading :loading="loading" class="tag-editor-dialog__loading">
      <div v-if="editor.loadFailed" class="tag-editor-retry" role="alert">
        {{ $t('tagManage.editorLoadFailed') }}
        <BButton @click="editor.loadEditor">{{ $t('common.retry') }}</BButton>
      </div>
      <TagEditorForm v-else-if="editor.loaded" ref="editorForm" v-model:folded="folded" :editor="editor" />
    </BLoading>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import { bookmarkStore } from '@/store';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useTagEditor, type TagResourceKind } from '@/composables/useTagEditor';
  import {
    closeCurrentMobileOverlayThen,
    registerMobileOverlayHistory,
    releaseMobileOverlayHistory,
    type MobileOverlayHistoryHandle,
  } from '@/utils/mobileOverlayHistory';
  import TagEditorForm from './TagEditorForm.vue';

  const props = defineProps<{
    tagId: string;
    excludeBookmarkId?: string;
    draftTodoIds?: string[];
    origin?: TagResourceKind;
  }>();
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

  const model = useTagEditor({
    origin: props.origin,
    draftTodoIds: props.draftTodoIds,
    tagId: computed(() => props.tagId),
    excludeBookmarkId: props.excludeBookmarkId,
    onSaved: (id, name) => closeDialog(() => emit('saved', id, name)),
    onDeleted: (ids) => closeDialog(() => emit('deleted', ids)),
    onClose: closeDialog,
  });

  const { loading, saving, deleting, isDirty, handleType, pageTitle, requestCancel } = model;
  const editor = reactive(model);
  const folded = ref(handleType.value === 'add');
  const editorForm = ref<InstanceType<typeof TagEditorForm>>();
  const bookmark = bookmarkStore();
  // 触屏平板保留桌面布局，系统返回与手机一样先收起最上层。
  const useBackHistory = computed(() => bookmark.isMobile || (bookmark.isTablet && bookmark.isTouchDevice));
  let historyHandle: MobileOverlayHistoryHandle | null = null;

  function onMobileBack() {
    historyHandle = null;
    if (!visible.value) return;
    if (editorForm.value?.dismissIconPicker()) {
      historyHandle = registerMobileOverlayHistory(onMobileBack);
      return;
    }
    // 系统返回已经弹出本层。先恢复编辑器占位，再让放弃确认框压栈，继续编辑后仍能逐层返回。
    if (isDirty.value || saving.value || deleting.value) historyHandle = registerMobileOverlayHistory(onMobileBack);
    requestCancel();
  }

  function releaseHistory() {
    releaseMobileOverlayHistory(historyHandle);
    historyHandle = null;
  }

  watch(
    [visible, useBackHistory],
    ([open, trackHistory]) => {
      if (!open || !trackHistory) releaseHistory();
      else if (!historyHandle) historyHandle = registerMobileOverlayHistory(onMobileBack);
    },
    { immediate: true },
  );
  onBeforeUnmount(releaseHistory);
</script>

<style lang="less">
  .modal-view.tag-editor-dialog {
    font-size: var(--ui-font-14, 14px);
    max-width: 96vw;
    max-height: calc(100vh - var(--ui-space-24, 24px));
    .modal-header {
      border-bottom: 0;
      min-height: var(--ui-layout-56, 56px);
      padding: 0 var(--ui-space-24, 24px);
      gap: var(--ui-space-10, 10px);
    }
    .tag-editor-title {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      color: var(--text-color);
      font-weight: 650;
      font-size: var(--ui-font-16, 16px);
    }
    .tag-editor-more {
      padding: 0;
      width: var(--ui-layout-32, 32px);
      color: var(--desc-color);
    }
    .modal-content.tag-editor-dialog__content {
      padding: 0;
      min-height: 0;
      overflow: hidden;
    }
    .tag-editor-dialog__loading,
    .b-loading-content {
      height: 100%;
      min-height: 0;
    }
    .tag-editor-retry {
      min-height: var(--ui-layout-168, 168px);
      display: flex;
      justify-content: center;
      align-items: center;
      gap: var(--ui-space-14, 14px);
    }
    &.is-mobile-fullscreen {
      max-height: 100%;
      max-width: 100%;
      .modal-header {
        padding: 0 var(--ui-space-15, 15px);
        min-height: var(--ui-layout-50, 50px);
      }
      .modal-content.tag-editor-dialog__content {
        padding: 0;
      }
    }
    &.tag-editor-dialog--folded .tag-editor-dialog__loading {
      min-height: var(--ui-layout-168, 168px);
    }
    &.tag-editor-dialog--folded:not(.is-mobile-fullscreen) .modal-content {
      overflow: auto;
    }
  }
</style>
