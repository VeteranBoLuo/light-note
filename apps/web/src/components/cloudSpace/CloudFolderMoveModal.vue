<template>
  <BModalSheet
    v-model:visible="visible"
    :title="t('cloudSpace.moveNamedTitle', { name: folder?.name || '' })"
    height="min(var(--ui-layout-600, 600px), 88vh)"
    :close-disabled="saving"
    initial-focus=".tree-picker__search input"
  >
    <TreePicker
      v-model:selected="selected"
      :nodes="nodes"
      tone="file"
      :label="t('cloudSpace.moveFolderTarget')"
      :search-placeholder="t('cloudSpace.searchMoveFolders')"
      :reveal="[folder?.id]"
      :disabled="saving"
    />
    <TreeDestination :path="destinationPath" :hint="t('cloudSpace.moveFolderTarget')" />
    <template #footer>
      <BModalActions>
        <template v-if="descendantCount" #hint>
          {{ t('cloudSpace.moveWithSubfolders', { count: descendantCount }) }}
        </template>
        <BButton type="secondary" :disabled="saving" @click="visible = false">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :disabled="!selected.length" :loading="saving" @click="moveFolder">
          {{ t('treePicker.confirmMove') }}
        </BButton>
      </BModalActions>
    </template>
  </BModalSheet>
</template>

<script lang="ts" setup>
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import TreeDestination from '@/components/treePicker/TreeDestination.vue';
  import TreePicker from '@/components/treePicker/TreePicker.vue';
  import { TREE_ROOT_ID, type TreePickerNode } from '@/components/treePicker/treePicker';
  import { apiBasePost } from '@/http/request';
  import { cloudSpaceStore } from '@/store';
  import type { CloudFolderNode } from '@/types/cloudFolder';
  import {
    cloudFolderDropBlockReason,
    collectCloudFolderDescendantIds,
    type CloudFolderNestBlockReason,
  } from '@/utils/cloudFolderTree';
  import { recordOperation } from '@/api/commonApi';
  import { cloudFolderPath, cloudFolderPickerNodes } from './cloudFolderPicker';

  const props = defineProps<{ folder: CloudFolderNode | null }>();
  const visible = defineModel<boolean>('visible', { default: false });
  const emit = defineEmits<{ moved: [] }>();
  const { t } = useI18n();
  const cloud = cloudSpaceStore();
  const selected = ref<string[]>([]);
  const saving = ref(false);

  const descendantCount = computed(() =>
    props.folder ? collectCloudFolderDescendantIds(cloud.folderList, props.folder.id).size : 0,
  );
  const nodes = computed<TreePickerNode[]>(() => {
    const folder = props.folder;
    if (!folder || !visible.value) return [];
    const reasons: Record<Exclude<CloudFolderNestBlockReason, null>, string> = {
      unchanged: t('treePicker.current'),
      cycle: t('cloudSpace.moveBlockedDescendant'),
      depth: t('cloudSpace.moveBlockedDepth', { count: cloud.folderMaxDepth }),
      duplicate: t('cloudSpace.moveBlockedDuplicate'),
      invalid: t('cloudSpace.moveFolderTargetDisabled'),
    };
    return cloudFolderPickerNodes(cloud.folderList, t('cloudSpace.topLevel'), (id) => {
      if (id === folder.id) return t('treePicker.moving');
      const reason = cloudFolderDropBlockReason(cloud.folderList, folder.id, id, cloud.folderMaxDepth);
      return reason ? reasons[reason] : '';
    });
  });
  const destinationPath = computed(() => cloudFolderPath(nodes.value, selected.value[0], t('cloudSpace.topLevel')));

  async function moveFolder() {
    const target = selected.value[0];
    if (!props.folder || saving.value || !target) return;
    saving.value = true;
    try {
      const response = await apiBasePost(
        '/api/file/moveFolder',
        { id: props.folder.id, parentId: target === TREE_ROOT_ID ? null : target },
        { silent: true },
      );
      if (response?.status !== 200) {
        message.error(response?.msg || t('cloudSpace.moveFolderFailed'));
        return;
      }
      recordOperation({ module: '云空间', operation: `移动文件夹成功【${props.folder.name}】` });
      message.success(t('cloudSpace.moveFolderSuccess', { name: props.folder.name }));
      visible.value = false;
      await cloud.queryFolder();
      emit('moved');
    } catch {
      message.error(t('cloudSpace.moveFolderFailed'));
    } finally {
      saving.value = false;
    }
  }

  watch(visible, () => {
    selected.value = [];
  });
</script>
