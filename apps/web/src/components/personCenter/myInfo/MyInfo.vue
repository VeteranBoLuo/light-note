<template>
  <BModal
    v-if="visible"
    :visible="true"
    width="min(var(--ui-layout-640, 640px), 94vw)"
    :title="t('myInfo.title')"
    :mask-closable="false"
    :history-closable="false"
    initial-focus=":scope"
    fullscreen-mobile
    :show-header="false"
    :show-footer="false"
    modal-class="profile-editor-modal"
    content-class="profile-editor-modal-content"
    :close-disabled="form?.saving"
    @close="form?.requestClose()"
  >
    <ProfileEditorForm ref="form" in-dialog @close="visible = false" @saved="saved" @navigate="navigate" />
  </BModal>
</template>
<script setup lang="ts">
  import { onBeforeUnmount, ref, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import {
    closeCurrentMobileOverlayThen,
    registerMobileOverlayHistory,
    releaseMobileOverlayHistory,
    type MobileOverlayHistoryHandle,
  } from '@/utils/mobileOverlayHistory';
  import ProfileEditorForm from './ProfileEditorForm.vue';
  const props = defineProps<{ navigateTo?: (path: string) => void }>();
  const visible = defineModel<boolean>('visible');
  const emit = defineEmits<{ saved: [] }>();
  const form = ref<InstanceType<typeof ProfileEditorForm>>();
  const { t } = useI18n();
  const router = useRouter();
  const mobile = useMobileLayout();
  let historyHandle: MobileOverlayHistoryHandle | null = null;

  function registerHistory() {
    if (!historyHandle) historyHandle = registerMobileOverlayHistory(closeFromHistory);
  }

  function closeFromHistory() {
    historyHandle = null;
    if (!visible.value || !form.value) return;
    // Keep the editor in the back stack while an unsaved draft is being confirmed or a save is pending.
    if (form.value.dirty || form.value.saving) registerHistory();
    form.value.requestClose();
  }

  function releaseHistory() {
    releaseMobileOverlayHistory(historyHandle);
    historyHandle = null;
  }

  watch([visible, mobile], ([open, isMobile]) => {
    if (open && isMobile) registerHistory();
    else releaseHistory();
  }, { immediate: true });
  onBeforeUnmount(releaseHistory);

  function navigate(path: string) {
    if (props.navigateTo) return props.navigateTo(path);
    void closeCurrentMobileOverlayThen(() => (visible.value = false), () => router.push(path));
  }
  function saved() {
    emit('saved');
    window.dispatchEvent(new CustomEvent('light-note:profile-saved'));
  }
</script>

<style scoped>
  :global(.modal-view.profile-editor-modal) {
    overflow: hidden;
  }
  :global(.modal-view .modal-content.profile-editor-modal-content) {
    display: flex;
    min-height: 0;
    overflow: hidden;
    padding: 0;
  }
</style>
