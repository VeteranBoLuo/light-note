<template>
  <main class="todo-create-page">
    <MobilePageHeader class="todo-create-page__header" :title="t('inbox.createTodo')" @back="leave" />
    <div v-auto-scrollbar class="todo-create-page__body">
      <TodoSimpleEditorForm
        ref="formRef"
        mobile
        :initial-values="initialValues"
        :saving="saving"
        :advanced-enabled="todoPlanFeatures.independentTaskAdvancedEnabled"
        @submit="save"
        @cancel="leave"
      />
    </div>
  </main>
</template>

<script lang="ts">
  import { createRecentPageRead } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  const planConfig = createRecentPageRead<Awaited<ReturnType<typeof getTodoPlanV2Config>>>();
</script>

<script setup lang="ts">
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import useTodoStore from '@/store/todo';
  import { useUserStore } from '@/store';
  import { onMounted, onBeforeUnmount, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter, onBeforeRouteLeave } from 'vue-router';
  import { confirmTodoDiscard } from '@/components/todo/confirmTodoDiscard';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import TodoSimpleEditorForm from '@/components/todo/TodoSimpleEditorForm.vue';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import {
    createTodoPlanV2,
    getTodoPlanV2Config,
    type TodoCreateInitialValues,
    type TodoEditorSubmission,
    type TodoPlanFeatureState,
  } from '@/api/todoApi';


  const { t } = useI18n();
  const router = useRouter();
  const saving = ref(false);
  const formRef = ref<{ isDirty: () => boolean; refreshPreview: () => void } | null>(null);
  let saved = false;
  let confirming = false;
  let approvedBack = false;
  async function mayLeave() {
    if (saving.value || confirming) return false;
    confirming = true;
    try {
      return await confirmTodoDiscard(Boolean(formRef.value?.isDirty()), t);
    } finally {
      confirming = false;
    }
  }
  onBeforeRouteLeave(() => {
    if (saved) return true;
    if (!approvedBack) return mayLeave();
    approvedBack = false;
    return true;
  });
  const initialValues = (router.options.history.state.todoInitialValues || {}) as TodoCreateInitialValues;
  const todoPlanFeatures = ref<TodoPlanFeatureState>({
    enabled: true,
    schedulerEnabled: true,
    aiEnabled: true,
    singleTaskScheduleEnabled: true,
    independentTaskAdvancedEnabled: true,
    quickReminderPresetsEnabled: true,
  });

  const user = useUserStore();
  let disposed = false;
  onBeforeUnmount(() => { disposed = true; });
  onMounted(async () => {
    const key = resourceEntryKey(user);
    try {
      const response = await planConfig.read(key, getTodoPlanV2Config);
      if (disposed || key !== resourceEntryKey(user)) return;
      if (response.status === 200 && response.data) {
        todoPlanFeatures.value = { ...todoPlanFeatures.value, ...(response.data as Partial<TodoPlanFeatureState>) };
      }
    } catch {
      // 保留随版本发布的默认值，后端仍会做最终功能开关校验。
    }
  });

  useMobileTopBar(['todoCreate'], { ownTopBar: true, onBack: leave });

  async function leave() {
    // 页头返回先确认，再移动历史位置。浏览器手势则由离开守卫处理。
    if (approvedBack || !(await mayLeave()) || disposed) return;
    approvedBack = true;
    if (typeof router.options.history.state.back === 'string') {
      router.back();
      return;
    }
    void router.replace({ name: 'inbox', query: { tab: 'todo' } });
  }

  async function save(submission: TodoEditorSubmission) {
    if (submission.kind !== 'v2' || saving.value || blockGuestWrite('todo-create', t('inbox.guestPrompt'))) {
      return;
    }
    saving.value = true;
    try {
      const response = await createTodoPlanV2(submission.payload, { silent: true });
      if (response.status === 409 && response.data?.errorCode === 'TODO_PREVIEW_STALE') {
        formRef.value?.refreshPreview();
        return;
      }
      if (response.status !== 200) throw new Error(response.msg || t('inbox.todoSaveFailed'));
      useTodoStore().organizationEpoch++;
      message.success(t('inbox.todoSaved'));
      saved = true;
      const { fromTodoWorkspace, back } = router.options.history.state;
      if (fromTodoWorkspace && typeof back === 'string') {
        router.back();
        return;
      }
      await router.replace({ name: 'inbox', query: { tab: 'todo' } });
    } catch (error: any) {
      message.error(error?.message || t('inbox.todoSaveFailed'));
    } finally {
      if (!saved) saving.value = false;
    }
  }
</script>

<style scoped lang="less">
  .todo-create-page {
    width: 100%;
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: var(--text-color);
    background: var(--surface-page-bg, var(--background-color));
  }

  .todo-create-page__header {
    margin-top: env(safe-area-inset-top);
    box-shadow: inset 0 -1px var(--surface-divider-color);
  }

  .todo-create-page__body {
    min-height: 0;
    flex: 1 1 auto;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  @media (min-width: 768px) {
    .todo-create-page__body {
      width: min(var(--ui-layout-760, 760px), 100%);
      margin: 0 auto;
    }
  }
</style>
