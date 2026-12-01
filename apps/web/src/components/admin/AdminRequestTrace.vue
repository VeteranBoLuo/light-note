<template>
  <div v-if="requestId" class="admin-request-trace">
    <code>{{ requestId }}</code>
    <div class="admin-request-trace__actions">
      <BButton type="text" size="small" @click="copyRequestId">{{ t('adminRequestTrace.copy') }}</BButton>
      <BButton type="text" size="small" @click="openApiRequest">{{ t('adminRequestTrace.view') }}</BButton>
    </div>
  </div>
  <span v-else class="admin-request-trace__missing">{{ t('adminRequestTrace.missing') }}</span>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';

  const props = defineProps<{ requestId?: string | null; closeOverlay?: () => void }>();
  const { t } = useI18n();
  const route = useRoute();
  const router = useRouter();

  async function copyRequestId() {
    if (!props.requestId) return;
    if (await copyTextToClipboard(props.requestId)) message.success(t('adminRequestTrace.copied'));
    else message.error(t('adminRequestTrace.copyFailed'));
  }

  function openApiRequest() {
    const requestId = props.requestId;
    if (!requestId) return;
    const path = route.path.startsWith('/admin/') ? '/admin/apiLog' : '/apiLog';
    const navigate = () => router.push({ path, query: { requestId } });
    if (props.closeOverlay) return closeCurrentMobileOverlayThen(props.closeOverlay, navigate);
    return navigate();
  }
</script>

<style scoped lang="less">
  .admin-request-trace {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .admin-request-trace code,
  .admin-request-trace__missing {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .admin-request-trace__actions {
    display: flex;
    flex-wrap: wrap;
    column-gap: var(--ui-space-4, 4px);
  }
</style>
