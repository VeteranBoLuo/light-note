<template>
  <ResourcePageShell
    class="bookmark-edit-shell"
    :title="pageTitle"
    :subtitle="$t('bookmarkEditor.subtitle')"
    accent="bookmark"
    show-back
    @back="requestCancel"
  >
    <div class="bookmark-edit-page">
      <div class="bookmark-edit-page__scroll">
        <BLoading :loading="loading">
          <div v-if="!loading && !ready" role="alert">
            <p>{{ $t('bookmarkEditor.loadFailed') }}</p>
            <BButton type="primary" @click="loadEditor">{{ $t('common.retry') }}</BButton>
          </div>
          <div v-if="ready" class="bookmark-editor-layout">
            <BookmarkEditorForm
              v-model:bookmark-data="bookmarkData"
              v-model:save-snapshot="saveSnapshot"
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
              :show-actions="false"
              @generate="generateBookmarkMeta"
              @stop-generate="stopBookmarkMetaGeneration"
              @submit="submit"
              @cancel="requestCancel"
              @tag-created="selectCreatedTag"
              @view-snapshot="snapVisible = true"
            />
            <aside class="bookmark-preview">
              <BookmarkShelf class="preview-heading">{{ $t('bookmarkMg.preview') }}</BookmarkShelf>
              <TagCard :card-info="preview" preview />
            </aside>
          </div>
          <PublicResourceSavedSource v-if="ready && isEdit && bookmarkId" :resource-id="bookmarkId" />
          <ResourceBacklinks v-if="ready && isEdit && bookmarkId" target-type="bookmark" :target-id="bookmarkId" />
        </BLoading>
      </div>
      <footer v-if="ready" class="bookmark-edit-page__footer">
        <InlineReceipt v-model="completionFailure" />
        <div class="bookmark-edit-page__footer-inner">
          <BButton class="bookmark-edit-page__cancel" :disabled="saving" @click="requestCancel">
            {{ $t('common.cancel') }}
          </BButton>
          <BButton
            class="bookmark-edit-page__save"
            type="primary"
            :loading="saving"
            :disabled="resolvingUrl || generating"
            @click="submit"
          >
            {{ saveLabel }}
          </BButton>
        </div>
      </footer>
    </div>
    <BookmarkSnapshotModal v-model:visible="snapVisible" :bookmark-id="bookmarkId" />
  </ResourcePageShell>
</template>

<script lang="ts" setup>
  import { computed } from 'vue';
  import { resolveBookmarkUrlInput } from '@lightnote/shared';
  import { useI18n } from 'vue-i18n';
  import BookmarkShelf from '@/components/home/BookmarkShelf.vue';
  import TagCard from '@/components/home/TagCard.vue';
  import InlineReceipt from '@/components/base/InlineReceipt.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BookmarkEditorForm from '@/components/manage/bookmarkEditMg/BookmarkEditorForm.vue';
  import BookmarkSnapshotModal from '@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue';
  import ResourceBacklinks from '@/components/noteLibrary/detail/ResourceBacklinks.vue';
  import PublicResourceSavedSource from '@/components/publicResources/PublicResourceSavedSource.vue';
  import { bookmarkStore } from '@/store';
  import { useBookmarkPreviewIcon } from '@/composables/useBookmarkPreviewIcon';
  import { useBookmarkEditor } from '@/composables/useBookmarkEditor';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';

  const {
    completionFailure,
    bookmarkData,
    previewIconUrl,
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
  const { t } = useI18n();
  const bookmark = bookmarkStore();
  const previewUrl = computed(() => resolveBookmarkUrlInput(bookmarkData.value.url, { allowTextExtraction: false }).canonicalUrl);
  const iconUrl = useBookmarkPreviewIcon(
    computed(() => bookmark.screenWidth >= 1000 && !loading.value ? previewUrl.value : ''),
    previewIconUrl,
    () => bookmark.bookmarkList,
  );
  const preview = computed(() => ({
    ...bookmarkData.value,
    url: previewUrl.value,
    iconUrl: iconUrl.value,
    name: bookmarkData.value.name.trim() || t('bookmarkMg.bookmarkName'),
    tagList: bookmarkData.value.relatedTags.map((id) => ({
      id,
      name: tagOptions.value.find((tag) => tag.value === id)?.label || id,
    })),
  }));
</script>

<style lang="less" scoped>
  :global(.resource-page-shell.bookmark-edit-shell) {
    padding-bottom: var(--ui-space-10, 10px);
  }

  .bookmark-edit-page {
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    overflow: hidden;
  }

  .bookmark-edit-page__scroll {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .bookmark-preview {
    display: none;
  }
  @media (min-width: 1000px) {
    .bookmark-editor-layout {
      width: min(100%, var(--ui-layout-1200, 1200px));
      margin: 0 auto;
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
      gap: var(--ui-space-16, 16px);
      align-items: start;
    }
    .bookmark-preview {
      position: sticky;
      top: var(--ui-space-16, 16px);
      display: grid;
      min-width: 0;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ui-space-12, 12px);
      padding: var(--ui-space-12, 12px);
      border-radius: 14px;
      background: var(--workspace-canvas);
    }
    .preview-heading {
      --art-size: var(--ui-font-12, 12px);
      padding: var(--ui-space-24, 24px) var(--ui-space-16, 16px);
      font-size: var(--ui-font-16, 16px);
      font-weight: 650;
      color: var(--workspace-text);
    }
  }
  .bookmark-edit-page__footer {
    padding-top: var(--ui-space-6, 6px);
    border-top: 1px solid color-mix(in srgb, var(--surface-border-color) 65%, transparent);
    background: var(--surface-page-bg, var(--background-color));
  }

  .bookmark-edit-page__footer-inner {
    width: min(var(--ui-layout-800, 800px), calc(100% - var(--ui-space-48, 48px)));
    margin: 0 auto;
    display: flex;
    justify-content: center;
    gap: var(--ui-space-8, 8px);
  }

  .bookmark-edit-page__cancel,
  .bookmark-edit-page__save {
    min-width: var(--ui-layout-92, 92px);
    height: var(--ui-control-34, 34px);
    border-radius: 8px;
  }
</style>
