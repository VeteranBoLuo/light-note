<template>
  <BModalSheet
    v-model:visible="visible"
    :title="title"
    height="min(var(--ui-layout-600, 600px), 88vh)"
    :close-disabled="moving"
    initial-focus=".tree-picker__search input"
  >
    <TreePicker
      v-model:selected="selected"
      :nodes="nodes"
      tone="file"
      :label="t('cloudSpace.moveFileTarget')"
      :search-placeholder="t('cloudSpace.searchMoveFolders')"
      :reveal="[currentFolderId]"
      :disabled="moving"
    />
    <TreeDestination :path="destinationPath" :hint="t('cloudSpace.moveFileTarget')" />
    <template #footer>
      <BModalActions>
        <template v-if="selectionScope" #hint>{{ selectionScope }}</template>
        <BButton type="secondary" :disabled="moving" @click="visible = false">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :loading="moving" :disabled="!selected.length" @click="moveFile">
          {{ t('treePicker.confirmMove') }}
        </BButton>
      </BModalActions>
    </template>
  </BModalSheet>
</template>

<script lang="ts" setup>
  import { useResourceSelectionStore, type SelectionOperation } from '@/store/resourceSelection';
  import type { PropType } from 'vue';
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import TreeDestination from '@/components/treePicker/TreeDestination.vue';
  import TreePicker from '@/components/treePicker/TreePicker.vue';
  import { TREE_ROOT_ID } from '@/components/treePicker/treePicker';
  import { cloudSpaceStore } from '@/store';
  import { apiBasePost } from '@/http/request.ts';
  import { recordOperation } from '@/api/commonApi.ts';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { cloudFolderPath, cloudFolderPickerNodes } from './cloudFolderPicker';

  const cloud = cloudSpaceStore();
  const selection = useResourceSelectionStore();
  const moving = ref(false);
  const selected = ref<string[]>([]);
  const { t } = useI18n();
  const props = defineProps({
    selectionScope: { type: String, default: '' },
    selectionOperation: { type: Object as PropType<SelectionOperation | null>, default: null },
    files: {
      type: Array,
      default: () => [],
    },
  });
  const emit = defineEmits(['moved']);
  const visible = defineModel<boolean>('visible', { default: false });

  const title = computed(() =>
    props.files.length === 1
      ? t('cloudSpace.moveNamedTitle', { name: (props.files[0] as any)?.fileName || '' })
      : t('cloudSpace.moveFilesTitle', { count: props.files.length }),
  );
  /** 所选文件都在同一处时才有“当前位置”；undefined 表示来自不同文件夹。 */
  const currentFolderId = computed(() => {
    const ids = new Set(props.files.map((file: any) => String(file?.folderId ?? '').trim() || null));
    return ids.size === 1 ? [...ids][0] : undefined;
  });
  const nodes = computed(() =>
    visible.value
      ? cloudFolderPickerNodes(cloud.folderList, t('cloudSpace.unfiledFiles'), (id) =>
          id === currentFolderId.value ? t('treePicker.current') : '',
        )
      : [],
  );
  const destinationPath = computed(() => cloudFolderPath(nodes.value, selected.value[0], t('cloudSpace.unfiledFiles')));

  async function moveFile() {
    const target = selected.value[0];
    if (moving.value || !target || blockGuestWrite('move-file')) return;
    const operation = props.selectionOperation;
    if (operation && !selection.isCurrent(operation)) return;
    const fileIds = props.files?.map((file: any) => file.id).filter(Boolean) || [];
    if (!fileIds.length) return;
    moving.value = true;
    try {
      const response = await apiBasePost(
        '/api/file/associateFile',
        { folderId: target === TREE_ROOT_ID ? null : target, fileIds },
        { silent: true },
      );
      if (operation && !selection.isCurrent(operation)) return;
      if (response.status !== 200) {
        message.error(response.msg || t('cloudSpace.moveFailed'));
        if (response.data?.code === 'FILE_SELECTION_STALE' || response.data?.code === 'FOLDER_NOT_FOUND') {
          if (operation && Array.isArray(response.data.unavailableIds)) {
            selection.removeConfirmed(
              operation,
              response.data.unavailableIds.map((id: number) => ({ id: String(id), type: 'file' as const })),
            );
          }
          visible.value = false;
          await cloud.refreshAfterFileMutation();
        }
        return;
      }
      const moved = response.data;
      if (moved === 0) {
        message.info(t('cloudSpace.moveUnchanged'));
      } else {
        recordOperation({ module: '云空间', operation: `移动文件成功【${moved}个】` });
        message.success(
          fileIds.length === 1
            ? t('cloudSpace.moveSuccess')
            : `${t('cloudSpace.batchMoveSuccess')} ${moved} ${t('cloudSpace.files')}`,
        );
      }
      if (operation) {
        selection.removeConfirmed(
          operation,
          fileIds.map((id) => ({ id: String(id), type: 'file' as const })),
        );
        selection.finish(operation);
      }
      if (moved > 0) emit('moved');
      visible.value = false;
      await cloud.refreshAfterFileMutation();
    } catch {
      if (!operation || selection.isCurrent(operation)) message.error(t('cloudSpace.moveFailed'));
    } finally {
      moving.value = false;
    }
  }

  watch(
    () => visible.value,
    (open) => {
      selected.value = [];
      if (!open && props.selectionOperation) selection.finish(props.selectionOperation);
    },
  );
</script>
