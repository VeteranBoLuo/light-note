<template>
  <section class="todo-day" :aria-label="t('inbox.todoSummaryLabel')">
    <div class="todo-day__date">
      <strong>{{ today.getDate() }}</strong>
      <span>{{ month }}<br />{{ weekday }}</span>
    </div>
    <div class="todo-day__summary">
      <span v-if="!ready">{{ t(failed ? 'todoWorkspace.loadFailed' : 'common.loading') }}</span>
      <span v-else-if="!due && !overdue">{{ t('todoWorkspace.dayClear') }}</span>
      <template v-else>
        <BButton
          v-if="due"
          type="text"
          :disabled="disabled"
          :aria-pressed="scope === 'today'"
          @click="emit('filter', 'today')"
        >
          {{ t('todoWorkspace.dueToday') }} <b>{{ t('todoWorkspace.dayCount', { count: due }) }}</b>
        </BButton>

        <BButton
          v-if="overdue"
          type="text"
          :disabled="disabled"
          :aria-pressed="scope === 'overdue'"
          @click="emit('filter', 'overdue')"
        >
          <span v-if="due && todayOverdue === overdue">{{ t('todoWorkspace.including') }}</span>
          <b class="is-overdue">{{ t('todoWorkspace.overdueCount', { count: overdue }) }}</b>
        </BButton>
      </template>
    </div>
    <BButton
      type="text"
      class="todo-day__overview"
      :aria-label="t(expanded ? 'todoWorkspace.hideOverview' : 'todoWorkspace.allOverview')"
      :aria-expanded="expanded"
      @click="emit('toggle')"
    >
      {{ t(mobile ? 'todoWorkspace.overview' : expanded ? 'todoWorkspace.hideOverview' : 'todoWorkspace.allOverview') }}
      <SvgIcon class="todo-day__arrow" :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
    </BButton>
  </section>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useTodoClock } from '@/composables/useTodoClock';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  defineProps<{
    due?: number;
    todayOverdue?: number;
    mobile?: boolean;
    overdue?: number;
    ready: boolean;
    failed: boolean;
    expanded: boolean;
    disabled: boolean;
    scope?: string;
  }>();
  const emit = defineEmits<{ filter: [scope: 'today' | 'overdue']; toggle: [] }>();
  const { t, locale } = useI18n();
  const { today } = useTodoClock();
  const month = computed(() => today.value.toLocaleDateString(locale.value, { month: 'short' }));
  const weekday = computed(() => today.value.toLocaleDateString(locale.value, { weekday: 'short' }));
</script>
<style scoped lang="less">
  .todo-day {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    box-sizing: border-box;
    gap: var(--ui-space-16, 16px);
    margin-bottom: var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-14, 14px);
    padding: var(--ui-space-10, 10px) 20% var(--ui-space-10, 10px) var(--ui-space-20, 20px);
    min-height: var(--ui-layout-76, 76px);
    background: linear-gradient(
      102deg,
      var(--workspace-purple-selected),
      var(--workspace-canvas) 60%,
      var(--workspace-purple-selected)
    );
    &::after {
      content: '';
      position: absolute;
      inset: 0 0 0 auto;
      z-index: -1;
      width: min(34%, var(--ui-layout-320, 320px));
      background: url('@/assets/images/todo-lake.svg') right 66% / cover;
      mask-image: linear-gradient(90deg, transparent, #000 56%);
      pointer-events: none;
    }
  }
  :global(html[data-theme='night'] .todo-day::after) {
    filter: brightness(0.72) saturate(0.86);
  }
  .todo-day__date {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    white-space: nowrap;
    font-size: var(--ui-font-13, 13px);
    line-height: 1.45;
    padding-right: var(--ui-space-20, 20px);
    border-right: 1px solid var(--surface-border-color);
    strong {
      font-size: var(--ui-font-36, 36px);
      line-height: 1;
      letter-spacing: -0.04em;
    }
  }
  .todo-day__summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    font-size: var(--ui-font-15, 15px);
    color: var(--desc-color);
    .b_btn {
      gap: var(--ui-space-6, 6px);
      color: var(--text-color);
      padding: 0 var(--ui-space-6, 6px);
      font-weight: 500;
      font-size: inherit;
    }
    .b_btn:hover,
    .b_btn[aria-pressed='true'] {
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
    }
    b {
      color: var(--warning-color, #aa5800);
      font-weight: 650;
    }
    .b_btn span {
      color: var(--desc-color);
    }
    .is-overdue {
      color: var(--danger-color, #cf3550);
    }
  }
  .todo-day__overview.b_btn {
    flex: none;
    gap: var(--ui-space-4, 4px);
    padding: 0 var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    &:hover {
      color: var(--workspace-purple-text);
    }
    &[aria-expanded='true'] .todo-day__arrow {
      transform: rotate(180deg);
    }
  }
  @media (max-width: 767px) {
    .todo-day {
      gap: var(--ui-space-8, 8px);
      padding: var(--ui-space-5, 5px) var(--ui-space-10, 10px);
      margin-bottom: var(--ui-space-10, 10px);
      min-height: var(--ui-layout-68, 68px);
      &::after {
        width: 28%;
      }
    }
    .todo-day__date {
      gap: var(--ui-space-5, 5px);
      padding-right: var(--ui-space-10, 10px);
      font-size: var(--ui-font-11, 11px);
      strong {
        font-size: var(--ui-font-26, 26px);
      }
    }
    .todo-day__summary {
      flex-flow: column nowrap;
      align-items: flex-start;
      min-width: 0;
      gap: 0;
      font-size: var(--ui-font-12, 12px);
      .b_btn {
        min-height: var(--ui-layout-27, 27px);
        max-width: 100%;
        flex-wrap: wrap;
        height: auto;
        padding: 0 var(--ui-space-3, 3px);
        gap: var(--ui-space-4, 4px);
        white-space: normal;
        line-height: 1.3;
      }
    }
    .todo-day__overview.b_btn {
      color: var(--workspace-purple-text);
      background: var(--card-background);
      font-size: var(--ui-font-12, 12px);
      height: var(--ui-layout-32, 32px);
      min-height: var(--ui-layout-32, 32px);
    }
  }
  @media (max-width: 360px) {
    .todo-day {
      gap: var(--ui-space-4, 4px);
      padding-inline: var(--ui-space-8, 8px);
    }
    .todo-day__date {
      padding-right: var(--ui-space-6, 6px);
    }
    .todo-day__overview.b_btn {
      padding-inline: var(--ui-space-4, 4px);
    }
  }
</style>
