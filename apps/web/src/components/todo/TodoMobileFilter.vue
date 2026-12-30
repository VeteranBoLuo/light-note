<template>
  <BButton
    class="todo-mobile-filter"
    :class="{ 'is-active': count }"
    :aria-expanded="open"
    :aria-label="t('todoWorkspace.filterTitle')"
    @click="begin"
  >
    <SvgIcon :src="icon.cloudSpace.filter" size="16" aria-hidden="true" />
    <span>{{ t('todoWorkspace.filter') }}</span>
    <b v-if="count">{{ count }}</b>
  </BButton>
  <BDrawer
    :open="open"
    placement="bottom"
    height="auto"
    :title="t('todoWorkspace.filterTitle')"
    body-padding="0 var(--ui-space-18, 18px)"
    @close="open = false"
  >
    <div class="todo-filter-sheet">
      <h3>{{ t('todoWorkspace.priority') }}</h3>
      <div class="priorities">
        <BButton
          v-for="option in priorities"
          :key="option.value"
          :aria-pressed="option.value === priority"
          @click="priority = option.value"
          >{{ option.value === '' ? t('inbox.all') : option.label }}</BButton
        >
      </div>
      <h3
        >{{ t('todoWorkspace.tags') }}<small v-if="ids.length >= 4"> · {{ t('todoWorkspace.tagLimit') }}</small></h3
      >
      <BInput
        v-model:value="search"
        variant="search"
        :placeholder="t('resourceCenter.tagSearchPlaceholder')"
        clearable
      />
      <div class="tags">
        <BButton
          v-for="tag in matches"
          :key="tag.id"
          :disabled="ids.length >= 4 && !ids.includes(tag.id)"
          :aria-pressed="ids.includes(tag.id)"
          @click="toggle(tag.id)"
        >
          <span>{{ tag.name }}</span>
        </BButton>
        <span v-if="!matches.length" role="status">{{
          t(tags.length ? 'resourceCenter.noTagMatches' : 'resourceCenter.noTagsAvailable')
        }}</span>
      </div>
      <footer>
        <BButton @click="reset">{{ t('todoWorkspace.resetFilters') }}</BButton>
        <BButton type="primary" @click="apply">{{ t('todoWorkspace.applyFilters') }}</BButton>
      </footer>
    </div>
  </BDrawer>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { TodoWorkspaceQuery } from '@/api/todoApi';

  const props = defineProps<{
    filters: TodoWorkspaceQuery;
    priorities: { value: number | ''; label: string }[];
    tags: { id: string; name: string }[];
  }>();
  const emit = defineEmits<{ apply: [filters: { priority: number | ''; tagIds: string[] }] }>();
  const { t } = useI18n();
  const count = computed(
    () => (props.filters.tagIds?.length || 0) + Number(typeof props.filters.priority === 'number'),
  );
  const open = ref(false);
  const search = ref('');
  const priority = ref<number | ''>('');
  const ids = ref<string[]>([]);
  const matches = computed(() => {
    const term = search.value.trim().toLowerCase();
    return props.tags.filter((tag) => tag.name.toLowerCase().includes(term));
  });

  function begin() {
    priority.value = props.filters.priority ?? '';
    ids.value = [...(props.filters.tagIds || [])];
    search.value = '';
    open.value = true;
  }
  function toggle(id: string) {
    ids.value = ids.value.includes(id) ? ids.value.filter((value) => value !== id) : [...ids.value, id];
  }
  function reset() {
    priority.value = '';
    ids.value = [];
    search.value = '';
  }
  function apply() {
    open.value = false;
    emit('apply', { priority: priority.value, tagIds: ids.value });
  }
</script>

<style scoped lang="less">
  .todo-mobile-filter.b_btn {
    gap: var(--ui-space-4, 4px);
    padding: 0 var(--ui-space-9, 9px);
    font-size: var(--ui-font-12, 12px);
    height: var(--ui-layout-34, 34px);
    min-height: var(--ui-layout-34, 34px);
    background: var(--workspace-panel-bg-color);
    border: 1px solid transparent;
  }
  .todo-mobile-filter.is-active.b_btn,
  .todo-filter-sheet .b_btn[aria-pressed='true'] {
    border: 1px solid var(--workspace-purple-text);
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  @media (max-width: 360px) {
    .todo-mobile-filter.b_btn span {
      display: none;
    }
  }
  .todo-filter-sheet {
    h3 {
      margin: var(--ui-space-14, 14px) 0 var(--ui-space-10, 10px);
      font-size: var(--ui-font-14, 14px);
      small {
        color: var(--desc-color);
        font-weight: 400;
      }
    }
    .priorities,
    footer {
      display: grid;
      gap: var(--ui-space-8, 8px);
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .priorities .b_btn,
    footer .b_btn {
      width: 100%;
    }
    footer .b_btn {
      height: var(--ui-control-44, 44px);
    }
    .priorities .b_btn,
    .tags .b_btn {
      box-sizing: border-box;
      height: var(--ui-control-38, 38px);
      font-size: var(--ui-font-13, 13px);
      padding-inline: var(--ui-space-8, 8px);
      max-width: 100%;
      min-width: 0;
    }
    .tags {
      margin-block: var(--ui-space-12, 12px);
      display: flex;
      flex-wrap: wrap;
      gap: var(--ui-space-8, 8px);
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      .b_btn span {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
    }
    footer {
      position: sticky;
      bottom: 0;
      background: var(--background-color);
      padding: var(--ui-space-12, 12px) 0 max(var(--ui-space-18, 18px), env(safe-area-inset-bottom));
      grid-template-columns: 1fr 2fr;
    }
  }
</style>
