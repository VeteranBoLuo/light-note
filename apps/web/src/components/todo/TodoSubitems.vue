<template>
  <section v-if="item.checklist?.length" class="todo-subitems" :class="{ 'is-detail': detail }">
    <h3 v-if="detail" class="todo-subitems__heading">
      {{ t('todoWorkspace.subitems') }} <span>{{ done }} / {{ item.checklist.length }}</span>
      <span class="todo-subitems__meter" aria-hidden="true"
        ><i :style="{ width: (done / item.checklist.length) * 100 + '%' }"></i
      ></span>
      <BButton
        v-if="editable !== false && item.status !== 'completed'"
        type="text"
        class="todo-subitems__edit"
        :disabled="disabled || pending"
        @click="emit('edit')"
      >
        <SvgIcon :src="icon.common.plus" size="15" />{{ t('todoEditor.add') }}
      </BButton>
    </h3>
    <BButton
      v-else
      class="todo-subitems__toggle"
      size="small"
      :aria-label="[t('todoWorkspace.subitems'), done + '/' + item.checklist.length].join(' ')"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click.stop="store.expandedSubitems[item.id] = !open"
    >
      <span class="todo-subitems__meter" aria-hidden="true"
        ><i :style="{ width: (done / item.checklist.length) * 100 + '%' }"></i
      ></span>
      <span
        ><template v-if="!compact">{{ t('todoWorkspace.subitems') }} </template>{{ done }}/{{
          item.checklist.length
        }}</span
      >
      <SvgIcon
        class="todo-subitems__chevron"
        :class="{ 'is-open': open }"
        :src="icon.noteTree.chevron"
        size="14"
        aria-hidden="true"
      />
    </BButton>
    <BCollapse :open="open || !!detail">
      <div
        :id="panelId"
        class="todo-subitems__panel"
        @click.stop
        role="group"
        :aria-label="t('todoWorkspace.subitems')"
      >
        <BCollapse v-for="(entries, index) in rowGroups" :key="index" :open="index === 0 || showAll">
          <div class="todo-subitems__rows">
            <BCheckbox
              v-for="entry in entries"
              :key="entry.id"
              class="todo-subitems__row"
              controlled
              :model-value="entry.done"
              :disabled="disabled || pending || item.status === 'completed'"
              @update:model-value="toggle(entry.id, $event)"
            >
              <span :class="{ done: entry.done }">{{ entry.text }}</span>
            </BCheckbox>
          </div>
        </BCollapse>
        <small v-if="pending" role="status">{{ t('todoWorkspace.saving') }}</small>
        <p v-if="store.checklistErrors[item.id]" role="alert"
          >{{ t('todoWorkspace.saveFailed') }}
          <BButton
            size="small"
            :disabled="pending || disabled || item.status === 'completed'"
            @click="emit('update-checklist', store.checklistErrors[item.id])"
            >{{ t('common.retry') }}</BButton
          ></p
        >
        <footer v-if="!detail || item.checklist.length > 5">
          <BButton v-if="item.checklist.length > 5" size="small" @click="showAll = !showAll">{{
            showAll
              ? t('todoWorkspace.lessSubitems')
              : t('todoWorkspace.moreSubitems', { count: item.checklist.length - 5 })
          }}</BButton>
          <BButton
            v-if="!detail && editable !== false && item.status !== 'completed'"
            class="todo-subitems__edit"
            size="small"
            :disabled="disabled || pending"
            @click="emit('edit')"
          >
            <SvgIcon :src="icon.card_edit" size="15" aria-hidden="true" />
            <span>{{ t('todoWorkspace.editSubitems') }}</span>
          </BButton>
        </footer>
      </div>
    </BCollapse>
  </section>
</template>
<script setup lang="ts">
  import BCollapse from '@/components/base/BasicComponents/BCollapse.vue';
  import { computed, ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import useTodoStore from '@/store/todo';
  import useUserStore from '@/store/useUser';
  import type { TodoItem, TodoChecklistItem } from '@/api/todoApi';
  const props = defineProps<{
    item: TodoItem;
    disabled?: boolean;
    detail?: boolean;
    editable?: boolean;
    compact?: boolean;
  }>();
  const emit = defineEmits<{ 'update-checklist': [items: TodoChecklistItem[]]; edit: [] }>();
  const { t } = useI18n();
  const store = useTodoStore();
  const showAll = ref(false);
  watch(
    () => store.expandedSubitems,
    () => {
      showAll.value = false;
    },
  );
  watch(
    () => props.item.id,
    () => {
      showAll.value = false;
    },
  );
  const panelId = `todo-subitems-${useId()}`;
  const user = useUserStore();
  // An explicit session override (including false) takes precedence over the account default.
  const open = computed(() => store.expandedSubitems[props.item.id] ?? user.preferences.todoSubitemsExpanded === true);
  const done = computed(() => props.item.checklist.filter((item) => item.done).length);
  const pending = computed(() => Boolean(store.checklistPending[props.item.id]));
  const rowGroups = computed(() => {
    const rows = props.item.checklist;
    return rows.length <= 5 ? [rows] : [rows.slice(0, 5), rows.slice(5)];
  });
  function toggle(id: string, done: boolean) {
    emit(
      'update-checklist',
      props.item.checklist.map((item) => (item.id === id ? { ...item, done } : item)),
    );
  }
</script>
<style scoped lang="less">
  .todo-subitems {
    min-width: 0;
    margin-top: var(--ui-space-8, 8px);
  }
  .todo-subitems__toggle {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
  }
  @media (prefers-reduced-motion: no-preference) {
    .todo-subitems__chevron {
      transition: transform 210ms cubic-bezier(0.22, 0.61, 0.36, 1);
    }
  }
  .todo-subitems__chevron {
    flex: 0 0 var(--ui-layout-14, 14px);
    transform-origin: center;
  }
  .todo-subitems__chevron.is-open {
    transform: rotate(180deg);
  }
  .todo-subitems__panel {
    display: grid;
    gap: 0;
    padding: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
    margin-top: var(--ui-space-8, 8px);
    background: transparent;
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
  }
  .todo-subitems__panel .todo-subitems__row {
    box-sizing: border-box;
    min-height: var(--ui-layout-44, 44px);
    height: auto;
    padding: var(--ui-space-10, 10px) var(--ui-space-4, 4px);
    gap: var(--ui-space-8, 8px);
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .todo-subitems__rows {
    display: grid;
  }
  .todo-subitems__row + .todo-subitems__row {
    border-top: 1px solid var(--workspace-divider);
  }
  .todo-subitems .done {
    text-decoration: line-through;
    color: var(--desc-color);
  }
  .todo-subitems footer {
    display: flex;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    flex-wrap: wrap;
    border-top: 1px solid var(--workspace-divider);
    padding-top: var(--ui-space-4, 4px);
    margin-top: var(--ui-space-2, 2px);
  }
  .todo-subitems footer .todo-subitems__edit {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    min-height: var(--ui-layout-32, 32px);
    padding: var(--ui-space-4, 4px) var(--ui-space-6, 6px);
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    box-shadow: none;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.4;
  }
  .todo-subitems footer .todo-subitems__edit:not(:disabled):hover {
    color: var(--primary-color);
    background: var(--workspace-hover);
  }
  .todo-subitems__edit:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }
  html.light-note-mobile-rendering .todo-subitems footer .todo-subitems__edit {
    min-height: var(--ui-layout-44, 44px);
  }
  .todo-subitems p {
    color: var(--error-color, #d14355);
  }
  html.light-note-mobile-rendering .todo-subitems__panel {
    margin-left: var(--ui-space-12, 12px);
    padding: 0 0 0 var(--ui-space-12, 12px);
    border: 0;
    border-left: 1px solid var(--workspace-divider);
    border-radius: 0;
  }

  .todo-subitems__meter {
    display: inline-flex;
    overflow: hidden;
    width: var(--ui-layout-38, 38px);
    height: var(--ui-space-5, 5px);
    border-radius: var(--ui-space-4, 4px);
    background: var(--surface-border-color);
  }
  .todo-subitems__meter i {
    background: var(--workspace-purple-text);
    border-radius: inherit;
  }
  .todo-subitems__heading {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin: 0;
    font-size: var(--ui-font-14, 14px);
  }
  .todo-subitems__heading span {
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
  }
  @media (min-width: 768px) {
    .todo-subitems__panel .todo-subitems__row {
      min-height: var(--ui-layout-36, 36px);
      padding: var(--ui-space-6, 6px) var(--ui-space-4, 4px);
    }
  }
  .todo-subitems.is-detail {
    margin: 0;
    padding-top: var(--ui-space-10, 10px);
    border-top: 1px solid var(--surface-divider-color);
    .todo-subitems__heading {
      font-size: var(--ui-font-16, 16px);
      min-height: var(--ui-layout-30, 30px);
    }
    .todo-subitems__heading span {
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 500;
    }
    .todo-subitems__meter {
      width: var(--ui-layout-58, 58px);
    }
    .todo-subitems__panel {
      margin: var(--ui-space-3, 3px) 0 0;
      padding: 0;
      border: none;
    }
    .todo-subitems__row {
      padding: var(--ui-space-4, 4px) 0;
      border: none;
      font-size: var(--ui-font-14, 14px);
    }
    .todo-subitems__edit.b_btn {
      margin-left: auto;
      font-size: var(--ui-font-13, 13px);
      color: var(--workspace-purple-text);
      padding-inline: var(--ui-space-4, 4px);
    }
    @media (max-width: 767px) {
      .todo-subitems__row {
        font-size: var(--ui-font-15, 15px);
      }
      .todo-subitems__edit.b_btn {
        min-height: var(--ui-layout-44, 44px);
      }
    }
  }
</style>
