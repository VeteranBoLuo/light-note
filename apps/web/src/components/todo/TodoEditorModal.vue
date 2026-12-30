<template>
  <BDrawer
    :open="visible === true"
    :title="shellTitle"
    :placement="bookmark.isMobile ? 'bottom' : 'right'"
    :mobile-full-screen="bookmark.isMobile"
    mobile-page-header
    width="min(var(--ui-layout-1060, 1060px), 94vw)"
    height="100%"
    body-padding="0"
    :mask-closable="true"
    :close-disabled="saving"
    :history-closable="!confirmingClose"
    @after-close="emit('afterClose')"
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
    getTodoWorkspace,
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
    afterClose: [];
    leaveForResource: [returnPath: string];
  }>();
  const { t } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const saving = ref(false);
  const simpleFormRef = ref<{
    isDirty: () => boolean;
    focusTitle: () => void;
    compareLatest: (item: TodoItem) => void;
    refreshPreview: () => void;
    revealSection: (section: TodoEditorSection) => Promise<void>;
  } | null>(null);
  watch(
    simpleFormRef,
    async (form) => {
      if (!form || props.item || bookmark.isMobile || props.initialSection) return;
      // 等待抽屉完成入场聚焦，不打断用户主动选中的其他控件。
      await nextTick();
      requestAnimationFrame(() => {
        if (visible.value && form === simpleFormRef.value && document.activeElement?.matches('.b-drawer-panel')) {
          form.focusTitle();
        }
      });
    },
    { flush: 'post' },
  );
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
  // 返回键已消费抽屉历史，选择继续编辑时需重新注册。
  const confirmingClose = ref(false);
  async function mayClose() {
    return confirmTodoDiscard(Boolean(simpleFormRef.value?.isDirty()), t);
  }
  const formKey = ref(0);
  const todoPlanFeatures = ref<TodoPlanFeatureState>({
    enabled: true,
    schedulerEnabled: true,
    aiEnabled: true,
    singleTaskScheduleEnabled: true,
    independentTaskAdvancedEnabled: true,
    quickReminderPresetsEnabled: true,
  });

  const shellTitle = computed(() => (props.item ? t('inbox.editTodo') : t('inbox.createTodo')));

  watch(visible, async (open) => {
    if (!open) return;
    formKey.value += 1;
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
      if (res.status === 409 && res.data?.errorCode === 'TODO_PREVIEW_STALE') {
        simpleFormRef.value?.refreshPreview();
        return;
      }
      if (res.status === 409 && res.data?.errorCode === 'TODO_EDIT_CONFLICT' && props.item) {
        await compareLatest(props.item);
        return;
      }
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

  async function compareLatest(item: TodoItem) {
    const form = simpleFormRef.value;
    const key = formKey.value;
    try {
      const res = await getTodoWorkspace({ ids: [item.id], status: 'all', limit: 1 });
      if (key !== formKey.value || !visible.value || item.id !== props.item?.id) return;
      if (res.status !== 200 || !Array.isArray(res.data?.items)) throw new Error();
      const latest = res.data.items.find((row: TodoItem) => row.id === item.id);
      if (
        !latest?.editVersion ||
        latest.status !== 'pending' ||
        (latest.seriesId ?? null) !== (item.seriesId ?? null)
      ) {
        message.error(t('todoEditor.unavailable'));
        return;
      }
      form?.compareLatest(latest);
    } catch {
      message.error(t('todoEditor.loadConflictFailed'));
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
    if (saving.value || confirmingClose.value) return;
    confirmingClose.value = true;
    try {
      if (await mayClose()) {
        visible.value = false;
        emit('closed');
      }
    } finally {
      confirmingClose.value = false;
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
