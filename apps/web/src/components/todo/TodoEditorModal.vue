<template>
  <BDrawer
    :open="visible === true"
    :title="shellTitle"
    :placement="bookmark.isMobile ? 'bottom' : 'right'"
    :mobile-full-screen="bookmark.isMobile"
    mobile-page-header
    width="min(var(--ui-layout-1280, 1280px), 94vw)"
    height="100%"
    body-padding="0"
    :mask-closable="true"
    @close="close"
  >
    <div v-auto-scrollbar class="todo-editor-shell" :class="{ 'is-mobile': bookmark.isMobile }">
      <TodoSimpleEditorForm
        ref="simpleFormRef"
        :item="item"
        :initial-values="initialValues"
        :saving="saving"
        :reset-key="formKey"
        :mobile="bookmark.isMobile"
        :advanced-enabled="todoPlanFeatures.independentTaskAdvancedEnabled"
        @advanced-change="simpleAdvanced = $event"
        @open-resource="openResourceRef"
        @submit="save"
        @cancel="close"
      />
    </div>
  </BDrawer>
</template>

<script setup lang="ts">
  import type { TodoEditorSection } from '@/components/todo/todoDraftNormalizer';
  import useTodoStore from '@/store/todo';
  import { computed, nextTick, ref, watch } from 'vue';
  import { confirmTodoDiscard } from './confirmTodoDiscard';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import TodoSimpleEditorForm from '@/components/todo/TodoSimpleEditorForm.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import {
    organizeTodos,
    createTodoPlanV2,
    getTodoPlanV2Config,
    updateTodoPlanV2,
    type TodoEditorSubmission,
    type TodoCreateInitialValues,
    type TodoItem,
    type TodoPlanFeatureState,
    type TodoResourceRefView,
  } from '@/api/todoApi';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { bookmarkStore } from '@/store';
  import { resolveResourceRoute, resolveTodoResourceReturnPath } from '@/utils/resourceNavigation';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';

  const props = defineProps<{
    item?: TodoItem | null;
    initialValues?: TodoCreateInitialValues;
    initialSection?: TodoEditorSection;
  }>();
  const visible = defineModel<boolean>('visible');
  const emit = defineEmits<{
    saved: [result: { id: string; title: string }];
    closed: [];
    leaveForResource: [returnPath: string];
  }>();
  const { t } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const saving = ref(false);
  const simpleFormRef = ref<{
    isDirty: () => boolean;
    revealSection: (section: TodoEditorSection) => Promise<void>;
  } | null>(null);
  // 表单挂载后，定位到本次入口指定的内容区域。
  watch(
    [visible, simpleFormRef, () => props.initialSection],
    async () => {
      if (!visible.value || !props.initialSection) return;
      await nextTick();
      if (!visible.value || !props.initialSection) return;
      await simpleFormRef.value?.revealSection(props.initialSection);
    },
    { flush: 'post' },
  );
  let confirmingClose = false;
  async function mayClose() {
    return confirmTodoDiscard(Boolean(simpleFormRef.value?.isDirty()), t);
  }
  const simpleAdvanced = ref(false);
  const formKey = ref(0);
  const todoPlanFeatures = ref<TodoPlanFeatureState>({
    enabled: true,
    schedulerEnabled: true,
    aiEnabled: true,
    singleTaskScheduleEnabled: true,
    independentTaskAdvancedEnabled: true,
    quickReminderPresetsEnabled: true,
  });

  const shellTitle = computed(() =>
    props.item ? t('inbox.editTodo') : simpleAdvanced.value ? t('inbox.todoIndependentPlan') : t('inbox.createTodo'),
  );

  watch(visible, async (open) => {
    if (!open) return;
    formKey.value += 1;
    simpleAdvanced.value = false;
    try {
      const response = await getTodoPlanV2Config();
      if (response.status === 200 && response.data) {
        todoPlanFeatures.value = { ...todoPlanFeatures.value, ...(response.data as Partial<TodoPlanFeatureState>) };
      }
    } catch {
      // 配置查询失败时保留随版本发布的默认值；后端仍会做最终开关校验。
    }
  });

  async function save(submission: TodoEditorSubmission) {
    // 打开表单只是浏览与填写，不应把游客挡在填写前；仅在真正提交写入时提示注册。
    if (saving.value || blockGuestWrite(props.item ? 'todo-update' : 'todo-create', t('inbox.guestPrompt'))) return;
    saving.value = true;
    try {
      const res =
        submission.kind === 'organization'
          ? await organizeTodos(
              {
                ids: [props.item!.id],
                editVersion: submission.payload.editVersion,
                scope: submission.scope,
                listId: submission.payload.listId,
                tagIds: submission.payload.tagIds,
              },
              { silent: true },
            )
          : props.item
            ? await updateTodoPlanV2(props.item.id, submission.scope, submission.payload, { silent: true })
            : await createTodoPlanV2(submission.payload, { silent: true });
      if (String(res.status) === 'preview') return;
      if (res.status !== 200) throw new Error(res.msg || t('inbox.todoSaveFailed'));
      useTodoStore().organizationEpoch++;
      message.success(t('inbox.todoSaved'));
      emit('saved', {
        id: String(res.data?.todoId || res.data?.id || props.item?.id || ''),
        title: submission.payload.title,
      });
      visible.value = false;
    } catch (error: any) {
      message.error(error?.message || t('inbox.todoSaveFailed'));
    } finally {
      saving.value = false;
    }
  }

  async function openResourceRef(resource: TodoResourceRefView) {
    if (saving.value || !(await mayClose())) return;
    const noteReturnPath = resolveTodoResourceReturnPath(
      router.currentRoute.value.fullPath,
      String(props.item?.id || ''),
      resource,
    );
    const target = resolveResourceRoute(resource, { noteReturnPath });
    if (!target) return;
    void closeCurrentMobileOverlayThen(
      () => {
        visible.value = false;
        emit('closed');
      },
      () => {
        emit('leaveForResource', noteReturnPath);
        return router.push(target);
      },
    );
  }

  async function close() {
    if (saving.value || confirmingClose) return;
    confirmingClose = true;
    try {
      if (await mayClose()) {
        visible.value = false;
        emit('closed');
      }
    } finally {
      confirmingClose = false;
    }
  }
</script>

<style scoped lang="less">
  .todo-editor-shell {
    min-width: 0;
    min-height: 100%;
  }
  .todo-editor-shell:not(.is-mobile) {
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }
  .todo-editor-shell.is-mobile {
    height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
</style>
