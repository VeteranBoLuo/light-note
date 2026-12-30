<template>
  <div class="tag-space-entry-route">
    <div class="tag-space-entry" :aria-busy="loading">
      <BLoading v-if="loading" :loading="!!loadingHint" :title="loadingHint" class="tag-space-entry__loading" />

      <BCard
        v-else-if="loadError"
        variant="card"
        padding="var(--ui-space-28, 28px)"
        class="tag-space-entry__state"
        role="alert"
      >
        <span class="tag-space-entry__symbol">!</span>
        <strong>{{ t('tagSpace.loadFailedTitle') }}</strong>
        <p>{{ t('tagSpace.loadFailedDesc') }}</p>
        <BButton type="primary" @click="enterTagSpace">{{ t('common.retry') }}</BButton>
      </BCard>

      <BCard v-else variant="card" padding="var(--ui-space-28, 28px)" class="tag-space-entry__state">
        <span class="tag-space-entry__symbol"><SvgIcon :src="icon.resource.tag" size="22" /></span>
        <strong>{{ t('tagSpace.emptyTitle') }}</strong>
        <p>{{ t('tagSpace.emptyDesc') }}</p>
        <BButton v-if="!isReadOnly" type="primary" @click="createTag">{{ t('tagSpace.createTag') }}</BButton>
      </BCard>
    </div>

    <TagEditorDialog
      v-if="tagEditorVisible"
      v-model:visible="tagEditorVisible"
      tag-id="add"
      @saved="handleTagCreated"
    />
    <MobilePageActionsDrawer
      v-if="bookmark.isMobile"
      v-model:open="mobilePageActionsOpen"
      :title="t('common.more')"
      :actions="mobilePageActions"
      @action="handleMobilePageAction"
    />
  </div>
</template>

<script lang="ts" setup>
  import { computed, onMounted, ref, watch } from 'vue';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { bookmarkStore, useUserStore } from '@/store';
  import icon from '@/config/icon';
  import { resolveTagSpaceEntryId } from '@/utils/tagSpaceNavigation';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import TagEditorDialog from '@/components/manage/tagEditMg/TagEditorDialog.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { createMobileResourceHubActions, mobileCreateAction, mobileResourceHubPath } from '@/utils/mobileResourceHubActions';

  const { t } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const loading = ref(true);
  const loadingHint = useLoadingHint(() => loading.value);
  const loadError = ref(false);
  const tagEditorVisible = ref(false);
  const mobilePageActionsOpen = ref(false);
  const creationHandled = ref(false);
  const isReadOnly = computed(() => user.adminContext?.mode === 'readonly');
  const mobilePageActions = computed<MobilePageActionItem[]>(() => [
    ...(!isReadOnly.value ? [mobileCreateAction(t, 'tag')] : []),
    ...createMobileResourceHubActions(t),
  ]);

  useMobileTopBar(['tagMg'], {
    onAuxiliaryAction: () => (mobilePageActionsOpen.value = true),
    auxiliaryActionLabel: () => t('common.more'),
    auxiliaryActionIcon: () => icon.common.more,
  });

  function handleMobilePageAction(action: MobilePageActionItem) {
    if (action.key === 'create') return createTag();
    const path = mobileResourceHubPath(action.key);
    if (path) void router.push(path);
  }

  async function enterTagSpace() {
    loading.value = true;
    loadError.value = false;
    try {
      const entry = router.currentRoute.value;
      const entryId = await resolveTagSpaceEntryId();
      if (entry === router.currentRoute.value && entryId) {
        await router.replace({ name: 'tagDetail', params: { id: entryId } });
        return;
      }
    } catch {
      loadError.value = true;
    } finally {
      loading.value = false;
    }
  }

  function createTag() {
    if (isReadOnly.value || blockGuestWrite('create-tag')) return;
    tagEditorVisible.value = true;
  }

  async function handleTagCreated(id: string) {
    creationHandled.value = true;
    bookmark.refreshTag();
    await router.replace(`/tag/${id}`);
  }

  watch(tagEditorVisible, (visible, previous) => {
    if (visible || !previous || creationHandled.value || String(route.query.create || '') !== '1') return;
    const query = { ...route.query };
    delete query.create;
    void router.replace({ name: 'tagMg', query }).then(enterTagSpace);
  });

  onMounted(() => {
    if (String(route.query.create || '') === '1' && !isReadOnly.value) {
      loading.value = false;
      tagEditorVisible.value = true;
      return;
    }
    // 入口守卫已经查过的空结果或失败直接展示，只有显式重试才重新请求。
    if (route.meta.tagEntryResult) {
      loading.value = false;
      loadError.value = route.meta.tagEntryResult === 'error';
      return;
    }
    void enterTagSpace();
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .tag-space-entry-route {
    font-size: var(--ui-font-16, 16px);
    width: 100%;
    height: 100%;
    padding: var(--ui-space-18, 18px) clamp(var(--ui-space-16, 16px), 1.6vw, var(--ui-space-40, 40px))
      var(--ui-space-24, 24px);
    box-sizing: border-box;
    background: var(--surface-page-bg, var(--background-color));
  }

  .tag-space-entry {
    height: 100%;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .tag-space-entry__loading {
    width: 100%;
    min-height: var(--ui-layout-260, 260px);
  }

  .tag-space-entry__state {
    width: min(var(--ui-layout-480, 480px), 100%);
    min-height: var(--ui-layout-270, 270px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-10, 10px);
    text-align: center;
  }

  .tag-space-entry__state p {
    max-width: var(--ui-layout-360, 360px);
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }

  .tag-space-entry__symbol {
    width: var(--ui-layout-42, 42px);
    height: var(--ui-layout-42, 42px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--resource-tag-color, #ec4899);
    border-radius: 12px;
    color: var(--resource-tag-color, #ec4899);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-20, 20px);
    font-weight: 750;
  }

  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。
  .tag-space-entry__state {
    .workspace-content-surface();
  }
</style>
