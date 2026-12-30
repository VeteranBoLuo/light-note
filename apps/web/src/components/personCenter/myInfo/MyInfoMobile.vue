<template>
  <CommonContainer class="mobile-profile-page" header-in-content @backClick="form?.requestClose()">
    <div class="mobile-profile-editor"
      ><ProfileEditorForm ref="form" :initial-tab="initialTab" @close="leave" @saved="saved" @navigate="navigate"
    /></div>
  </CommonContainer>
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import CommonContainer from '@/components/base/BasicComponents/CommonContainer.vue';
  import type { ProfileEditorTab } from '@/composables/useProfileAppearance';
  import ProfileEditorForm from './ProfileEditorForm.vue';
  const form = ref<InstanceType<typeof ProfileEditorForm>>();
  const router = useRouter();
  const queryTab = useRoute().query.tab;
  const initialTab = (['frame', 'background', 'bubble'] as ProfileEditorTab[]).find((tab) => tab === queryTab);
  let leaving = false;
  let resolveLeave: ((value: boolean) => void) | null = null;
  function navigate(path: string) {
    leaving = true;
    void router.push(path);
  }
  function saved() {
    window.dispatchEvent(new CustomEvent('light-note:profile-saved'));
  }
  function leave() {
    leaving = true;
    if (resolveLeave) {
      resolveLeave(true);
      resolveLeave = null;
    } else returnToPreviousPage(router, '/personCenter');
  }
  onBeforeRouteLeave(() => {
    if (leaving) return true;
    if (form.value?.saving) return false;
    if (!form.value?.dirty) return true;
    return new Promise<boolean>((resolve) => {
      resolveLeave = resolve;
      form.value?.requestClose(() => {
        resolveLeave = null;
        resolve(false);
      });
    });
  });
</script>
<style scoped>
  .mobile-profile-page {
    width: 100%;
    height: 100%;
  }
  .mobile-profile-editor {
    height: 100%;
  }
</style>
