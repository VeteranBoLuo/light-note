<template>
  <BSpace :size="15">
    <BButton
      v-if="showControls"
      type="primary"
      class="upload-action"
      :class="{ 'workspace-header-action': bookmark.isDesktop }"
      :icon-only="!bookmark.isDesktop"
      :leading-icon="bookmark.isDesktop ? icon.file_upload : undefined"
      :loading="upload.checking"
      :aria-label="t('cloudSpace.uploadFile')"
      @click="openFileDialog(cloud.folder.id === 'all' ? null : cloud.folder.id)"
    >
      <template v-if="bookmark.isDesktop">{{ t('cloudSpace.uploadFile') }}</template>
      <SvgIcon v-else :src="icon.file_upload" size="17" />
    </BButton>
  </BSpace>
</template>

<script lang="ts" setup>
  import { useI18n } from 'vue-i18n';
  import { bookmarkStore, cloudSpaceStore } from '@/store';
  import useCloudUpload from '@/store/cloudUpload';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BSpace from '@/components/base/BasicComponents/BSpace.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const { showControls = true } = defineProps<{ showControls?: boolean }>();
  const bookmark = bookmarkStore();
  const cloud = cloudSpaceStore();
  const upload = useCloudUpload();
  const { t } = useI18n();
  const uploadSelectedFiles = (files: File[], folderId: string | null = null) => upload.enqueue(files, folderId);
  const openFileDialog = (folderId: string | null = null) => upload.openPicker(folderId);
  defineExpose({ uploadFiles: uploadSelectedFiles, uploadSelectedFiles, openFileDialog });
</script>

<style lang="less" scoped>
  .upload-action {
    height: var(--ui-layout-36, 36px);
    border-radius: 10px;
  }
</style>
