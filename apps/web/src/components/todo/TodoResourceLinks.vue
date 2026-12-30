<template>
  <div
    class="todo-resource-links"
    :class="{ detail }"
    role="list"
    :aria-label="ariaLabel || t('inbox.todoResourceRefsTitle')"
  >
    <div
      v-for="ref in visibleItems"
      :key="`${ref.type}:${ref.id}`"
      class="todo-resource-link"
      :class="[
        `is-${ref.type}`,
        {
          'is-unavailable': !ref.available,
          'is-removable': removable,
          'is-focused': focusKey === `${ref.type}:${ref.id}`,
        },
      ]"
      role="listitem"
      :aria-current="focusKey === `${ref.type}:${ref.id}` ? 'true' : undefined"
    >
      <BButton
        size="small"
        class="todo-resource-link__open"
        :disabled="disabled || !ref.available"
        :title="displayTitle(ref)"
        :aria-label="
          ref.available && !disabled
            ? t('inbox.todoOpenResource', { type: t(`ai.sourceTypes.${ref.type}`), title: displayTitle(ref) })
            : undefined
        "
        @click.stop="emit('open', ref)"
      >
        <SvgIcon :src="resourceIcon(ref.type)" :size="detail ? 18 : 12" aria-hidden="true" />
        <span v-if="!detail || (!ref.title && !ref.snapshotTitle)" class="todo-resource-link__type">{{
          t(`ai.sourceTypes.${ref.type}`)
        }}</span>
        <span v-if="ref.title || ref.snapshotTitle" class="todo-resource-link__title">{{ displayTitle(ref) }}</span>
        <span v-if="!ref.available" class="todo-resource-link__status">{{ t('inbox.todoResourceUnavailable') }}</span>
        <SvgIcon v-if="detail && ref.available" class="arrow" :src="icon.arrow_right" size="15" />
      </BButton>
      <BButton
        v-if="removable"
        size="small"
        class="todo-resource-link__remove"
        :disabled="disabled"
        :aria-label="t('inbox.todoRemoveResource', { title: displayTitle(ref) })"
        @click.stop="emit('remove', ref)"
      >
        <SvgIcon :src="icon.common.close" size="11" aria-hidden="true" />
      </BButton>
    </div>
    <span
      v-if="hiddenCount"
      class="todo-resource-links__more"
      :aria-label="t('inbox.todoMoreResources', { count: hiddenCount })"
    >
      +{{ hiddenCount }}
    </span>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { TodoResourceRefView } from '@/api/todoApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = withDefaults(
    defineProps<{
      items: TodoResourceRefView[];
      maxVisible?: number;
      detail?: boolean;
      removable?: boolean;
      disabled?: boolean;
      ariaLabel?: string;
      focusKey?: string;
    }>(),
    {
      maxVisible: 0,
      removable: false,
      disabled: false,
      ariaLabel: '',
      focusKey: '',
    },
  );
  const emit = defineEmits<{
    open: [resource: TodoResourceRefView];
    remove: [resource: TodoResourceRefView];
  }>();
  const { t } = useI18n();

  const visibleItems = computed(() => (props.maxVisible > 0 ? props.items.slice(0, props.maxVisible) : props.items));
  const hiddenCount = computed(() => Math.max(0, props.items.length - visibleItems.value.length));

  function displayTitle(ref: TodoResourceRefView) {
    return ref.title || ref.snapshotTitle || t('inbox.todoResourceUnavailable');
  }

  function resourceIcon(type: TodoResourceRefView['type']) {
    return type === 'todo' ? icon.todoWorkspace.checkSquare : icon.resource[type];
  }
</script>

<style scoped lang="less">
  .todo-resource-links {
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-5, 5px);
  }

  .todo-resource-link {
    --todo-resource-tone: var(--primary-color);
    min-width: 0;
    max-width: min(var(--ui-layout-220, 220px), 100%);
    height: var(--ui-layout-24, 24px);
    display: inline-flex;
    align-items: center;
    overflow: hidden;
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-radius: 999px;
    background: var(--card-background, var(--background-color));
  }

  .todo-resource-link.is-bookmark {
    --todo-resource-tone: var(--resource-bookmark-color, #615ced);
  }

  .todo-resource-link.is-note {
    --todo-resource-tone: var(--resource-note-color, #00a884);
  }

  .todo-resource-link.is-file {
    --todo-resource-tone: var(--resource-file-color, #ff8a00);
  }

  .todo-resource-link.is-unavailable :deep(.b_btn.todo-resource-link__open) {
    opacity: 1;
    color: var(--desc-color);
  }

  .todo-resource-link__status {
    flex: 0 0 auto;
    white-space: nowrap;
  }

  .todo-resource-link.is-focused {
    border-color: var(--todo-resource-tone);
    outline: 2px solid var(--todo-resource-tone);
    outline-offset: 2px;
  }

  :deep(.b_btn.todo-resource-link__open),
  :deep(.b_btn.todo-resource-link__remove) {
    height: var(--ui-layout-22, 22px);
    min-height: var(--ui-layout-22, 22px);
    line-height: 1;
    border: 0;
    border-radius: 999px;
    background: transparent !important;
  }

  :deep(.b_btn.todo-resource-link__open) {
    min-width: 0;
    max-width: 100%;
    gap: var(--ui-space-4, 4px);
    justify-content: flex-start;
    padding: 0 var(--ui-space-7, 7px);
    color: var(--todo-resource-tone);
    font-size: var(--ui-font-11, 11px);
  }

  .todo-resource-link.is-removable :deep(.b_btn.todo-resource-link__open) {
    padding-right: var(--ui-space-4, 4px);
  }

  .todo-resource-link__type {
    flex: 0 0 auto;
    font-weight: 600;
  }

  .todo-resource-link__title {
    min-width: 0;
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :deep(.b_btn.todo-resource-link__remove) {
    width: var(--ui-layout-22, 22px);
    min-width: var(--ui-layout-22, 22px);
    flex: 0 0 var(--ui-layout-22, 22px);
    padding: 0;
    border-left: 1px solid var(--surface-divider-color, var(--surface-border-color));
    border-radius: 0;
    color: var(--desc-color);
  }

  .todo-resource-links__more {
    flex: 0 0 auto;
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: var(--ui-layout-24, 24px);
  }

  @media (hover: hover) and (pointer: fine) {
    :deep(.b_btn.todo-resource-link__open:not(.disabled):hover) {
      background: var(--hover-background) !important;
    }

    :deep(.b_btn.todo-resource-link__remove:not(.disabled):hover) {
      color: var(--danger-color, #d83c45);
      background: var(--hover-background) !important;
    }
  }
  .todo-resource-links.detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-8, 8px);
    .todo-resource-link {
      width: 100%;
      max-width: none;
      height: auto;
      border-radius: 10px;
      background: var(--workspace-panel-bg-color);
      border-color: transparent;
    }
    .todo-resource-link.is-focused {
      border-color: var(--workspace-purple-text);
    }
    .todo-resource-link .todo-resource-link__open.b_btn {
      width: 100%;
      height: auto;
      min-height: var(--ui-layout-44, 44px);
      gap: var(--ui-space-9, 9px);
      padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
      border-radius: 9px;
      color: var(--workspace-purple-text);
    }
    .todo-resource-link__title {
      font-size: var(--ui-font-14, 14px);
    }
    .arrow {
      margin-left: auto;
      color: var(--desc-color);
    }
  }
</style>
