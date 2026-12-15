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
    <template v-else-if="preview">
      <div v-if="preview.folderCount" class="folder-option">
        <div>
          <strong>{{ t('bookmarkHierarchy.foldersAsTags') }}</strong>
          <p aria-live="polite">{{ t(foldersAsTags ? 'bookmarkHierarchy.foldersOn'
            : !preview.bookmarkCount ? 'bookmarkHierarchy.foldersOnly' : 'bookmarkHierarchy.foldersOff') }}</p>
        </div>
        <BSwitch v-model:checked="foldersAsTags" :disabled="importing" :aria-label="t('bookmarkHierarchy.foldersAsTags')" />
      </div>
      <h3 v-if="foldersAsTags && rows.length">
        {{ t('bookmarkHierarchy.previewTree') }}
        <span class="preview-count">{{ t('bookmarkHierarchy.directCount') }}</span>
      </h3>
      <ul v-if="foldersAsTags && rows.length" v-auto-scrollbar class="preview-tree">
        <li
          v-for="row in rows"
          :key="row.key"
          :class="{ 'preview-conflict-row': row.renamed }"
          :style="{ '--bookmark-tag-depth': row.guides.length }"
        >
          <DirectoryGuides :columns="row.guides" />
          <SvgIcon :src="icon.common.folderOutline" :size="16" aria-hidden="true" />
          <span class="preview-name">{{ row.name }}</span>
          <span class="preview-count">{{ !row.bookmarkCount && !row.folders.length ? t('bookmarkHierarchy.emptyFolder') : row.bookmarkCount }}</span>
        </li>
      </ul>
      <div v-if="foldersAsTags && preview.conflicts.length" class="preview-warning">
        <strong>{{ t('bookmarkHierarchy.duplicateSummary', { count: preview.conflicts.length }) }}</strong>
        <p>{{ t('bookmarkHierarchy.duplicateHint') }}</p>
        <ul>
          <li v-for="conflict in preview.conflicts" :key="JSON.stringify(conflict.to)">
            {{ conflict.from.join(' / ') }} → {{ conflict.to.join(' / ') }}
          </li>
        </ul>
      </div>
    </template>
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
  export type BookmarkImportFolder = { name: string; bookmarkCount: number; folders: BookmarkImportFolder[] };
  export type BookmarkImportDirectoryPreview = {
    folderCount: number;
    bookmarkCount: number;
    folders: BookmarkImportFolder[];
    conflicts: Array<{ from: string[]; to: string[] }>;
  };
</script>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import DirectoryGuides from '@/components/workspace/DirectoryGuides.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const foldersAsTags = ref(true);
  const visible = defineModel<boolean>('visible', { required: true });
  const props = defineProps<{
    filename: string;
    preview: BookmarkImportDirectoryPreview | null;
    loading: boolean;
    importing: boolean;
    error: string;
  }>();
  const emit = defineEmits<{ replace: []; confirm: [foldersAsTags: boolean] }>();
  const { t } = useI18n();
  const rows = computed(() => {
    const result: Array<BookmarkImportFolder & { key: string; guides: boolean[]; renamed: boolean }> = [];
    const renamed = new Set(props.preview?.conflicts.map(conflict => JSON.stringify(conflict.to)));
    function add(folders: BookmarkImportFolder[], parent: string[], columns: boolean[] = []) {
      for (const [index, folder] of folders.entries()) {
        const path = [...parent, folder.name];
        const key = JSON.stringify(path);
        const guides = parent.length ? [...columns, index < folders.length - 1] : [];
        result.push({ ...folder, key, guides, renamed: renamed.has(key) });
        add(folder.folders, path, guides);
      }
    }
    add(props.preview?.folders || [], []);
    return result;
  });
</script>

<style scoped lang="less">
  .preview-file, .preview-actions, .folder-option, h3 {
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
  .folder-option {
    margin-top: var(--ui-space-20, 20px);
    font-size: var(--ui-font-15, 15px);
    p {
      font-size: var(--ui-font-13, 13px);
      color: var(--desc-color);
      margin: var(--ui-space-5, 5px) 0 0;
      line-height: 1.5;
    }
    .b-switch { padding-block: var(--ui-space-6, 6px); }
  }
  .preview-file strong, .preview-name, .preview-warning li { overflow-wrap: anywhere; }
  .preview-actions {
    justify-content: flex-end;
    padding: var(--ui-space-2, 2px) var(--ui-space-20, 20px) var(--ui-space-16, 16px);
  }
  h3 {
    margin: var(--ui-space-20, 20px) var(--ui-space-14, 14px) var(--ui-space-8, 8px) 0;
    font-size: var(--ui-font-14, 14px);
  }
  .preview-tree {
    max-height: min(40vh, var(--ui-layout-320, 320px));
    overflow: auto;
    list-style: none;
    font-size: var(--ui-font-14, 14px);
    margin: 0;
    padding: var(--ui-space-6, 6px);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
  }
  .preview-tree li {
    position: relative;
    box-sizing: border-box;
    --guide-origin: var(--ui-space-16, 16px);
    --guide-step: min(var(--ui-space-26, 26px), calc(50% / max(1, var(--bookmark-tag-depth))));
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    min-height: var(--ui-control-34, 34px);
    padding-inline-start: calc(var(--ui-space-8, 8px) + var(--bookmark-tag-depth) * var(--guide-step));
    :deep(.icon-base64) { color: var(--workspace-file-text); flex: none; }
  }
  .preview-count { font-size: var(--ui-font-13, 13px); font-weight: 400; margin-inline-start: auto; color: var(--desc-color); white-space: nowrap; }
  .preview-conflict-row, .preview-warning { background: var(--workspace-file-selected); }
  .preview-warning strong { color: var(--workspace-file-text); }
  .preview-warning {
    margin-top: var(--ui-space-10, 10px);
    padding: var(--ui-space-10, 10px);
    border-radius: 8px;
  }
  .preview-warning p { margin: var(--ui-space-4, 4px) 0; }
  .preview-warning ul {
    max-height: var(--ui-layout-120, 120px);
    overflow: auto;
    margin-block: var(--ui-space-4, 4px);
  }
</style>
