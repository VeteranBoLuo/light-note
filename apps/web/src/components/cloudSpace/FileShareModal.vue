<template>
  <ShareLinksModal
    v-model:visible="visible"
    :name="file.fileName"
    :hint="t('shareLinks.fileHint')"
    :source="source"
    downloads
    @close="emit('close')"
  />
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import ShareLinksModal from '@/components/share/ShareLinksModal.vue';
  import type { ShareLinksSource } from '@/components/share/shareLinks';
  import { recordOperation } from '@/api/commonApi';
  import {
    clearInactiveFileShares,
    createFileShare,
    deleteFileShare,
    listFileShares,
    revokeFileShare,
    rotateFileShare,
    updateFileShareExpiry,
  } from '@/api/fileShare';
  import { buildFileShareUrl, readFileShareToken } from '@/utils/fileShareLinks';

  const props = defineProps<{ file: { id: string; fileName: string } }>();
  const emit = defineEmits<{ close: [] }>();
  const visible = defineModel<boolean>('visible', { default: false });
  const { t } = useI18n();

  const source = computed<ShareLinksSource>(() => {
    const { id: fileId, fileName } = props.file;
    const tokens = new Map<string, string>();
    return {
      async list() {
        const records = await listFileShares(fileId);
        return {
          nextCursor: null,
          items: records.map((record) => {
            const token = readFileShareToken(record.id, record.tokenHint);
            if (token) tokens.set(record.id, token);
            return { ...record, copyable: Boolean(token) };
          }),
        };
      },
      async create({ expiry, accessCode, description, maxAccessCount, maxDownloadCount }) {
        const result = await createFileShare(fileId, {
          ...expiry,
          accessCode,
          description,
          maxAccessCount,
          maxDownloadCount,
        });
        recordOperation({ module: '云空间', operation: `分享文件成功【${fileName}】` });
        return { id: result.id, url: buildFileShareUrl(result.token) };
      },
      resolveUrl: async (item) => buildFileShareUrl(tokens.get(item.id) || ''),
      setExpiry: updateFileShareExpiry,
      async rotate(id) {
        const result = await rotateFileShare(id);
        return { id: result.id, url: buildFileShareUrl(result.token) };
      },
      stop: revokeFileShare,
      remove: deleteFileShare,
      clearInactive: () => clearInactiveFileShares(fileId),
    };
  });
</script>
