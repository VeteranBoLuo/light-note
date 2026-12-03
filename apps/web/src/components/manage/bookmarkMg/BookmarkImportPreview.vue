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
        <SvgIcon :src="icon.resource.file" :size="18" aria-hidden="true" />
        <strong>{{ filename }}</strong>
      </span>
      <BButton type="text" :disabled="importing || loading" @click="emit('replace')">
        {{ t('bookmarkHierarchy.replaceFile') }}
      </BButton>
    </div>
    <BLoading v-if="loading" inline loading :title="t('common.loading')" />
    <p v-else-if="error" role="alert">{{ error }}</p>
    <template v-else-if="preview">
      <p>{{ t('bookmarkHierarchy.previewSummary', {
        bookmarks: preview.bookmarkCount, folders: preview.folderCount
      }) }}</p>
      <h3>{{ t('bookmarkHierarchy.previewTree') }}</h3>
      <ul v-if="rows.length" class="preview-tree">
        <li
          v-for="row in rows"
          :key="row.key"
          :class="{ 'preview-conflict-row': row.renamed }"
          :style="{ '--bookmark-tag-depth': row.depth }"
        >
          <SvgIcon :src="icon.common.folderOutline" :size="16" aria-hidden="true" />
          <span class="preview-name">{{ row.name }}</span>
          <span v-if="row.bookmarkCount" class="preview-count">{{ t('bookmarkHierarchy.fileCount', { count: row.bookmarkCount }) }}</span>
        </li>
      </ul>
      <div v-if="preview.conflicts.length" class="preview-warning">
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
        <BButton type="primary" :disabled="!preview || loading" :loading="importing" @click="emit('confirm')">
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
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const visible = defineModel<boolean>('visible', { required: true });
  const props = defineProps<{
    filename: string;
    preview: BookmarkImportDirectoryPreview | null;
    loading: boolean;
    importing: boolean;
    error: string;
  }>();
  const emit = defineEmits<{ replace: []; confirm: [] }>();
  const { t } = useI18n();
  const rows = computed(() => {
    const result: Array<BookmarkImportFolder & { key: string; depth: number; renamed: boolean }> = [];
    const renamed = new Set(props.preview?.conflicts.map(conflict => JSON.stringify(conflict.to)));
    function add(folders: BookmarkImportFolder[], parent: string[]) {
      for (const folder of folders) {
        const path = [...parent, folder.name];
        const key = JSON.stringify(path);
        result.push({ ...folder, key, depth: parent.length, renamed: renamed.has(key) });
        add(folder.folders, path);
      }
    }
    add(props.preview?.folders || [], []);
    return result;
  });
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
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
  }
  .preview-file-name {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .preview-file-name :deep(.svg-icon) { flex-shrink: 0; }
  .preview-file strong, .preview-name, .preview-warning li { overflow-wrap: anywhere; }
  .preview-actions {
    justify-content: flex-end;
    padding: var(--ui-space-2, 2px) var(--ui-space-20, 20px) var(--ui-space-16, 16px);
  }
  h3 { margin: var(--ui-space-12, 12px) 0 var(--ui-space-8, 8px); }
  .preview-tree {
    max-height: min(40vh, var(--ui-layout-320, 320px));
    overflow: auto;
    list-style: none;
    padding: var(--ui-space-6, 6px);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
  }
  .preview-tree li {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    padding-inline-start: calc(var(--ui-space-8, 8px) + var(--bookmark-tag-depth) * var(--ui-space-10, 10px));
  }
  .preview-count { margin-inline-start: auto; color: var(--desc-color); white-space: nowrap; }
  .preview-conflict-row, .preview-warning { background: var(--workspace-file-selected); }
  .preview-warning strong { color: var(--workspace-file-text); }
  .preview-warning {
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
