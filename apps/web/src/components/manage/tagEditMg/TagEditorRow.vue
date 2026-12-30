<template>
  <BCheckbox
    class="tag-choice"
    :class="[item.type, { chosen: checked }]"
    controlled
    :checked="checked"
    :disabled="!!locked || disabled"
    :title="[item.name, detail, hint].filter(Boolean).join(' · ')"
    @change="emit('change', $event)"
  >
    <BookmarkFavicon
      v-if="item.type === 'bookmark'"
      :src="item.iconUrl"
      :bookmark-id="item.rawId"
      :size="20"
      :tile-size="30"
      :fallback-initial="item.name.slice(0, 1)"
    />
    <span v-else class="mark" :class="item.noteType">
      <SvgIcon :src="symbol" :size="item.type === 'file' ? 28 : 19" />
    </span>
    <span class="copy">
      <strong v-if="fileDate"
        >{{ item.name.slice(0, -fileDate.length) }}<wbr /><span class="tail">{{ fileDate }}</span></strong
      >
      <strong v-else>{{ item.name }}</strong>
      <small>{{ detail }}</small>
    </span>
    <span v-if="hint" class="hint">{{ hint }}</span>
  </BCheckbox>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import dayjs from 'dayjs';
  import { useI18n } from 'vue-i18n';
  import type { TagResourceItem } from '@/composables/useTagEditor';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BookmarkFavicon from '@/components/base/BookmarkFavicon.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { getFileIcon } from '@/utils/fileIcon';
  import { formatFileMeta } from '@/constants/cloudFileCategory';

  const props = defineProps<{ item: TagResourceItem; checked: boolean; locked: string; disabled: boolean }>();
  const emit = defineEmits<{ change: [checked: boolean] }>();
  const { t } = useI18n();
  const fileDate = computed(
    () => props.item.type === 'file' && props.item.name.match(/\d{4}-\d{2}-\d{2}\.[a-z0-9]+$/i)?.[0],
  );
  const hint = computed(() => props.locked || (props.item.todo?.recurring ? t('tagManage.instance') : ''));
  const symbol = computed(() => {
    const r = props.item;
    if (r.type === 'file') return getFileIcon({ fileName: r.name, fileType: r.fileType });
    if (r.todo) return r.todo.status === 'pending' ? icon.todoWorkspace.clock : icon.todoWorkspace.checkSquare;
    return r.noteType === 'markdown'
      ? icon.resource.noteMarkdown
      : r.noteType === 'drawing'
        ? icon.resource.noteDrawing
        : icon.resource.noteHtml;
  });
  function stamp(value?: string) {
    if (!value || !dayjs(value).isValid()) return '';
    return dayjs(value).format(dayjs(value).year() === dayjs().year() ? 'MM-DD HH:mm' : 'YYYY-MM-DD HH:mm');
  }
  const detail = computed(() => {
    const r = props.item;
    if (r.type === 'bookmark') return r.host || t('tagManage.bookmark');
    if (r.type === 'file') return formatFileMeta({ title: r.name, fileSize: r.fileSize, fileType: r.fileType }, t);
    if (r.todo) return [stamp(r.todo.dueAt) || t('tagManage.unscheduled'), r.todo.listName].filter(Boolean).join(' · ');
    const format =
      r.noteType === 'markdown' ? 'Markdown' : t(r.noteType === 'drawing' ? 'tagManage.drawing' : 'tagManage.rich');
    return [format, stamp(r.updatedAt)].filter(Boolean).join(' · ');
  });
</script>
<style scoped lang="less">
  .tag-choice.b-checkbox {
    min-width: 0;
    min-height: var(--ui-layout-52, 52px);
    gap: var(--ui-space-10, 10px);
    flex-direction: row-reverse;
    padding: var(--ui-space-6, 6px) var(--ui-space-11, 11px);
    border-radius: 0.6em;
    line-height: 1.4;
    box-sizing: border-box;
    &:not(.is-disabled):hover {
      background: var(--hover-background);
    }
    &.chosen {
      background: var(--surface-card-hover-bg);
    }
    &.chosen:not(.is-disabled):hover {
      background: var(--navigation-pill-active-bg);
    }
    &.is-disabled {
      opacity: 1;
    }
    &.is-disabled:not(.chosen) strong {
      color: var(--desc-color);
    }
    &:focus-visible {
      outline: 2px solid var(--focus-ring-color);
      outline-offset: -2px;
    }
    :deep(.b-checkbox__label) {
      min-width: 0;
      flex: 1;
      display: flex;
      gap: var(--ui-space-10, 10px);
      align-items: center;
      font-size: inherit;
    }
    :deep(.bookmark-favicon) {
      flex: none;
    }
    .copy {
      display: flex;
      flex-direction: column;
      gap: var(--ui-space-1, 1px);
      min-width: 0;
      flex: 1;
    }
    strong,
    small {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    strong {
      font-weight: 550;
      color: var(--text-color);
    }
    small {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      font-variant-numeric: tabular-nums;
    }
    &.file strong {
      white-space: normal;
      overflow-wrap: anywhere;
      word-break: keep-all;
    }
    .tail {
      white-space: nowrap;
    }
    .hint {
      max-width: 34%;
      font-size: var(--ui-font-11, 11px);
      color: var(--primary-color);
      background: var(--surface-panel-bg);
      border-radius: 0.52em;
      padding: var(--ui-space-3, 3px) var(--ui-space-6, 6px);
    }
    &.is-disabled .hint {
      color: var(--desc-color);
    }
    .mark {
      display: grid;
      place-items: center;
      width: var(--ui-layout-30, 30px);
      height: var(--ui-layout-30, 30px);
      border-radius: 0.65em;
      flex: none;
    }
    &.todo .mark {
      color: var(--todo-module-color);
      background: var(--todo-workspace-selected);
    }
    &.note .mark {
      color: var(--note-format-html-color);
      background: var(--workspace-note-selected);
    }
    .mark.markdown {
      color: var(--note-format-markdown-color);
      background: var(--todo-workspace-selected);
    }
    .mark.drawing {
      color: var(--note-format-drawing-color);
      background: var(--note-format-drawing-soft-bg);
    }
  }
</style>
