<template>
  <MobileCloudUploadDrawer
    :open="open"
    :folders="cloud.folderList"
    :folder-loading="cloud.folderLoading"
    :checking="upload.checking"
    :default-folder-id="defaultUploadFolderId"
    @update:open="open = $event"
    @choose="chooseFiles"
  />
</template>

<script setup lang="ts">
  import { computed, watch } from 'vue';
  import { useRoute } from 'vue-router';
  import useCloudUpload from '@/store/cloudUpload';
  import MobileCloudUploadDrawer from '@/components/cloudSpace/MobileCloudUploadDrawer.vue';
  import { cloudSpaceStore } from '@/store';
  import { resolveMobileUploadDefaultFolderId } from '@/utils/mobileUploadDestination';

  const open = defineModel<boolean>('open', { default: false });
  const upload = useCloudUpload();
  const route = useRoute();
  const cloud = cloudSpaceStore();
  const defaultUploadFolderId = computed(() =>
    resolveMobileUploadDefaultFolderId(route.name, cloud.folder.id, cloud.folderList),
  );

  watch(
    open,
    (value) => {
      if (value) void cloud.queryFolder();
    },
    { immediate: true },
  );

  function chooseFiles(folderId: string | null) {
    upload.openPicker(folderId);
  }
</script>
