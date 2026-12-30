<template>
  <div class="todo-edit-review">
    <h3
      >{{ t('todoEditor.changes')
      }}<small>{{ rows.length ? t('todoEditor.count', { count: rows.length }) : t('todoEditor.noChanges') }}</small></h3
    >
    <BCard padding="var(--ui-space-16, 16px)">
      <div class="scope">
        <SvgIcon :src="series ? icon.todo.repeat : icon.todoWorkspace.checkSquare" size="17" aria-hidden="true" />
        {{ scopeLabel }}
      </div>
      <p>{{ hint }}</p>
      <section v-if="rows.length" class="todo-changes" aria-live="polite">
        <div v-for="row in rows" :key="row.label" class="delta">
          <small>{{ row.label }}</small>
          <div>
            <template v-if="row.before">
              <del>{{ row.before }}</del>
              <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
            </template>
            <strong>{{ row.after }}</strong>
          </div>
        </div>
      </section>
    </BCard>
    <h3>{{ t(rows.length ? 'todoEditor.updatedPlan' : 'todoEditor.arrange') }}</h3>
    <BCard padding="var(--ui-space-16, 16px)">
      <TodoScheduleSummary :entries="entries" />
      <BButton type="text" block @click="emit('preview')">
        {{ t('todoEditor.viewPlan') }}<SvgIcon :src="icon.arrow_right" size="15" aria-hidden="true" />
      </BButton>
    </BCard>
  </div>
</template>
<script setup lang="ts">
  import TodoScheduleSummary from './TodoScheduleSummary.vue';
  import { useI18n } from 'vue-i18n';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  defineProps<{
    rows: { label: string; before: string; after: string }[];
    series: boolean;
    scopeLabel: string;
    hint: string;
    entries: { label: string; value: string; icon: string }[];
  }>();
  const emit = defineEmits<{ preview: [] }>();
  const { t } = useI18n();
</script>
<style scoped lang="less">
  .todo-edit-review {
    min-width: 0;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.6;
    overflow-wrap: anywhere;
    h3,
    .scope,
    .delta div {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
    }
    h3 {
      justify-content: space-between;
      margin: 0 0 var(--ui-space-12, 12px);
      font-size: var(--ui-font-16, 16px);
      &:not(:first-child) {
        margin-top: var(--ui-space-20, 20px);
      }
      small {
        padding: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
        background: var(--workspace-purple-selected);
        color: var(--workspace-purple-text);
        border-radius: 8px;
      }
    }
    small,
    p {
      font-size: var(--ui-font-13, 13px);
      font-weight: 400;
    }
    small,
    p,
    del,
    .delta div {
      color: var(--desc-color);
    }
    p {
      margin: var(--ui-space-6, 6px) 0 0;
    }
    .scope,
    strong {
      color: var(--workspace-purple-text);
      font-weight: 550;
    }
    .delta {
      border-top: 1px solid var(--surface-divider-color);
      margin-top: var(--ui-space-14, 14px);
      padding-top: var(--ui-space-12, 12px);
      div {
        flex-wrap: wrap;
        margin-top: var(--ui-space-5, 5px);
      }
      del,
      strong {
        white-space: pre-wrap;
      }
    }
    .b_btn {
      margin-top: var(--ui-space-8, 8px);
      justify-content: space-between;
      min-height: var(--ui-layout-36, 36px);
      padding-inline: 0;
      color: var(--workspace-purple-text);
    }
  }
</style>
