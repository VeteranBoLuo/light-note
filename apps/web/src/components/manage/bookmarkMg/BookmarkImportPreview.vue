<template>
  <BModal
    v-model:visible="visible"
    :title="t('bookmarkHierarchy.importTitle')"
    :close-disabled="importing"
    :mask-closable="!importing"
    width="min(var(--ui-layout-640, 640px), 92vw)"
  >
    <div class="preview-file">
      <span class="preview-file-name">
        <span class="file-icon"><SvgIcon :src="icon.resource.noteHtml" :size="25" aria-hidden="true" /></span>
        <span>
          <strong>{{ filename }}</strong>
          <small v-if="preview">{{ t('bookmarkHierarchy.previewSummary', {
            bookmarks: preview.bookmarkCount, folders: preview.folderCount,
          }) }}</small>
        </span>
      </span>
      <BButton type="text" :disabled="importing || loading" @click="emit('replace')">
        {{ t('bookmarkHierarchy.replaceFile') }}
      </BButton>
    </div>
    <BLoading v-if="loading" inline loading :title="t('common.loading')" />
    <p v-else-if="error" role="alert">{{ error }}</p>
    <BookmarkImportFolders
      v-else-if="preview"
      v-model:folders-as-tags="foldersAsTags"
      :preview="preview"
      :importing="importing"
    />
    <template #footer>
      <div class="preview-actions">
        <BButton :disabled="importing" @click="visible = false">{{ t('common.cancel') }}</BButton>
        <BButton
          type="primary"
          :disabled="!preview || loading || (!foldersAsTags && !preview.bookmarkCount)"
          :loading="importing"
          @click="emit('confirm', foldersAsTags)"
        >
          {{ t('bookmarkHierarchy.confirmImport') }}
        </BButton>
      </div>
    </template>
  </BModal>
</template>

<script lang="ts">
  export type { BookmarkImportDirectoryPreview, BookmarkImportFolder } from './BookmarkImportFolders.vue';
</script>

<script setup lang="ts">
  import { ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BookmarkImportFolders, { type BookmarkImportDirectoryPreview } from './BookmarkImportFolders.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const foldersAsTags = ref(true);
  const visible = defineModel<boolean>('visible', { required: true });
  defineProps<{
    filename: string;
    preview: BookmarkImportDirectoryPreview | null;
    loading: boolean;
    importing: boolean;
    error: string;
  }>();
  const emit = defineEmits<{ replace: []; confirm: [foldersAsTags: boolean] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .preview-file, .preview-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
  }
  .preview-file {
    background: var(--workspace-purple-selected);
    border-radius: 8px;
    padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    font-size: var(--ui-font-14, 14px);
    .b_btn { flex: none; }
    small {
      display: block;
      margin-top: var(--ui-space-3, 3px);
      font-size: var(--ui-font-12, 12px);
      color: var(--button-ghost-fg);
    }
  }
  .preview-file-name {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .file-icon {
    display: grid;
    place-items: center;
    width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    flex: none;
    background: var(--workspace-content);
    color: var(--workspace-purple-text);
    border-radius: 9px;
  }
  .preview-file strong { overflow-wrap: anywhere; }
  .preview-actions {
    justify-content: flex-end;
    padding: var(--ui-space-2, 2px) var(--ui-space-20, 20px) var(--ui-space-16, 16px);
  }
</style>
