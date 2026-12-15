<template>
  <CommonContainer class="mobile-profile-page" :title="t('myInfo.title')" @backClick="form?.requestClose()">
    <!-- 保留 CommonContainer 的系统返回处理，工具栏随表单封面渲染。 -->
    <template #navigation />
    <div class="mobile-profile-editor"
      ><ProfileEditorForm ref="form" @close="leave" @saved="saved" @navigate="navigate"
    /></div>
  </CommonContainer>
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import { useRouter, onBeforeRouteLeave } from 'vue-router';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { useI18n } from 'vue-i18n';
  import CommonContainer from '@/components/base/BasicComponents/CommonContainer.vue';
  import ProfileEditorForm from './ProfileEditorForm.vue';
  const form = ref<InstanceType<typeof ProfileEditorForm>>();
  const { t } = useI18n();
  const router = useRouter();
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
  .mobile-profile-page :deep(.phone-container) {
    padding: 0;
  }
  .mobile-profile-page :deep(.phone-navigation) {
    display: none;
  }
  .mobile-profile-page :deep(.phone-body) {
    position: relative;
    top: auto;
    flex: 1;
    width: 100%;
    height: auto;
    min-height: 0;
    padding-top: 0;
  }
  .mobile-profile-editor {
    box-sizing: border-box;
    max-width: var(--ui-layout-640, 640px);
    margin-inline: auto;
    background: var(--background-color);
    min-height: 100%;
  }
</style>
