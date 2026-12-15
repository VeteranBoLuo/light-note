<template>
  <BModal
    v-model:visible="open"
    :title="t(list ? 'todoWorkspace.editList' : 'todoWorkspace.newList')"
    :show-footer="false"
    :close-disabled="busy"
    initial-focus=".todo-list-form input"
    width="var(--ui-layout-420, 420px)"
  >
    <div class="todo-list-form">
      <label>
        {{ t('todoWorkspace.listName') }}
        <BInput v-model:value="name" :disabled="busy" :maxlength="40" @keydown.enter="saveOnEnter" />
      </label>
      <label>
        {{ t('todoWorkspace.color') }}
        <BSelect
          variant="default"
          v-model:value="color"
          :disabled="busy"
          :aria-label="t('todoWorkspace.color')"
          :options="colors"
        />
      </label>
      <p v-if="error" class="todo-list-form__error" role="alert">{{ error }}</p>
      <footer>
        <BButton v-if="list" :disabled="busy || readOnly" @click="emit('remove', list)">
          {{ t('todoWorkspace.deleteList') }}
        </BButton>
        <BButton type="primary" :loading="saving" :disabled="busy || readOnly || !name.trim()" @click="save">
          {{ t('common.save') }}
        </BButton>
      </footer>
    </div>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { saveTodoList, type TodoList } from '@/api/todoApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import useUserStore from '@/store/useUser';
  import { todoCalendarOwnerKey } from '@/utils/todoCalendarAccess';

  const props = defineProps<{ list?: TodoList; removing?: boolean }>();
  const open = defineModel<boolean>('open', { required: true });
  const emit = defineEmits<{ saved: [list: TodoList]; remove: [list: TodoList] }>();
  const { t } = useI18n();
  const user = useUserStore();
  const ownerKey = computed(() => todoCalendarOwnerKey(user));
  const readOnly = computed(() => user.adminContext?.mode === 'readonly');
  const saving = ref(false);
  const busy = computed(() => saving.value || props.removing);
  const name = ref('');
  const color = ref('');
  const error = ref('');
  const palette = ['#6554ed', '#00a884', '#ff8a00', '#0ea5e9', '#ec4899'];
  const colors = computed(() => palette.map((value, index) => ({ value, label: t(`todoWorkspace.color${index}`) })));

  watch(
    open,
    (visible) => {
      if (!visible) return;
      name.value = props.list?.name || '';
      color.value = props.list?.color || palette[0];
      error.value = '';
    },
    { immediate: true },
  );
  watch(ownerKey, () => {
    open.value = false;
    saving.value = false;
  });

  function saveOnEnter(event: KeyboardEvent) {
    if (!event.isComposing && event.keyCode !== 229) void save();
  }

  async function save() {
    if (busy.value || readOnly.value || !name.value.trim() || blockGuestWrite('todo-update', t('inbox.guestPrompt')))
      return;
    const owner = ownerKey.value;
    saving.value = true;
    error.value = '';
    try {
      const res = await saveTodoList(
        { id: props.list?.id, name: name.value.trim(), color: color.value },
        { silent: true },
      );
      if (owner !== ownerKey.value) return;
      if (res.status !== 200) {
        error.value = res.msg || t('todoWorkspace.saveFailed');
        return;
      }
      open.value = false;
      emit('saved', res.data);
    } catch {
      if (owner === ownerKey.value) error.value = t('todoWorkspace.saveFailed');
    } finally {
      if (owner === ownerKey.value) saving.value = false;
    }
  }
</script>

<style scoped lang="less">
  .todo-list-form,
  .todo-list-form label {
    display: grid;
    gap: var(--ui-space-12, 12px);
  }
  .todo-list-form footer {
    display: flex;
    gap: var(--ui-space-10, 10px);
    justify-content: flex-end;
  }
  .todo-list-form__error {
    margin: 0;
    color: var(--error-color);
  }
</style>
