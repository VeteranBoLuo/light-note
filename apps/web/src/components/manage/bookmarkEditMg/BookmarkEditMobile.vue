<template>
  <ResourcePageShell
    class="bookmark-edit-mobile-page"
    :title="pageTitle"
    :subtitle="$t('bookmarkEditor.subtitle')"
    accent="bookmark"
    show-back
    @back="requestCancel"
  >
    <template #feedback><InlineReceipt v-model="completionFailure" /></template>
    <BLoading :loading="loading" style="height: unset">
      <div v-if="!loading && !ready" role="alert">
        <p>{{ $t('bookmarkEditor.loadFailed') }}</p>
        <BButton type="primary" @click="loadEditor">{{ $t('common.retry') }}</BButton>
      </div>
      <BookmarkEditorForm
        v-if="ready"
        v-model:bookmark-data="bookmarkData"
        v-model:save-snapshot="saveSnapshot"
        mobile
        :handle-type="handleType"
        :save-label="saveLabel"
        :saving="saving"
        :resolving-url="resolvingUrl"
        :generating="generating"
        :suggestions="suggestions"
        @apply-suggestions="applySuggestions"
        @dismiss-suggestions="dismissSuggestions"
        :updated-fields="updatedFields"
        :can-undo-meta="canUndoMeta"
        :recognition-failure="recognitionFailure"
        @undo-meta="undoBookmarkMeta"
        :errors="fieldErrors"
        :tag-options="tagOptions"
        @generate="generateBookmarkMeta"
        @stop-generate="stopBookmarkMetaGeneration"
        @submit="submit"
        @cancel="requestCancel"
        @tag-created="selectCreatedTag"
        @view-snapshot="snapVisible = true"
      />
      <PublicResourceSavedSource v-if="ready && isEdit && bookmarkId" :resource-id="bookmarkId" />
      <ResourceBacklinks v-if="ready && isEdit && bookmarkId" target-type="bookmark" :target-id="bookmarkId" />
    </BLoading>
    <BookmarkSnapshotModal v-model:visible="snapVisible" :bookmark-id="bookmarkId" />
  </ResourcePageShell>
</template>

<script lang="ts" setup>
  import InlineReceipt from '@/components/base/InlineReceipt.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BookmarkEditorForm from '@/components/manage/bookmarkEditMg/BookmarkEditorForm.vue';
  import BookmarkSnapshotModal from '@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue';
  import ResourceBacklinks from '@/components/noteLibrary/detail/ResourceBacklinks.vue';
  import PublicResourceSavedSource from '@/components/publicResources/PublicResourceSavedSource.vue';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { useBookmarkEditor } from '@/composables/useBookmarkEditor';

  const {
    completionFailure,
    bookmarkData,
    tagOptions,
    saveSnapshot,
    snapVisible,
    loading,
    ready,
    loadEditor,
    resolvingUrl,
    generating,
    suggestions,
    applySuggestions,
    dismissSuggestions,
    updatedFields,
    canUndoMeta,
    undoBookmarkMeta,
    fieldErrors,
    recognitionFailure,
    handleType,
    isEdit,
    bookmarkId,
    pageTitle,
    saveLabel,
    saving,
    generateBookmarkMeta,
    stopBookmarkMetaGeneration,
    submit,
    requestCancel,
    selectCreatedTag,
  } = useBookmarkEditor();
  useMobileTopBar(['bookmarkEditMg', 'bookmarkEditMgAddByTag'], { ownTopBar: true, onBack: requestCancel });
</script>

<style scoped lang="less">
  .bookmark-edit-mobile-page :deep(.resource-page-body) {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
  }
</style>
