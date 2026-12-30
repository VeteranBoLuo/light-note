<template>
  <BDrawer
    :open="Boolean(visible)"
    width="var(--ui-layout-720, 720px)"
    mobile-full-screen
    :show-header="false"
    :aria-label="t('myInfo.title')"
    :close-disabled="form?.saving"
    :history-closable="false"
    body-padding="0"
    panel-class="profile-editor-drawer"
    @close="form?.requestClose()"
  >
    <ProfileEditorForm
      ref="form"
      :initial-tab="initialTab"
      @close="visible = false"
      @saved="saved"
      @navigate="navigate"
    />
  </BDrawer>
</template>
<script setup lang="ts">
  import { onBeforeUnmount, ref, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import {
    closeCurrentMobileOverlayThen,
    registerMobileOverlayHistory,
    releaseMobileOverlayHistory,
    type MobileOverlayHistoryHandle,
  } from '@/utils/mobileOverlayHistory';
  import type { ProfileEditorTab } from '@/composables/useProfileAppearance';
  import ProfileEditorForm from './ProfileEditorForm.vue';
  const props = defineProps<{ navigateTo?: (path: string) => void; initialTab?: ProfileEditorTab }>();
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

<style>
  .profile-editor-drawer .b-drawer-body {
    display: flex;
    overflow: hidden;
  }
</style>
